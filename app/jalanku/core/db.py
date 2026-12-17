"""Koneksi SQLite dan migrasi per modul.

Aturan:
- Setiap modul menyimpan migrasinya di ``modules/<modul>/migrasi/NNN_nama.sql``.
- File migrasi yang sudah di-merge TIDAK BOLEH diedit; perubahan = file baru dengan nomor berikutnya.
- Tabel milik modul diberi prefiks nama modul (dicek ``tests/arsitektur``).
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from .config import pengaturan
from .waktu import sekarang

FOLDER_MODUL = Path(__file__).resolve().parents[1] / "modules"


def koneksi() -> sqlite3.Connection:
    """Koneksi baru ke basis data. Baris bisa diakses seperti dict (``baris["kolom"]``)."""
    jalur = pengaturan().jalur_db
    jalur.parent.mkdir(parents=True, exist_ok=True)
    kon = sqlite3.connect(jalur, timeout=10)
    kon.row_factory = sqlite3.Row
    kon.execute("PRAGMA foreign_keys = ON")
    kon.execute("PRAGMA busy_timeout = 10000")
    return kon


@contextmanager
def transaksi() -> Iterator[sqlite3.Connection]:
    """``with transaksi() as kon:`` → commit bila sukses, rollback bila galat, lalu ditutup."""
    kon = koneksi()
    try:
        kon.execute("BEGIN IMMEDIATE")
        yield kon
        kon.commit()
    except BaseException:
        kon.rollback()
        raise
    finally:
        kon.close()


def daftar_migrasi() -> list[tuple[str, Path]]:
    """Semua file migrasi, urut per modul lalu nomor file. ID = ``<modul>/<nama file>``."""
    hasil = []
    for folder in sorted(FOLDER_MODUL.glob("*/migrasi")):
        modul = folder.parent.name
        for berkas in sorted(folder.glob("*.sql")):
            hasil.append((f"{modul}/{berkas.name}", berkas))
    return hasil


#: Baris pertama migrasi yang membangun ulang tabel (prosedur 12 langkah SQLite untuk mengubah CHECK/kolom).
#: Foreign key dimatikan selama migrasi itu, karena DROP tabel induk dengan FK aktif menghapus berantai baris anak
#: (ON DELETE CASCADE); integritas diperiksa dengan ``PRAGMA foreign_key_check`` sebelum COMMIT.
PENANDA_FK_OFF = "-- fk: off"


def jalankan_migrasi() -> list[str]:
    """Terapkan migrasi yang belum pernah dijalankan. Mengembalikan ID yang baru diterapkan.

    Tiap migrasi + catatannya di ``_migrasi`` berada dalam SATU transaksi: gagal di tengah = tidak ada yang berubah.
    """
    kon = koneksi()
    try:
        kon.execute("PRAGMA journal_mode = WAL")
        kon.execute("CREATE TABLE IF NOT EXISTS _migrasi (id TEXT PRIMARY KEY, diterapkan_pada TEXT NOT NULL)")
        sudah = {b["id"] for b in kon.execute("SELECT id FROM _migrasi")}
        baru = []
        for id_migrasi, berkas in daftar_migrasi():
            if id_migrasi in sudah:
                continue
            isi = berkas.read_text(encoding="utf-8")
            fk_off = isi.lstrip().startswith(PENANDA_FK_OFF)
            if fk_off:
                kon.execute("PRAGMA foreign_keys = OFF")  # hanya berlaku di luar transaksi
            try:
                kon.executescript("BEGIN;\n" + isi)  # transaksi tetap terbuka sampai commit di bawah
                if fk_off and (salah := kon.execute("PRAGMA foreign_key_check").fetchall()):
                    raise sqlite3.IntegrityError(
                        f"Migrasi {id_migrasi} melanggar foreign key: {[tuple(b) for b in salah[:5]]}"
                    )
                kon.execute("INSERT INTO _migrasi (id, diterapkan_pada) VALUES (?, ?)", (id_migrasi, sekarang()))
                kon.commit()
            except BaseException:
                kon.rollback()
                raise
            finally:
                if fk_off:
                    kon.execute("PRAGMA foreign_keys = ON")
            baru.append(id_migrasi)
        return baru
    finally:
        kon.close()
