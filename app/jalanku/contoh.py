"""Data contoh BERLABEL SIMULASI untuk mengembangkan modul tanpa menunggu modul lain.

Semua laporan dibuat dengan ``simulasi=True`` dan foto bertuliskan "SIMULASI". Tidak boleh dipakai
sebagai bukti hasil uji (aturan integritas: CONTRIBUTING.md). Hanya memakai antarmuka publik modul.
"""

from __future__ import annotations

import io
import math
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from jalanku.core import GalatDomain, TidakValid, pengaturan
from jalanku.modules import laporan, wilayah
from jalanku.modules.akun import layanan as _akun_dev  # masuk_dev hanya untuk dev/test

_LEBAR, _TINGGI = 800, 600


def _foto_simulasi(teks: str, *, sesudah: bool = False, benih: int = 0) -> bytes:
    """Ilustrasi jalan sintetis (bukan foto asli): aspal + marka + lubang, atau tambalan bila ``sesudah``.

    Selalu bertuliskan "SIMULASI" besar di pojok, supaya tidak pernah bisa disangka bukti nyata.
    """
    acak = random.Random(benih)  # noqa: S311 - bukan kriptografi
    aspal = Image.effect_noise((_LEBAR, _TINGGI), 22).convert("RGB")
    dasar = Image.new("RGB", (_LEBAR, _TINGGI), (92, 94, 98))
    gambar = Image.blend(dasar, aspal, 0.22).filter(ImageFilter.GaussianBlur(0.6))
    gores = ImageDraw.Draw(gambar, "RGBA")
    # Marka tengah putus-putus dalam perspektif (menyempit ke atas).
    for k in range(5):
        y0, y1 = 80 + k * 110, 140 + k * 110
        lebar0, lebar1 = 4 + k * 3, 6 + k * 3
        gores.polygon(
            [(400 - lebar0, y0), (400 + lebar0, y0), (400 + lebar1, y1), (400 - lebar1, y1)], fill=(236, 236, 228, 230)
        )
    cx, cy = acak.randint(230, 330), acak.randint(330, 430)
    if sesudah:
        # Tambalan aspal baru: lebih gelap dan rata, tepi lurus.
        gores.rounded_rectangle((cx - 150, cy - 85, cx + 150, cy + 85), radius=18, fill=(58, 60, 64, 255))
    else:
        # Lubang: poligon tak beraturan gelap dengan bibir lebih terang.
        titik = []
        for i in range(18):
            sudut = 2 * math.pi * i / 18
            r = acak.uniform(0.75, 1.0)
            titik.append((cx + math.cos(sudut) * 135 * r, cy + math.sin(sudut) * 70 * r))
        gores.polygon([(x, y - 6) for x, y in titik], fill=(150, 150, 146, 255))
        gores.polygon(titik, fill=(34, 34, 36, 255))
    huruf = ImageFont.load_default(size=40)
    kecil = ImageFont.load_default(size=24)
    gores.rounded_rectangle((24, 24, 260, 84), radius=30, fill=(0, 0, 0, 170))
    gores.text((44, 31), "SIMULASI", font=huruf, fill=(255, 255, 255))
    gores.text((28, 96), teks, font=kecil, fill=(255, 255, 255, 220))
    buf = io.BytesIO()
    gambar.save(buf, "JPEG", quality=78)
    return buf.getvalue()


# Titik yang pasti di dalam DKI Jakarta, dipakai untuk mengecek data wilayah sebelum membuat apa pun.
_MONAS = (-6.1754, 106.8272)


class DataBelumSiap(Exception):
    """Data pendukung (mis. batas kecamatan) belum disiapkan; pesannya berisi cara menyiapkannya."""


def _pastikan_wilayah_siap() -> None:
    try:
        wilayah.tentukan_wilayah(*_MONAS)
    except GalatDomain as galat:
        raise DataBelumSiap(str(galat)) from galat


def buat_contoh_data(jumlah: int = 30, benih: int = 7) -> list[str]:
    """Buat laporan SIMULASI. Melempar ``DataBelumSiap`` SEBELUM ada akun/laporan yang dibuat bila
    data wilayah belum siap, supaya perintah bisa diulang dengan bersih setelah data disiapkan."""
    if pengaturan().produksi:
        raise TidakValid("Data contoh tidak boleh dibuat di produksi.")
    _pastikan_wilayah_siap()
    acak = random.Random(benih)  # noqa: S311 - bukan kriptografi
    pelapor, _ = _akun_dev.masuk_dev("warga.simulasi@contoh.test", "pelapor", nama="Warga Simulasi")
    petugas, _ = _akun_dev.masuk_dev(
        "petugas.simulasi@contoh.test", "petugas", instansi_id="DINAS_BM", nama="Petugas Simulasi"
    )
    nomor = []
    for i in range(jumlah):
        lat = acak.uniform(-6.30, -6.12)
        lon = acak.uniform(106.72, 106.94)
        w = wilayah.tentukan_wilayah(lat, lon)
        if not w.di_dalam or w.instansi is None:
            continue
        yakin = acak.random() < 0.7
        lap = laporan.buat_laporan(
            laporan.LaporanBaru(
                pelapor_id=pelapor.id,
                lat=lat,
                lon=lon,
                sumber_lokasi=acak.choice(["exif", "gps", "manual"]),
                kota=w.kota,
                kecamatan=w.kecamatan,
                instansi_id=w.instansi.id,
                foto=[_foto_simulasi(f"contoh {i + 1}", benih=i)],
                keputusan_ai="terverifikasi" if yakin else "perlu_admin",
                tingkat=acak.choice([laporan.TINGKAT_KURANG_BAIK, laporan.TINGKAT_RUSAK]) if yakin else None,
                keterangan="Data simulasi untuk pengembangan",
                simulasi=True,
            )
        )
        if lap.status == laporan.STATUS_BELUM and acak.random() < 0.4:
            lap = laporan.ubah_status(lap.nomor, laporan.STATUS_SEDANG, laporan.PELAKU_PETUGAS, pengguna_id=petugas.id)
            if acak.random() < 0.5:
                # CR #120: petugas mengirim tindak lanjut, Admin memvalidasi. Sebagian dibiarkan menunggu validasi
                # supaya antrean Admin punya contoh (tanpa mengubah urutan bilangan acak data contoh lama).
                laporan.ubah_status(
                    lap.nomor,
                    laporan.STATUS_TINDAK_LANJUT,
                    laporan.PELAKU_PETUGAS,
                    pengguna_id=petugas.id,
                    catatan="Lubang ditambal (SIMULASI)",
                    foto_sesudah=_foto_simulasi("sesudah perbaikan", sesudah=True, benih=i),
                )
                if i % 3:
                    laporan.ubah_status(
                        lap.nomor,
                        laporan.STATUS_SELESAI,
                        laporan.PELAKU_ADMIN,
                        catatan="Tindak lanjut divalidasi (SIMULASI)",
                    )
        nomor.append(lap.nomor)
    return nomor
