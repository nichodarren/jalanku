"""Perubahan peran akun yang sudah ada untuk CLI M1 (CR #51)."""

from contextlib import closing

import pytest

from jalanku.core import TidakDitemukan, TidakValid, koneksi, transaksi
from jalanku.modules import akun


def test_ubah_peran_akun_ada_dan_sesi_aktif(buat_klien):
    admin = buat_klien("admin")
    email = admin.get("/api/akun/saya").json()["email"]

    hasil = akun.ubah_peran(email.upper(), "petugas", "SUDIN_JP")
    assert hasil.peran == "petugas"
    assert hasil.instansi_id == "SUDIN_JP"
    assert admin.get("/api/akun/saya").json()["peran"] == "petugas"

    hasil = akun.ubah_peran(email, "pelapor")
    assert hasil.instansi_id is None
    assert admin.get("/api/akun/saya").json()["peran"] == "pelapor"
    assert admin.get("/api/admin/antrean").status_code == 403
    with closing(koneksi()) as kon:
        assert kon.execute("SELECT instansi_id FROM akun_pengguna WHERE email = ?", (email,)).fetchone()[0] is None


def test_ubah_peran_menolak_email_tidak_ada_dan_akun_dihapus(buat_klien):
    with pytest.raises(TidakDitemukan):
        akun.ubah_peran("hilang@uji.test", "admin")

    pengguna = buat_klien("pelapor").get("/api/akun/saya").json()
    with transaksi() as kon:
        kon.execute("UPDATE akun_pengguna SET dihapus_pada = ? WHERE id = ?", ("2026-11-25", pengguna["id"]))
    with pytest.raises(TidakDitemukan):
        akun.ubah_peran(pengguna["email"], "admin")


@pytest.mark.parametrize(
    ("peran", "instansi_id"),
    [("pemilik", None), ("petugas", None), ("admin", "SUDIN_JP"), ("pelapor", "SUDIN_JP")],
)
def test_ubah_peran_menolak_kombinasi_tidak_valid(buat_klien, peran, instansi_id):
    email = buat_klien("pelapor").get("/api/akun/saya").json()["email"]
    with pytest.raises(TidakValid):
        akun.ubah_peran(email, peran, instansi_id)
    assert akun.ambil_pengguna(1).peran == "pelapor"
