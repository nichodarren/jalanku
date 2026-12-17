"""Skema HTTP modul laporan. Identitas pelapor TIDAK pernah ada di skema publik (NFR-PRI-01)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class FotoKeluaran(BaseModel):
    id: int
    jenis: str  # bukti | sesudah
    url: str
    hasil_ai: dict | None = None  # hanya untuk pemilik laporan & Admin


class EntriTimelineKeluaran(BaseModel):
    dari_status: str | None
    ke_status: str
    pelaku: str  # ai | admin | petugas | pelapor | sistem
    catatan: str
    waktu: str


class EntriJejakKeluaran(BaseModel):
    ke_status: str
    pelaku: str
    waktu: str
    hash: str


class JejakKeluaran(BaseModel):
    nomor: str
    utuh: bool  # True bila rantai hash timeline cocok (tidak ada entri yang diubah/dihapus)
    entri: list[EntriJejakKeluaran]


class PenilaianMasukan(BaseModel):
    bintang: int = Field(ge=1, le=5)
    komentar: str = Field(default="", max_length=500)


class PenilaianKeluaran(BaseModel):
    bintang: int
    komentar: str
    waktu: str


class BukaUlangMasukan(BaseModel):
    alasan: str = Field(max_length=500)


class StatusKeluaran(BaseModel):
    nomor: str
    status: str


class DetailLaporanKeluaran(BaseModel):
    nomor: str
    status: str
    tingkat: str | None
    lat: float
    lon: float
    kota: str | None
    kecamatan: str | None
    instansi_id: str
    keterangan: str
    diperiksa_oleh: str | None  # ai | admin
    jumlah_dukungan: int
    simulasi: bool
    dibuat_pada: str
    diverifikasi_pada: str | None
    mulai_dikerjakan_pada: str | None
    selesai_pada: str | None
    tindak_lanjut_pada: str | None = None  # CR #120: petugas mengirim tindak lanjut
    estimasi_selesai: str | None = None  # CR #120: tanggal target dari petugas (YYYY-MM-DD)
    alamat: str | None = None  # CR #120 R3: alamat jalan (Nominatim/OSM)
    detail_alamat: str = ""  # CR #120 R3: patokan dari pelapor
    visibilitas: str = "publik"  # CR #120 R5: publik | privat
    penilaian: PenilaianKeluaran | None = None  # CR #120 R11, tanpa identitas
    foto: list[FotoKeluaran]
    timeline: list[EntriTimelineKeluaran]


class TandaKeluaran(BaseModel):
    nomor: str
    ditandai: bool


class LaporanRingkasKeluaran(BaseModel):
    """Baris daftar Ditandai (CR #120 R9)."""

    nomor: str
    status: str
    tingkat: str | None
    kota: str | None
    kecamatan: str | None
    alamat: str | None
    dibuat_pada: str
    foto_url: str | None
    jumlah_dukungan: int
    visibilitas: str
    simulasi: bool
