"""Pemeriksaan foto dengan model ONNX dan fallback Admin (BR-07)."""

from __future__ import annotations

import io
import logging
from pathlib import Path

from PIL import Image

from jalanku.core import TidakValid, pengaturan

from ._model import ModelONNX
from .tipe import (
    FOTO_ADMIN,
    FOTO_TERIMA,
    FOTO_TOLAK,
    KELAS_KURANG_BAIK,
    KELAS_RUSAK,
    KEPUTUSAN_DITOLAK,
    KEPUTUSAN_PERLU_ADMIN,
    KEPUTUSAN_TERVERIFIKASI,
    KEPUTUSAN_TIDAK_AKTIF,
    HasilFoto,
    KeputusanAI,
)

T_CONF_BAWAAN = 0.80
T_MIRIP_BAWAAN = 0.708


def _muat_model(folder: Path) -> ModelONNX | None:
    try:
        return ModelONNX(folder)
    except Exception:
        logging.getLogger(__name__).exception("Model AI gagal dimuat; foto akan diperiksa Admin.")
        return None


_MODEL = _muat_model(Path(__file__).with_name("model")) if pengaturan().ai_aktif else None


def model_aktif() -> bool:
    """True bila model berhasil dimuat dan diizinkan oleh konfigurasi."""
    return pengaturan().ai_aktif and _MODEL is not None


def periksa_foto(data: bytes) -> HasilFoto:
    """Periksa satu foto atau arahkan ke Admin bila inferensi gagal."""
    if model_aktif() and _MODEL is not None:
        try:
            with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as gambar:
                if gambar.width * gambar.height > 40_000_000:
                    raise TidakValid("Resolusi foto terlalu besar.")
                info = info_model()
                gambar.load()
                try:
                    return _MODEL.analisis(gambar, info["threshold_confidence"], info["threshold_kemiripan"])
                except Exception:
                    logging.getLogger(__name__).exception("Inferensi AI gagal; foto akan diperiksa Admin.")
        except (OSError, Image.DecompressionBombError, SyntaxError) as galat:
            raise TidakValid("Foto tidak bisa dibaca. Gunakan JPEG, PNG, atau WebP.") from galat
    return HasilFoto(
        kelas=None,
        confidence=None,
        kemiripan=None,
        keputusan=FOTO_ADMIN,
        alasan="Pemeriksaan otomatis sedang tidak aktif. Foto akan diperiksa Admin.",
    )


def putuskan(hasil: list[HasilFoto]) -> KeputusanAI:
    """Gabungkan keputusan per foto sesuai BR-07, dengan prioritas pada foto yang diterima."""
    model = info_model()
    keputusan = KEPUTUSAN_TIDAK_AKTIF
    tingkat = None
    if model["aktif"]:
        kelas_diterima = {foto.kelas for foto in hasil if foto.keputusan == FOTO_TERIMA}
        if kelas_diterima & {KELAS_RUSAK, KELAS_KURANG_BAIK}:
            keputusan = KEPUTUSAN_TERVERIFIKASI
            tingkat = KELAS_RUSAK if KELAS_RUSAK in kelas_diterima else KELAS_KURANG_BAIK
        elif hasil and all(foto.keputusan == FOTO_TOLAK for foto in hasil):
            keputusan = KEPUTUSAN_DITOLAK
        else:
            keputusan = KEPUTUSAN_PERLU_ADMIN
    return KeputusanAI(keputusan=keputusan, tingkat=tingkat, hasil_foto=list(hasil), versi_model=model["versi"])


def info_model() -> dict:
    """Laporkan versi aktif dan threshold efektif, termasuk override bernilai nol."""
    cfg = pengaturan()
    return {
        "aktif": model_aktif(),
        "versi": _MODEL.versi if model_aktif() and _MODEL else None,
        "threshold_confidence": cfg.ai_threshold_confidence
        if cfg.ai_threshold_confidence is not None
        else (_MODEL.t_conf if _MODEL else T_CONF_BAWAAN),
        "threshold_kemiripan": cfg.ai_threshold_kemiripan
        if cfg.ai_threshold_kemiripan is not None
        else (_MODEL.t_mirip if _MODEL else T_MIRIP_BAWAAN),
    }
