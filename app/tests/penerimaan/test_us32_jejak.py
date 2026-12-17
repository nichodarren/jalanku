"""US-32 Jejak audit anti-ubah (pemilik M1). Skenario penerimaan dari issue #62.

Card: sebagai warga, saya ingin bisa memeriksa bahwa riwayat status laporan tidak diubah diam-diam,
supaya klaim perbaikan bisa dipercaya (BR-09).

Detail rantai hash (setiap kolom, penyisipan, penghapusan entri) diuji di
``jalanku/modules/laporan/tests/test_jejak.py``. Di sini yang dijaga adalah yang dialami warga:
riwayat asli terbukti utuh, klaim perbaikan yang dipalsukan ketahuan, dan lencana hanya tampil bila utuh.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import koneksi
from jalanku.modules import laporan as L

JS_DETAIL = Path(__file__).resolve().parents[2] / "jalanku" / "web" / "modules" / "laporan" / "index.js"

# Pemalsuan yang paling mungkin terhadap klaim perbaikan petugas (entri tindak lanjut, CR #120), langsung di DB.
PEMALSUAN = {
    "waktu": "UPDATE laporan_timeline SET waktu = ? WHERE laporan_id = ? AND ke_status = 'tindak_lanjut'",
    "catatan": "UPDATE laporan_timeline SET catatan = ? WHERE laporan_id = ? AND ke_status = 'tindak_lanjut'",
}


def _laporan_selesai() -> L.Laporan:
    lat, lon = TITIK["monas"]
    lap = L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=1,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
            keterangan="SIMULASI",
        )
    )
    L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=50)
    L.ubah_status(
        lap.nomor,
        L.STATUS_TINDAK_LANJUT,
        L.PELAKU_PETUGAS,
        pengguna_id=50,
        catatan="Tambal sulam 2 x 3 m",
        foto_sesudah=foto_bytes(warna=(30, 30, 30)),
    )
    return L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_ADMIN, pengguna_id=9)  # validasi Admin (CR #120)


def _sql(perintah: str, *param) -> None:
    kon = koneksi()
    try:
        kon.execute(perintah, param)
        kon.commit()
    finally:
        kon.close()


def test_us32_riwayat_asli_terbukti_utuh(klien):
    """Given laporan Selesai yang riwayatnya tidak pernah diubah / When pengunjung memeriksa jejaknya
    / Then jawabannya utuh, setiap entri timeline punya hash SHA-256, dan isinya hanya status, pelaku,
    waktu, dan hash (tanpa identitas siapa pun)."""
    lap = _laporan_selesai()
    timeline = klien.get(f"/api/laporan/{lap.nomor}").json()["timeline"]
    r = klien.get(f"/api/laporan/{lap.nomor}/jejak")
    assert r.status_code == 200
    jejak = r.json()
    assert jejak["utuh"] is True
    assert [e["ke_status"] for e in jejak["entri"]] == [e["ke_status"] for e in timeline]
    assert all(re.fullmatch(r"[0-9a-f]{64}", e["hash"]) for e in jejak["entri"])
    assert all(set(e) == {"ke_status", "pelaku", "waktu", "hash"} for e in jejak["entri"])


@pytest.mark.parametrize(
    ("kolom", "nilai"),
    [
        ("waktu", "2026-01-01T08:00:00+07:00"),  # tanggal Selesai dimundurkan: perbaikan tampak lebih cepat
        ("catatan", "Diaspal ulang seluruh ruas"),  # klaim perbaikan dibesar-besarkan
    ],
    ids=["selesai-dimundurkan", "catatan-dibesarkan"],
)
def test_us32_klaim_perbaikan_yang_diubah_diam_diam_ketahuan(klien, kolom, nilai):
    """Given laporan Selesai dengan jejak utuh / When entri Selesai di timeline diubah langsung di basis
    data / Then halaman detail memang menampilkan isi yang diubah, tetapi ``GET /api/laporan/{nomor}/jejak``
    menjawab ``utuh=false`` (AC 1)."""
    lap = _laporan_selesai()
    assert klien.get(f"/api/laporan/{lap.nomor}/jejak").json()["utuh"] is True

    _sql(PEMALSUAN[kolom], nilai, lap.id)

    timeline = klien.get(f"/api/laporan/{lap.nomor}").json()["timeline"]
    assert nilai in [e[kolom] for e in timeline]
    assert klien.get(f"/api/laporan/{lap.nomor}/jejak").json()["utuh"] is False


def _panggilan_el(kode: str, mulai: int) -> tuple[str, int]:
    """Satu panggilan ``el(...)`` utuh yang dimulai di ``mulai`` (boleh didahului spasi), beserta posisi akhirnya.

    Kurung dihitung berpasangan dan isi string dilewati, jadi ``el()`` bersarang (ikon + judul + keterangan)
    tetap terbaca sebagai satu cabang. Regex non-greedy berhenti di ``)`` pertama, yaitu milik anak pertamanya.
    """
    m = re.compile(r"\s*el\(").match(kode, mulai)
    assert m, "cabang ternary jejak.utuh harus berupa el(...)"
    kedalaman, kutip, i = 0, None, m.end() - 1
    while i < len(kode):
        c = kode[i]
        if kutip:
            if c == "\\":
                i += 1
            elif c == kutip:
                kutip = None
        elif c in "\"'`":
            kutip = c
        elif c == "(":
            kedalaman += 1
        elif c == ")":
            kedalaman -= 1
            if kedalaman == 0:
                return kode[m.end() - 3 : i + 1], i + 1
        i += 1
    raise AssertionError("kurung el(...) tidak tertutup")


def test_us32_lencana_hanya_tampil_bila_riwayat_utuh():
    """Given halaman detail laporan memeriksa ``/jejak`` / When hasilnya utuh / Then tampil lencana
    "Riwayat terverifikasi"; bila tidak utuh, yang tampil peringatan, bukan lencana (AC 2)."""
    kode = JS_DETAIL.read_text(encoding="utf-8")
    assert "/jejak`" in kode
    tanya = re.search(r"jejak\.utuh\s*\?", kode)
    assert tanya, "cabang lencana berdasarkan jejak.utuh tidak ditemukan"
    lencana, akhir = _panggilan_el(kode, tanya.end())
    titik_dua = re.compile(r"\s*:").match(kode, akhir)
    assert titik_dua, "cabang kedua ternary jejak.utuh tidak ditemukan"
    peringatan, _ = _panggilan_el(kode, titik_dua.end())
    assert "Riwayat terverifikasi" in lencana
    assert "Riwayat terverifikasi" not in peringatan
    assert "tidak bisa dibuktikan utuh" in peringatan
