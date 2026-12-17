"""Uji backup dan pemulihan dengan data SIMULASI."""

import sqlite3
from contextlib import closing
from zipfile import ZipFile

import pytest

from jalanku.__main__ import main
from jalanku.core import muat_ulang_pengaturan, pengaturan, simpan_berkas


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


def _backup_simulasi() -> tuple[str, bytes, str]:
    """Isi basis data dan foto SIMULASI, backup, lalu kembalikan (arsip, isi foto, nama foto)."""
    cfg = pengaturan()
    isi = b"SIMULASI foto jalan"
    nama = simpan_berkas(isi)
    with closing(sqlite3.connect(cfg.jalur_db)) as kon:
        kon.execute("CREATE TABLE simulasi (foto TEXT NOT NULL)")
        kon.execute("INSERT INTO simulasi VALUES (?)", (nama,))
        kon.commit()
    assert main(["backup"]) == 0
    (arsip,) = (cfg.folder_data / "backup").glob("*.zip")
    return str(arsip), isi, nama


def _pindah_folder_data(monkeypatch, folder) -> None:
    monkeypatch.setenv("JALANKU_DATA", str(folder))
    muat_ulang_pengaturan()


def test_pulihkan_ke_folder_kosong(tmp_path, monkeypatch):
    arsip, isi, nama = _backup_simulasi()
    _pindah_folder_data(monkeypatch, tmp_path / "server-baru")

    assert main(["pulihkan", arsip]) == 0

    cfg = pengaturan()
    with closing(sqlite3.connect(cfg.jalur_db)) as kon:
        assert kon.execute("SELECT foto FROM simulasi").fetchone() == (nama,)
    assert (cfg.folder_berkas / nama).read_bytes() == isi
    assert sorted(p.name for p in cfg.folder_data.iterdir()) == ["berkas", "jalanku.db"]


def test_pulihkan_tidak_menimpa_data_yang_ada(capsys):
    arsip, _, _ = _backup_simulasi()
    sebelum = pengaturan().jalur_db.read_bytes()

    assert main(["pulihkan", arsip]) == 1
    assert "sudah berisi data" in capsys.readouterr().err
    assert pengaturan().jalur_db.read_bytes() == sebelum


@pytest.mark.parametrize(
    "isi",
    [
        {"lain.txt": "x"},
        {"jalanku.db": "x", "berkas/../../jahat.jpg": "x"},
        {"jalanku.db": "x"},
        {"jalanku.db": ""},
        {"jalanku.db": "bukan basis data" * 100},
    ],
)
def test_pulihkan_menolak_arsip_asing_atau_rusak(tmp_path, monkeypatch, isi):
    arsip = tmp_path / "asing.zip"
    with ZipFile(arsip, "w") as z:
        for nama, teks in isi.items():
            z.writestr(nama, teks)
    _pindah_folder_data(monkeypatch, tmp_path / "server-baru")

    assert main(["pulihkan", str(arsip)]) == 1
    assert not pengaturan().jalur_db.exists() and not (tmp_path / "jahat.jpg").exists()


def test_pulihkan_arsip_tidak_ada(tmp_path, monkeypatch, capsys):
    _pindah_folder_data(monkeypatch, tmp_path / "server-baru")

    assert main(["pulihkan", str(tmp_path / "tidak-ada.zip")]) == 1
    assert "Pemulihan gagal" in capsys.readouterr().err


def test_backup_simpan_hanya_arsip_terbaru():
    folder = pengaturan().folder_data / "backup"
    folder.mkdir()
    for hari in ("01", "02", "03"):
        (folder / f"jalanku-202601{hari}T000000Z-uji.zip").write_bytes(b"lama")
    (folder / "catatan.txt").write_text("jangan dihapus")

    assert main(["backup", "--simpan", "2"]) == 0

    arsip = sorted(p.name for p in folder.glob("*.zip"))
    assert len(arsip) == 2 and arsip[0].startswith("jalanku-20260103")
    assert (folder / "catatan.txt").is_file()


def test_backup_simpan_nol_ditolak():
    with pytest.raises(SystemExit):
        main(["backup", "--simpan", "0"])
