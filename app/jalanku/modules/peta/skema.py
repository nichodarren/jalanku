"""Skema HTTP modul peta."""

from __future__ import annotations

from pydantic import BaseModel


class TitikPetaKeluaran(BaseModel):
    nomor: str
    lat: float
    lon: float
    status: str
    tingkat: str | None
    kota: str | None
    kecamatan: str | None
    jumlah_dukungan: int
    simulasi: bool


class KartuUmpanKeluaran(BaseModel):
    """Kartu umpan "Laporan Warga" (CR #120 R8). Tanpa identitas pelapor (NFR-PRI-01)."""

    nomor: str
    status: str
    tingkat: str | None
    keterangan: str  # dipotong maks. 160 karakter
    foto_url: str | None
    dibuat_pada: str
    kota: str | None
    kecamatan: str | None
    alamat: str | None
    jumlah_dukungan: int
    jarak_m: float | None  # hanya untuk urut=sekitar
    simulasi: bool
    ditandai: bool  # selalu False untuk pengunjung


class UmpanKeluaran(BaseModel):
    item: list[KartuUmpanKeluaran]
    berikutnya: int | None  # nilai `mulai` untuk halaman berikutnya; None bila habis
