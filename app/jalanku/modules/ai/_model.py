"""Inferensi CPU EfficientNet-B0 dan kepala klasifikasi dari MVP JalanKu."""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from .tipe import FOTO_ADMIN, FOTO_TERIMA, FOTO_TOLAK, KELAS_BAIK, KELAS_KURANG_BAIK, KELAS_RUSAK, HasilFoto


def putuskan_foto(kelas: str, confidence: float, kemiripan: float, t_conf: float, t_mirip: float) -> tuple[str, str]:
    """Periksa kemiripan dulu agar foto asing tetap ditinjau Admin."""
    yakin = ">99%" if confidence >= 0.995 else f"{confidence:.0%}"
    if kemiripan < t_mirip:
        return FOTO_ADMIN, "Foto tidak dikenali sebagai permukaan jalan, perlu dicek Admin."
    if confidence < t_conf:
        return FOTO_ADMIN, f"AI kurang yakin ({yakin}), perlu dicek Admin."
    if kelas == KELAS_BAIK:
        return FOTO_TOLAK, f"Jalan tampak baik (keyakinan AI {yakin})."
    return FOTO_TERIMA, f"Jalan tampak {kelas.replace('_', ' ')} (keyakinan AI {yakin})."


class ModelONNX:
    def __init__(self, folder: Path):
        import onnxruntime as ort

        kepala = json.loads((folder / "kepala.json").read_text(encoding="utf-8"))
        self.kelas = tuple(kepala["kelas"])
        if self.kelas != (KELAS_BAIK, KELAS_KURANG_BAIK, KELAS_RUSAK):
            raise ValueError("Kelas model tidak sesuai kontrak")
        self.versi = kepala["versi"]
        self.t_conf = float(kepala["threshold_confidence"])
        self.t_mirip = float(kepala["threshold_kemiripan"])
        self.ukuran = int(kepala["ukuran_input"])
        self.mean = np.asarray(kepala["mean"], dtype=np.float32)
        self.std = np.asarray(kepala["std"], dtype=np.float32)
        self.mu = np.asarray(kepala["mu"], dtype=np.float32)
        self.sd = np.asarray(kepala["sd"], dtype=np.float32)
        self.coef = np.asarray(kepala["coef"], dtype=np.float32)
        self.intercept = np.asarray(kepala["intercept"], dtype=np.float32)
        self.referensi = np.load(folder / "referensi_fitur.npy", allow_pickle=False)
        opsi = ort.SessionOptions()
        opsi.intra_op_num_threads = 2
        self.sesi = ort.InferenceSession(
            str(folder / "backbone_efficientnet_b0.onnx"), sess_options=opsi, providers=["CPUExecutionProvider"]
        )

    def analisis(self, gambar: Image.Image, t_conf: float, t_mirip: float) -> HasilFoto:
        """Jalankan satu inferensi; backbone sudah merata-ratakan fitur asli dan cermin."""
        rgb = (
            ImageOps.exif_transpose(gambar).convert("RGB").resize((self.ukuran, self.ukuran), Image.Resampling.BICUBIC)
        )
        piksel = (np.asarray(rgb, dtype=np.float32) / 255.0 - self.mean) / self.std
        fitur = self.sesi.run(None, {"gambar": piksel.transpose(2, 0, 1)[None]})[0][0]
        logit = self.coef @ ((fitur - self.mu) / self.sd) + self.intercept
        eksponen = np.exp(logit - logit.max())
        peluang = eksponen / eksponen.sum()
        i = int(peluang.argmax())
        confidence = float(peluang[i])
        kemiripan = float((self.referensi @ (fitur / (np.linalg.norm(fitur) + 1e-12))).max())
        kelas = self.kelas[i]
        keputusan, alasan = putuskan_foto(kelas, confidence, kemiripan, t_conf, t_mirip)
        return HasilFoto(
            kelas, confidence, kemiripan, keputusan, alasan, dict(zip(self.kelas, map(float, peluang), strict=True))
        )
