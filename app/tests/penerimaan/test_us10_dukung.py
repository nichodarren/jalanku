"""US-10 Dukung laporan publik yang masih aktif (pemilik M3). Skenario penerimaan lewat API (issue #44)."""

from __future__ import annotations

from conftest import TITIK, foto_bytes
from jalanku.modules import laporan as L


def _laporan_simulasi(geser: float = 0.0) -> L.Laporan:
    lat, lon = TITIK["monas"]
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=None,
            lat=lat + geser,
            lon=lon,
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


def _dukung(klien, lap: L.Laporan):
    return klien.post(f"/api/laporan/{lap.nomor}/dukung")


def test_us10_dukung_dua_kali_tetap_satu(buat_klien):
    """Given akun SIMULASI dan laporan publik aktif dengan nol dukungan, When akun itu menekan Dukung dua kali,
    Then jumlah dukungan tetap satu."""
    lap = _laporan_simulasi()
    warga = buat_klien("pelapor", email="dua-kali@uji.test")
    assert L.jumlah_dukungan(lap.id) == 0

    pertama = _dukung(warga, lap)
    kedua = _dukung(warga, lap)

    assert (pertama.status_code, kedua.status_code) == (200, 200)
    assert kedua.json() == {"nomor": lap.nomor, "jumlah_dukungan": 1, "baru": False}
    assert L.jumlah_dukungan(lap.id) == 1


def test_us10_laporan_selesai_dukungan_tidak_bertambah(buat_klien):
    """Given laporan sudah selesai, When warga mencoba mendukung, Then dukungan tidak bertambah."""
    lap = _laporan_simulasi()
    assert _dukung(buat_klien("pelapor", email="awal@uji.test"), lap).status_code == 200
    L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_PETUGAS, pengguna_id=900, foto_sesudah=foto_bytes())

    r = _dukung(buat_klien("pelapor", email="telat@uji.test"), lap)

    assert r.status_code == 409
    assert L.jumlah_dukungan(lap.id) == 1


def test_us10_batas_60_per_jam(buat_klien):
    """Given akun telah mencapai batas 60 dukungan dalam satu jam, When ia mencoba mendukung laporan lain dalam
    jam yang sama, Then permintaan dibatasi dan jumlah tetap."""
    warga = buat_klien("pelapor", email="rajin@uji.test")
    laporan = [_laporan_simulasi(geser=i * 0.001) for i in range(61)]
    for lap in laporan[:60]:
        assert _dukung(warga, lap).status_code == 200

    r = _dukung(warga, laporan[60])

    assert r.status_code == 429
    assert L.jumlah_dukungan(laporan[60].id) == 0
