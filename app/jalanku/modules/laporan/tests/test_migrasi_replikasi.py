"""Migrasi laporan/002 (CR #120, replikasi JakLapor): bangun ulang tabel ``laporan`` tanpa kehilangan data.

Data lama (laporan, foto, riwayat berantai hash, dukungan) harus utuh; kolom baru terisi bawaan; CHECK baru berlaku.
"""

from __future__ import annotations

import sqlite3

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import db
from jalanku.core.config import muat_ulang_pengaturan
from jalanku.modules import laporan as L
from jalanku.modules.laporan import layanan
from jalanku.modules.laporan.layanan import periksa_jejak

MIGRASI = "laporan/002_replikasi_jaki.sql"


def _hitung(kon, tabel: str) -> int:
    return kon.execute(f"SELECT COUNT(*) FROM {tabel}").fetchone()[0]  # noqa: S608


@pytest.fixture
def db_lama(tmp_path, monkeypatch):
    """Basis data versi sebelum CR #120 berisi satu laporan lengkap; lalu kembalikan daftar migrasi penuh."""
    monkeypatch.setenv("JALANKU_DATA", str(tmp_path / "var_lama"))
    muat_ulang_pengaturan()
    asli = db.daftar_migrasi
    kolom_penuh = list(layanan._KOLOM)
    monkeypatch.setattr(db, "daftar_migrasi", lambda: [m for m in asli() if m[0] != MIGRASI])
    db.jalankan_migrasi()
    # Kode sekarang membaca kolom baru; data "versi lama" dibuat dengan daftar kolom lama.
    kolom_baru = {"tindak_lanjut_pada", "estimasi_selesai", "alamat", "detail_alamat", "visibilitas", "pernyataan_pada"}
    monkeypatch.setattr(layanan, "_KOLOM", [k for k in layanan._KOLOM if k not in kolom_baru])
    lat, lon = TITIK["monas"]
    lap = L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=1,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(), foto_bytes(warna=(10, 10, 10))],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
            keterangan="Lubang di lajur kiri",
        )
    )
    L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=50, catatan="Mulai tambal")
    L.tambah_dukungan(lap.id, 2)
    L.tambah_dukungan(lap.id, 3)
    monkeypatch.setattr(db, "daftar_migrasi", asli)
    monkeypatch.setattr(layanan, "_KOLOM", kolom_penuh)
    return lap


def test_data_lama_utuh_setelah_migrasi(db_lama):
    kon = db.koneksi()
    try:
        sebelum = {t: _hitung(kon, t) for t in ("laporan", "laporan_foto", "laporan_timeline", "laporan_dukungan")}
    finally:
        kon.close()
    assert db.jalankan_migrasi() == [MIGRASI]
    kon = db.koneksi()
    try:
        sesudah = {t: _hitung(kon, t) for t in sebelum}
        baris = dict(kon.execute("SELECT * FROM laporan WHERE id = ?", (db_lama.id,)).fetchone())
    finally:
        kon.close()
    assert sesudah == sebelum, "foto/riwayat/dukungan hilang: tabel induk dibangun ulang dengan foreign key aktif?"
    lap = L.ambil_laporan(db_lama.nomor)
    assert (lap.status, lap.tingkat, lap.keterangan, lap.instansi_id) == (
        L.STATUS_SEDANG,
        L.TINGKAT_RUSAK,
        "Lubang di lajur kiri",
        "SUDIN_JP",
    )
    assert periksa_jejak(lap)[0] is True, "rantai hash riwayat harus tetap utuh"
    assert (baris["visibilitas"], baris["detail_alamat"], baris["alamat"], baris["estimasi_selesai"]) == (
        "publik",
        "",
        None,
        None,
    )


def test_check_baru_berlaku(db_lama):
    db.jalankan_migrasi()
    with db.transaksi() as kon:
        kon.execute(
            "UPDATE laporan SET status = 'tindak_lanjut', keterangan = ? WHERE id = ?", ("x" * 2000, db_lama.id)
        )
        for perintah, nilai in (
            ("UPDATE laporan SET status = ? WHERE id = ?", "bukan_status"),
            ("UPDATE laporan SET visibilitas = ? WHERE id = ?", "rahasia"),
            ("UPDATE laporan SET detail_alamat = ? WHERE id = ?", "x" * 101),
            ("UPDATE laporan SET keterangan = ? WHERE id = ?", "x" * 2001),
        ):
            with pytest.raises(sqlite3.IntegrityError):
                kon.execute(perintah, (nilai, db_lama.id))
