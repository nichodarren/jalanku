"""Isian laporan replikasi JakLapor (CR #120 R3–R6): alamat, detail alamat, visibilitas Publik/Privat,
pernyataan, keterangan sampai 2000 karakter. Termasuk aturan lihat laporan Privat (perluasan BR-06).

Teknik: decision table visibilitas × penonton untuk laporan berstatus publik.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import TidakValid
from jalanku.modules import laporan as L
from jalanku.modules.akun import PERAN_ADMIN, PERAN_PELAPOR, PERAN_PETUGAS, Pengguna

PEMILIK = Pengguna(1, "p@uji.test", "Pemilik", PERAN_PELAPOR, None, True)
WARGA_LAIN = Pengguna(2, "w@uji.test", "Warga", PERAN_PELAPOR, None, True)
ADMIN = Pengguna(9, "a@uji.test", "Admin", PERAN_ADMIN, None, True)
PETUGAS_JP = Pengguna(50, "jp@uji.test", "Petugas JP", PERAN_PETUGAS, "SUDIN_JP", True)
PETUGAS_JS = Pengguna(51, "js@uji.test", "Petugas JS", PERAN_PETUGAS, "SUDIN_JS", True)


def _baru(**ubah) -> L.LaporanBaru:
    lat, lon = TITIK["monas"]
    isi = dict(
        pelapor_id=PEMILIK.id,
        lat=lat,
        lon=lon,
        sumber_lokasi="gps",
        kota="Jakarta Pusat",
        kecamatan="Gambir",
        instansi_id="SUDIN_JP",
        foto=[foto_bytes(64, 48)],
        keputusan_ai="terverifikasi",
        tingkat=L.TINGKAT_RUSAK,
    )
    isi.update(ubah)
    return L.LaporanBaru(**isi)


def test_isian_baru_tersimpan():
    lap = L.buat_laporan(
        _baru(
            alamat="Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat",
            detail_alamat="Depan halte Monas",
            visibilitas=L.VISIBILITAS_PRIVAT,
            setuju_pernyataan=True,
        )
    )
    assert lap.alamat == "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"
    assert lap.detail_alamat == "Depan halte Monas"
    assert lap.visibilitas == L.VISIBILITAS_PRIVAT
    assert lap.pernyataan_pada is not None


def test_bawaan_publik_tanpa_alamat_dan_tanpa_pernyataan():
    lap = L.buat_laporan(_baru())
    assert lap.visibilitas == L.VISIBILITAS_PUBLIK
    assert lap.alamat is None and lap.detail_alamat == "" and lap.pernyataan_pada is None


def test_keterangan_sampai_2000_karakter():
    assert L.MAKS_KETERANGAN == 2000
    assert len(L.buat_laporan(_baru(keterangan="a" * 2000)).keterangan) == 2000
    with pytest.raises(TidakValid):
        L.buat_laporan(_baru(keterangan="a" * 2001))


def test_detail_alamat_maks_100_karakter():
    assert L.buat_laporan(_baru(detail_alamat="b" * 100)).detail_alamat == "b" * 100
    with pytest.raises(TidakValid):
        L.buat_laporan(_baru(detail_alamat="b" * 101))


def test_visibilitas_tidak_dikenal_ditolak():
    with pytest.raises(TidakValid):
        L.buat_laporan(_baru(visibilitas="rahasia"))


@pytest.mark.parametrize(
    ("penonton", "boleh"),
    [
        (None, False),
        (WARGA_LAIN, False),
        (PETUGAS_JS, False),
        (PEMILIK, True),
        (ADMIN, True),
        (PETUGAS_JP, True),
    ],
    ids=["pengunjung", "warga-lain", "petugas-instansi-lain", "pemilik", "admin", "petugas-instansinya"],
)
def test_laporan_privat_hanya_untuk_pelapor_admin_dan_petugas_instansinya(penonton, boleh):
    lap = L.buat_laporan(_baru(visibilitas=L.VISIBILITAS_PRIVAT))
    assert lap.status == L.STATUS_BELUM  # status publik, tapi laporannya Privat
    assert L.boleh_dilihat(lap, penonton) is boleh
    assert L.terbuka_untuk_umum(lap) is False


@pytest.mark.parametrize("penonton", [None, WARGA_LAIN, PETUGAS_JS])
def test_laporan_publik_berstatus_publik_terbuka_untuk_semua(penonton):
    lap = L.buat_laporan(_baru())
    assert L.boleh_dilihat(lap, penonton) is True
    assert L.terbuka_untuk_umum(lap) is True


def test_laporan_menunggu_tidak_terbuka_untuk_umum_walau_publik():
    lap = L.buat_laporan(_baru(keputusan_ai="perlu_admin", tingkat=None))
    assert L.terbuka_untuk_umum(lap) is False


def test_cari_laporan_bisa_menyaring_hanya_yang_publik():
    publik = L.buat_laporan(_baru())
    privat = L.buat_laporan(_baru(visibilitas=L.VISIBILITAS_PRIVAT, lat=TITIK["monas"][0] + 0.01))
    semua = {lap.nomor for lap in L.cari_laporan()}
    hanya_publik = {lap.nomor for lap in L.cari_laporan(visibilitas=L.VISIBILITAS_PUBLIK)}
    assert {publik.nomor, privat.nomor} <= semua
    assert publik.nomor in hanya_publik and privat.nomor not in hanya_publik


def test_detail_api_privat_404_untuk_pengunjung_dan_foto_tidak_di_cache(buat_klien):
    lap = L.buat_laporan(_baru(visibilitas=L.VISIBILITAS_PRIVAT, pelapor_id=None))
    tamu = buat_klien()
    assert tamu.get(f"/api/laporan/{lap.nomor}").status_code == 404
    admin = buat_klien("admin")
    r = admin.get(f"/api/laporan/{lap.nomor}")
    assert r.status_code == 200
    assert r.json()["visibilitas"] == "privat"
    foto_id = r.json()["foto"][0]["id"]
    assert tamu.get(f"/api/foto/{foto_id}").status_code == 404
    assert admin.get(f"/api/foto/{foto_id}").headers["cache-control"] == "private, no-store"


def test_detail_api_memuat_alamat_dan_detail_alamat(buat_klien):
    lap = L.buat_laporan(_baru(alamat="Jalan Medan Merdeka Barat, Gambir", detail_alamat="Depan halte"))
    d = buat_klien().get(f"/api/laporan/{lap.nomor}").json()
    assert d["alamat"] == "Jalan Medan Merdeka Barat, Gambir"
    assert d["detail_alamat"] == "Depan halte"
    assert d["visibilitas"] == "publik"
