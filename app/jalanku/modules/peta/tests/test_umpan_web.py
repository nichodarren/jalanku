"""Web R7–R9 (CR #120): pintu masuk Laporan Warga, umpan, Aktivitas. Cek statis; perilaku diuji di browser."""

from __future__ import annotations

from pathlib import Path

WEB = Path(__file__).resolve().parents[3] / "web"


def _baca(jalur: str) -> str:
    return (WEB / jalur).read_text(encoding="utf-8")


def test_tombol_lapor_membuka_pintu_masuk_laporan_warga():
    app = _baca("app.js")
    assert 'el("a", { href: "#/laporan-warga", class: "lapor-tengah" }' in app
    assert '"#/laporan-warga": "#/beranda"' in app and '"#/umpan": "#/beranda"' in app
    warga = _baca("modules/pelaporan/warga.js")
    for teks in ('"Buat laporan"', '"Belum pernah melapor?"', '"Lihat laporan warga lainnya"', '"Eksplor"'):
        assert teks in warga, teks


def test_umpan_dua_urutan_dan_aksi_dukung_simpan():
    kode = _baca("modules/peta/umpan.js")
    assert '["sekitar", "Di sekitar Anda"]' in kode and '["terbaru", "Terbaru"]' in kode
    assert "/api/laporan-warga?" in kode
    assert "/dukung`" in kode and "/tanda`" in kode
    assert "api.put(url) : api.hapus(url)" in kode
    assert '"aria-pressed": String(k.ditandai)' in kode
    assert 'jalur: "#/umpan"' in _baca("modules/peta/index.js")


def test_aktivitas_laporan_saya_dan_ditandai():
    kode = _baca("modules/pelaporan/saya.js")
    assert 'el("h1", {}, "Aktivitas")' in kode
    assert '["saya", "Laporan Saya"]' in kode and '["ditandai", "Ditandai"]' in kode
    assert '"/api/saya/ditandai"' in kode


def test_api_hapus_tersedia_dan_ikon_bookmark_ada():
    assert 'hapus: (jalur) => kirim("DELETE", jalur)' in _baca("shared/api.js")
    assert 'id="bookmark"' in _baca("vendor/lucide/ikon.svg")
