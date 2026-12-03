"""US-09 Tawarkan dukungan pada laporan aktif terdekat (pemilik M3). Skenario penerimaan lewat API (issue #45)."""

from __future__ import annotations

from conftest import TITIK, foto_bytes
from jalanku.core import jarak_meter
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)

MONAS = TITIK["monas"]


def _laporan_simulasi() -> L.Laporan:
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=None,
            lat=MONAS[0],
            lon=MONAS[1],
            sumber_lokasi="manual",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
            keterangan="SIMULASI",
        )
    )


def _titik_berjarak(meter: float) -> tuple[float, float]:
    """Titik di utara Monas yang jarak haversine-nya paling jauh ``meter`` (selisih < 1 mikrometer)."""
    dekat, jauh = 0.0, 0.01
    for _ in range(100):
        tengah = (dekat + jauh) / 2
        if jarak_meter(MONAS[0], MONAS[1], MONAS[0] + tengah, MONAS[1]) <= meter:
            dekat = tengah
        else:
            jauh = tengah
    return MONAS[0] + dekat, MONAS[1]


def _ditawarkan(klien, titik: tuple[float, float]) -> list[str]:
    r = klien.post("/api/lokasi", json={"lat": titik[0], "lon": titik[1]})
    assert r.status_code == 200, r.text
    return [d["nomor"] for d in r.json()["duplikat"]]


def test_us09_tawarkan_dukungan_sampai_batas_25_m(klien):
    """Given ada laporan aktif SIMULASI, When pin dipasang 15 m darinya, Then tawarkan dukungan. Uji juga batas
    tepat 25 m (masuk) dan di atas 25 m (di luar)."""
    lap = _laporan_simulasi()
    di_batas = _titik_berjarak(25.0)
    lewat_batas = _titik_berjarak(25.1)
    assert 24.999999 < jarak_meter(*MONAS, *di_batas) <= 25.0  # pastikan titik ujinya memang di batas
    assert 25.09 < jarak_meter(*MONAS, *lewat_batas) <= 25.1

    assert _ditawarkan(klien, _titik_berjarak(15.0)) == [lap.nomor]
    assert _ditawarkan(klien, di_batas) == [lap.nomor]
    assert _ditawarkan(klien, lewat_batas) == []


def test_us09_laporan_selesai_tidak_ditawarkan(klien):
    """Given laporan terdekat sudah selesai, When lokasi diperiksa, Then laporan itu tidak ditawarkan."""
    lap = _laporan_simulasi()
    assert _ditawarkan(klien, MONAS) == [lap.nomor]
    L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_PETUGAS, pengguna_id=900, foto_sesudah=foto_bytes())

    assert _ditawarkan(klien, MONAS) == []


def test_us09_bukan_duplikat_tetap_bisa_kirim(buat_klien):
    """Given tawaran duplikat tampil, When pelapor memilih “Bukan, ini kerusakan lain”, Then ia tetap bisa
    mengirim laporan baru."""
    lama = _laporan_simulasi()
    warga = buat_klien("pelapor", email="lain@uji.test")
    data = {"lat": str(MONAS[0]), "lon": str(MONAS[1]), "sumber_lokasi": "manual"}
    berkas = [("foto", ("simulasi.jpg", foto_bytes(), "image/jpeg"))]
    assert warga.post("/api/laporan", data=data, files=berkas).status_code == 409

    r = warga.post("/api/laporan", data={**data, "abaikan_duplikat": "true"}, files=berkas)

    assert r.status_code == 201, r.text
    assert r.json()["nomor"] != lama.nomor
