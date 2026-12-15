"""Uji backup dan pemulihan dengan data SIMULASI."""

import sqlite3
from contextlib import closing
from zipfile import ZipFile

from jalanku.__main__ import main
from jalanku.core import pengaturan, simpan_berkas


def test_backup_memulihkan_db_wal_dan_foto(tmp_path):
    cfg = pengaturan()
    foto = b"SIMULASI foto jalan"
    nama = simpan_berkas(foto)
    with closing(sqlite3.connect(cfg.jalur_db)) as sumber:
        sumber.execute("PRAGMA wal_autocheckpoint = 0")
        sumber.execute("CREATE TABLE simulasi (foto TEXT NOT NULL)")
        sumber.execute("INSERT INTO simulasi VALUES (?)", (nama,))
        sumber.commit()
        assert cfg.jalur_db.with_suffix(".db-wal").is_file()
        assert main(["backup"]) == 0

    (arsip,) = (cfg.folder_data / "backup").glob("*.zip")
    tujuan = tmp_path / "pulih"
    tujuan.mkdir()
    with ZipFile(arsip) as zip_backup:
        assert set(zip_backup.namelist()) == {"jalanku.db", f"berkas/{nama}"}
        zip_backup.extractall(tujuan)

    with closing(sqlite3.connect(tujuan / "jalanku.db")) as hasil:
        assert hasil.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert hasil.execute("SELECT foto FROM simulasi").fetchone() == (nama,)
    assert (tujuan / "berkas" / nama).read_bytes() == foto


def test_backup_db_hilang_gagal_tanpa_arsip(capsys):
    cfg = pengaturan()
    cfg.jalur_db.unlink()

    assert main(["backup"]) == 1
    assert "Basis data" in capsys.readouterr().err
    assert not cfg.jalur_db.exists()
    assert not list((cfg.folder_data / "backup").glob("*.zip"))
