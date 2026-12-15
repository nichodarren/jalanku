"""Evaluasi folder berlabel, diadaptasi dari CLI MVP Yosua."""

import csv
import math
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
        # Dicek sebelum inferensi, supaya folder besar tidak diproses sia-sia.
        if tujuan and not tujuan.parent.is_dir():
            raise ValueError(f"Folder tujuan CSV tidak ditemukan: {tujuan.parent}")
        if tujuan and tujuan in {berkas.resolve() for _, berkas in foto}:
            raise ValueError("Tujuan CSV tidak boleh menimpa foto sumber.")
        info = ai.info_model()
        rows = []
        for label, berkas in foto:
            nama = f"{label}/{berkas.name}"
            data = berkas.read_bytes()  # dibaca sebelum stopwatch: waktu_ms = waktu inferensi saja
            awal = perf_counter()
            try:
                hasil = ai.periksa_foto(data)
            except GalatDomain as galat:
                raise ValueError(f"Foto {nama} tidak bisa diperiksa: {galat}") from galat
            waktu = (perf_counter() - awal) * 1000
            if hasil.kelas is None or hasil.confidence is None or hasil.kemiripan is None:
                raise ValueError(f"Inferensi gagal pada {nama}. Evaluasi dihentikan.")
            rows.append(
                {
                    "file": nama,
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
    p95 = waktu[math.ceil(0.95 * len(waktu)) - 1]  # nearest-rank
    print(f"Waktu per foto: median {median(waktu):.2f} ms, p95 {p95:.2f} ms")
    if tujuan:
        print(f"Detail per foto: {tujuan}")
    return 0
