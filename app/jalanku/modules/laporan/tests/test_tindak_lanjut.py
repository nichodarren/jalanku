"""CR #120 (replikasi JakLapor): Tindak Lanjut → validasi Admin → Selesai, kembalikan, buka ulang, dan Estimasi.

Alur JakLapor yang direplikasi: Proses → Tindak Lanjut (petugas + foto) → Validasi → Selesai. Petugas tidak lagi bisa
menandai Selesai sendiri; Admin JalanKu memvalidasi (di JAKI: Biro Pemerintahan).
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import Konflik, TidakValid
from jalanku.core.waktu import atur_waktu
from jalanku.modules import laporan as L
from jalanku.modules.laporan.layanan import periksa_jejak


def _belum() -> L.Laporan:
    lat, lon = TITIK["monas"]
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=1,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
        )
    )


def _sedang() -> L.Laporan:
    lap = _belum()
    return L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=50)


def _tindak_lanjut() -> L.Laporan:
    lap = _sedang()
    return L.ubah_status(
        lap.nomor,
        L.STATUS_TINDAK_LANJUT,
        L.PELAKU_PETUGAS,
        pengguna_id=50,
        catatan="Ditambal",
        foto_sesudah=foto_bytes(),
    )


def test_petugas_tidak_bisa_langsung_menandai_selesai():
    for lap in (_belum(), _sedang()):
        with pytest.raises(Konflik):
            L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_PETUGAS, pengguna_id=50, foto_sesudah=foto_bytes())


@pytest.mark.parametrize("buat", [_belum, _sedang])
def test_tindak_lanjut_wajib_foto(buat):
    lap = buat()
    with pytest.raises(TidakValid, match="foto"):
        L.ubah_status(lap.nomor, L.STATUS_TINDAK_LANJUT, L.PELAKU_PETUGAS, pengguna_id=50)


def test_tindak_lanjut_menyimpan_foto_dan_waktu_lalu_admin_memvalidasi():
    lap = _tindak_lanjut()
    assert lap.status == L.STATUS_TINDAK_LANJUT
    assert lap.tindak_lanjut_pada is not None and lap.selesai_pada is None
    assert [f.jenis for f in L.daftar_foto(lap.id)].count("sesudah") == 1
    assert lap.status in L.STATUS_PUBLIK and lap.status in L.STATUS_AKTIF
    with pytest.raises(Konflik):  # hanya Admin yang memvalidasi
        L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_PETUGAS, pengguna_id=50)
    selesai = L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_ADMIN, pengguna_id=9, catatan="Sesuai foto")
    assert selesai.status == L.STATUS_SELESAI and selesai.selesai_pada is not None
    assert periksa_jejak(selesai)[0] is True


def test_admin_mengembalikan_tindak_lanjut_wajib_alasan():
    lap = _tindak_lanjut()
    with pytest.raises(TidakValid, match="alasan"):
        L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_ADMIN, pengguna_id=9, catatan="  ")
    kembali = L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_ADMIN, pengguna_id=9, catatan="Foto bukan lokasi ini")
    assert kembali.status == L.STATUS_SEDANG
    assert kembali.tindak_lanjut_pada is None
    assert kembali.mulai_dikerjakan_pada == lap.mulai_dikerjakan_pada, "waktu mulai dikerjakan tidak boleh di-reset"


def test_pelapor_membuka_ulang_laporan_selesai():
    lap = _tindak_lanjut()
    selesai = L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_ADMIN, pengguna_id=9)
    with pytest.raises(TidakValid):
        L.ubah_status(selesai.nomor, L.STATUS_SEDANG, L.PELAKU_PELAPOR, pengguna_id=1, catatan="")
    with pytest.raises(Konflik):  # Admin/petugas tidak membuka ulang lewat jalur ini
        L.ubah_status(selesai.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS, pengguna_id=50, catatan="Belum beres")
    dibuka = L.ubah_status(selesai.nomor, L.STATUS_SEDANG, L.PELAKU_PELAPOR, pengguna_id=1, catatan="Lubang masih ada")
    assert dibuka.status == L.STATUS_SEDANG and dibuka.selesai_pada is None


def test_estimasi_tercatat_tanpa_mengubah_status():
    atur_waktu("2026-12-17T03:00:00+00:00")  # 10.00 WIB
    lap = _sedang()
    baru = L.atur_estimasi(lap.nomor, "2026-12-24", pengguna_id=50, catatan="Menunggu aspal")
    assert baru.status == L.STATUS_SEDANG and baru.estimasi_selesai == "2026-12-24"
    akhir = L.timeline(lap.id)[-1]
    assert akhir.catatan == f"{L.AWALAN_ESTIMASI}2026-12-24. Menunggu aspal"
    assert (akhir.dari_status, akhir.ke_status, akhir.pelaku) == (L.STATUS_SEDANG, L.STATUS_SEDANG, L.PELAKU_PETUGAS)
    assert periksa_jejak(baru)[0] is True


@pytest.mark.parametrize("tanggal", ["2026-12-16", "2027-12-31", "24-12-2026", ""])
def test_estimasi_tanggal_harus_wajar(tanggal):
    atur_waktu("2026-12-17T03:00:00+00:00")
    lap = _belum()
    with pytest.raises(TidakValid):
        L.atur_estimasi(lap.nomor, tanggal, pengguna_id=50)


def test_estimasi_hanya_untuk_laporan_yang_sedang_ditangani():
    atur_waktu("2026-12-17T03:00:00+00:00")
    lap = _tindak_lanjut()
    with pytest.raises(Konflik):
        L.atur_estimasi(lap.nomor, "2026-12-31", pengguna_id=50)
