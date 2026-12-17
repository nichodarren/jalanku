"""US-04 Tentukan lokasi dari foto, GPS HP, atau pin (pemilik M3). Skenario penerimaan (issue #43).

Bagian perangkat yang otomatis: pembacaan GPS EXIF (``exif.js`` dijalankan dengan Node) dan perilaku API.
Pin di peta, izin lokasi, dan teks di layar diperiksa manual di browser (lihat PR), karena repo belum
punya test browser.
"""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess

import pytest
from PIL import Image
from PIL.TiffImagePlugin import IFDRational

from conftest import ISIAN_LAPOR, TITIK, foto_bytes
from jalanku.core.config import FOLDER_APP
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan.tests.data_wilayah import data_wilayah  # noqa: F401  (fixture autouse)

EXIF_JS = FOLDER_APP / "jalanku" / "web" / "modules" / "pelaporan" / "exif.js"
TAG_GPS_IFD = 0x8825


def _dms(nilai: float) -> tuple[IFDRational, IFDRational, IFDRational]:
    derajat = int(abs(nilai))
    menit = int((abs(nilai) - derajat) * 60)
    detik = (abs(nilai) - derajat - menit / 60) * 3600
    return IFDRational(derajat, 1), IFDRational(menit, 1), IFDRational(round(detik * 10000), 10000)


def _foto_dengan_gps(lat: float, lon: float) -> bytes:
    """Foto SIMULASI (warna polos) yang menyimpan koordinat GPS di EXIF."""
    exif = Image.Exif()
    exif[TAG_GPS_IFD] = {1: "S" if lat < 0 else "N", 2: _dms(lat), 3: "W" if lon < 0 else "E", 4: _dms(lon)}
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), (90, 90, 90)).save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def _baca_gps_di_perangkat(tmp_path, isi: bytes) -> dict | None:
    node = shutil.which("node")
    if node is None:
        if os.environ.get("CI"):
            pytest.fail("Node tidak tersedia di CI")
        pytest.skip("Node tidak terpasang")
    modul = tmp_path / "exif.mjs"
    modul.write_text(EXIF_JS.read_text(encoding="utf-8"), encoding="utf-8")
    foto = tmp_path / "simulasi.jpg"
    foto.write_bytes(isi)
    skrip = tmp_path / "baca.mjs"
    skrip.write_text(
        'import { readFileSync } from "node:fs";\n'
        'import { bacaGpsExif } from "./exif.mjs";\n'
        'const berkas = new Blob([readFileSync(process.argv[2])], { type: "image/jpeg" });\n'
        "console.log(JSON.stringify(await bacaGpsExif(berkas)));\n",
        encoding="utf-8",
    )
    hasil = subprocess.run(  # noqa: S603 (perintah tetap, berkas dari folder test)
        [node, str(skrip), str(foto)], capture_output=True, text=True, check=True, timeout=60
    )
    return json.loads(hasil.stdout)


def test_us04_gps_dibaca_dari_foto(tmp_path, klien):
    """Given foto SIMULASI menyimpan GPS, When foto dipilih, Then baca GPS sebelum kompresi, letakkan pin di
    koordinat foto, dan tampilkan “Lokasi diambil dari foto”."""
    lat, lon = TITIK["monas"]

    gps = _baca_gps_di_perangkat(tmp_path, _foto_dengan_gps(lat, lon))

    assert gps == {"lat": pytest.approx(lat, abs=1e-6), "lon": pytest.approx(lon, abs=1e-6)}
    wilayah = klien.post("/api/lokasi", json=gps).json()
    assert wilayah["di_dalam"] is True and wilayah["perlu_konfirmasi_pin"] is False


def test_us04_akurasi_gps_120_m_minta_konfirmasi_pin(tmp_path, klien):
    """Given foto tanpa GPS, When izin lokasi diberikan, Then gunakan GPS HP. Bila akurasinya 120 m (> 50 m),
    minta pelapor memastikan posisi pin sebelum lanjut."""
    assert _baca_gps_di_perangkat(tmp_path, foto_bytes()) is None
    lat, lon = TITIK["monas"]

    r = klien.post("/api/lokasi", json={"lat": lat, "lon": lon, "akurasi_gps": 120})

    assert r.status_code == 200, r.text
    assert r.json()["perlu_konfirmasi_pin"] is True


def test_us04_posisi_pin_terakhir_yang_dikirim(buat_klien):
    """Given foto tanpa GPS dan izin lokasi ditolak, When langkah lokasi dibuka, Then tampilkan pusat Jakarta dan
    minta pelapor menaruh pin. When pin digeser, Then kirim posisi pilihan terakhir."""
    warga = buat_klien("pelapor", email="pin@uji.test")
    lat, lon = TITIK["blok_m"]

    r = warga.post(
        "/api/laporan",
        data={"lat": str(lat), "lon": str(lon), "sumber_lokasi": "manual", **ISIAN_LAPOR},
        files=[("foto", ("simulasi.jpg", foto_bytes(), "image/jpeg"))],
    )

    assert r.status_code == 201, r.text
    lap = L.ambil_laporan(r.json()["nomor"])
    assert (lap.lat, lap.lon, lap.sumber_lokasi) == (lat, lon, "manual")
    assert lap.akurasi_gps is None
