"""Fixture batas wilayah asli untuk test pelaporan (modul dan penerimaan). Pemilik: M3."""

from __future__ import annotations

import shutil

import pytest

from jalanku.core.config import FOLDER_APP, pengaturan

NAMA_BERKAS = "wilayah-dki-jakarta.geojson"


@pytest.fixture(autouse=True)
def data_wilayah(lingkungan):
    """Salin batas wilayah asli (hasil setup_wilayah) ke folder data sementara tiap test.

    Bergantung pada ``lingkungan`` supaya ``folder_data`` sudah menunjuk ke folder sementara saat disalin.
    """
    sumber = FOLDER_APP / "var" / NAMA_BERKAS
    if not sumber.exists():
        pytest.fail("Jalankan dulu dari app/: python -m jalanku.modules.wilayah.data.setup_wilayah")
    shutil.copyfile(sumber, pengaturan().folder_data / NAMA_BERKAS)
