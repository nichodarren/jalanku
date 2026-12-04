"""CLI evaluasi dengan label dan prediksi SIMULASI."""

import csv

import pytest

from conftest import foto_bytes
from jalanku.__main__ import main
from jalanku.core import TidakValid
from jalanku.modules import ai


@pytest.fixture
def model_simulasi(monkeypatch):
    monkeypatch.setattr(ai, "model_aktif", lambda: True)
    monkeypatch.setattr(ai, "info_model", lambda: {"versi": "SIMULASI"})
    monkeypatch.setattr(ai, "periksa_foto", lambda data: ai.HasilFoto("rusak", 0.9, 0.95, "terima", "SIMULASI"))


def test_csv_dan_ringkasan_simulasi(tmp_path, capsys, model_simulasi):
    for label in ("baik", "rusak", "bukan_jalan"):
        folder = tmp_path / label
        folder.mkdir()
        (folder / "simulasi.jpg").write_bytes(foto_bytes())
    csv_path = tmp_path / "hasil.csv"
    assert main(["uji-ai", str(tmp_path), "--csv", str(csv_path)]) == 0
    with csv_path.open(encoding="utf-8", newline="") as berkas:
        rows = list(csv.DictReader(berkas))
    assert {r["file"] for r in rows} == {"baik/simulasi.jpg", "rusak/simulasi.jpg", "bukan_jalan/simulasi.jpg"}
    assert all(float(r["waktu_ms"]) >= 0 for r in rows)
    assert all(r["versi_model"] == "SIMULASI" for r in rows)
    out = capsys.readouterr().out
    assert "1/2" in out and "Bukan jalan yang lolos otomatis: 1/1" in out


def test_folder_kosong_tidak_menimpa_csv(tmp_path, model_simulasi):
    csv_path = tmp_path / "hasil.csv"
    csv_path.write_text("SIMULASI sebelumnya", encoding="utf-8")
    assert main(["uji-ai", str(tmp_path), "--csv", str(csv_path)]) == 1
    assert csv_path.read_text(encoding="utf-8") == "SIMULASI sebelumnya"


def test_model_mati_gagal(tmp_path, monkeypatch):
    monkeypatch.setattr(ai, "model_aktif", lambda: False)
    assert main(["uji-ai", str(tmp_path)]) == 1


def test_foto_rusak_gagal_tanpa_csv(tmp_path, model_simulasi, monkeypatch):
    folder = tmp_path / "baik"
    folder.mkdir()
    (folder / "simulasi.jpg").write_bytes(b"SIMULASI rusak")

    def gagal(data):
        raise TidakValid("SIMULASI bukan gambar")

    monkeypatch.setattr(ai, "periksa_foto", gagal)
    csv_path = tmp_path / "hasil.csv"
    assert main(["uji-ai", str(tmp_path), "--csv", str(csv_path)]) == 1
    assert not csv_path.exists()


def test_fallback_inferensi_tidak_dihitung_sebagai_hasil(tmp_path, model_simulasi, monkeypatch):
    folder = tmp_path / "baik"
    folder.mkdir()
    (folder / "simulasi.jpg").write_bytes(foto_bytes())
    monkeypatch.setattr(ai, "periksa_foto", lambda data: ai.HasilFoto(None, None, None, "admin", "SIMULASI gagal"))
    assert main(["uji-ai", str(tmp_path), "--csv", str(tmp_path / "hasil.csv")]) == 1
    assert not (tmp_path / "hasil.csv").exists()
