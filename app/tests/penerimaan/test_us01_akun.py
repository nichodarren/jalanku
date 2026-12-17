"""US-01 Daftar & masuk (pemilik M2). Skenario penerimaan lewat API, sesuai backlog dan issue story US-01.

Di mode test, email verifikasi tidak dikirim (tanpa SMTP), jadi pendaftaran tidak perlu pengirim tiruan.
"""

from __future__ import annotations

from conftest import ISIAN_LAPOR, TITIK, foto_bytes

DAFTAR = {"nama": "Warga Uji", "email": "warga.us01@uji.test", "password": "sandi-uji-123", "setuju_privasi": True}


def _kirim_laporan(klien):
    lat, lon = TITIK["monas"]
    return klien.post(
        "/api/laporan",
        files=[("foto", ("jalan.jpg", foto_bytes(), "image/jpeg"))],
        data={"lat": str(lat), "lon": str(lon), "sumber_lokasi": "gps", **ISIAN_LAPOR},
    )


def test_us01_pengunjung_melihat_tanpa_login(klien):
    """Given saya belum login / When saya membuka peta publik / Then peta tampil tanpa diminta login."""
    assert klien.get("/api/akun/saya").json() is None
    assert klien.get("/api/peta").status_code == 200


def test_us01_login_diminta_saat_akan_melapor(klien):
    """Given saya belum login / When saya menekan "Laporkan"
    / Then saya diarahkan ke halaman masuk lalu kembali ke form laporan setelah berhasil."""
    # Sisi API: kirim laporan tanpa sesi ditolak 401, yang membuat frontend membuka #/masuk.
    # Peralihan #/lapor -> #/masuk -> #/lapor di browser (web/modules/akun/index.js) belum dicakup test ini.
    respons = _kirim_laporan(klien)
    assert respons.status_code == 401
    assert respons.json()["detail"] == "Masuk dulu untuk memakai fitur ini."


def test_us01_persetujuan_privasi_wajib(klien):
    """When saya mendaftar tanpa mencentang kebijakan privasi
    / Then pendaftaran ditolak dengan pesan tentang kebijakan privasi."""
    respons = klien.post("/api/akun/daftar", json=DAFTAR | {"setuju_privasi": False})
    assert respons.status_code == 400
    assert "kebijakan privasi" in respons.json()["detail"]
    masuk = klien.post("/api/akun/masuk", json={"email": DAFTAR["email"], "password": DAFTAR["password"]})
    assert masuk.status_code == 400


def test_us01_akun_belum_terverifikasi_tidak_bisa_melapor(klien):
    """Given saya mendaftar tetapi belum membuka tautan verifikasi / When saya mengirim laporan
    / Then permintaan ditolak dengan pesan "Verifikasi email dulu"."""
    assert klien.post("/api/akun/daftar", json=DAFTAR).status_code == 201
    masuk = klien.post("/api/akun/masuk", json={"email": DAFTAR["email"], "password": DAFTAR["password"]})
    assert masuk.status_code == 200
    assert masuk.json()["terverifikasi"] is False
    respons = _kirim_laporan(klien)
    assert respons.status_code == 403
    assert respons.json()["detail"].startswith("Verifikasi email dulu")
