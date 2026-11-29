"""US-03 Membuat laporan dengan foto (pemilik M3). Skenario penerimaan lewat API.

Kalimat skenario dari backlog (panduan tim); story ini belum punya issue di board.
"""

from __future__ import annotations

from conftest import TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)


def _kirim(klien, jumlah_foto: int):
    lat, lon = TITIK["monas"]
    berkas = [("foto", (f"simulasi-{i}.jpg", foto_bytes(), "image/jpeg")) for i in range(jumlah_foto)]
    data = {"lat": str(lat), "lon": str(lon), "sumber_lokasi": "manual", "keterangan": "SIMULASI"}
    return klien.post("/api/laporan", data=data, files=berkas or None)


def test_us03_tanpa_foto(buat_klien):
    """Given saya sudah login sebagai pelapor terverifikasi / When saya mengirim laporan tanpa foto
    / Then laporan tidak terkirim dengan pesan "Tambahkan minimal 1 foto jalan".

    Di API, field ``foto`` wajib menurut kontrak sehingga permintaan ditolak 422 sebelum masuk logika;
    pesan bahasa awam ditampilkan form ``#/lapor`` sebelum mengirim.
    """
    r = _kirim(buat_klien("pelapor", email="tanpa-foto@uji.test"), 0)

    assert r.status_code == 422
    assert L.cari_laporan() == []


def test_us03_lebih_dari_3_foto(buat_klien):
    """When saya melampirkan 4 foto / Then laporan tidak terkirim dengan pesan "Maksimal 3 foto"."""
    r = _kirim(buat_klien("pelapor", email="empat-foto@uji.test"), 4)

    assert r.status_code == 400
    assert "Maksimal 3 foto" in r.json()["detail"]
    assert L.cari_laporan() == []


def test_us03_konfirmasi_setelah_terkirim(buat_klien):
    """When laporan saya berhasil terkirim / Then saya melihat nomor laporan, hasil verifikasi,
    instansi tujuan, dan tautan halaman status."""
    r = _kirim(buat_klien("pelapor", email="konfirmasi@uji.test"), 1)

    assert r.status_code == 201, r.text
    j = r.json()
    assert j["nomor"].startswith("JK-")
    assert j["status"] == "menunggu_verifikasi"
    assert j["pesan"]
    assert j["instansi_id"] == "SUDIN_JP"
    assert j["instansi_nama"]
    assert j["url_status"] == f"/#/laporan/{j['nomor']}"
