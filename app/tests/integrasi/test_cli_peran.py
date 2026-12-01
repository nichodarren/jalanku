"""CLI ``python -m jalanku peran <email> <peran> [--instansi ID]`` (US-01 kesepakatan #14, CR #51).

Modul akun tidak boleh bergantung pada wilayah, jadi keberadaan instansi dicek di CLI lewat
``wilayah.ambil_instansi`` sebelum ``akun.ubah_peran`` dipanggil. Galat domain → pesan rapi di stderr
dan kode keluar 1 tanpa traceback (pola sama dengan ``contoh-data``).
"""

from __future__ import annotations

import pytest

from jalanku.__main__ import main
from jalanku.core import muat_ulang_pengaturan
from jalanku.modules import akun

EMAIL = "calon-petugas@uji.test"


@pytest.fixture
def warga(buat_klien):
    """Akun pelapor yang sudah ada, plus klien yang sesinya tetap aktif selama test."""
    klien = buat_klien("pelapor", email=EMAIL)
    return klien, klien.get("/api/akun/saya").json()["id"]


def _peran(pengguna_id: int) -> tuple[str, str | None]:
    p = akun.ambil_pengguna(pengguna_id)
    return p.peran, p.instansi_id


def _tanpa_traceback(keluar) -> None:
    assert "Traceback" not in keluar.err + keluar.out


def test_jadi_petugas_sudin_langsung_berlaku_di_sesi_aktif(warga, capsys):
    klien, pid = warga

    assert main(["peran", EMAIL, "petugas", "--instansi", "SUDIN_JP"]) == 0

    keluar = capsys.readouterr()
    assert EMAIL in keluar.out and "petugas" in keluar.out and "SUDIN_JP" in keluar.out
    assert _peran(pid) == ("petugas", "SUDIN_JP")
    saya = klien.get("/api/akun/saya").json()  # sesi lama, tanpa masuk ulang
    assert saya["peran"] == "petugas"


def test_email_tidak_peka_huruf_besar(warga):
    _, pid = warga
    assert main(["peran", EMAIL.upper(), "admin"]) == 0
    assert _peran(pid) == ("admin", None)


def test_petugas_dinas_provinsi_diterima(warga):
    _, pid = warga
    assert main(["peran", EMAIL, "petugas", "--instansi", "DINAS_BM"]) == 0
    assert _peran(pid) == ("petugas", "DINAS_BM")


def test_kembali_ke_pelapor_mengosongkan_instansi(warga):
    _, pid = warga
    assert main(["peran", EMAIL, "petugas", "--instansi", "SUDIN_JT"]) == 0
    assert main(["peran", EMAIL, "pelapor"]) == 0
    assert _peran(pid) == ("pelapor", None)


def test_instansi_tidak_ada_ditolak_sebelum_akun_diubah(warga, capsys):
    _, pid = warga

    assert main(["peran", EMAIL, "petugas", "--instansi", "SUDIN_XX"]) == 1

    keluar = capsys.readouterr()
    assert "Instansi tidak ditemukan" in keluar.err
    assert "SUDIN_XX" in keluar.err
    _tanpa_traceback(keluar)
    assert _peran(pid) == ("pelapor", None)


@pytest.mark.parametrize(
    ("argumen", "potongan_pesan"),
    [
        (["petugas"], "instansi"),  # petugas tanpa --instansi
        (["admin", "--instansi", "SUDIN_JP"], "Instansi hanya boleh"),  # instansi untuk non-petugas
    ],
)
def test_kombinasi_tidak_valid_keluar_1(warga, capsys, argumen, potongan_pesan):
    _, pid = warga

    assert main(["peran", EMAIL, *argumen]) == 1

    keluar = capsys.readouterr()
    assert potongan_pesan in keluar.err
    _tanpa_traceback(keluar)
    assert _peran(pid) == ("pelapor", None)


def test_email_belum_terdaftar_keluar_1(capsys):
    assert main(["peran", "belum-ada@uji.test", "admin"]) == 1

    keluar = capsys.readouterr()
    assert "Akun tidak ditemukan" in keluar.err
    _tanpa_traceback(keluar)


def test_basis_data_baru_dimigrasi_dulu(tmp_path, monkeypatch, capsys):
    # Laptop/server baru: operator bisa langsung menjalankan `peran` sebelum `migrasi` atau `jalan`.
    monkeypatch.setenv("JALANKU_DATA", str(tmp_path / "kosong"))
    muat_ulang_pengaturan()

    assert main(["peran", "belum-ada@uji.test", "petugas", "--instansi", "SUDIN_JP"]) == 1

    keluar = capsys.readouterr()
    assert "Akun tidak ditemukan" in keluar.err  # sampai ke akun: tabel wilayah & akun sudah ada
    _tanpa_traceback(keluar)


def test_peran_tidak_dikenal_ditolak_argparse(capsys):
    with pytest.raises(SystemExit) as keluar:
        main(["peran", EMAIL, "superadmin"])
    assert keluar.value.code == 2
    assert "invalid choice" in capsys.readouterr().err


def test_galat_lain_tetap_terlihat(warga, monkeypatch):
    # Hanya galat domain yang diubah jadi pesan rapi; bug sungguhan tidak disembunyikan.
    def rusak(*_args, **_kwargs):
        raise RuntimeError("bug sungguhan")

    monkeypatch.setattr(akun, "ubah_peran", rusak)
    with pytest.raises(RuntimeError, match="bug sungguhan"):
        main(["peran", EMAIL, "admin"])
