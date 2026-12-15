"""Sesi, pengguna, dan pemeriksaan peran modul akun."""

from __future__ import annotations

import hashlib
import secrets
import sqlite3
from datetime import timedelta

from fastapi import Depends, Request

from jalanku.core import (
    PerluMasuk,
    TidakBerhak,
    TidakDitemukan,
    TidakValid,
    ke_datetime,
    koneksi,
    sekarang,
    terbitkan,
    transaksi,
)

from .tipe import PERAN_PELAPOR, PERAN_PETUGAS, SEMUA_PERAN, AkunDihapus, Pengguna

NAMA_COOKIE = "jalanku_sesi"
UMUR_SESI = timedelta(days=30)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _ke_pengguna(baris) -> Pengguna:
    return Pengguna(
        id=baris["id"],
        email=baris["email"],
        nama=baris["nama"],
        peran=baris["peran"],
        instansi_id=baris["instansi_id"],
        terverifikasi=bool(baris["terverifikasi"]),
    )


def ambil_pengguna(pengguna_id: int) -> Pengguna | None:
    kon = koneksi()
    try:
        baris = kon.execute(
            "SELECT * FROM akun_pengguna WHERE id = ? AND dihapus_pada IS NULL", (pengguna_id,)
        ).fetchone()
        return _ke_pengguna(baris) if baris else None
    finally:
        kon.close()


def ubah_peran(email: str, peran: str, instansi_id: str | None = None) -> Pengguna:
    """Ubah peran akun yang sudah ada. Keberadaan instansi diperiksa oleh CLI."""
    if peran not in SEMUA_PERAN:
        raise TidakValid("Peran tidak dikenal.")
    if peran == PERAN_PETUGAS and not instansi_id:
        raise TidakValid("Petugas wajib punya instansi_id.")
    if peran != PERAN_PETUGAS and instansi_id is not None:
        raise TidakValid("Instansi hanya boleh diisi untuk petugas.")

    with transaksi() as kon:
        baris = kon.execute(
            "SELECT * FROM akun_pengguna WHERE email = ? AND dihapus_pada IS NULL", (email.strip().lower(),)
        ).fetchone()
        if baris is None:
            raise TidakDitemukan("Akun tidak ditemukan.")
        kon.execute(
            "UPDATE akun_pengguna SET peran = ?, instansi_id = ? WHERE id = ?",
            (peran, instansi_id, baris["id"]),
        )
        hasil = kon.execute("SELECT * FROM akun_pengguna WHERE id = ?", (baris["id"],)).fetchone()
    return _ke_pengguna(hasil)


def hapus_akun(pengguna: Pengguna) -> None:
    """FR-AKN-04: ganti identitas dengan tombstone, akhiri semua sesi, lalu terbitkan ``AkunDihapus``.

    Baris tidak di-DELETE supaya id tidak dipakai ulang SQLite untuk pendaftar baru: id lama masih
    dirujuk modul lain (mis. laporan_timeline yang dilindungi rantai hash) dan harus tetap menunjuk
    ke baris tanpa identitas. Akun staf tidak bisa dihapus sendiri (403); jalur untuk menghapus akun staf belum ada.

    Bila dua permintaan hapus lolos cek sesi hampir bersamaan, hanya yang benar-benar mengubah baris yang
    menerbitkan ``AkunDihapus``; yang kedua tidak mengubah apa pun dan tidak menerbitkan apa-apa.
    """
    if pengguna.peran != PERAN_PELAPOR:
        raise TidakBerhak("Akun petugas atau Admin tidak bisa dihapus sendiri. Hubungi Admin.")
    with transaksi() as kon:
        dihapus = kon.execute(
            """UPDATE akun_pengguna
               SET nama = 'Akun dihapus', email = 'dihapus-' || id || '@dihapus.invalid', password_hash = NULL,
                   peran = ?, instansi_id = NULL, terverifikasi = 0, setuju_privasi_pada = NULL, dihapus_pada = ?
               WHERE id = ? AND dihapus_pada IS NULL""",
            (PERAN_PELAPOR, sekarang(), pengguna.id),
        ).rowcount
        kon.execute("DELETE FROM akun_sesi WHERE pengguna_id = ?", (pengguna.id,))
        kon.execute("DELETE FROM akun_token WHERE pengguna_id = ?", (pengguna.id,))
    # Setelah commit: pelanggan (laporan, notifikasi) membuka transaksinya sendiri.
    if dihapus == 1:
        terbitkan(AkunDihapus(pengguna_id=pengguna.id))


# --- Sesi -------------------------------------------------------------------------------------


def buat_sesi(pengguna_id: int) -> str:
    """Buat sesi baru dan kembalikan token mentah (hanya disimpan di cookie)."""
    with transaksi() as kon:
        return _simpan_sesi(kon, pengguna_id)


def _simpan_sesi(kon: sqlite3.Connection, pengguna_id: int) -> str:
    token = secrets.token_urlsafe(32)
    kini = sekarang()
    kedaluwarsa = (ke_datetime(kini) + UMUR_SESI).isoformat(timespec="seconds")
    kon.execute(
        "INSERT INTO akun_sesi (token_hash, pengguna_id, dibuat_pada, kedaluwarsa_pada) VALUES (?, ?, ?, ?)",
        (_hash(token), pengguna_id, kini, kedaluwarsa),
    )
    return token


def akhiri_sesi(token: str | None) -> None:
    if not token:
        return
    with transaksi() as kon:
        kon.execute("DELETE FROM akun_sesi WHERE token_hash = ?", (_hash(token),))


def pengguna_dari_token(token: str | None) -> Pengguna | None:
    if not token:
        return None
    kon = koneksi()
    try:
        baris = kon.execute(
            """SELECT p.* FROM akun_sesi s JOIN akun_pengguna p ON p.id = s.pengguna_id
               WHERE s.token_hash = ? AND s.kedaluwarsa_pada > ? AND p.dihapus_pada IS NULL""",
            (_hash(token), sekarang()),
        ).fetchone()
        return _ke_pengguna(baris) if baris else None
    finally:
        kon.close()


# --- Dependency FastAPI (antarmuka publik) ----------------------------------------------------


def pengguna_opsional(request: Request) -> Pengguna | None:
    return pengguna_dari_token(request.cookies.get(NAMA_COOKIE))


def wajib_masuk(pengguna: Pengguna | None = Depends(pengguna_opsional)) -> Pengguna:
    if pengguna is None:
        raise PerluMasuk("Masuk dulu untuk memakai fitur ini.")
    return pengguna


def wajib_terverifikasi(pengguna: Pengguna = Depends(wajib_masuk)) -> Pengguna:
    if not pengguna.terverifikasi:
        raise TidakBerhak("Verifikasi email dulu sebelum melanjutkan.")
    return pengguna


def wajib_peran(*peran: str):
    """Pabrik dependency: ``Depends(wajib_peran("admin"))``."""
    for p in peran:
        if p not in SEMUA_PERAN:
            raise ValueError(f"Peran tidak dikenal: {p}")

    def _cek(pengguna: Pengguna = Depends(wajib_terverifikasi)) -> Pengguna:
        if pengguna.peran not in peran:
            raise TidakBerhak("Anda tidak punya akses ke fitur ini.")
        return pengguna

    return _cek


# --- Khusus mode dev/test ---------------------------------------------------------------------


def masuk_dev(email: str, peran: str, instansi_id: str | None = None, nama: str | None = None) -> tuple[Pengguna, str]:
    """Buat/perbarui pengguna terverifikasi dengan peran tertentu lalu buka sesi. HANYA dev/test."""
    if peran not in SEMUA_PERAN:
        raise TidakValid("Peran tidak dikenal.")
    if peran == PERAN_PETUGAS and not instansi_id:
        raise TidakValid("Petugas wajib punya instansi_id.")
    with transaksi() as kon:
        kon.execute(
            """INSERT INTO akun_pengguna
                 (email, nama, peran, instansi_id, terverifikasi, setuju_privasi_pada, dibuat_pada)
               VALUES (?, ?, ?, ?, 1, ?, ?)
               ON CONFLICT(email) DO UPDATE SET peran = excluded.peran, instansi_id = excluded.instansi_id,
                 terverifikasi = 1, dihapus_pada = NULL""",
            (email.lower(), nama or email.split("@")[0], peran, instansi_id, sekarang(), sekarang()),
        )
        baris = kon.execute("SELECT * FROM akun_pengguna WHERE email = ?", (email.lower(),)).fetchone()
    pengguna = _ke_pengguna(baris)
    return pengguna, buat_sesi(pengguna.id)
