"""Regresi menu Admin selama US-22 ditunda (CR #104)."""

from pathlib import Path


def test_rute_kinerja_ai_terdaftar_tanpa_menu_admin():
    modul = Path(__file__).resolve().parents[3] / "web/modules/ai/index.js"
    kode = modul.read_text(encoding="utf-8")
    assert 'jalur: "#/admin/ai"' in kode
    assert 'peran: ["admin"]' in kode
    assert "menu: false" in kode
