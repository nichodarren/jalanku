"""Pemeriksaan foto dan keputusan AI (FR-AI-01, FR-AI-02, BR-07).

STUB (baseline 19 Nov 2026): model belum dipasang, jadi berperilaku seperti "model tidak aktif"
(NFR-REL-02): setiap foto → ke Admin, setiap laporan → ``tidak_aktif`` → Menunggu Verifikasi.

Pekerjaan M4:
- US-05: port model dari jalanku-v0 branch trial/mvp-v2 (``app/jalanku/model/`` + ``app/jalanku/ai.py``)
  ke ``modules/ai/model/`` dan ``modules/ai/_model.py``; isi ``periksa_foto``.
- Threshold: ``pengaturan().ai_threshold_confidence`` / ``ai_threshold_kemiripan`` menimpa nilai di model.
"""

from __future__ import annotations

from jalanku.core import pengaturan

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


def model_aktif() -> bool:
    return False  # STUB: TODO(US-05) True bila pengaturan().ai_aktif dan model berhasil dimuat


def periksa_foto(data: bytes) -> HasilFoto:
    # TODO(US-05): praproses + inferensi ONNX + classifier + kemiripan.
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
    cfg = pengaturan()
    return {
        "aktif": model_aktif(),
        "versi": None,
        "threshold_confidence": cfg.ai_threshold_confidence or T_CONF_BAWAAN,
        "threshold_kemiripan": cfg.ai_threshold_kemiripan or T_MIRIP_BAWAAN,
    }
