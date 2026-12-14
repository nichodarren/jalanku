"""Alur HTTP US-01 diadaptasi dari MVP Yosua, menggunakan SMTP tiruan."""

from contextlib import closing

import pytest

from jalanku.core import koneksi

DATA = {"nama": "A", "email": " A@uji.test ", "password": "sandi-uji-123", "setuju_privasi": True}
LOGIN = {"email": "a@uji.test", "password": DATA["password"]}
AKUN = "/api/akun/"


@pytest.fixture
def surat(monkeypatch):
    token = []
    monkeypatch.setattr("jalanku.modules.akun._email.kirim_verifikasi", lambda email, nilai: token.append(nilai))
    return token


def test_daftar_verifikasi_masuk_keluar(klien, surat):
    assert klien.get(AKUN + "saya").json() is None
    respons = klien.post(AKUN + "daftar", json=DATA)
    assert respons.status_code == 201
    assert set(respons.json()) == {"detail"}
    assert klien.post(AKUN + "daftar", json=DATA | {"email": LOGIN["email"]}).status_code == 409
    assert klien.post(AKUN + "masuk", json=LOGIN).json()["terverifikasi"] is False
    assert klien.post("/api/laporan", data={}).status_code == 403
    assert klien.post(AKUN + "kirim-ulang", json={"email": LOGIN["email"]}).status_code == 200
    assert len(surat) == 2
    verif = klien.post(AKUN + "verifikasi", json={"token": surat[-1]})
    assert verif.status_code == 200
    assert verif.json()["terverifikasi"] is True
    assert verif.json()["email"] == LOGIN["email"]
    assert klien.post(AKUN + "verifikasi", json={"token": surat[-1]}).status_code == 400
    assert klien.post(AKUN + "verifikasi", json={"token": surat[0]}).status_code == 400
    assert klien.post(AKUN + "keluar").status_code == 200
    assert klien.post(AKUN + "masuk", json=LOGIN | {"password": "salah"}).status_code == 400
    masuk = klien.post(AKUN + "masuk", json=LOGIN)
    assert masuk.status_code == 200
    assert "httponly" in masuk.headers["set-cookie"].lower()
    assert "samesite=lax" in masuk.headers["set-cookie"].lower()
    assert "password" not in masuk.text
    assert klien.get(AKUN + "saya").json() == masuk.json()
    klien.post(AKUN + "keluar")
    assert klien.get(AKUN + "saya").json() is None


@pytest.mark.parametrize(
    ("perubahan", "kode"),
    [
        ({"setuju_privasi": False}, 400),
        ({"email": "salah"}, 400),
        ({"nama": "   "}, 400),
        ({"nama": "a" * 41}, 422),
        ({"password": "pendek"}, 422),
    ],
)
def test_validasi_daftar(klien, perubahan, kode):
    assert klien.post(AKUN + "daftar", json=DATA | perubahan).status_code == kode


def test_daftar_tanpa_setuju_privasi_tidak_menyimpan_apa_pun(klien, surat):
    """setuju_privasi=false ditolak 400 sebelum akun, token, atau email verifikasi dibuat."""
    respons = klien.post(AKUN + "daftar", json=DATA | {"setuju_privasi": False})
    assert respons.status_code == 400
    assert "kebijakan privasi" in respons.json()["detail"]
    with closing(koneksi()) as kon:
        assert kon.execute("SELECT COUNT(*) FROM akun_pengguna").fetchone()[0] == 0
        assert kon.execute("SELECT COUNT(*) FROM akun_token").fetchone()[0] == 0
    assert surat == []


def test_batas_per_ip_dan_pemulihan(klien, surat):
    from jalanku.core.waktu import atur_waktu

    atur_waktu("2026-11-20T00:00:00+00:00")
    klien.post(AKUN + "daftar", json=DATA)
    assert klien.post(AKUN + "masuk", json=LOGIN).status_code == 200
    for i in range(10):
        salah = LOGIN | {"email": f"lain{i}@uji.test"}
        assert klien.post(AKUN + "masuk", json=salah).status_code == 400
    assert klien.post(AKUN + "masuk", json=LOGIN).status_code == 429
    atur_waktu("2026-11-20T00:15:00+00:00")
    assert klien.post(AKUN + "masuk", json=LOGIN).status_code == 200
