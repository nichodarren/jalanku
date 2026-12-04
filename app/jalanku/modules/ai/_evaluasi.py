"""Evaluasi folder berlabel, diadaptasi dari CLI MVP Yosua."""

import csv
import os
import sys
from pathlib import Path
from statistics import median
from tempfile import NamedTemporaryFile
from time import perf_counter

from jalanku.core import GalatDomain
from jalanku.modules import ai

LABEL = ("baik", "kurang_baik", "rusak", "bukan_jalan")


def jalankan(folder: str, csv_path: str | None) -> int:
    """Evaluasi lewat antarmuka publik AI; terbitkan CSV setelah seluruh foto berhasil."""
    sementara = None
    try:
        if not ai.model_aktif():
            raise ValueError("Model AI tidak aktif. Aktifkan model sebelum evaluasi.")
        akar = Path(folder)
        if not akar.is_dir():
            raise ValueError("Folder foto tidak ditemukan.")
        foto = [
            (label, berkas)
            for label in LABEL
            for berkas in sorted((akar / label).glob("*"))
            if berkas.is_file() and berkas.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
        ]
        if not foto:
            raise ValueError("Tidak ada foto. Gunakan FOLDER/baik|kurang_baik|rusak|bukan_jalan/.")
        tujuan = Path(csv_path).resolve() if csv_path else None
        if tujuan and tujuan in {berkas.resolve() for _, berkas in foto}:
            raise ValueError("Tujuan CSV tidak boleh menimpa foto sumber.")
        info = ai.info_model()
        rows = []
        for label, berkas in foto:
            awal = perf_counter()
            hasil = ai.periksa_foto(berkas.read_bytes())
            waktu = (perf_counter() - awal) * 1000
            if hasil.kelas is None or hasil.confidence is None or hasil.kemiripan is None:
                raise ValueError(f"Inferensi gagal pada {label}/{berkas.name}. Evaluasi dihentikan.")
            rows.append(
                {
                    "file": f"{label}/{berkas.name}",
                    "label": label,
                    "prediksi": hasil.kelas,
                    "confidence": hasil.confidence,
                    "kemiripan": hasil.kemiripan,
                    "keputusan": hasil.keputusan,
                    "waktu_ms": waktu,
                    "versi_model": info["versi"],
                }
            )
        if tujuan:
            with NamedTemporaryFile(mode="w", newline="", encoding="utf-8", dir=tujuan.parent, delete=False) as berkas:
                sementara = Path(berkas.name)
                writer = csv.DictWriter(berkas, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            os.replace(sementara, tujuan)
            sementara = None
    except (OSError, ValueError, GalatDomain) as galat:
        print(f"Evaluasi gagal: {galat}", file=sys.stderr)
        return 1
    finally:
        if sementara is not None:
            sementara.unlink(missing_ok=True)

    print(f"Model versi {info['versi']}")
    jalan = [r for r in rows if r["label"] != "bukan_jalan"]
    otomatis = [r for r in jalan if r["keputusan"] != "admin"]
    benar = sum(r["label"] == r["prediksi"] for r in jalan)
    benar_oto = sum(r["label"] == r["prediksi"] for r in otomatis)
    if jalan:
        print(f"Akurasi kelas (semua foto jalan): {benar}/{len(jalan)} = {100 * benar / len(jalan):.1f}%")
        print(f"Diputuskan otomatis: {len(otomatis)}/{len(jalan)} = {100 * len(otomatis) / len(jalan):.1f}%")
    if otomatis:
        print(f"Akurasi keputusan otomatis: {benar_oto}/{len(otomatis)} = {100 * benar_oto / len(otomatis):.1f}%")
    asing = [r for r in rows if r["label"] == "bukan_jalan"]
    print(f"Bukan jalan yang lolos otomatis: {sum(r['keputusan'] != 'admin' for r in asing)}/{len(asing)}")
    admin = sum(r["keputusan"] == "admin" for r in rows)
    print(f"Ke Admin (semua foto): {admin}/{len(rows)} = {100 * admin / len(rows):.1f}%")
    waktu = sorted(r["waktu_ms"] for r in rows)
    print(f"Waktu per foto: median {median(waktu):.2f} ms, p95 {waktu[int(0.95 * (len(waktu) - 1))]:.2f} ms")
    if tujuan:
        print(f"Detail per foto: {tujuan}")
    return 0
