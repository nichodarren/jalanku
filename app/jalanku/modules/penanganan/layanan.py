"""Logika dashboard petugas: US-18 (laporan wilayahnya), US-19 (ubah status + foto), US-20 (prioritas). Pemilik: M6.

Diport dari jalanku-v0 ``app/jalanku/reports.py`` (karya Yosua): ``daftar_petugas``, ``berwenang``,
``ubah_status_petugas``, ``skor_prioritas``. Disesuaikan: data lewat antarmuka publik ``laporan`` (bukan SQL
langsung), wilayah dicek dengan ``wilayah.boleh_menangani`` yang sama untuk melihat dan mengubah (NFR-SEC-01),
perubahan status hanya lewat ``laporan.ubah_status`` (BR-03), dan skor berupa satu angka sesuai kontrak.
US-31: foto setelah perbaikan diperiksa ``ai.periksa_foto``; hasilnya disimpan publik bersama fotonya.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from jalanku.core import TidakBerhak, TidakDitemukan, TidakValid, ke_datetime, pengaturan, sekarang
from jalanku.modules.ai import FOTO_ADMIN, KELAS_BAIK, HasilFoto, periksa_foto
from jalanku.modules.akun import Pengguna
from jalanku.modules.laporan import (
    PELAKU_PETUGAS,
    STATUS_BELUM,
    STATUS_SEDANG,
    STATUS_SELESAI,
    STATUS_TINDAK_LANJUT,
    URUTAN_TINGKAT,
    Laporan,
    ambil_laporan,
    atur_estimasi,
    cari_laporan,
    jumlah_dukungan_massal,
    ubah_status,
)
from jalanku.modules.wilayah import ID_DINAS, ambil_instansi, boleh_menangani

STATUS_DASHBOARD = (STATUS_BELUM, STATUS_SEDANG, STATUS_TINDAK_LANJUT, STATUS_SELESAI)
# CR #120 (replikasi JakLapor): petugas mengirim Tindak Lanjut; Selesai ditetapkan Admin setelah validasi.
STATUS_TUJUAN = (STATUS_SEDANG, STATUS_TINDAK_LANJUT)
URUTAN = ("waktu", "prioritas")
BATAS_DAFTAR = 2000  # dipotong SETELAH filter wilayah dan urut waktu verifikasi
BATAS_AMBIL = 100_000  # pengaman query; satu kota jauh di bawah angka ini
PESAN_FOTO_WAJIB = "Lampirkan foto setelah perbaikan."
ALASAN_AI_GAGAL = "Pemeriksaan otomatis sedang bermasalah. Foto akan diperiksa Admin."

log = logging.getLogger(__name__)

# BR-05 (srs.md): skor = 3 x tingkat (Kurang Baik 1, Rusak 2) + 0,5 x min(dukungan, 10)
#                       + 0,2 x min(umur hari sejak terverifikasi, 14). Bobot ditampilkan ke petugas di #/petugas.
BOBOT = {"tingkat": 3.0, "dukungan": 0.5, "dukungan_maks": 10, "umur": 0.2, "umur_maks_hari": 14}
DETIK_PER_HARI = 86_400


def skor_prioritas(tingkat: str | None, dukungan: int, umur_hari: float) -> float:
    """BR-05 sebagai fungsi murni. Tingkat tidak dikenal dihitung 0, umur negatif dihitung 0."""
    nilai = (
        BOBOT["tingkat"] * URUTAN_TINGKAT.get(tingkat or "", 0)
        + BOBOT["dukungan"] * min(max(dukungan, 0), BOBOT["dukungan_maks"])
        + BOBOT["umur"] * min(max(umur_hari, 0.0), BOBOT["umur_maks_hari"])
    )
    return round(nilai, 2)


def _utc(iso: str) -> datetime:
    waktu = ke_datetime(iso)
    return waktu if waktu.tzinfo else waktu.replace(tzinfo=UTC)  # data lama tanpa zona dianggap UTC


def umur_hari(diverifikasi_pada: str | None, kini: str) -> float:
    """Hari sejak laporan terverifikasi; 0 bila belum ada waktunya."""
    if not diverifikasi_pada:
        return 0.0
    return (_utc(kini) - _utc(diverifikasi_pada)).total_seconds() / DETIK_PER_HARI


def _instansi(pengguna: Pengguna) -> str:
    if not pengguna.instansi_id:
        raise TidakBerhak("Akun petugas belum terhubung ke instansi. Hubungi Admin.")
    return pengguna.instansi_id


def _ke_item(lap: Laporan, dukungan: int, kini: str) -> dict:
    return {
        "nomor": lap.nomor,
        "status": lap.status,
        "tingkat": lap.tingkat,
        "lat": lap.lat,
        "lon": lap.lon,
        "kota": lap.kota,
        "kecamatan": lap.kecamatan,
        "jumlah_dukungan": dukungan,
        "diverifikasi_pada": lap.diverifikasi_pada,
        "estimasi_selesai": lap.estimasi_selesai,
        "skor_prioritas": skor_prioritas(lap.tingkat, dukungan, umur_hari(lap.diverifikasi_pada, kini)),
    }


def daftar_laporan(pengguna: Pengguna, status: str | None = None, urut: str = "waktu") -> list[dict]:
    """US-18: laporan terverifikasi di wilayah instansi petugas (DINAS_BM: semua wilayah).

    Menunggu verifikasi dan Ditolak tidak pernah tampil. Urutan ``waktu`` = terverifikasi terbaru dulu.
    Urutan ``prioritas`` (US-20) = skor BR-05 tertinggi dulu; skor sama = yang terverifikasi lebih lama dulu.
    """
    instansi_id = _instansi(pengguna)
    if status is not None and status not in STATUS_DASHBOARD:
        raise TidakValid("Filter status tidak dikenal.")
    if urut not in URUTAN:
        raise TidakValid("Urutan tidak dikenal (pakai waktu atau prioritas).")
    kota = None
    if instansi_id != ID_DINAS:
        try:
            kota = ambil_instansi(instansi_id).kota
        except TidakDitemukan:
            return []
    # Wilayah disaring di query dulu, baru diurutkan dan dipotong. Kalau batas dipasang di query
    # lintas wilayah, laporan kota lain yang lebih baru bisa menghabiskan jatah (review PR #37).
    hasil = [
        lap
        for lap in cari_laporan(status=status or STATUS_DASHBOARD, kota=kota, batas=BATAS_AMBIL)
        if boleh_menangani(instansi_id, lap.kota)
    ]
    # Dukungan diambil sekaligus (satu query per 500 id), bukan per laporan (lanjutan CR #23).
    dukungan = jumlah_dukungan_massal([lap.id for lap in hasil])
    kini = sekarang()
    pasangan = [(lap, _ke_item(lap, dukungan[lap.id], kini)) for lap in hasil]
    if urut == "prioritas":
        pasangan.sort(key=lambda p: (-p[1]["skor_prioritas"], p[0].diverifikasi_pada or "", p[0].id))
    else:
        pasangan.sort(key=lambda p: (p[0].diverifikasi_pada or "", p[0].id), reverse=True)
    return [item for _, item in pasangan[:BATAS_DAFTAR]]


def perlu_ditinjau(hasil: HasilFoto) -> bool:
    """US-31: Admin perlu meninjau bila AI tidak yakin jalan sudah baik (kelas lain, ragu, atau model mati)."""
    return hasil.kelas != KELAS_BAIK or hasil.keputusan == FOTO_ADMIN


def _verifikasi_foto_sesudah(foto: bytes) -> dict:
    """Periksa foto setelah perbaikan. Galat AI tidak boleh menggagalkan Selesai: dianggap perlu ditinjau."""
    try:
        hasil = periksa_foto(foto)
    except Exception:
        log.exception("Pemeriksaan AI foto setelah perbaikan gagal")
        hasil = HasilFoto(kelas=None, confidence=None, kemiripan=None, keputusan=FOTO_ADMIN, alasan=ALASAN_AI_GAGAL)
    return {**hasil.sebagai_dict(), "perlu_ditinjau": perlu_ditinjau(hasil)}


def ubah_status_petugas(pengguna: Pengguna, nomor: str, ke: str, catatan: str = "", foto: bytes | None = None) -> dict:
    """US-19: petugas menandai Sedang Dikerjakan / mengirim Tindak Lanjut (CR #120). US-31: foto tindak lanjut diperiksa AI.

    Urutan cek: tujuan sah, laporan ada (404), wilayah (403), foto wajib saat Tindak Lanjut (400), baru AI.
    Wilayah dicek sebelum foto supaya petugas wilayah lain tidak mendapat petunjuk apa pun, dan
    sebelum AI supaya permintaan yang ditolak tidak memakai model.
    Syarat transisi ditegakkan ``laporan.ubah_status`` (409). Selesai hanya lewat validasi Admin (modul moderasi).
    """
    instansi_id = _instansi(pengguna)
    if ke not in STATUS_TUJUAN:
        raise TidakValid("Status tujuan hanya boleh Sedang dikerjakan atau Tindak lanjut.")
    lap = ambil_laporan(nomor)
    if not boleh_menangani(instansi_id, lap.kota):
        raise TidakBerhak("Laporan ini bukan wilayah instansi Anda.")
    if ke == STATUS_TINDAK_LANJUT and not foto and pengaturan().wajib_foto_selesai:
        raise TidakValid(PESAN_FOTO_WAJIB)
    verifikasi = _verifikasi_foto_sesudah(foto) if ke == STATUS_TINDAK_LANJUT and foto else None
    baru = ubah_status(
        nomor,
        ke,
        PELAKU_PETUGAS,
        pengguna_id=pengguna.id,
        catatan=catatan.strip(),
        foto_sesudah=foto or None,
        hasil_ai_sesudah=verifikasi,  # disimpan bersama foto sesudah, tampil publik di detail laporan
    )
    return {"nomor": baru.nomor, "status": baru.status, "verifikasi_foto": verifikasi}


def atur_estimasi_petugas(pengguna: Pengguna, nomor: str, tanggal: str, catatan: str = "") -> dict:
    """CR #120 (JakLapor: Estimasi): petugas wilayahnya menetapkan tanggal target penyelesaian."""
    instansi_id = _instansi(pengguna)
    lap = ambil_laporan(nomor)
    if not boleh_menangani(instansi_id, lap.kota):
        raise TidakBerhak("Laporan ini bukan wilayah instansi Anda.")
    baru = atur_estimasi(nomor, tanggal, pengguna.id, catatan)
    return {"nomor": baru.nomor, "status": baru.status, "estimasi_selesai": baru.estimasi_selesai}
