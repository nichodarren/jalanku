"""Penyimpanan kredensial dan batas waktu US-01, port dari test_auth MVP."""

from contextlib import closing

import pytest
from argon2 import PasswordHasher

from jalanku.core import koneksi
from jalanku.core.waktu import atur_waktu
from jalanku.modules.akun import _auth, layanan


def test_hash_dan_kedaluwarsa(klien, monkeypatch):
    token = []
    monkeypatch.setattr("jalanku.modules.akun._email.kirim_verifikasi", lambda email, nilai: token.append(nilai))
    atur_waktu("2026-11-20T00:00:00+00:00")
    data = {"nama": "SIMULASI", "email": "uji@uji.test", "password": "contoh-123", "setuju_privasi": True}
    assert klien.post("/api/akun/daftar", json=data).status_code == 201
    with closing(koneksi()) as kon:
        sandi = kon.execute("SELECT password_hash FROM akun_pengguna").fetchone()[0]
        assert sandi.startswith("$argon2id$")
        assert PasswordHasher().verify(sandi, data["password"])
        assert kon.execute("SELECT token_hash FROM akun_token").fetchone()[0] != token[0]
    sesi = layanan.buat_sesi(1)
    assert layanan.pengguna_dari_token(sesi).id == 1
    atur_waktu("2026-11-21T00:00:00+00:00")
    assert klien.post("/api/akun/verifikasi", json={"token": token[0]}).status_code == 400
    atur_waktu("2026-12-20T00:00:00+00:00")
    assert layanan.pengguna_dari_token(sesi) is None


class _PenghitungVerifikasi:
    """Pembungkus PasswordHasher asli yang menghitung panggilan verify."""

    def __init__(self, asli: PasswordHasher):
        self.asli = asli
        self.panggilan = 0

    def hash(self, sandi: str) -> str:
        return self.asli.hash(sandi)

    def verify(self, hash_sandi: str, sandi: str) -> bool:
        self.panggilan += 1
        return self.asli.verify(hash_sandi, sandi)


@pytest.mark.parametrize(
    "email",
    ["terdaftar@uji.test", "tidak-ada@uji.test", "tanpa-sandi@uji.test"],
    ids=["email terdaftar, password salah", "email tidak dikenal", "akun tanpa password"],
)
def test_masuk_gagal_selalu_menjalankan_argon2_sekali(klien, buat_klien, monkeypatch, email):
    """Celah waktu (review #79): semua masuk gagal menjalankan argon2 tepat sekali, termasuk email tak dikenal."""
    data = {"nama": "SIMULASI", "email": "terdaftar@uji.test", "password": "contoh-123", "setuju_privasi": True}
    assert klien.post("/api/akun/daftar", json=data).status_code == 201
    buat_klien("pelapor", email="tanpa-sandi@uji.test")  # akun masuk cepat: password_hash NULL
    penghitung = _PenghitungVerifikasi(_auth._hasher)
    monkeypatch.setattr(_auth, "_hasher", penghitung)

    respons = klien.post("/api/akun/masuk", json={"email": email, "password": "bukan-sandinya"})

    assert respons.status_code == 400
    assert respons.json()["detail"] == "Email atau password salah."
    assert penghitung.panggilan == 1


def test_password_hash_dummy_tidak_pernah_membuka_sesi(klien, monkeypatch):
    """Walau tebakan cocok dengan hash dummy, email tak dikenal tetap gagal masuk."""
    monkeypatch.setattr(_auth, "_HASH_DUMMY", _auth._hasher.hash("tebakan-cocok"))
    respons = klien.post("/api/akun/masuk", json={"email": "tidak-ada@uji.test", "password": "tebakan-cocok"})
    assert respons.status_code == 400
