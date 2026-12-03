"""Skema HTTP modul statistik."""

from __future__ import annotations

from pydantic import BaseModel, Field


class StatistikInstansi(BaseModel):
    instansi_id: str
    nama_pendek: str
    jumlah_per_status: dict[str, int]
    median_jam_dikerjakan: float | None = Field(description="null bila n < 5 (BR-04)")
    median_jam_selesai: float | None = Field(description="null bila n < 5 (BR-04)")
    n_dikerjakan: int
    n_selesai: int


class MetrikA3(BaseModel):
    """FR-STAT-02 (US-24): metrik hipotesis A3 dari kejadian anonim."""

    n_laporan: int = Field(description="Laporan yang dibuat dalam periode")
    persen_dibuka_pelapor: float | None = Field(
        description="Persen laporan yang halaman statusnya dibuka pelapornya sendiri; null bila n < 5 (BR-04)"
    )
    rata_dukungan: float | None = Field(description="Rata-rata dukungan per laporan; null bila n < 5 (BR-04)")


class StatistikKeluaran(BaseModel):
    label_simulasi: bool = Field(description="True selama petugas diperankan tim (BR-04)")
    periode_hari: int
    persen_diputuskan_ai: float | None
    instansi: list[StatistikInstansi]
    metrik_a3: MetrikA3 | None = Field(default=None, description="US-24 metrik hipotesis A3 (opsional)")


class KejadianMasukan(BaseModel):
    jenis: str = Field(description="buka_status")
    nomor: str
