"""CR #120 (replikasi JakLapor): Admin memvalidasi tindak lanjut petugas (di JAKI: Biro Pemerintahan).

GET /api/admin/tindak-lanjut menampilkan laporan yang menunggu validasi beserta foto sebelum/sesudah dan komentar
petugas; POST /api/admin/laporan/{nomor}/validasi menerima (→ Selesai) atau mengembalikan dengan alasan.
"""

from __future__ import annotations

from conftest import foto_bytes
from jalanku.modules import laporan as L


def _tindak_lanjut(bikin_laporan, catatan: str = "Ditambal aspal dingin") -> L.Laporan:
    lap = bikin_laporan(keputusan_ai="terverifikasi", tingkat=L.TINGKAT_RUSAK)
    L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=50)
    return L.ubah_status(
        lap.nomor,
        L.STATUS_TINDAK_LANJUT,
        L.PELAKU_PETUGAS,
        pengguna_id=50,
        catatan=catatan,
        foto_sesudah=foto_bytes(warna=(30, 30, 30)),
        hasil_ai_sesudah={"kelas": "kurang_baik", "perlu_ditinjau": True},
    )


def test_hanya_admin(buat_klien, bikin_laporan):
    lap = _tindak_lanjut(bikin_laporan)
    for peran in (None, "pelapor", "petugas"):
        klien = buat_klien(peran) if peran != "petugas" else buat_klien("petugas", instansi_id="SUDIN_JP")
        assert klien.get("/api/admin/tindak-lanjut").status_code in (401, 403)
        r = klien.post(f"/api/admin/laporan/{lap.nomor}/validasi", json={"keputusan": "terima"})
        assert r.status_code in (401, 403)
    assert L.ambil_laporan(lap.nomor).status == L.STATUS_TINDAK_LANJUT


def test_antrean_berisi_bukti_untuk_dibandingkan(buat_klien, bikin_laporan):
    lap = _tindak_lanjut(bikin_laporan)
    bikin_laporan(keputusan_ai="terverifikasi", tingkat=L.TINGKAT_RUSAK)  # belum ditindaklanjuti: tidak ikut
    item = buat_klien("admin").get("/api/admin/tindak-lanjut").json()
    assert [i["nomor"] for i in item] == [lap.nomor]
    satu = item[0]
    assert satu["catatan_petugas"] == "Ditambal aspal dingin"
    assert len(satu["foto_sebelum"]) == 1 and len(satu["foto_sesudah"]) == 1
    assert satu["perlu_ditinjau"] is True
    assert satu["instansi_nama"] and satu["tindak_lanjut_pada"]


def test_terima_menjadi_selesai(buat_klien, bikin_laporan):
    lap = _tindak_lanjut(bikin_laporan)
    r = buat_klien("admin").post(f"/api/admin/laporan/{lap.nomor}/validasi", json={"keputusan": "terima"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == L.STATUS_SELESAI
    akhir = L.timeline(lap.id)[-1]
    assert (akhir.ke_status, akhir.pelaku) == (L.STATUS_SELESAI, L.PELAKU_ADMIN)


def test_kembalikan_wajib_alasan_lalu_kembali_dikerjakan(buat_klien, bikin_laporan):
    lap = _tindak_lanjut(bikin_laporan)
    admin = buat_klien("admin")
    url = f"/api/admin/laporan/{lap.nomor}/validasi"
    assert admin.post(url, json={"keputusan": "kembalikan", "alasan": "abcd"}).status_code == 400
    assert L.ambil_laporan(lap.nomor).status == L.STATUS_TINDAK_LANJUT
    r = admin.post(url, json={"keputusan": "kembalikan", "alasan": "Foto bukan lokasi laporan"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == L.STATUS_SEDANG
    assert L.timeline(lap.id)[-1].catatan == "Foto bukan lokasi laporan"


def test_keputusan_tidak_dikenal_dan_status_salah(buat_klien, bikin_laporan):
    admin = buat_klien("admin")
    lap = _tindak_lanjut(bikin_laporan)
    assert admin.post(f"/api/admin/laporan/{lap.nomor}/validasi", json={"keputusan": "setuju"}).status_code == 400
    belum = bikin_laporan(keputusan_ai="terverifikasi", tingkat=L.TINGKAT_RUSAK)
    r = admin.post(f"/api/admin/laporan/{belum.nomor}/validasi", json={"keputusan": "terima"})
    assert r.status_code == 409
    assert admin.post("/api/admin/laporan/JK-99999/validasi", json={"keputusan": "terima"}).status_code == 404
