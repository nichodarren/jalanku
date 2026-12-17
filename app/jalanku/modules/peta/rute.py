"""Endpoint data peta publik (US-15 aktif, US-16 riwayat). Pemilik: M6.

Publik tanpa login; hanya status publik yang tampil dan pelapor_id tidak pernah ikut (NFR-PRI-01).
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query

from jalanku.modules.akun import Pengguna, pengguna_opsional

from .layanan import _potong, titik_peta, umpan
from .skema import KartuUmpanKeluaran, TitikPetaKeluaran, UmpanKeluaran

router = APIRouter(tags=["peta"])


@router.get("/api/peta", response_model=list[TitikPetaKeluaran], summary="FR-PETA-01/02 data bubble")
def data_peta(mode: Literal["aktif", "riwayat"] = "aktif", kota: str | None = None, tingkat: str | None = None):
    # kota & tingkat boleh beberapa nilai dipisah koma (maks. 10). Sengaja tanpa docstring:
    # docstring ikut masuk OpenAPI dan mengubah snapshot kontrak.
    return titik_peta(mode, kota, tingkat)


@router.get(
    "/api/laporan-warga",
    response_model=UmpanKeluaran,
    summary="CR #120 R8 umpan Laporan Warga (Di Sekitarmu / Terbaru)",
)
def laporan_warga(
    urut: Literal["terbaru", "sekitar"] = "terbaru",
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    mulai: int = Query(0, ge=0, le=10_000),
    pengguna: Pengguna | None = Depends(pengguna_opsional),
):
    kartu, berikutnya = umpan(urut, lat, lon, mulai, pengguna.id if pengguna else None)
    return UmpanKeluaran(
        item=[
            KartuUmpanKeluaran(
                nomor=k.laporan.nomor,
                status=k.laporan.status,
                tingkat=k.laporan.tingkat,
                keterangan=_potong(k.laporan.keterangan),
                foto_url=f"/api/foto/{k.foto_id}" if k.foto_id else None,
                dibuat_pada=k.laporan.dibuat_pada,
                kota=k.laporan.kota,
                kecamatan=k.laporan.kecamatan,
                alamat=k.laporan.alamat,
                jumlah_dukungan=k.jumlah_dukungan,
                jarak_m=k.jarak_m,
                simulasi=k.laporan.simulasi,
                ditandai=k.ditandai,
            )
            for k in kartu
        ],
        berikutnya=berikutnya,
    )
