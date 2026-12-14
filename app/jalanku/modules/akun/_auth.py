"""Pendaftaran dan autentikasi US-01. Port dari auth.py MVP Yosua."""

import hashlib
import secrets
import sqlite3
from contextlib import closing, suppress
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from jalanku.core import Konflik, TerlaluBanyak, TidakValid, ke_datetime, koneksi, sekarang, transaksi

from . import _email, layanan
from .tipe import Pengguna

_hasher = PasswordHasher()
# Pembanding untuk email tak dikenal atau akun tanpa password: argon2 tetap berjalan sekali, sehingga waktu
# respons masuk tidak membocorkan apakah email terdaftar (review #79). Nilainya acak dan tidak disimpan.
_HASH_DUMMY = _hasher.hash(secrets.token_urlsafe(32))
_DILARANG_EMAIL = frozenset("@<>(),;:")


def _bagian_email_bersih(bagian: str) -> bool:
    """Bagian tidak kosong, tanpa karakter terlarang, spasi, atau karakter kontrol."""
    return bool(bagian) and not any(c in _DILARANG_EMAIL or c.isspace() or ord(c) < 0x20 for c in bagian)


def _email_sah(email: str) -> bool:
    """Cek format email tanpa regex: satu "@", bagian lokal terisi, domain punya minimal dua label."""
    lokal, pemisah, domain = email.partition("@")
    label = domain.split(".")
    return bool(pemisah) and _bagian_email_bersih(lokal) and len(label) >= 2 and all(map(_bagian_email_bersih, label))


def _token_baru(kon: sqlite3.Connection, pengguna_id: int) -> str:
    token = secrets.token_urlsafe(32)
    kini = sekarang()
    batas = (ke_datetime(kini) + timedelta(hours=24)).isoformat(timespec="seconds")
    kon.execute(
        "INSERT INTO akun_token (token_hash, pengguna_id, jenis, dibuat_pada, kedaluwarsa_pada) "
        "VALUES (?, ?, 'verifikasi_email', ?, ?)",
        (layanan._hash(token), pengguna_id, kini, batas),
    )
    return token


def daftar(nama: str, email: str, password: str, setuju: bool) -> None:
    """Simpan akun dan token dalam satu transaksi sebelum mengirim email."""
    nama, email = nama.strip(), email.strip().lower()
    if not setuju:
        raise TidakValid("Setujui kebijakan privasi untuk mendaftar.")
    if not nama or len(nama) > 40:
        raise TidakValid("Nama tampilan wajib diisi, maksimal 40 karakter.")
    if not _email_sah(email):
        raise TidakValid("Format email tidak valid.")
    sandi = _hasher.hash(password)
    kini = sekarang()
    with transaksi() as kon:
        pengguna = kon.execute(
            "INSERT INTO akun_pengguna (nama,email,password_hash,setuju_privasi_pada,dibuat_pada) "
            "VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id",
            (nama, email, sandi, kini, kini),
        ).fetchone()
        if not pengguna:
            raise Konflik("Email sudah terdaftar.")
        token = _token_baru(kon, pengguna["id"])
    _email.kirim_verifikasi(email, token)


def kirim_ulang(email: str) -> None:
    """Izinkan pengiriman ulang untuk akun yang masih menunggu verifikasi."""
    email = email.strip().lower()
    with transaksi() as kon:
        row = kon.execute(
            "SELECT id FROM akun_pengguna WHERE email=? AND terverifikasi=0 AND dihapus_pada IS NULL", (email,)
        ).fetchone()
        if not row:
            return
        token = _token_baru(kon, row["id"])
    _email.kirim_verifikasi(email, token)


def verifikasi(token: str) -> tuple[Pengguna, str]:
    """Verifikasi sekali pakai dan buka sesi secara atomik."""
    kini = sekarang()
    with transaksi() as kon:
        row = kon.execute(
            "SELECT p.* FROM akun_token t JOIN akun_pengguna p ON p.id=t.pengguna_id "
            "WHERE t.token_hash=? AND t.jenis='verifikasi_email' AND t.dipakai_pada IS NULL "
            "AND t.kedaluwarsa_pada>? AND p.dihapus_pada IS NULL AND p.terverifikasi=0",
            (layanan._hash(token), kini),
        ).fetchone()
        if not row:
            raise TidakValid("Tautan verifikasi tidak valid, sudah dipakai, atau kedaluwarsa.")
        uid = row["id"]
        kon.execute("UPDATE akun_token SET dipakai_pada=? WHERE pengguna_id=? AND dipakai_pada IS NULL", (kini, uid))
        pengguna = kon.execute("UPDATE akun_pengguna SET terverifikasi=1 WHERE id=? RETURNING *", (uid,)).fetchone()
        return layanan._ke_pengguna(pengguna), layanan._simpan_sesi(kon, uid)


def _cek_batas(kon: sqlite3.Connection, kunci: str, batas: str) -> None:
    jumlah = kon.execute(
        "SELECT COUNT(*) FROM akun_gagal_masuk WHERE ip_hash=? AND waktu>?", (kunci, batas)
    ).fetchone()[0]
    if jumlah >= 10:
        raise TerlaluBanyak("Terlalu banyak percobaan masuk. Coba lagi setelah 15 menit.")


def masuk(email: str, password: str, ip: str) -> tuple[Pengguna, str]:
    """Batasi kegagalan per IP, termasuk saat beberapa worker menerima login bersamaan."""
    kunci = hashlib.sha256(ip.encode()).hexdigest()
    batas = (ke_datetime(sekarang()) - timedelta(minutes=15)).isoformat(timespec="seconds")
    with closing(koneksi()) as kon:
        _cek_batas(kon, kunci, batas)
        row = kon.execute(
            "SELECT * FROM akun_pengguna WHERE email=? AND dihapus_pada IS NULL", (email.strip().lower(),)
        ).fetchone()
    cocok = False
    ada_sandi = bool(row and row["password_hash"])
    with suppress(InvalidHashError, VerificationError):
        # `and ada_sandi`: tebakan yang kebetulan cocok dengan hash dummy tetap gagal.
        cocok = _hasher.verify(row["password_hash"] if ada_sandi else _HASH_DUMMY, password) and ada_sandi
    with transaksi() as kon:
        kon.execute("DELETE FROM akun_gagal_masuk WHERE waktu<=?", (batas,))
        _cek_batas(kon, kunci, batas)
        if cocok:
            return layanan._ke_pengguna(row), layanan._simpan_sesi(kon, row["id"])
        kon.execute("INSERT INTO akun_gagal_masuk (ip_hash,waktu) VALUES (?,?)", (kunci, sekarang()))
    raise TidakValid("Email atau password salah.")
