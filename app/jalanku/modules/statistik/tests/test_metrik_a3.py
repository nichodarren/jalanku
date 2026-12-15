"""US-24 metrik hipotesis A3 (FR-STAT-02): kejadian buka_status anonim + dua metrik di GET /api/statistik."""

from __future__ import annotations

import pytest

from conftest import foto_bytes
from jalanku.core import koneksi
from jalanku.modules import laporan as L
from jalanku.modules.statistik import rute

KEJADIAN = "/api/statistik/kejadian"


def _laporan(pelapor_id: int | None = None, keputusan_ai: str = "terverifikasi", simulasi: bool = False) -> L.Laporan:
    """Laporan uji (data SIMULASI). ``simulasi=True`` meniru laporan dari ``python -m jalanku contoh-data``."""
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=pelapor_id,
            lat=-6.1754,
            lon=106.8272,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai=keputusan_ai,
            tingkat=L.TINGKAT_RUSAK if keputusan_ai == "terverifikasi" else None,
            simulasi=simulasi,
        )
    )


def _id(klien) -> int:
    return klien.get("/api/akun/saya").json()["id"]


def _baris() -> list[dict]:
    kon = koneksi()
    try:
        return [dict(b) for b in kon.execute("SELECT * FROM statistik_kejadian ORDER BY id")]
    finally:
        kon.close()


def _buka(klien, nomor: str, jenis: str = "buka_status"):
    return klien.post(KEJADIAN, json={"jenis": jenis, "nomor": nomor})


def test_buka_status_tercatat_204_tanpa_identitas(klien):
    lap = _laporan()

    r = _buka(klien, lap.nomor)

    assert r.status_code == 204 and r.content == b""
    baris = _baris()
    assert len(baris) == 1
    assert baris[0]["jenis"] == "buka_status" and baris[0]["laporan_id"] == lap.id
    assert baris[0]["oleh_pelapor"] == 0 and baris[0]["waktu"]
    # Tabel memang tidak punya kolom identitas pengguna.
    assert set(baris[0]) == {"id", "jenis", "laporan_id", "oleh_pelapor", "waktu"}


def test_oleh_pelapor_hanya_untuk_pelapornya_sendiri(buat_klien, klien):
    pemilik = buat_klien("pelapor", "pemilik.a3@uji.test")
    lain = buat_klien("pelapor", "lain.a3@uji.test")
    lap = _laporan(pelapor_id=_id(pemilik))

    for k in (pemilik, lain, klien):
        assert _buka(k, lap.nomor.lower()).status_code == 204  # nomor huruf kecil tetap dikenali

    assert [b["oleh_pelapor"] for b in _baris()] == [1, 0, 0]


@pytest.mark.parametrize(
    ("jenis", "nomor", "kode"),
    [("klik_peta", None, 400), ("buka_status", "JK-99999", 404)],
)
def test_masukan_tidak_valid_ditolak_tanpa_menyimpan(klien, jenis, nomor, kode):
    lap = _laporan()

    r = _buka(klien, nomor or lap.nomor, jenis)

    assert r.status_code == kode
    assert _baris() == []


def test_laporan_ditolak_milik_orang_lain_404_tanpa_menyimpan(buat_klien):
    # BR-06: endpoint ini tidak boleh jadi cara menebak keberadaan laporan yang ditolak.
    pemilik = buat_klien("pelapor", "pemilik.tolak@uji.test")
    lain = buat_klien("pelapor", "lain.tolak@uji.test")
    lap = _laporan(pelapor_id=_id(pemilik), keputusan_ai="ditolak")

    assert _buka(lain, lap.nomor).status_code == 404
    assert _baris() == []
    assert _buka(pemilik, lap.nomor).status_code == 204
    assert [b["oleh_pelapor"] for b in _baris()] == [1]


def test_batas_permintaan_per_ip(klien):
    lap = _laporan()
    for _ in range(rute.MAKS_KEJADIAN_PER_MENIT):
        assert _buka(klien, lap.nomor).status_code == 204

    assert _buka(klien, lap.nomor).status_code == 429
    assert len(_baris()) == rute.MAKS_KEJADIAN_PER_MENIT


def test_dua_metrik_a3_terhitung(buat_klien, klien):
    pelapor = [buat_klien("pelapor", f"p{i}.a3@uji.test") for i in range(5)]
    laporan = [_laporan(pelapor_id=_id(k)) for k in pelapor]
    # Pelapor 0 dan 1 membuka status laporannya sendiri (pelapor 0 dua kali: tetap dihitung satu laporan).
    for i in (0, 0, 1):
        _buka(pelapor[i], laporan[i].nomor)
    # Pembuka lain tidak dihitung sebagai "oleh pelapor".
    _buka(klien, laporan[2].nomor)
    _buka(pelapor[4], laporan[3].nomor)
    # Dukungan: 3 di laporan 0, 1 di laporan 1 → total 4 untuk 5 laporan.
    for k in pelapor[1:4]:
        L.tambah_dukungan(laporan[0].id, _id(k))
    L.tambah_dukungan(laporan[1].id, _id(pelapor[0]))

    metrik = klien.get("/api/statistik").json()["metrik_a3"]

    assert metrik == {"n_laporan": 5, "persen_dibuka_pelapor": 40.0, "rata_dukungan": 0.8}


def test_metrik_a3_kosong_bila_kurang_dari_5_laporan(klien):
    # BR-04: angka tidak ditampilkan bila n < 5.
    for _ in range(4):
        _laporan()

    metrik = klien.get("/api/statistik").json()["metrik_a3"]

    assert metrik == {"n_laporan": 4, "persen_dibuka_pelapor": None, "rata_dukungan": None}


def test_laporan_contoh_data_tidak_ikut_metrik_a3(klien):
    # Review Nicho #96: laporan contoh-data tidak pernah dibuka pelapornya; bila ikut, persen A3 turun palsu.
    for _ in range(5):
        _laporan()
    for _ in range(3):
        _laporan(simulasi=True)

    metrik = klien.get("/api/statistik").json()["metrik_a3"]

    assert metrik["n_laporan"] == 5
