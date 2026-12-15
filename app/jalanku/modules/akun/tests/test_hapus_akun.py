"""US-02 / FR-AKN-04: DELETE /api/akun/saya mengganti identitas dengan tombstone dan mengakhiri semua sesi."""

from contextlib import closing

import pytest

from jalanku.core import koneksi, langganan
from jalanku.core.waktu import atur_waktu
from jalanku.modules.akun import AkunDihapus, layanan

SAYA = "/api/akun/saya"
DAFTAR = {"nama": "Warga Hapus", "email": "hapus@uji.test", "password": "sandi-uji-123", "setuju_privasi": True}
LOGIN = {"email": DAFTAR["email"], "password": DAFTAR["password"]}


def _baris(pengguna_id: int):
    with closing(koneksi()) as kon:
        return kon.execute("SELECT * FROM akun_pengguna WHERE id = ?", (pengguna_id,)).fetchone()


def _jumlah(tabel: str, pengguna_id: int) -> int:
    with closing(koneksi()) as kon:
        return kon.execute(f"SELECT COUNT(*) FROM {tabel} WHERE pengguna_id = ?", (pengguna_id,)).fetchone()[0]


@pytest.fixture
def warga(buat_klien):
    """Pelapor yang daftar lewat API lalu masuk dengan password (punya sesi dan token verifikasi)."""
    klien = buat_klien()
    assert klien.post("/api/akun/daftar", json=DAFTAR).status_code == 201
    assert klien.post("/api/akun/masuk", json=LOGIN).status_code == 200
    return klien


def test_hapus_akun_mengganti_identitas_dengan_tombstone(warga):
    atur_waktu("2026-12-03T09:00:00+00:00")
    pid = warga.get(SAYA).json()["id"]

    respons = warga.delete(SAYA)

    assert respons.status_code == 200
    assert set(respons.json()) == {"detail"}
    baris = _baris(pid)
    assert baris["nama"] == "Akun dihapus"
    assert baris["email"] == f"dihapus-{pid}@dihapus.invalid"
    assert baris["password_hash"] is None
    assert baris["peran"] == "pelapor"
    assert baris["instansi_id"] is None
    assert baris["terverifikasi"] == 0
    assert baris["setuju_privasi_pada"] is None
    assert baris["dihapus_pada"] == "2026-12-03T09:00:00+00:00"


def test_hapus_akun_mengakhiri_semua_sesi_dan_token(warga, buat_klien):
    pid = warga.get(SAYA).json()["id"]
    perangkat_lain = buat_klien()
    assert perangkat_lain.post("/api/akun/masuk", json=LOGIN).status_code == 200
    assert _jumlah("akun_sesi", pid) == 2
    assert _jumlah("akun_token", pid) == 1

    respons = warga.delete(SAYA)

    assert respons.status_code == 200
    assert 'jalanku_sesi=""' in respons.headers["set-cookie"] or "max-age=0" in respons.headers["set-cookie"].lower()
    assert _jumlah("akun_sesi", pid) == 0
    assert _jumlah("akun_token", pid) == 0
    assert warga.get(SAYA).json() is None
    assert perangkat_lain.get(SAYA).json() is None
    assert perangkat_lain.delete(SAYA).status_code == 401


def test_setelah_dihapus_tidak_bisa_masuk_tetapi_email_bisa_daftar_ulang(warga, buat_klien):
    lama = warga.get(SAYA).json()["id"]
    warga.delete(SAYA)
    baru = buat_klien()

    assert baru.post("/api/akun/masuk", json=LOGIN).status_code == 400
    assert baru.post("/api/akun/daftar", json=DAFTAR).status_code == 201
    masuk = baru.post("/api/akun/masuk", json=LOGIN)
    assert masuk.status_code == 200
    assert masuk.json()["id"] != lama


def test_kejadian_akun_dihapus_terbit_sekali_setelah_identitas_terhapus(warga):
    pid = warga.get(SAYA).json()["id"]
    diterima = []
    langganan(AkunDihapus, lambda k: diterima.append((k, _baris(k.pengguna_id)["dihapus_pada"])))

    warga.delete(SAYA)

    assert len(diterima) == 1
    kejadian, dihapus_pada = diterima[0]
    assert kejadian == AkunDihapus(pengguna_id=pid)
    assert dihapus_pada is not None  # pelanggan melihat data yang sudah di-commit


def test_tanpa_login_401(klien):
    assert klien.delete(SAYA).status_code == 401


@pytest.mark.parametrize(("peran", "instansi_id"), [("admin", None), ("petugas", "SUDIN_JP")])
def test_akun_staf_tidak_bisa_menghapus_diri_sendiri_403(buat_klien, peran, instansi_id):
    staf = buat_klien(peran, instansi_id=instansi_id)
    pid = staf.get(SAYA).json()["id"]

    assert staf.delete(SAYA).status_code == 403
    assert _baris(pid)["dihapus_pada"] is None
    assert staf.get(SAYA).json()["peran"] == peran


def test_pelapor_belum_terverifikasi_boleh_menghapus_akun(warga):
    assert warga.get(SAYA).json()["terverifikasi"] is False
    assert warga.delete(SAYA).status_code == 200


def test_hapus_bersamaan_dari_dua_perangkat_menerbitkan_kejadian_sekali(warga):
    """Catatan review Yosua di #85: bila dua permintaan hapus lolos cek sesi hampir bersamaan, UPDATE kedua mengenai
    0 baris dan tidak boleh menerbitkan AkunDihapus lagi."""
    pengguna = layanan.pengguna_dari_token(warga.cookies[layanan.NAMA_COOKIE])
    diterima = []
    langganan(AkunDihapus, diterima.append)

    layanan.hapus_akun(pengguna)
    layanan.hapus_akun(pengguna)  # permintaan kedua yang sudah lolos cek sesi sebelum sesi dihapus

    assert diterima == [AkunDihapus(pengguna_id=pengguna.id)]
