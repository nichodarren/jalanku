"""Migrasi yang membangun ulang tabel (penanda ``-- fk: off``), dipakai CR #120 untuk mengubah CHECK status laporan.

SQLite tidak bisa mengubah CHECK lewat ALTER TABLE; prosedur resminya membuat tabel baru, menyalin, menghapus tabel lama,
lalu mengganti nama. Dengan foreign key aktif, DROP tabel induk menghapus berantai baris anak (ON DELETE CASCADE), jadi
runner harus mematikan foreign key selama migrasi itu dan memeriksa integritasnya sebelum COMMIT.
"""

from __future__ import annotations

import sqlite3

import pytest

from jalanku.core import db
from jalanku.core.config import muat_ulang_pengaturan

INDUK_DAN_ANAK = """
CREATE TABLE uji_induk (id INTEGER PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('a', 'b')));
CREATE TABLE uji_anak (id INTEGER PRIMARY KEY, induk_id INTEGER NOT NULL REFERENCES uji_induk(id) ON DELETE CASCADE);
INSERT INTO uji_induk (id, status) VALUES (1, 'a'), (2, 'b');
INSERT INTO uji_anak (id, induk_id) VALUES (10, 1), (11, 1), (12, 2);
"""

BANGUN_ULANG = """-- fk: off
CREATE TABLE uji_induk_baru (id INTEGER PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('a', 'b', 'c')));
INSERT INTO uji_induk_baru (id, status) SELECT id, status FROM uji_induk;
DROP TABLE uji_induk;
ALTER TABLE uji_induk_baru RENAME TO uji_induk;
"""


@pytest.fixture
def db_kosong(tmp_path, monkeypatch):
    """Basis data baru tanpa migrasi modul; daftar migrasi diganti berkas uji."""
    monkeypatch.setenv("JALANKU_DATA", str(tmp_path / "var_migrasi"))
    muat_ulang_pengaturan()

    def pasang(*isi: str) -> None:
        berkas = []
        for i, sql in enumerate(isi, 1):
            jalur = tmp_path / f"{i:03d}_uji.sql"
            jalur.write_text(sql, encoding="utf-8")
            berkas.append((f"uji/{jalur.name}", jalur))
        monkeypatch.setattr(db, "daftar_migrasi", lambda: berkas)

    return pasang


def _hitung(tabel: str) -> int:
    kon = db.koneksi()
    try:
        return kon.execute(f"SELECT COUNT(*) FROM {tabel}").fetchone()[0]  # noqa: S608
    finally:
        kon.close()


def test_bangun_ulang_tabel_induk_tidak_menghapus_baris_anak(db_kosong):
    db_kosong(INDUK_DAN_ANAK, BANGUN_ULANG)
    assert db.jalankan_migrasi() == ["uji/001_uji.sql", "uji/002_uji.sql"]
    assert _hitung("uji_anak") == 3, "baris anak terhapus berantai: foreign key masih aktif saat DROP"
    with db.transaksi() as kon:
        kon.execute("INSERT INTO uji_induk (id, status) VALUES (3, 'c')")  # CHECK baru berlaku
        with pytest.raises(sqlite3.IntegrityError):
            kon.execute("INSERT INTO uji_anak (id, induk_id) VALUES (99, 404)")  # foreign key aktif lagi


def test_pelanggaran_foreign_key_membatalkan_migrasi(db_kosong):
    rusak = BANGUN_ULANG + "DELETE FROM uji_induk WHERE id = 2;\n"  # anak 12 jadi yatim
    db_kosong(INDUK_DAN_ANAK, rusak)
    with pytest.raises(sqlite3.IntegrityError, match="foreign key"):
        db.jalankan_migrasi()
    kon = db.koneksi()
    try:
        tercatat = {b["id"] for b in kon.execute("SELECT id FROM _migrasi")}
    finally:
        kon.close()
    assert tercatat == {"uji/001_uji.sql"}, "migrasi gagal tidak boleh tercatat"
    assert _hitung("uji_induk") == 2, "migrasi gagal harus di-rollback utuh"
    assert _hitung("uji_anak") == 3
