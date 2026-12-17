"""Endpoint dashboard petugas (US-18, US-19, US-20, US-31). Pemilik: M6. Logika ada di ``layanan.py``.

Otorisasi wilayah (NFR-SEC-01) dicek di server dengan ``wilayah.boleh_menangani`` sebelum
``laporan.ubah_status(..., pelaku=PELAKU_PETUGAS)``.
Saat Tindak Lanjut (CR #120), foto sesudah diperiksa ``ai.periksa_foto`` dan hasilnya (dengan ``perlu_ditinjau``) dikirim
lewat ``hasil_ai_sesudah`` serta dikembalikan sebagai ``verifikasi_foto`` (US-31).
``urut=prioritas`` mengurutkan dengan skor BR-05 (US-20).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, UploadFile

from jalanku.core import TidakValid
from jalanku.modules.akun import PERAN_PETUGAS, Pengguna, wajib_peran

from . import layanan
from .skema import EstimasiKeluaran, ItemPetugasKeluaran, StatusPetugasKeluaran

router = APIRouter(tags=["penanganan"])
petugas = wajib_peran(PERAN_PETUGAS)
UKURAN_FOTO_MAKS = 10 * 1024 * 1024  # NFR-PERF-03, sama dengan modul ai


@router.get("/api/petugas/laporan", response_model=list[ItemPetugasKeluaran], summary="FR-TGN-01/03 laporan wilayahku")
def daftar(status: str | None = None, urut: str = "waktu", pengguna: Pengguna = Depends(petugas)):
    return layanan.daftar_laporan(pengguna, status, urut)


@router.post(
    "/api/petugas/laporan/{nomor}/status", response_model=StatusPetugasKeluaran, summary="FR-TGN-02 ubah status"
)
async def ubah_status(
    nomor: str,
    ke: str = Form(..., description="sedang_dikerjakan | tindak_lanjut"),
    catatan: str = Form("", max_length=200),
    foto: UploadFile | None = File(None, description="wajib bila ke=tindak_lanjut (BR-08)"),
    pengguna: Pengguna = Depends(petugas),
):
    data = None
    if foto is not None:
        data = await foto.read(UKURAN_FOTO_MAKS + 1)  # baca terbatas supaya memori aman
        if len(data) > UKURAN_FOTO_MAKS:
            raise TidakValid("Ukuran foto maksimal 10 MB.")
    return layanan.ubah_status_petugas(pengguna, nomor, ke, catatan, data)


@router.post(
    "/api/petugas/laporan/{nomor}/estimasi", response_model=EstimasiKeluaran, summary="CR #120 estimasi penyelesaian"
)
def estimasi(
    nomor: str,
    tanggal: str = Form(..., description="YYYY-MM-DD, hari ini sampai satu tahun ke depan"),
    catatan: str = Form("", max_length=200),
    pengguna: Pengguna = Depends(petugas),
):
    return layanan.atur_estimasi_petugas(pengguna, nomor, tanggal, catatan)
