"""Statistik per Sudin (US-23, FR-STAT-01, BR-04) dan metrik hipotesis A3 (US-24, FR-STAT-02). Pemilik: M5.

Data laporan diambil lewat antarmuka publik ``laporan.cari_laporan`` (bukan query tabel laporan) dan
daftar instansi lewat ``wilayah.daftar_instansi``. Waktu tunggu dihitung dari saat terverifikasi.

Metrik A3 memakai tabel milik modul ini, ``statistik_kejadian``, yang TIDAK menyimpan identitas pengguna:
hanya jenis kejadian, ``laporan_id``, penanda ``oleh_pelapor`` (0/1), dan waktu.
"""

from __future__ import annotations

import statistics
from datetime import timedelta

from jalanku.core import TidakValid, ke_datetime, koneksi, sekarang, transaksi
from jalanku.modules.akun import Pengguna
from jalanku.modules.laporan import (
    STATUS_BELUM,
    STATUS_SEDANG,
    STATUS_SELESAI,
    Laporan,
    ambil_untuk_penonton,
    cari_laporan,
    jumlah_dukungan_massal,
)
from jalanku.modules.wilayah import daftar_instansi

N_MINIMUM = 5  # BR-04: median hanya bila n >= 5
HARI_MIN, HARI_MAKS = 1, 365
STATUS_DIHITUNG = (STATUS_BELUM, STATUS_SEDANG, STATUS_SELESAI)
KEPUTUSAN_OTOMATIS = ("terverifikasi", "ditolak")
SEMUA_LAPORAN = 1_000_000  # batas atas cari_laporan; volume MVP jauh di bawah ini
LABEL_SIMULASI = True  # BR-04: selama petugas diperankan tim proyek
JENIS_BUKA_STATUS = "buka_status"


def _jam(mulai: str, akhir: str) -> float:
    return (ke_datetime(akhir) - ke_datetime(mulai)).total_seconds() / 3600


def _median(nilai: list[float]) -> float | None:
    return round(statistics.median(nilai), 1) if len(nilai) >= N_MINIMUM else None


def _ringkas_instansi(instansi_id: str, nama_pendek: str, laporan: list[Laporan]) -> dict:
    dikerjakan = [
        _jam(lap.diverifikasi_pada, lap.mulai_dikerjakan_pada or lap.selesai_pada)
        for lap in laporan
        if lap.mulai_dikerjakan_pada or lap.selesai_pada
    ]
    selesai = [_jam(lap.diverifikasi_pada, lap.selesai_pada) for lap in laporan if lap.selesai_pada]
    return {
        "instansi_id": instansi_id,
        "nama_pendek": nama_pendek,
        "jumlah_per_status": {s: sum(1 for lap in laporan if lap.status == s) for s in STATUS_DIHITUNG},
        "median_jam_dikerjakan": _median(dikerjakan),
        "median_jam_selesai": _median(selesai),
        "n_dikerjakan": len(dikerjakan),
        "n_selesai": len(selesai),
    }


def statistik(hari: int = 30) -> dict:
    """Ringkasan publik per Sudin untuk laporan yang terverifikasi dalam ``hari`` terakhir."""
    if not HARI_MIN <= hari <= HARI_MAKS:
        raise TidakValid(f"Periode harus {HARI_MIN}–{HARI_MAKS} hari.")
    batas = ke_datetime(sekarang()) - timedelta(days=hari)
    semua = cari_laporan(batas=SEMUA_LAPORAN)

    # Persen AI dan metrik A3 hanya dari laporan nyata: laporan `contoh-data` (simulasi=True) tidak pernah
    # dibuka pelapornya dan keputusan AI-nya dibuat-buat, jadi akan membelokkan angka di laporan/PKM.
    dalam_periode = [lap for lap in semua if not lap.simulasi and ke_datetime(lap.dibuat_pada) >= batas]
    otomatis = sum(1 for lap in dalam_periode if lap.keputusan_ai in KEPUTUSAN_OTOMATIS)
    persen_ai = round(100 * otomatis / len(dalam_periode), 1) if dalam_periode else None

    terverifikasi = [
        lap
        for lap in semua
        if lap.diverifikasi_pada and lap.status in STATUS_DIHITUNG and ke_datetime(lap.diverifikasi_pada) >= batas
    ]
    instansi = [
        _ringkas_instansi(i.id, i.nama_pendek, [lap for lap in terverifikasi if lap.instansi_id == i.id])
        for i in daftar_instansi()
        if i.kota is not None  # hanya Sudin; Dinas provinsi tidak menangani laporan langsung
    ]
    return {
        "label_simulasi": LABEL_SIMULASI,
        "periode_hari": hari,
        "persen_diputuskan_ai": persen_ai,
        "instansi": instansi,
        "metrik_a3": metrik_a3(dalam_periode),
    }


# --- US-24: kejadian anonim & metrik hipotesis A3 ------------------------------------------------


def _simpan_kejadian(jenis: str, laporan_id: int, oleh_pelapor: bool) -> None:
    with transaksi() as kon:
        kon.execute(
            "INSERT INTO statistik_kejadian (jenis, laporan_id, oleh_pelapor, waktu) VALUES (?, ?, ?, ?)",
            (jenis, laporan_id, int(oleh_pelapor), sekarang()),
        )


def catat_kejadian(jenis: str, nomor: str, pengguna: Pengguna | None) -> None:
    """Catat bahwa halaman status laporan dibuka. Yang disimpan hanya apakah pembukanya pelapornya sendiri.

    Laporan yang tidak boleh dilihat penonton ini dianggap tidak ada (404, BR-06), jadi endpoint ini
    tidak bisa dipakai untuk menebak keberadaan laporan yang ditolak milik orang lain.
    """
    if jenis != JENIS_BUKA_STATUS:
        raise TidakValid(f"Jenis kejadian harus {JENIS_BUKA_STATUS}.")
    lap = ambil_untuk_penonton(nomor.strip().upper(), pengguna)
    oleh_pelapor = pengguna is not None and lap.pelapor_id == pengguna.id
    _simpan_kejadian(JENIS_BUKA_STATUS, lap.id, oleh_pelapor)


def metrik_a3(laporan: list[Laporan]) -> dict:
    """Dua metrik FR-STAT-02 untuk ``laporan`` (laporan yang dibuat dalam periode).

    1. Persen laporan yang halaman statusnya pernah dibuka pelapornya sendiri (kejadian ``buka_status``
       dengan ``oleh_pelapor = 1``). Pembukaan sebelum US-24 aktif tidak tercatat.
    2. Rata-rata dukungan per laporan.
    Keduanya ``None`` bila laporan < N_MINIMUM (BR-04). Penyebut diambil dari ``laporan.cari_laporan``,
    bukan dari kejadian ``laporan_dibuat``, sehingga tidak perlu pelanggan kejadian baru di main.py.
    """
    n = len(laporan)
    if n < N_MINIMUM:
        return {"n_laporan": n, "persen_dibuka_pelapor": None, "rata_dukungan": None}
    kon = koneksi()
    try:
        dibuka = {
            b[0]
            for b in kon.execute(
                "SELECT DISTINCT laporan_id FROM statistik_kejadian WHERE jenis = ? AND oleh_pelapor = 1",
                (JENIS_BUKA_STATUS,),
            )
        }
    finally:
        kon.close()
    ids = [lap.id for lap in laporan]
    dukungan = jumlah_dukungan_massal(ids)
    return {
        "n_laporan": n,
        "persen_dibuka_pelapor": round(100 * sum(1 for i in ids if i in dibuka) / n, 1),
        "rata_dukungan": round(sum(dukungan.values()) / n, 2),
    }
