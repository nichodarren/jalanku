"""US-11 Lihat laporan saya beserta status terkini (pemilik M3). Skenario penerimaan lewat API (issue #46)."""

from __future__ import annotations

from conftest import ISIAN_LAPOR, TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)


def _lapor(klien, geser: float) -> str:
    lat, lon = TITIK["monas"]
    r = klien.post(
        "/api/laporan",
        data={"lat": str(lat + geser), "lon": str(lon), "sumber_lokasi": "manual", **ISIAN_LAPOR},
        files=[("foto", ("simulasi.jpg", foto_bytes(), "image/jpeg"))],
    )
    assert r.status_code == 201, r.text
    return r.json()["nomor"]


def _status_di_daftar(klien) -> dict[str, str]:
    r = klien.get("/api/saya/laporan")
    assert r.status_code == 200, r.text
    return {item["nomor"]: item["status"] for item in r.json()}


def test_us11_hanya_laporan_sendiri_dengan_status_terkini(buat_klien):
    """Given akun A membuat dua laporan SIMULASI, salah satunya Menunggu Verifikasi, dan akun B membuat laporan
    lain, When A membuka Laporan saya, Then hanya dua laporan A tampil beserta status terkininya."""
    a = buat_klien("pelapor", email="a@uji.test")
    b = buat_klien("pelapor", email="b@uji.test")
    menunggu = _lapor(a, 0.0)
    terverifikasi = _lapor(a, 0.002)
    _lapor(b, 0.004)
    L.ubah_status(terverifikasi, L.STATUS_BELUM, L.PELAKU_ADMIN, pengguna_id=900, tingkat=L.TINGKAT_RUSAK)

    assert _status_di_daftar(a) == {menunggu: L.STATUS_MENUNGGU, terverifikasi: L.STATUS_BELUM}


def test_us11_status_terbaru_tampil_setelah_dimuat_ulang(buat_klien):
    """Given status salah satu laporan A berubah, When A memuat ulang daftar, Then status terbaru tampil."""
    a = buat_klien("pelapor", email="a@uji.test")
    nomor = _lapor(a, 0.0)
    assert _status_di_daftar(a) == {nomor: L.STATUS_MENUNGGU}
    L.ubah_status(nomor, L.STATUS_BELUM, L.PELAKU_ADMIN, pengguna_id=900, tingkat=L.TINGKAT_RUSAK)

    assert _status_di_daftar(a) == {nomor: L.STATUS_BELUM}
