"""Penjaga statis halaman Kinerja AI (US-22)."""

from pathlib import Path


def test_halaman_kinerja_ai_khusus_admin_dan_memakai_kontrak():
    modul = Path(__file__).resolve().parents[3] / "web/modules/ai/index.js"
    kode = modul.read_text(encoding="utf-8")
    assert 'jalur: "#/admin/ai"' in kode
    assert 'peran: ["admin"]' in kode
    assert "belumDibuat" not in kode
    assert "/api/admin/ai/metrik?hari=" in kode and 'href: "/api/admin/ai/ekspor"' in kode
