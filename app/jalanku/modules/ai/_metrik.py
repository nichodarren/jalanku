"""US-22 (FR-AI-03): metrik kinerja AI dan ekspor foto berlabel untuk melatih ulang model.

Data laporan dibaca lewat antarmuka publik ``laporan``. Laporan ``contoh-data`` (simulasi=True) tidak pernah
ikut: keputusan AI-nya dibuat-buat, jadi akan membelokkan metrik dan mencemari data latih.
"""

from __future__ import annotations

import csv
import io
from datetime import timedelta
from tempfile import SpooledTemporaryFile
from typing import IO
from zipfile import ZIP_STORED, ZipFile

from jalanku.core import TidakDitemukan, TidakValid, jalur_berkas, ke_datetime, sekarang
from jalanku.modules.laporan import (
    PELAKU_ADMIN,
    STATUS_DITOLAK,
    STATUS_MENUNGGU,
    Foto,
    Laporan,
    cari_laporan,
    daftar_foto,
    timeline,
)

from .tipe import KELAS_BAIK, KELAS_KURANG_BAIK, KELAS_RUSAK, KEPUTUSAN_DITOLAK, KEPUTUSAN_TERVERIFIKASI

HARI_MIN, HARI_MAKS = 1, 365
SEMUA_LAPORAN = 1_000_000
LABEL_BUKAN_JALAN = "bukan_jalan"
KEPARAHAN = {LABEL_BUKAN_JALAN: 0, KELAS_BAIK: 1, KELAS_KURANG_BAIK: 2, KELAS_RUSAK: 3}
KOLOM_LABEL = ("berkas", "nomor", "label", "kelas_ai", "confidence", "kemiripan", "keputusan_ai", "versi_model")
BATAS_MEMORI = 16 * 1024 * 1024  # arsip lebih besar dari ini ditulis ke berkas sementara


def _laporan_nyata() -> list[Laporan]:
    return [lap for lap in cari_laporan(batas=SEMUA_LAPORAN) if not lap.simulasi]


def _foto_bukti(lap: Laporan) -> list[Foto]:
    return [f for f in daftar_foto(lap.id) if f.jenis == "bukti"]


def _persen(bagian: int, total: int) -> float | None:
    return round(100 * bagian / total, 1) if total else None


def _tebakan(lap: Laporan, ambang_kemiripan: float) -> str | None:
    """Tebakan AI untuk satu laporan: kelas terparah dari fotonya (BR-07), atau None bila AI tidak menilai.

    Foto yang kemiripannya di bawah ambang dianggap ditebak "bukan jalan", karena kelasnya tidak bermakna.
    """
    tebakan = []
    for foto in _foto_bukti(lap):
        hasil = foto.hasil_ai or {}
        if hasil.get("kelas") not in KEPARAHAN:
            continue
        kemiripan = hasil.get("kemiripan")
        asing = kemiripan is not None and kemiripan < ambang_kemiripan
        tebakan.append(LABEL_BUKAN_JALAN if asing else hasil["kelas"])
    return max(tebakan, key=KEPARAHAN.__getitem__, default=None)


def _jumlah_koreksi(lap: Laporan) -> int:
    """Koreksi tingkat (US-21) = entri timeline Admin yang tidak mengubah status."""
    return sum(1 for e in timeline(lap.id) if e.pelaku == PELAKU_ADMIN and e.dari_status == e.ke_status)


def metrik_ai(hari: int, ambang_kemiripan: float) -> dict:
    """Ringkasan kinerja AI untuk laporan nyata yang dibuat dalam ``hari`` terakhir."""
    if not HARI_MIN <= hari <= HARI_MAKS:
        raise TidakValid(f"Periode harus {HARI_MIN}–{HARI_MAKS} hari.")
    batas = ke_datetime(sekarang()) - timedelta(days=hari)
    laporan = [lap for lap in _laporan_nyata() if ke_datetime(lap.dibuat_pada) >= batas]
    otomatis = sum(1 for lap in laporan if lap.keputusan_ai in (KEPUTUSAN_TERVERIFIKASI, KEPUTUSAN_DITOLAK))
    berlabel = [lap for lap in laporan if lap.label_akhir]
    dinilai = [(t, lap.label_akhir) for lap in berlabel if (t := _tebakan(lap, ambang_kemiripan)) is not None]
    banding = [lap for lap in laporan if lap.banding_pada]
    return {
        "periode_hari": hari,
        "jumlah_laporan": len(laporan),
        "persen_diputuskan_ai": _persen(otomatis, len(laporan)),
        "persen_kesepakatan_admin": _persen(sum(1 for tebakan, label in dinilai if tebakan == label), len(dinilai)),
        "banding_diajukan": len(banding),
        "banding_dikabulkan": sum(1 for lap in banding if lap.status not in (STATUS_DITOLAK, STATUS_MENUNGGU)),
        "koreksi_tingkat": sum(_jumlah_koreksi(lap) for lap in berlabel),
    }


def ekspor_berlabel() -> IO[bytes]:
    """Zip berisi foto bukti berlabel Admin dan ``label.csv``. Tanpa identitas, keterangan, atau koordinat."""
    keluaran = SpooledTemporaryFile(max_size=BATAS_MEMORI)  # noqa: SIM115 - ditutup oleh pemanggil
    tabel = io.StringIO()
    penulis = csv.DictWriter(tabel, KOLOM_LABEL, lineterminator="\n")
    penulis.writeheader()
    # JPEG sudah terkompresi, jadi cukup disimpan (ZIP_STORED) supaya hemat CPU.
    with ZipFile(keluaran, "w", compression=ZIP_STORED) as arsip:
        for lap in reversed(_laporan_nyata()):
            if not lap.label_akhir:
                continue
            for i, foto in enumerate(_foto_bukti(lap), start=1):
                try:
                    isi = jalur_berkas(foto.berkas).read_bytes()
                except (TidakDitemukan, OSError):
                    continue  # berkas hilang dari disk: lewati, jangan menggagalkan seluruh ekspor
                hasil = foto.hasil_ai or {}
                nama = f"foto/{lap.nomor}-{i}.jpg"
                arsip.writestr(nama, isi)
                penulis.writerow(
                    {
                        "berkas": nama,
                        "nomor": lap.nomor,
                        "label": lap.label_akhir,
                        "kelas_ai": hasil.get("kelas"),
                        "confidence": hasil.get("confidence"),
                        "kemiripan": hasil.get("kemiripan"),
                        "keputusan_ai": lap.keputusan_ai,
                        "versi_model": lap.versi_model,
                    }
                )
        arsip.writestr("label.csv", tabel.getvalue())
    keluaran.seek(0)
    return keluaran
