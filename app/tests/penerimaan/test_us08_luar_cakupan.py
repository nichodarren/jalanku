"""US-08 Arahkan pelapor di luar cakupan ke SP4N-LAPOR! (pemilik M2, alur form bersama M3). Skenario penerimaan
lewat API, sesuai issue #15.

Bagian layar (alasan dan tautan kanal tampil di form #/lapor) ada di frontend pelaporan dan dicek manual bersama M3.
"""

from __future__ import annotations

import pytest

from conftest import ISIAN_LAPOR, TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)
from jalanku.modules.wilayah import KANAL_LUAR_WILAYAH, tentukan_wilayah

TANGERANG = TITIK["kota_tangerang"]
NAMA_KANAL, URL_KANAL = KANAL_LUAR_WILAYAH


def test_us08_titik_tangerang_di_luar_cakupan_tanpa_sudin(klien):
    """Given koordinat di Kota Tangerang / When lokasi laporan diperiksa
    / Then modul wilayah mengembalikan di_dalam=False tanpa Sudin tujuan."""
    hasil = tentukan_wilayah(*TANGERANG)

    assert hasil.di_dalam is False
    assert hasil.instansi is None

    pratinjau = klien.post("/api/lokasi", json={"lat": TANGERANG[0], "lon": TANGERANG[1]})
    assert pratinjau.status_code == 200, pratinjau.text
    j = pratinjau.json()
    assert j["di_dalam"] is False
    assert j["instansi"] is None
    assert j["kanal_luar"] == {"nama": NAMA_KANAL, "url": URL_KANAL}


@pytest.mark.parametrize("sumber_lokasi", ["manual", "gps", "exif"])
def test_us08_pengiriman_dicegah_dengan_arahan_sp4n_lapor(buat_klien, sumber_lokasi):
    """Given hasil di luar cakupan / When warga mencoba melanjutkan pengiriman
    / Then alur pelaporan mencegah pengiriman dan menampilkan arahan ke SP4N-LAPOR!."""
    pelapor = buat_klien("pelapor", email=f"luar-{sumber_lokasi}@uji.test")
    data = {"lat": str(TANGERANG[0]), "lon": str(TANGERANG[1]), "sumber_lokasi": sumber_lokasi, **ISIAN_LAPOR}

    r = pelapor.post("/api/laporan", data=data, files=[("foto", ("simulasi.jpg", foto_bytes(), "image/jpeg"))])

    assert r.status_code == 400
    assert NAMA_KANAL in r.json()["detail"] and URL_KANAL in r.json()["detail"]
    assert L.cari_laporan() == []
