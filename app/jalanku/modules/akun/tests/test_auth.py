"""Penyimpanan kredensial dan batas waktu US-01, port dari test_auth MVP."""

from contextlib import closing

from argon2 import PasswordHasher

from jalanku.core import koneksi
from jalanku.core.waktu import atur_waktu
from jalanku.modules.akun import layanan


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
