"""US-20 urutan prioritas petugas (FR-TGN-03, BR-05).

Rumus dan dua test pertama diport dari jalanku-v0 ``app/tests/unit/test_aturan.py``
(test_skor_prioritas_rumus_br05, test_skor_prioritas_dibatasi_dan_kurang_baik_lebih_rendah).
Di sini skor berupa satu angka sesuai kontrak ``ItemPetugasKeluaran.skor_prioritas``.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.modules import laporan
from jalanku.modules.penanganan import layanan

URL = "/api/petugas/laporan"


# --- Fungsi murni BR-05 --------------------------------------------------------------------------


def test_skor_prioritas_rumus_br05():
    # 3 x 2 (Rusak) + 0,5 x 4 dukungan + 0,2 x 2 hari = 6 + 2 + 0,4
    assert layanan.skor_prioritas("rusak", 4, 2.0) == pytest.approx(8.4)


def test_skor_prioritas_dibatasi_dukungan_10_dan_umur_14_hari():
    # 3 x 1 (Kurang Baik) + 0,5 x 10 + 0,2 x 14 = 3 + 5 + 2,8
    assert layanan.skor_prioritas("kurang_baik", 50, 100) == pytest.approx(10.8)


def test_rusak_lebih_tinggi_dari_kurang_baik():
    assert layanan.skor_prioritas("rusak", 0, 0) > layanan.skor_prioritas("kurang_baik", 0, 0)


def test_nilai_aneh_tidak_membuat_skor_negatif():
    # tingkat kosong dihitung 0; umur negatif (jam server bergeser) dihitung 0
    assert layanan.skor_prioritas(None, 0, -3) == 0


def test_umur_hari_dihitung_sejak_terverifikasi():
    kini = "2026-12-03T12:00:00+00:00"
    assert layanan.umur_hari("2026-12-01T12:00:00+00:00", kini) == pytest.approx(2.0)
    assert layanan.umur_hari(None, kini) == 0
    # waktu tanpa zona (data lama) dianggap UTC, tidak membuat error
    assert layanan.umur_hari("2026-12-02T12:00:00", kini) == pytest.approx(1.0)


def test_bobot_sesuai_srs_br05():
    assert layanan.BOBOT == {"tingkat": 3.0, "dukungan": 0.5, "dukungan_maks": 10, "umur": 0.2, "umur_maks_hari": 14}


# --- API urut=prioritas --------------------------------------------------------------------------


def _buat(tingkat: str) -> laporan.Laporan:
    lat, lon = TITIK["monas"]
    return laporan.buat_laporan(
        laporan.LaporanBaru(
            pelapor_id=7,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Kecamatan Uji",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(64, 64)],
            keputusan_ai="terverifikasi",
            tingkat=tingkat,
        )
    )


@pytest.fixture
def petugas_jp(buat_klien):
    return buat_klien("petugas", email="petugas.jp@uji.test", instansi_id="SUDIN_JP")


def test_urut_prioritas_mendahulukan_skor_tertinggi(petugas_jp):
    """Given laporan Rusak lalu laporan Kurang Baik yang lebih baru, when petugas memilih urut prioritas,
    then laporan Rusak tampil lebih dulu, padahal pada urut waktu laporan Kurang Baik yang di atas."""
    rusak = _buat(laporan.TINGKAT_RUSAK)
    kurang = _buat(laporan.TINGKAT_KURANG_BAIK)

    r = petugas_jp.get(f"{URL}?urut=prioritas")
    assert r.status_code == 200, r.text
    assert [x["nomor"] for x in r.json()] == [rusak.nomor, kurang.nomor]

    r = petugas_jp.get(f"{URL}?urut=waktu")
    assert [x["nomor"] for x in r.json()] == [kurang.nomor, rusak.nomor]


def test_skor_prioritas_terisi_di_setiap_item(petugas_jp):
    _buat(laporan.TINGKAT_RUSAK)
    for urut in ("waktu", "prioritas"):
        item = petugas_jp.get(f"{URL}?urut={urut}").json()[0]
        # baru terverifikasi, belum ada dukungan: skor = 3 x 2 = 6
        assert item["skor_prioritas"] == pytest.approx(6.0, abs=0.01), urut
