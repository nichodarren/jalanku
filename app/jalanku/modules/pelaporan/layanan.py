"""Orkestrasi alur warga melapor (UC-02, US-03). Pemilik: M3.

Modul ini hanya merangkai modul lain lewat antarmuka publiknya:
batasi → validasi → wilayah → duplikat (25 m) → ai per foto → keputusan → ``laporan.buat_laporan``.

Diport (logika validasi & urutan langkah) dari jalanku-v0@65db419 ``app/jalanku/reports.py``
(``validasi_data``) dan ``app/jalanku/api.py`` (``POST /api/laporan``), karya Yosua. Penyimpanan
langsung ke DB dan hitungan rate limit lewat SQL diganti dengan ``laporan.buat_laporan`` dan ``core.batasi``.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

from jalanku.core import Konflik, TidakDitemukan, TidakValid, batasi
from jalanku.modules.ai import periksa_foto, putuskan
from jalanku.modules.akun import Pengguna
from jalanku.modules.laporan import (
    MAKS_KETERANGAN,
    PELAKU_AI,
    STATUS_AKTIF,
    STATUS_BELUM,
    STATUS_DITOLAK,
    VISIBILITAS_PUBLIK,
    Laporan,
    LaporanBaru,
    ambil_laporan,
    boleh_dilihat,
    buat_laporan,
    cari_aktif_dekat,
    cari_laporan,
    daftar_foto,
    jumlah_dukungan,
    tambah_dukungan,
)
from jalanku.modules.wilayah import (
    KANAL_LUAR_WILAYAH,
    HasilWilayah,
    Instansi,
    alamat_dari_koordinat,
    tentukan_wilayah,
)

log = logging.getLogger("jalanku.pelaporan")

MAKS_FOTO = 3
MAKS_BYTE_FOTO = 10 * 1024 * 1024
MIN_KETERANGAN = 20  # CR #120 R4: deskripsi wajib seperti JakLapor (keputusan user: min. 20)
BATAS_LAPORAN_PER_JAM = 10
BATAS_DUKUNG_PER_JAM = 60
JENDELA_DETIK = 3600
RADIUS_DUPLIKAT_M = 25
AKURASI_PIN_MAKS_M = 50  # BR-01 c: lebih buruk dari ini → minta konfirmasi pin
SUMBER_LOKASI = ("exif", "gps", "manual")


@dataclass(frozen=True)
class KandidatDuplikat:
    nomor: str
    jarak_m: float
    status: str
    tingkat: str | None
    jumlah_dukungan: int


class DuplikatDitemukan(Exception):  # noqa: N818  (bukan galat domain: membawa data untuk respons 409)
    """Ada laporan aktif ≤ 25 m dan pelapor belum memilih mengabaikannya (BR-02)."""

    def __init__(self, kandidat: list[KandidatDuplikat]):
        super().__init__("Kerusakan ini mungkin sudah dilaporkan.")
        self.kandidat = kandidat


@dataclass(frozen=True)
class HasilKirim:
    laporan: Laporan
    instansi: Instansi
    pesan: str


def _jenis_gambar(data: bytes) -> bool:
    """Tanda tangan berkas JPEG / PNG / WebP. Validasi isi mendalam dilakukan modul laporan (TS-02)."""
    return (
        data.startswith(b"\xff\xd8\xff")
        or data.startswith(b"\x89PNG\r\n\x1a\n")
        or (data[:4] == b"RIFF" and data[8:12] == b"WEBP")
    )


def validasi_masukan(
    foto: list[bytes],
    lat: float,
    lon: float,
    sumber_lokasi: str,
    keterangan: str,
    *,
    setuju_pernyataan: bool,
) -> None:
    """Validasi di server (tidak percaya klien). Lempar ``TidakValid`` (400) dengan pesan bahasa awam.

    Detail alamat (≤ 100) dan jenis laporan (publik/privat) diperiksa domain laporan saat menyimpan.
    """
    if len(foto) < 1:
        raise TidakValid("Tambahkan minimal 1 foto jalan.")
    if len(foto) > MAKS_FOTO:
        raise TidakValid(f"Maksimal {MAKS_FOTO} foto per laporan.")
    for data in foto:
        if len(data) > MAKS_BYTE_FOTO:
            raise TidakValid("Ukuran satu foto maksimal 10 MB.")
        if not _jenis_gambar(data):
            raise TidakValid("File harus berupa foto JPEG, PNG, atau WebP.")
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise TidakValid("Koordinat lokasi tidak valid.")
    if sumber_lokasi not in SUMBER_LOKASI:
        raise TidakValid("Sumber lokasi tidak dikenal.")
    if len(keterangan) < MIN_KETERANGAN:
        raise TidakValid(f"Ceritakan kerusakannya, minimal {MIN_KETERANGAN} karakter.")
    if len(keterangan) > MAKS_KETERANGAN:
        raise TidakValid(f"Keterangan maksimal {MAKS_KETERANGAN} karakter.")
    if not setuju_pernyataan:
        raise TidakValid("Centang pernyataan bahwa laporan Anda benar dan dapat dipertanggungjawabkan.")


def cari_kandidat_duplikat(lat: float, lon: float) -> list[KandidatDuplikat]:
    """BR-02: laporan aktif dalam 25 m, terdekat dulu. Tanpa identitas pelapor.

    Laporan Privat (CR #120 R5) tidak ditawarkan: nomornya tidak boleh diketahui warga lain.
    """
    return [
        KandidatDuplikat(lap.nomor, round(jarak, 1), lap.status, lap.tingkat, jumlah_dukungan(lap.id))
        for lap, jarak in cari_aktif_dekat(lat, lon, RADIUS_DUPLIKAT_M)
        if lap.visibilitas == VISIBILITAS_PUBLIK
    ]


@dataclass(frozen=True)
class PratinjauLokasi:
    wilayah: HasilWilayah
    perlu_konfirmasi_pin: bool
    kanal_luar: tuple[str, str] | None
    duplikat: list[KandidatDuplikat]
    alamat: str | None = None  # CR #120 R3: alamat jalan (Nominatim), None bila belum tersedia


def pratinjau_lokasi(lat: float, lon: float, akurasi_gps: float | None = None) -> PratinjauLokasi:
    """FR-WIL-01/02 + FR-PEL-05: wilayah, Sudin tujuan, kebutuhan konfirmasi pin (BR-01c), duplikat (BR-02).

    Diport dari jalanku-v0@65db419 ``app/jalanku/api.py`` ``POST /api/lokasi`` (karya Yosua).
    """
    wilayah = tentukan_wilayah(lat, lon)
    if not wilayah.di_dalam or wilayah.instansi is None:
        return PratinjauLokasi(wilayah, False, KANAL_LUAR_WILAYAH, [])
    perlu_pin = akurasi_gps is not None and akurasi_gps > AKURASI_PIN_MAKS_M
    # Tanpa menunggu: pin sering digeser; bila jeda Nominatim belum lewat, alamat menyusul di pratinjau berikutnya.
    alamat = alamat_dari_koordinat(lat, lon, tunggu=False)
    return PratinjauLokasi(wilayah, perlu_pin, None, cari_kandidat_duplikat(lat, lon), alamat)


@dataclass(frozen=True)
class HasilDukung:
    nomor: str
    jumlah_dukungan: int
    baru: bool


def dukung_laporan(pengguna: Pengguna, nomor: str) -> HasilDukung:
    """FR-PEL-06: "saya juga mengalami". Satu dukungan per akun per laporan.

    Laporan yang boleh didukung = laporan aktif (BR-02, termasuk yang menunggu verifikasi, karena
    tawaran dukung dari ``pratinjau_lokasi`` bisa menunjuknya). Laporan Ditolak milik orang lain dijawab
    404 seperti nomor yang tidak ada, supaya nomor berurutan tidak membocorkan penolakan (BR-06).

    Diport dari jalanku-v0@65db419
    ``reports.py`` ``dukung`` (karya Yosua); hitungan dukungan lewat SQL diganti antarmuka publik laporan.
    """
    lap = ambil_laporan(nomor)  # 404 bila tidak ada
    # Privat milik orang lain (CR #120 R5) dijawab seperti nomor yang tidak ada. Laporan publik yang masih menunggu
    # verifikasi tetap boleh didukung (tawaran dukung dari pratinjau_lokasi bisa menunjuknya).
    if lap.visibilitas != VISIBILITAS_PUBLIK and not boleh_dilihat(lap, pengguna):
        raise TidakDitemukan("Laporan tidak ditemukan.")
    if lap.status not in STATUS_AKTIF:
        if lap.status == STATUS_DITOLAK and lap.pelapor_id != pengguna.id:
            raise TidakDitemukan("Laporan tidak ditemukan.")
        raise Konflik("Laporan ini tidak bisa didukung (sudah selesai, ditolak, atau digabung).")
    if lap.pelapor_id == pengguna.id:
        raise Konflik("Ini laporan Anda sendiri.")
    batasi(f"dukung:{pengguna.id}", BATAS_DUKUNG_PER_JAM, JENDELA_DETIK, "Batas 60 dukungan per jam tercapai.")
    baru = tambah_dukungan(lap.id, pengguna.id)
    return HasilDukung(lap.nomor, jumlah_dukungan(lap.id), baru)


@dataclass(frozen=True)
class ItemLaporanSaya:
    laporan: Laporan
    foto_id: int | None
    bisa_banding: bool


def laporan_saya(pengguna: Pengguna) -> list[ItemLaporanSaya]:
    """FR-PEL-07: laporan milik pengguna ini saja, terbaru dulu.

    ``bisa_banding``: hanya penolakan oleh AI dan belum pernah dibanding (BR-03: sekali).
    """
    hasil = []
    for lap in cari_laporan(pelapor_id=pengguna.id):
        foto = daftar_foto(lap.id)
        bisa_banding = lap.status == STATUS_DITOLAK and lap.diperiksa_oleh == PELAKU_AI and lap.banding_pada is None
        hasil.append(ItemLaporanSaya(lap, foto[0].id if foto else None, bisa_banding))
    return hasil


def _pesan(laporan: Laporan, instansi: Instansi) -> str:
    if laporan.status == STATUS_BELUM:
        return f"Terima kasih! Laporan Anda sudah diteruskan ke {instansi.nama_pendek}."
    if laporan.status == STATUS_DITOLAK:
        return "AI menilai jalan ini masih baik, jadi laporan tidak diteruskan. Anda bisa mengajukan banding sekali."
    return "Terima kasih! Laporan Anda sedang diperiksa Admin sebelum diteruskan."


def kirim_laporan(
    pengguna: Pengguna,
    foto: list[bytes],
    lat: float,
    lon: float,
    sumber_lokasi: str,
    akurasi_gps: float | None = None,
    keterangan: str = "",
    abaikan_duplikat: bool = False,
    *,
    detail_alamat: str = "",
    visibilitas: str = VISIBILITAS_PUBLIK,
    setuju_pernyataan: bool = False,
) -> HasilKirim:
    """Alur UC-02. Urutan sesuai M3.md; tiap langkah gagal cepat dengan galat domain."""
    batasi(
        f"laporan:{pengguna.id}",
        BATAS_LAPORAN_PER_JAM,
        JENDELA_DETIK,
        "Batas 10 laporan per jam tercapai. Coba lagi nanti.",
    )
    keterangan = keterangan.strip()
    detail_alamat = " ".join(detail_alamat.split())
    validasi_masukan(foto, lat, lon, sumber_lokasi, keterangan, setuju_pernyataan=setuju_pernyataan)

    wilayah = tentukan_wilayah(lat, lon)
    if not wilayah.di_dalam or wilayah.instansi is None:
        nama, url = KANAL_LUAR_WILAYAH
        raise TidakValid(
            f"Lokasi ini di luar wilayah layanan JalanKu (DKI Jakarta daratan). Laporkan lewat {nama} di {url}."
        )

    if not abaikan_duplikat:
        kandidat = cari_kandidat_duplikat(lat, lon)
        if kandidat:
            raise DuplikatDitemukan(kandidat)

    # Alamat dari server (bukan dari klien); boleh None bila Nominatim tidak tersedia.
    alamat = alamat_dari_koordinat(lat, lon, tunggu=True)
    hasil_foto = [periksa_foto(data) for data in foto]
    keputusan = putuskan(hasil_foto)
    laporan = buat_laporan(
        LaporanBaru(
            pelapor_id=pengguna.id,
            lat=lat,
            lon=lon,
            sumber_lokasi=sumber_lokasi,
            kota=wilayah.kota,
            kecamatan=wilayah.kecamatan,
            instansi_id=wilayah.instansi.id,
            foto=foto,
            keputusan_ai=keputusan.keputusan,
            tingkat=keputusan.tingkat,
            hasil_ai=[h.sebagai_dict() for h in keputusan.hasil_foto],
            akurasi_gps=akurasi_gps,
            keterangan=keterangan,
            versi_model=keputusan.versi_model,
            alamat=alamat,
            detail_alamat=detail_alamat,
            visibilitas=visibilitas,
            setuju_pernyataan=setuju_pernyataan,
        )
    )
    log.info("Laporan %s dibuat (status %s)", laporan.nomor, laporan.status)
    return HasilKirim(laporan=laporan, instansi=wilayah.instansi, pesan=_pesan(laporan, wilayah.instansi))
