"""Penjaga statis kerangka navigasi (web/app.js + web/shared/gaya.css).

Desain ulang 15 Des 2026 mengikuti Apple HIG (Tab bars): bar tab melayang berisi paling banyak 5 tujuan
per peran, tanpa menu "Lainnya"; "Lapor" adalah aksi (tombol), bukan tab. Di layar lebar (>= 900 px)
navigasi pindah ke bar atas. Repo belum punya test runner JS; perilaku visual dicek di Chrome headless
(lihat PR). Yang dijaga di sini: aturan CSS-nya ada dan struktur navigasinya tetap sesuai HIG.
"""

from __future__ import annotations

import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[2] / "jalanku" / "web"


def _js() -> str:
    return (WEB / "app.js").read_text(encoding="utf-8")


def _css() -> str:
    return (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")


def _blok(css: str, selektor: str) -> str:
    m = re.search(rf"(?m)^{re.escape(selektor)} \{{(.*?)\n\}}", css, re.S)
    assert m, f"aturan {selektor} tidak ada"
    return m.group(1)


def _blok_lebar(css: str) -> str:
    m = re.search(r"@media \(min-width: 900px\) \{(.*?)\n\}", css, re.S)
    assert m, "blok @media (min-width: 900px) tidak ada"
    return m.group(1)


def _tab_peran() -> dict[str, list[str]]:
    blok = re.search(r"const TAB_PERAN = \{(.*?)\};", _js(), re.S).group(1)
    return {peran: re.findall(r'"(#/[a-z/]+)"', isi) for peran, isi in re.findall(r"(\w+): \[(.*?)\]", blok)}


def test_bar_tab_melayang_di_bawah_dan_aman_dari_notch():
    bar = _blok(_css(), ".bar-tab")
    for aturan in ("position: fixed", "bottom:", "var(--aman-bawah)", "border-radius: var(--radius-pil)"):
        assert aturan in bar, aturan
    # di atas kontrol peta Leaflet (z-index 1000)
    assert int(re.search(r"z-index: (\d+)", bar).group(1)) > 1000


def test_isi_halaman_dan_pengumuman_tidak_tertutup_bar_tab():
    css = _css()
    assert "var(--ruang-bawah)" in _blok(css, "main")
    assert "var(--ruang-bawah)" in _blok(css, ".pengumuman")
    assert "scroll-padding-bottom: var(--ruang-bawah)" in css  # WCAG 2.4.11 (teknik C43)


def test_item_tab_mudah_disentuh():
    assert "min-height: var(--sentuh-min)" in _blok(_css(), ".bar-tab a")


def test_layar_lebar_memakai_navigasi_di_bar_atas():
    lebar = _blok_lebar(_css())
    assert re.search(r"\.bar-tab \{\s*display: none;", lebar)
    assert re.search(r"\.nav-lebar \{[^}]*display: flex", lebar)


def test_paling_banyak_lima_tab_per_peran_tanpa_menu_lainnya():
    js = _js()
    assert re.search(r"const MAKS_TAB = 5;", js)
    tab = _tab_peran()
    assert set(tab) == {"tamu", "pelapor", "admin", "petugas"}
    for peran, daftar in tab.items():
        assert 1 <= len(daftar) <= 5, peran
        assert "#/lapor" not in daftar, f"Lapor adalah aksi, bukan tab ({peran})"
    kode = re.sub(r"(?m)^\s*//.*$", "", js)  # komentar boleh menyebut alasan tidak ada "Lainnya"
    assert '"Lainnya"' not in kode and "nav-lainnya" not in kode


def test_halaman_kerja_staf_di_depan():
    tab = _tab_peran()
    assert tab["admin"][0] == "#/admin"
    assert tab["petugas"][0] == "#/petugas"
    # CR #120 R13: bar tab pelapor mengikuti JakLapor (Beranda · Aktivitas · Lapor · Notifikasi · Profil).
    assert tab["pelapor"] == ["#/beranda", "#/saya", "#/kabar", "#/masuk"]


def test_label_tab_pendek_dan_berikon():
    blok = re.search(r"const TAB = \{(.*?)\};", _js(), re.S).group(1)
    label = re.findall(r'label: "([^"]+)", ikon: "([a-z0-9-]+)"', blok)
    assert len(label) >= 7
    for teks, _ikon in label:
        assert len(teks) <= 10, f"label tab '{teks}' > 10 karakter (tidak muat 72 px di 360 px)"


def test_tab_aktif_ditandai_untuk_pembaca_layar_dan_bukan_warna_saja():
    assert '"aria-current"' in _js()
    aktif = _blok(_css(), '.bar-tab a[aria-current="page"]')
    assert "background:" in aktif  # lensa terang, bukan hanya warna teks
    assert "stroke-width" in _blok(_css(), '.bar-tab a[aria-current="page"] .ikon')


def test_pindah_halaman_memfokus_judul_tanpa_menggulir_sendiri():
    js = _js()
    assert 'wadah.querySelector("h1")' in js
    assert "focus({ preventScroll: true })" in js


def test_lencana_kabar_ikut_dibacakan_bersama_labelnya():
    """WCAG 2.5.3 Label in Name: angka lencana yang terlihat ("Kabar 3") ikut di nama aksesibel.

    Dulu tautan diberi aria-label terpisah sementara angkanya aria-hidden, sehingga teks yang terlihat
    bukan bagian dari nama yang dibacakan (ditemukan axe saat ada kabar belum dibaca).
    """
    blok = re.search(r"function gambarLencanaKabar\(\) \{(.*?)\n\}", _js(), re.S).group(1)
    assert 'setAttribute("aria-label"' not in blok
    assert '"aria-hidden": "true"' not in blok
    assert '" belum dibaca"' in blok


def test_koneksi_putus_berbahasa_indonesia_dan_menyebut_data_terakhir():
    """fetch gagal (tanpa koneksi) jadi GalatApi berbahasa Indonesia, bukan "Failed to fetch" bawaan browser.

    Banner tanpa koneksi menyebut apa yang masih bisa dipakai: data di layar dan jam terakhir dimuat.
    """
    api_js = (WEB / "shared" / "api.js").read_text(encoding="utf-8")
    assert re.search(
        r"try \{\s*respons = await fetch\(jalur, opsi\);\s*\} catch \{\s*throw new GalatApi\(PESAN_TANPA_KONEKSI, 0\);",
        api_js,
    )
    assert 'PESAN_TANPA_KONEKSI = "Tidak ada koneksi internet.' in api_js
    assert 'if (metode === "GET") dataTerakhir = new Date();' in api_js
    js = _js()
    assert "waktuDataTerakhir()" in js
    assert "terakhir dimuat pukul ${formatJam(terakhir)}" in js


def test_halaman_detail_punya_tombol_kembali():
    js = _js()
    berkembali = re.search(r"const BERKEMBALI = new Set\(\[(.*?)\]\);", js, re.S).group(1)
    assert '"#/laporan/:nomor"' in berkembali
    assert '"aria-label": "Kembali"' in js


def test_alur_lapor_menyembunyikan_bar_tab():
    assert '"#/lapor": "alur"' in _js()
    assert re.search(r'body\[data-tata="alur"\] \.bar-tab \{\s*display: none;', _css())
