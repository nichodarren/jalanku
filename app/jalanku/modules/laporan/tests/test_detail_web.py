"""Penjaga statis halaman detail laporan (US-17, web/modules/laporan/).

Repo belum punya test runner JS; perilaku visual dicek di Chrome headless (lihat PR). Yang dijaga di
sini: aset tersaji, aman CSP & XSS (tanpa innerHTML/style inline), memakai kontrak yang benar, dan
tidak mengubah jalur rute yang dipakai modul lain sebagai tautan.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

FOLDER = Path(__file__).resolve().parents[3] / "web" / "modules" / "laporan"


def _baca(nama: str) -> str:
    return (FOLDER / nama).read_text(encoding="utf-8")


@pytest.mark.parametrize("nama", ["index.js", "laporan.css"])
def test_aset_tersaji(klien, nama):
    r = klien.get(f"/modules/laporan/{nama}")
    assert r.status_code == 200
    assert r.text == _baca(nama)


def test_js_tanpa_html_mentah_dan_style_inline():
    kode = _baca("index.js")
    for terlarang in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write"):
        assert terlarang not in kode, terlarang
    assert not re.search(r"""["'{,\s]style["']?\s*[:=]""", kode)


def test_jalur_rute_tetap():
    assert 'jalur: "#/laporan/:nomor"' in _baca("index.js")


def test_memakai_kontrak_detail_dan_instansi():
    kode = _baca("index.js")
    assert "/api/laporan/${encodeURIComponent(" in kode  # nomor dari URL di-encode
    assert '"/api/instansi"' in kode
    assert "/jejak`" in kode  # US-32: lencana keutuhan riwayat
    for field in (
        "foto",
        "timeline",
        "jumlah_dukungan",
        "diperiksa_oleh",
        "simulasi",
        "instansi_id",
        "ke_status",
        "pelaku",
    ):
        assert field in kode, field
    assert "pelapor_id" not in kode


def test_catat_buka_status_anonim_dan_tidak_mengganggu_halaman():
    """US-24 (FR-STAT-02): detail yang berhasil dimuat mengirim kejadian buka_status ke modul statistik.

    Isi kiriman hanya jenis + nomor (server sendiri yang tahu apakah pembukanya pelapor), dan galat apa pun,
    termasuk 501 selama endpoint masih stub, ditelan supaya halaman tidak terganggu.
    """
    kode = _baca("index.js")
    panggilan = re.search(
        r'api\.post\("/api/statistik/kejadian", \{ jenis: "buka_status", nomor \}\)\s*\.catch\(\(\) => \{\}\)',
        kode,
    )
    assert panggilan, "panggilan buka_status harus api.post(...).catch(() => {})"
    # Dipanggil sekali, setelah detail berhasil dimuat (bukan di cabang galat/404).
    assert kode.count("catatBukaStatus(") == 2  # definisi + satu panggilan
    assert kode.index("catatBukaStatus(d.nomor)") > kode.index("document.title = ")
    assert "await catatBukaStatus" not in kode  # tidak menunda tampilan halaman


def test_dukung_dari_detail_hanya_untuk_warga_dan_laporan_aktif():
    """US-10 (FR-PEL-06): dukung lewat kontrak pelaporan, hanya laporan aktif yang publik, bukan Admin/petugas.

    Tamu diajak masuk, akun yang belum terverifikasi diberi tahu lebih dulu (server mewajibkan verifikasi),
    dan jumlah dukungan diperbarui dari respons server, bukan ditebak di browser.
    """
    kode = _baca("index.js")
    assert "/dukung`" in kode
    status = re.search(r"const BISA_DIDUKUNG = new Set\(\[(.*?)\]\)", kode).group(1)
    assert re.findall(r'"(\w+)"', status) == ["belum_dikerjakan", "sedang_dikerjakan"]
    assert 'pengguna.peran !== "pelapor"' in kode
    assert "pengguna.terverifikasi" in kode
    assert "Masuk untuk mendukung" in kode
    assert "hasil.jumlah_dukungan" in kode and "hasil.baru" in kode
    assert '"aria-describedby": "ket-dukung"' in kode
    # Pemilik laporan tidak ditawari mendukung laporannya sendiri (server juga menolaknya).
    assert '"/api/saya/laporan"' in kode
    assert "!BISA_DIDUKUNG.has(d.status) || milikSaya" in kode


def test_foto_sebelum_sesudah_dan_label_pelaku():
    kode = _baca("index.js")
    assert '"bukti"' in kode and '"sesudah"' in kode
    assert "LABEL_PELAKU" in kode and "LABEL_STATUS" in kode
    assert "d.simulasi ? lencanaSimulasi()" in kode  # label SIMULASI berasal dari /shared/ui.js


def test_tautan_luar_aman():
    # Tautan kanal resmi membuka tab baru tanpa memberi akses window.opener.
    kode = _baca("index.js")
    assert 'target: "_blank"' in kode
    assert 'rel: "noopener noreferrer"' in kode


def test_css_memakai_token_warna():
    css = _baca("laporan.css")
    assert "var(--warna-" in css
    assert "#" not in re.sub(r"/\*.*?\*/", "", css, flags=re.S).replace("#fff", ""), "pakai token warna, bukan hex"


def test_entri_estimasi_ditampilkan_sebagai_estimasi_dan_awalan_sama_dengan_backend():
    """CR #120: entri riwayat estimasi (dari = ke, catatan berawalan AWALAN_ESTIMASI) punya tampilan sendiri."""
    from jalanku.modules.laporan import AWALAN_ESTIMASI

    kode = _baca("index.js")
    assert "t.dari_status === t.ke_status" in kode
    assert "startsWith(AWALAN_ESTIMASI)" in kode
    assert "status-estimasi" in kode
    konstanta = (FOLDER.parents[1] / "shared" / "konstanta.js").read_text(encoding="utf-8")
    assert f'export const AWALAN_ESTIMASI = "{AWALAN_ESTIMASI}";' in konstanta
