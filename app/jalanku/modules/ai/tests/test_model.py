"""BR-07 per foto dan pratinjau HTTP pada gambar SIMULASI."""

import asyncio

import pytest

from conftest import foto_bytes
from jalanku.core import muat_ulang_pengaturan
from jalanku.modules.ai import layanan


@pytest.mark.parametrize(
    ("kelas", "confidence", "kemiripan", "harap"),
    [
        ("rusak", 0.99, 0.707, "admin"),
        ("rusak", 0.7999, 0.95, "admin"),
        ("kurang_baik", 0.80, 0.708, "terima"),
        ("baik", 0.80, 0.708, "tolak"),
    ],
)
def test_keputusan_foto(kelas, confidence, kemiripan, harap):
    from jalanku.modules.ai._model import putuskan_foto

    keputusan, alasan = putuskan_foto(kelas, confidence, kemiripan, 0.80, 0.708)
    assert keputusan == harap and alasan


def test_inferensi_pratinjau_di_luar_event_loop(buat_klien, monkeypatch):
    klien = buat_klien("pelapor")
    periksa_asli = layanan.periksa_foto
    diperiksa = []

    def periksa(data):
        with pytest.raises(RuntimeError, match="no running event loop"):
            asyncio.get_running_loop()
        diperiksa.append(data)
        return periksa_asli(data)

    monkeypatch.setattr(layanan, "periksa_foto", periksa)
    foto = foto_bytes()
    respons = klien.post("/api/ai/periksa", files={"foto": ("simulasi.jpg", foto, "image/jpeg")})
    assert respons.status_code == 200
    assert diperiksa == [foto]


def test_preview_dengan_model_asli(buat_klien):
    klien = buat_klien("pelapor")
    info = klien.get("/api/ai/info").json()
    assert info["aktif"] and info["versi"]
    r = klien.post("/api/ai/periksa", files={"foto": ("simulasi.jpg", foto_bytes(), "image/jpeg")})
    assert r.status_code == 200
    h = r.json()
    assert h["kelas"] in {"baik", "kurang_baik", "rusak"}
    assert sum(h["probabilitas"].values()) == pytest.approx(1)
    assert h["confidence"] == max(h["probabilitas"].values())
    assert klien.post("/api/ai/periksa", files={"foto": ("rusak.jpg", b"x")}).status_code == 400


def test_model_hilang_atau_rusak(tmp_path):
    assert layanan._muat_model(tmp_path) is None
    (tmp_path / "kepala.json").write_text("{", encoding="utf-8")
    assert layanan._muat_model(tmp_path) is None


def test_inferensi_gagal_ke_admin(monkeypatch):
    def gagal(*args):
        raise RuntimeError("SIMULASI runtime gagal")

    monkeypatch.setattr(layanan._MODEL, "analisis", gagal)
    assert layanan.periksa_foto(foto_bytes()).keputusan == "admin"


def test_threshold_env_nol_tidak_diganti_bawaan(monkeypatch):
    monkeypatch.setenv("JALANKU_AI_THRESHOLD_CONFIDENCE", "0")
    monkeypatch.setenv("JALANKU_AI_THRESHOLD_KEMIRIPAN", "0")
    muat_ulang_pengaturan()
    info = layanan.info_model()
    assert info["threshold_confidence"] == 0
    assert info["threshold_kemiripan"] == 0
