"""US-02 Menghapus akun (pemilik M2). Skenario penerimaan lintas modul: akun, laporan, notifikasi.

Confirmation di backlog: identitas terhapus; laporan tetap ada tanpa tautan ke akun; sesi berakhir.
"""

from __future__ import annotations

from contextlib import closing

from conftest import TITIK, foto_bytes
from jalanku.core import koneksi
from jalanku.modules import laporan as L

EMAIL = "hapus.us02@uji.test"


def _laporan_milik(klien) -> L.Laporan:
    pid = klien.get("/api/akun/saya").json()["id"]
    lat, lon = TITIK["monas"]
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=pid,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
        )
    )


def test_us02_identitas_terhapus(buat_klien):
    """Given saya pelapor yang sudah masuk / When saya menghapus akun
    / Then nama dan email saya tidak tersimpan lagi dan email itu bisa dipakai mendaftar ulang."""
    warga = buat_klien("pelapor", email=EMAIL)
    pid = warga.get("/api/akun/saya").json()["id"]

    assert warga.delete("/api/akun/saya").status_code == 200

    with closing(koneksi()) as kon:
        baris = kon.execute("SELECT nama, email FROM akun_pengguna WHERE id = ?", (pid,)).fetchone()
    assert EMAIL not in tuple(baris)
    daftar = {"nama": "Warga Baru", "email": EMAIL, "password": "sandi-uji-123", "setuju_privasi": True}
    assert buat_klien().post("/api/akun/daftar", json=daftar).status_code == 201


def test_us02_laporan_tetap_ada_tanpa_tautan_ke_akun(buat_klien, klien):
    """Given saya punya laporan yang tampil publik / When saya menghapus akun
    / Then laporan tetap bisa dibuka publik dan tidak lagi terhubung ke akun mana pun."""
    warga = buat_klien("pelapor", email=EMAIL)
    lap = _laporan_milik(warga)
    assert L.ambil_laporan(lap.nomor).pelapor_id is not None

    assert warga.delete("/api/akun/saya").status_code == 200

    assert L.ambil_laporan(lap.nomor).pelapor_id is None
    detail = klien.get(f"/api/laporan/{lap.nomor}")
    assert detail.status_code == 200
    assert EMAIL not in detail.text


def test_us02_kabar_dan_dukungan_ikut_terhapus(buat_klien):
    """Given saya pelapor dengan kabar status dan dukungan di laporan lain / When saya menghapus akun
    / Then kabar saya terhapus dan dukungan saya tidak lagi tercatat."""
    warga = buat_klien("pelapor", email=EMAIL)
    pid = warga.get("/api/akun/saya").json()["id"]
    milik = _laporan_milik(warga)
    lain = _laporan_milik(buat_klien("pelapor", email="lain.us02@uji.test"))
    L.tambah_dukungan(lain.id, pid)
    L.ubah_status(milik.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=900)
    assert len(warga.get("/api/notifikasi").json()) == 1

    assert warga.delete("/api/akun/saya").status_code == 200

    assert pid not in L.pendukung(lain.id)
    with closing(koneksi()) as kon:
        assert kon.execute("SELECT COUNT(*) FROM notifikasi_kabar WHERE pengguna_id = ?", (pid,)).fetchone()[0] == 0


def test_us02_sesi_berakhir(buat_klien):
    """Given saya masuk di perangkat ini / When saya menghapus akun
    / Then sesi saya berakhir dan permintaan berikutnya diminta masuk lagi."""
    warga = buat_klien("pelapor", email=EMAIL)

    assert warga.delete("/api/akun/saya").status_code == 200

    assert warga.get("/api/akun/saya").json() is None
    assert warga.get("/api/notifikasi").status_code == 401
