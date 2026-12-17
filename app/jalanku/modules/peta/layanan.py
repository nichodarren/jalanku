"""Logika data peta publik (US-15 aktif, US-16 riwayat). Pemilik: M6.

Diport dari jalanku-v0 ``app/jalanku/reports.py::titik_peta`` (karya Yosua), disesuaikan:
data diambil lewat antarmuka publik ``laporan`` (bukan SQL langsung) dan keluaran hanya
field kontrak ``TitikPetaKeluaran``. Identitas pelapor tidak pernah ikut (NFR-PRI-01).
Jumlah dukungan semua titik diambil sekaligus lewat ``jumlah_dukungan_massal`` (CR #23),
bukan satu query per laporan, supaya peta tetap cepat saat titiknya ribuan (NFR-PERF-02).
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import product

from jalanku.core import TidakValid, jarak_meter
from jalanku.modules.laporan import (
    STATUS_BELUM,
    STATUS_SEDANG,
    STATUS_SELESAI,
    STATUS_TINDAK_LANJUT,
    VISIBILITAS_PUBLIK,
    Laporan,
    cari_laporan,
    daftar_foto,
    jumlah_dukungan_massal,
    tanda_massal,
)

STATUS_PER_MODE: dict[str, tuple[str, ...]] = {
    "aktif": (STATUS_BELUM, STATUS_SEDANG, STATUS_TINDAK_LANJUT),  # CR #120: tindak lanjut belum selesai
    "riwayat": (STATUS_SELESAI,),
}
MAKS_NILAI_FILTER = 10
BATAS_TITIK = 5000


def _pecah(nilai: str | None) -> list[str | None]:
    """``"a,b"`` -> ``["a", "b"]`` (maks. 10, tanpa duplikat); kosong -> ``[None]`` artinya tanpa filter."""
    if not nilai:
        return [None]
    daftar = list(dict.fromkeys(v.strip() for v in nilai.split(",") if v.strip()))
    return daftar[:MAKS_NILAI_FILTER] or [None]


def _ke_titik(lap: Laporan, dukungan: int) -> dict:
    return {
        "nomor": lap.nomor,
        "lat": round(lap.lat, 6),
        "lon": round(lap.lon, 6),
        "status": lap.status,
        "tingkat": lap.tingkat,
        "kota": lap.kota,
        "kecamatan": lap.kecamatan,
        "jumlah_dukungan": dukungan,
        "simulasi": lap.simulasi,
    }


def titik_peta(mode: str = "aktif", kota: str | None = None, tingkat: str | None = None) -> list[dict]:
    """Titik bubble peta. ``mode`` aktif = belum/sedang dikerjakan, riwayat = selesai.

    ``kota`` dan ``tingkat`` boleh berisi beberapa nilai dipisah koma (chip filter multi-pilih).
    Urutan: laporan terbaru dulu.
    """
    status = STATUS_PER_MODE[mode]
    terkumpul: dict[str, Laporan] = {}
    for k, t in product(_pecah(kota), _pecah(tingkat)):
        # Laporan Privat (CR #120 R5) tidak pernah tampil di peta publik.
        for lap in cari_laporan(status=status, kota=k, tingkat=t, visibilitas=VISIBILITAS_PUBLIK, batas=BATAS_TITIK):
            terkumpul[lap.nomor] = lap
    urut = sorted(terkumpul.values(), key=lambda lap: lap.id, reverse=True)[:BATAS_TITIK]
    dukungan = jumlah_dukungan_massal([lap.id for lap in urut])
    return [_ke_titik(lap, dukungan[lap.id]) for lap in urut]


# --- Umpan "Laporan Warga" (CR #120 R8, replikasi JakLapor: Di Sekitarmu / Terbaru) ----------------

STATUS_UMPAN = (STATUS_BELUM, STATUS_SEDANG, STATUS_TINDAK_LANJUT, STATUS_SELESAI)
BATAS_HALAMAN = 20
BATAS_AMBIL_UMPAN = 1000  # volume MVP; umpan dihitung di memori dari laporan publik terbaru
RADIUS_SEKITAR_M = 5000
MAKS_POTONGAN = 160


@dataclass(frozen=True)
class KartuUmpan:
    laporan: Laporan
    foto_id: int | None
    jumlah_dukungan: int
    jarak_m: float | None
    ditandai: bool


def _potong(teks: str) -> str:
    teks = " ".join(teks.split())
    return teks if len(teks) <= MAKS_POTONGAN else teks[:MAKS_POTONGAN].rstrip() + "…"


def umpan(
    urut: str = "terbaru",
    lat: float | None = None,
    lon: float | None = None,
    mulai: int = 0,
    pengguna_id: int | None = None,
) -> tuple[list[KartuUmpan], int | None]:
    """Kartu laporan warga + posisi halaman berikutnya (None bila habis).

    ``terbaru``: laporan terbaru dulu. ``sekitar``: dalam ``RADIUS_SEKITAR_M`` dari (lat, lon), terdekat dulu.
    Hanya laporan Publik berstatus umpan (BR-06 + CR #120 R5); identitas pelapor tidak pernah ikut.
    """
    if urut == "sekitar" and (lat is None or lon is None):
        raise TidakValid("Izinkan lokasi untuk melihat laporan di sekitar Anda.")
    daftar = cari_laporan(status=STATUS_UMPAN, visibilitas=VISIBILITAS_PUBLIK, batas=BATAS_AMBIL_UMPAN)
    if urut == "sekitar":
        berjarak = [(lap, jarak_meter(lat, lon, lap.lat, lap.lon)) for lap in daftar]
        berjarak = sorted([b for b in berjarak if b[1] <= RADIUS_SEKITAR_M], key=lambda b: (b[1], -b[0].id))
    else:
        berjarak = [(lap, None) for lap in sorted(daftar, key=lambda lap: lap.id, reverse=True)]
    mulai = max(0, mulai)
    halaman = berjarak[mulai : mulai + BATAS_HALAMAN]
    ids = [lap.id for lap, _ in halaman]
    dukungan = jumlah_dukungan_massal(ids)
    ditandai = tanda_massal(pengguna_id, ids) if pengguna_id is not None else set()
    kartu = []
    for lap, jarak in halaman:
        foto = next((f for f in daftar_foto(lap.id) if f.jenis == "bukti"), None)
        kartu.append(
            KartuUmpan(
                laporan=lap,
                foto_id=foto.id if foto else None,
                jumlah_dukungan=dukungan.get(lap.id, 0),
                jarak_m=round(jarak, 1) if jarak is not None else None,
                ditandai=lap.id in ditandai,
            )
        )
    berikutnya = mulai + BATAS_HALAMAN if mulai + BATAS_HALAMAN < len(berjarak) else None
    return kartu, berikutnya
