"""Penjaga statis frontend akun (#/masuk). Repo belum punya test runner JavaScript; tampilan dicek manual (lihat PR)."""

from __future__ import annotations

from pathlib import Path

import pytest

FOLDER = Path(__file__).resolve().parents[3] / "web" / "modules" / "akun"


def _baca(nama: str) -> str:
    return (FOLDER / nama).read_text(encoding="utf-8")


@pytest.mark.parametrize("nama", ["index.js", "akun.css"])
def test_aset_tersaji(klien, nama):
    r = klien.get(f"/modules/akun/{nama}")
    assert r.status_code == 200
    assert r.text == _baca(nama)


def test_centang_privasi_sebaris_dengan_labelnya():
    """Aturan global `input { width: 100% }` membuat kotak centang privasi melebar dan terpisah dari teksnya.
    Kotak centang memakai kelas `centang` (kotak dulu, lalu teks) dan CSS modul mengembalikan ukurannya."""
    kode = _baca("index.js")
    assert '"/modules/akun/akun.css"' in kode
    assert 'class: "centang"' in kode
    assert 'type: "checkbox"' in kode
    css = _baca("akun.css")
    assert ".centang" in css and "display: flex" in css
    assert ".centang input" in css and "width: 22px" in css


def test_tanpa_innerhtml_dan_inline_style():
    kode = _baca("index.js")
    assert ".innerHTML" not in kode and ".style." not in kode and '"style"' not in kode
