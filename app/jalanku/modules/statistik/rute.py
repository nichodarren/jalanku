"""Endpoint statistik publik & metrik A3. Pemilik: M5."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status

from jalanku.core import batasi
from jalanku.modules.akun import Pengguna, pengguna_opsional

from . import layanan
from .skema import KejadianMasukan, StatistikKeluaran

router = APIRouter(tags=["statistik"])
MAKS_KEJADIAN_PER_MENIT = 30  # per IP: cukup untuk membuka banyak halaman, menahan skrip pengisi metrik


@router.get("/api/statistik", response_model=StatistikKeluaran, summary="FR-STAT-01 statistik per Sudin")
def statistik(hari: int = 30):
    return layanan.statistik(hari)


@router.post(
    "/api/statistik/kejadian", status_code=status.HTTP_204_NO_CONTENT, summary="FR-STAT-02 catat kejadian anonim"
)
def catat(masukan: KejadianMasukan, request: Request, pengguna: Pengguna | None = Depends(pengguna_opsional)):
    ip = request.client.host if request.client else "-"
    batasi(f"statistik-kejadian:{ip}", MAKS_KEJADIAN_PER_MENIT, 60)
    layanan.catat_kejadian(masukan.jenis, masukan.nomor, pengguna)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
