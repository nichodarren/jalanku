"""Umpan "Laporan Warga" (CR #120 R8, replikasi JakLapor: Di Sekitarmu / Terbaru).

Isi umpan = laporan yang terbuka untuk umum dan masih relevan: belum/sedang dikerjakan, tindak lanjut, selesai;
jenis Publik saja. Tidak termasuk: menunggu verifikasi, ditolak, digabung, Privat (BR-06 + CR #120 R5).
Teknik: decision table status × jenis, boundary radius Di Sekitarmu, paginasi.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.peta import layanan as P


def _buat(status: str = L.STATUS_BELUM, titik: str = "monas", visibilitas: str = "publik", keterangan: str = ""):
    lat, lon = TITIK[titik]
    keputusan = {L.STATUS_MENUNGGU: "perlu_admin", L.STATUS_DITOLAK: "ditolak"}.get(status, "terverifikasi")
    lap = L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=7,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(64, 48)],
            keputusan_ai=keputusan,
            tingkat=L.TINGKAT_RUSAK if keputusan == "terverifikasi" else None,
            visibilitas=visibilitas,
            keterangan=keterangan,
            alamat="Jalan Uji (SIMULASI)",
        )
    )
    if status in (L.STATUS_SEDANG, L.STATUS_TINDAK_LANJUT, L.STATUS_SELESAI):
        L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS)
    if status in (L.STATUS_TINDAK_LANJUT, L.STATUS_SELESAI):
        L.ubah_status(lap.nomor, L.STATUS_TINDAK_LANJUT, L.PELAKU_PETUGAS, foto_sesudah=foto_bytes(64, 48))
    if status == L.STATUS_SELESAI:
        L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_ADMIN)
    if status == L.STATUS_DIGABUNG:
        induk = _buat(titik="blok_m")
        L.ubah_status(lap.nomor, L.STATUS_DIGABUNG, L.PELAKU_ADMIN, induk_nomor=induk.nomor)
    return L.ambil_laporan(lap.nomor)


def _nomor(j) -> list[str]:
    return [i["nomor"] for i in j["item"]]


def test_terbaru_hanya_laporan_publik_yang_relevan_terbaru_dulu(klien):
    belum = _buat()
    sedang = _buat(L.STATUS_SEDANG, "blok_m")
    tl = _buat(L.STATUS_TINDAK_LANJUT, "jatinegara")
    selesai = _buat(L.STATUS_SELESAI, "grogol")
    _buat(L.STATUS_MENUNGGU)
    _buat(L.STATUS_DITOLAK)
    _buat(visibilitas="privat", titik="kelapa_gading")
    j = klien.get("/api/laporan-warga").json()
    assert _nomor(j) == [selesai.nomor, tl.nomor, sedang.nomor, belum.nomor]
    assert j["berikutnya"] is None


def test_laporan_digabung_tidak_masuk_umpan(klien):
    anak = _buat(L.STATUS_DIGABUNG)
    assert anak.nomor not in _nomor(klien.get("/api/laporan-warga").json())


def test_isi_kartu(klien):
    lap = _buat(keterangan="Lubang " + "x" * 300)
    L.tambah_dukungan(lap.id, 99)
    (kartu,) = klien.get("/api/laporan-warga").json()["item"]
    assert kartu["nomor"] == lap.nomor
    assert kartu["status"] == "belum_dikerjakan" and kartu["tingkat"] == "rusak"
    assert kartu["alamat"] == "Jalan Uji (SIMULASI)" and kartu["kecamatan"] == "Gambir"
    assert kartu["foto_url"].startswith("/api/foto/")
    assert kartu["jumlah_dukungan"] == 1
    assert len(kartu["keterangan"]) <= P.MAKS_POTONGAN + 1 and kartu["keterangan"].endswith("…")
    assert kartu["jarak_m"] is None and kartu["ditandai"] is False
    assert "pelapor_id" not in kartu and "email" not in str(kartu)  # NFR-PRI-01


def test_paginasi(klien, monkeypatch):
    monkeypatch.setattr(P, "BATAS_HALAMAN", 2)
    nomor = [_buat(titik=t).nomor for t in ("monas", "blok_m", "jatinegara")]
    hal1 = klien.get("/api/laporan-warga").json()
    assert _nomor(hal1) == [nomor[2], nomor[1]] and hal1["berikutnya"] == 2
    hal2 = klien.get("/api/laporan-warga?mulai=2").json()
    assert _nomor(hal2) == [nomor[0]] and hal2["berikutnya"] is None


def test_di_sekitarmu_urut_jarak_dan_dalam_radius(klien):
    monas = _buat()
    blok_m = _buat(titik="blok_m")  # ±8 km dari Monas
    jatinegara = _buat(titik="jatinegara")
    lat, lon = TITIK["monas"]
    j = klien.get(f"/api/laporan-warga?urut=sekitar&lat={lat + 0.001}&lon={lon}").json()
    assert _nomor(j)[0] == monas.nomor
    assert j["item"][0]["jarak_m"] == pytest.approx(111, abs=5)
    assert all(i["jarak_m"] <= P.RADIUS_SEKITAR_M for i in j["item"])
    assert blok_m.nomor not in _nomor(j)  # di luar radius
    assert jatinegara.nomor not in _nomor(j)  # ±6,5 km: di luar radius 5 km


def test_di_sekitarmu_wajib_koordinat(klien):
    r = klien.get("/api/laporan-warga?urut=sekitar")
    assert r.status_code == 400
    assert "lokasi" in r.json()["detail"].lower()


def test_urutan_tidak_dikenal_ditolak(klien):
    assert klien.get("/api/laporan-warga?urut=acak").status_code == 422


def test_penanda_ditandai_untuk_pengguna_masuk(buat_klien):
    lap = _buat()
    warga = buat_klien("pelapor", email="penanda@uji.test")
    warga.put(f"/api/laporan/{lap.nomor}/tanda")
    assert warga.get("/api/laporan-warga").json()["item"][0]["ditandai"] is True
    assert buat_klien().get("/api/laporan-warga").json()["item"][0]["ditandai"] is False
