"""Alur utama lintas modul lewat API: laporan warga sampai Selesai (pemilik M1, tests/integrasi).

Test modul menguji aturan masing-masing modul. Test ini menjaga sambungan antarmodulnya, dengan urutan
pelaporan → wilayah → ai → laporan → moderasi → penanganan → notifikasi → peta:

- foto yang tidak bisa diputuskan otomatis masuk antrean Admin dan belum publik (BR-07, BR-06);
- setiap perubahan status dari modul lain tercatat di timeline dengan rantai hash utuh (US-32);
- pelapor mendapat kabar setiap kali pihak lain mengubah status laporannya (US-25);
- laporan Selesai pindah dari peta aktif ke peta riwayat (US-15, US-16).

Foto uji berupa gambar polos SIMULASI, bukan foto jalan, jadi AI (aktif maupun belum) mengirimnya ke Admin.
"""

from __future__ import annotations

from datetime import timedelta

from conftest import ISIAN_LAPOR, TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)

SUDIN = "SUDIN_JP"  # Monas ada di Gambir, Jakarta Pusat


def _peta(klien, mode: str) -> set[str]:
    r = klien.get("/api/peta", params={"mode": mode})
    assert r.status_code == 200, r.text
    return {t["nomor"] for t in r.json()}


def _jumlah_kabar(klien) -> int:
    r = klien.get("/api/notifikasi")
    assert r.status_code == 200, r.text
    return len(r.json())


def _status_saya(klien, nomor: str) -> str:
    r = klien.get("/api/saya/laporan")
    assert r.status_code == 200, r.text
    return {x["nomor"]: x["status"] for x in r.json()}[nomor]


def _ubah_petugas(klien, nomor: str, ke: str, foto: bytes | None = None):
    berkas = {"foto": ("sesudah.jpg", foto, "image/jpeg")} if foto is not None else None
    return klien.post(f"/api/petugas/laporan/{nomor}/status", data={"ke": ke, "catatan": "SIMULASI"}, files=berkas)


def _seminggu_lagi() -> str:
    """Tanggal estimasi yang selalu sah (hari ini WIB + 7 hari), supaya test tidak kedaluwarsa."""
    from jalanku.core import ke_datetime, sekarang

    return (ke_datetime(sekarang()) + timedelta(hours=7, days=7)).date().isoformat()


def test_laporan_warga_sampai_selesai_melewati_semua_modul(buat_klien, klien):
    pelapor = buat_klien("pelapor", email="alur.pelapor@uji.test")
    admin = buat_klien("admin")
    petugas = buat_klien("petugas", instansi_id=SUDIN)
    lat, lon = TITIK["monas"]

    # 1. Pratinjau lokasi: titik di Jakarta langsung diarahkan ke Sudin kotanya (pelaporan → wilayah).
    r = pelapor.post("/api/lokasi", json={"lat": lat, "lon": lon})
    assert r.status_code == 200, r.text
    assert r.json()["di_dalam"] is True
    assert r.json()["instansi"]["id"] == SUDIN

    # 2. Kirim laporan (pelaporan → ai → laporan). Foto polos tidak bisa diputuskan AI, jadi ke Admin.
    r = pelapor.post(
        "/api/laporan",
        data={
            "lat": str(lat),
            "lon": str(lon),
            "sumber_lokasi": "gps",
            **ISIAN_LAPOR,
            "keterangan": "SIMULASI alur utama, lubang di lajur kiri",
        },
        files=[("foto", ("simulasi.jpg", foto_bytes(), "image/jpeg"))],
    )
    assert r.status_code == 201, r.text
    nomor = r.json()["nomor"]
    assert r.json()["status"] == L.STATUS_MENUNGGU

    # Belum publik (BR-06): pengunjung tidak melihatnya, pelapor tetap melihat laporannya sendiri.
    assert klien.get(f"/api/laporan/{nomor}").status_code == 404
    assert nomor not in _peta(klien, "aktif")
    assert _status_saya(pelapor, nomor) == L.STATUS_MENUNGGU
    kabar_awal = _jumlah_kabar(pelapor)

    # 3. Admin memverifikasi dari antrean (moderasi → laporan), lalu laporan menjadi publik.
    antrean = admin.get("/api/admin/antrean")
    assert antrean.status_code == 200, antrean.text
    assert nomor in {x["nomor"] for x in antrean.json()}
    r = admin.post(f"/api/admin/laporan/{nomor}/verifikasi", json={"tingkat": L.TINGKAT_RUSAK})
    assert r.status_code == 200, r.text

    detail = klien.get(f"/api/laporan/{nomor}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["status"] == L.STATUS_BELUM
    assert detail.json()["instansi_id"] == SUDIN
    assert nomor in _peta(klien, "aktif")
    assert _jumlah_kabar(pelapor) == kabar_awal + 1

    # 4. Petugas Sudin yang tepat menangani (penanganan → laporan). Tindak lanjut wajib foto sesudah (BR-08, CR #120).
    daftar = petugas.get("/api/petugas/laporan")
    assert daftar.status_code == 200, daftar.text
    assert nomor in {x["nomor"] for x in daftar.json()}
    assert _ubah_petugas(petugas, nomor, L.STATUS_SEDANG).status_code == 200
    r = petugas.post(
        f"/api/petugas/laporan/{nomor}/estimasi", data={"tanggal": _seminggu_lagi(), "catatan": "SIMULASI"}
    )
    assert r.status_code == 200, r.text
    assert _ubah_petugas(petugas, nomor, L.STATUS_SELESAI, foto=foto_bytes()).status_code == 400  # bukan tujuan petugas
    assert _ubah_petugas(petugas, nomor, L.STATUS_TINDAK_LANJUT).status_code in (400, 422)  # tanpa foto
    r = _ubah_petugas(petugas, nomor, L.STATUS_TINDAK_LANJUT, foto=foto_bytes(warna=(40, 40, 40)))
    assert r.status_code == 200, r.text
    assert nomor in _peta(klien, "aktif"), "tindak lanjut belum divalidasi: masih aktif"

    # 5. Admin memvalidasi tindak lanjut (moderasi → laporan), seperti Biro Pemerintahan di JakLapor.
    antre = admin.get("/api/admin/tindak-lanjut")
    assert antre.status_code == 200, antre.text
    item = next(x for x in antre.json() if x["nomor"] == nomor)
    assert item["foto_sesudah"] and item["foto_sebelum"] and item["catatan_petugas"] == "SIMULASI"
    r = admin.post(f"/api/admin/laporan/{nomor}/validasi", json={"keputusan": "terima"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == L.STATUS_SELESAI

    # Hasil akhir konsisten dari sisi pengunjung, peta, dan pelapor.
    akhir = klien.get(f"/api/laporan/{nomor}").json()
    assert akhir["status"] == L.STATUS_SELESAI
    assert {f["jenis"] for f in akhir["foto"]} == {"bukti", "sesudah"}
    perubahan = [(e["ke_status"], e["pelaku"]) for e in akhir["timeline"]]
    assert perubahan[-5:] == [
        (L.STATUS_BELUM, L.PELAKU_ADMIN),
        (L.STATUS_SEDANG, L.PELAKU_PETUGAS),
        (L.STATUS_SEDANG, L.PELAKU_PETUGAS),  # estimasi (status tidak berubah)
        (L.STATUS_TINDAK_LANJUT, L.PELAKU_PETUGAS),
        (L.STATUS_SELESAI, L.PELAKU_ADMIN),
    ]
    assert nomor not in _peta(klien, "aktif")
    assert nomor in _peta(klien, "riwayat")
    assert _jumlah_kabar(pelapor) == kabar_awal + 4  # diverifikasi, dikerjakan, tindak lanjut, selesai
    assert _status_saya(pelapor, nomor) == L.STATUS_SELESAI

    # 6. Semua perubahan dari modul lain berada dalam satu rantai hash yang utuh (US-32).
    jejak = klien.get(f"/api/laporan/{nomor}/jejak").json()
    assert jejak["utuh"] is True
    assert [e["ke_status"] for e in jejak["entri"]] == [e["ke_status"] for e in akhir["timeline"]]
