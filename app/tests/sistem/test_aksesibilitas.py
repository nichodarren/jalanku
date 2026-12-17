"""Aksesibilitas di browser: axe-core (WCAG 2.2 AA) dan reflow 320 px di setiap halaman inti per peran.

axe disuntikkan di context dengan ``bypass_csp`` karena CSP proyek memblokir skrip suntikan; test alur di
``test_alur_web.py`` tetap memakai CSP asli supaya pelanggaran CSP yang nyata tetap tertangkap.
Nol pelanggaran yang terdeteksi bukan klaim kepatuhan penuh: axe hanya menangkap sebagian masalah WCAG.
Sisanya dicek manual (keyboard, pembaca layar, zoom), lihat README di folder ini.
"""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

import pytest

pytestmark = pytest.mark.sistem

AXE = Path(__file__).parent / "vendor" / "axe-core" / "axe.min.js"
TAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]


def _nomor(server: str, mode: str, status: str | None = None) -> str:
    with urllib.request.urlopen(f"{server}/api/peta?mode={mode}") as r:  # noqa: S310 - localhost
        titik = json.load(r)
    return next(t["nomor"] for t in titik if status is None or t["status"] == status)


def _halaman(server: str) -> list[tuple[str, str]]:
    aktif, selesai = _nomor(server, "aktif", "belum_dikerjakan"), _nomor(server, "riwayat")
    return [
        ("tamu", "#/beranda"),
        ("tamu", "#/peta"),
        ("tamu", "#/riwayat"),
        ("tamu", "#/statistik"),
        ("tamu", "#/masuk"),
        ("tamu", f"#/laporan/{selesai}"),
        ("tamu", "#/tidak-ada"),
        ("pelapor", "#/beranda"),
        ("pelapor", "#/peta"),
        ("pelapor", "#/saya"),
        ("pelapor", "#/kabar"),
        ("pelapor", "#/masuk"),
        ("pelapor", "#/lapor"),
        ("pelapor", f"#/laporan/{aktif}"),
        ("admin", "#/admin"),
        ("admin", "#/admin/instansi"),
        ("admin", "#/admin/ai"),
        ("admin", "#/masuk"),
        ("petugas", "#/petugas"),
    ]


def _siapkan(h, rute: str) -> None:
    h.page.wait_for_timeout(900)
    if rute == "#/lapor" and h.page.locator(".pl-awas button").count():
        h.page.locator(".pl-awas button").click()
        h.page.wait_for_timeout(300)


def _axe(page) -> list[str]:
    page.add_script_tag(path=str(AXE))
    return page.evaluate(
        "tag => axe.run(document, {runOnly: {type: 'tag', values: tag}})"
        ".then(r => r.violations.map(v => `${v.id} (${v.nodes.length})`))",
        TAG,
    )


@pytest.mark.parametrize("lebar,skema", [(390, "light"), (390, "dark"), (1280, "light"), (1280, "dark")])
def test_halaman_inti_tanpa_pelanggaran_wcag22aa(server, buka, lebar, skema):
    gagal = {}
    for peran, rute in _halaman(server):
        h = buka(peran, rute, lebar=lebar, skema=skema, bypass_csp=True)
        _siapkan(h, rute)
        if langgar := _axe(h.page):
            gagal[f"{peran} {rute}"] = langgar
        h.page.context.close()
    assert not gagal, gagal


@pytest.mark.parametrize("skema", ["light", "dark"])
def test_lembar_terbuka_tanpa_pelanggaran_wcag22aa(server, buka, skema):
    gagal = {}
    peta = buka("tamu", "#/peta", skema=skema, bypass_csp=True)
    peta.page.wait_for_timeout(900)
    peta.page.get_by_role("button", name="Filter laporan").click()
    peta.page.wait_for_timeout(500)
    if langgar := _axe(peta.page):
        gagal["lembar filter peta"] = langgar
    admin = buka("admin", "#/admin", skema=skema, bypass_csp=True)
    admin.page.wait_for_timeout(900)
    admin.page.locator(".kartu-mod").first.get_by_role("button", name="Tolak laporan").click()
    admin.page.wait_for_timeout(500)
    if langgar := _axe(admin.page):
        gagal["lembar tolak admin"] = langgar
    assert not gagal, gagal


def test_tanpa_luapan_horizontal_di_320_px(server, buka):
    """WCAG 1.4.10 Reflow: lebar 320 px (setara zoom 400% di layar 1280 px) tanpa gulir menyamping."""
    melebar = {}
    for peran, rute in _halaman(server):
        h = buka(peran, rute, lebar=320)
        _siapkan(h, rute)
        lebih = h.page.evaluate(
            """() => {
                const d = document.scrollingElement;
                if (d.scrollWidth <= d.clientWidth + 1) return [];
                return [...document.querySelectorAll('body *')]
                  .filter(e => e.getBoundingClientRect().right > d.clientWidth + 1)
                  .slice(0, 5)
                  .map(e => e.tagName.toLowerCase() + '.' + [...e.classList].join('.'));
            }"""
        )
        if lebih:
            melebar[f"{peran} {rute}"] = lebih
        assert not h.galat, (rute, h.galat)
        h.page.context.close()
    assert not melebar, melebar
