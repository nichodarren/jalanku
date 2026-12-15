"""Fixture test sistem: server JalanKu sungguhan + browser lewat Playwright (marker ``sistem``).

- ``server``: menjalankan ``python -m jalanku jalan`` dengan folder data sementara (migrasi + contoh-data
  SIMULASI baru), jadi database di laptop tidak tersentuh. Butuh data wilayah lokal (lihat README app).
- ``peramban``: Chromium bawaan Playwright, atau Chrome terpasang bila Chromium belum diunduh. Bila
  keduanya tidak ada, test di-skip dengan petunjuk.
- ``buka``: membuka satu rute sebagai peran tertentu (Masuk cepat dev), CSP tetap aktif kecuali diminta.
"""

from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[2]
GEOJSON = APP / "var" / "wilayah-dki-jakarta.geojson"

AKUN = {
    "pelapor": {"email": "warga.uji@contoh.test", "peran": "pelapor", "instansi_id": None},
    "pelapor2": {"email": "warga.dua@contoh.test", "peran": "pelapor", "instansi_id": None},
    # Pelapor semua laporan contoh-data (jalanku/contoh.py).
    "pemilik": {"email": "warga.simulasi@contoh.test", "peran": "pelapor", "instansi_id": None},
    "admin": {"email": "admin.uji@contoh.test", "peran": "admin", "instansi_id": None},
    "petugas": {"email": "petugas.uji@contoh.test", "peran": "petugas", "instansi_id": "SUDIN_JP"},
}


def _port_bebas() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def server(tmp_path_factory):
    if not GEOJSON.is_file():
        pytest.skip("Data wilayah belum disiapkan: python -m jalanku.modules.wilayah.data.setup_wilayah")
    data = tmp_path_factory.mktemp("data-sistem")
    shutil.copy(GEOJSON, data / GEOJSON.name)
    env = {**os.environ, "JALANKU_DATA": str(data)}
    for perintah in (["migrasi"], ["contoh-data"]):
        subprocess.run([sys.executable, "-m", "jalanku", *perintah], cwd=APP, env=env, check=True, capture_output=True)
    port = _port_bebas()
    proses = subprocess.Popen(
        [sys.executable, "-m", "jalanku", "jalan", "--port", str(port)],
        cwd=APP,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    url = f"http://127.0.0.1:{port}"
    try:
        for _ in range(240):
            try:
                urllib.request.urlopen(url + "/api/kesehatan", timeout=1)  # noqa: S310 - localhost
                break
            except OSError:
                if proses.poll() is not None:
                    pytest.fail("Server JalanKu berhenti saat start.")
                time.sleep(0.25)
        else:
            pytest.fail("Server JalanKu tidak siap dalam 60 detik.")
        yield url
    finally:
        proses.terminate()
        try:
            proses.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proses.kill()


@pytest.fixture(scope="session")
def peramban(pytestconfig):
    sync_api = pytest.importorskip(
        "playwright.sync_api", reason="Playwright belum terpasang: pip install -r requirements.lock"
    )
    try:
        headless = not pytestconfig.getoption("headed")  # opsi --headed dari pytest-playwright
    except ValueError:
        headless = True
    with sync_api.sync_playwright() as p:
        browser = None
        for opsi in ({}, {"channel": "chrome"}):
            try:
                browser = p.chromium.launch(headless=headless, **opsi)
                break
            except sync_api.Error:
                continue
        if browser is None:
            pytest.skip("Chromium belum terpasang: python -m playwright install chromium")
        yield browser
        browser.close()


class Halaman:
    """Satu tab + galat JavaScript yang tertangkap (pageerror) selama tab dibuka."""

    def __init__(self, page):
        self.page = page
        self.galat: list[str] = []
        page.on("pageerror", lambda e: self.galat.append(str(e)))


@pytest.fixture
def buka(server, peramban):
    konteks = []

    def _buka(
        peran: str, rute: str, *, lebar: int = 390, skema: str = "light", bypass_csp: bool = False, **opsi
    ) -> Halaman:
        c = peramban.new_context(
            viewport={"width": lebar, "height": 844 if lebar < 900 else 800},
            color_scheme=skema,
            locale="id-ID",
            timezone_id="Asia/Jakarta",
            bypass_csp=bypass_csp,
            **opsi,
        )
        konteks.append(c)
        if peran in AKUN:
            r = c.request.post(
                server + "/api/dev/masuk",
                data=json.dumps(AKUN[peran]),
                headers={"X-JalanKu": "1", "Content-Type": "application/json"},
            )
            assert r.ok, r.text()
        h = Halaman(c.new_page())
        h.page.goto(server + "/" + rute, wait_until="networkidle")
        return h

    yield _buka
    for c in konteks:
        c.close()


@pytest.fixture(scope="session")
def foto_simulasi(tmp_path_factory) -> Path:
    """Ilustrasi jalan berlabel SIMULASI (bukan foto asli) untuk alur lapor."""
    from jalanku.contoh import _foto_simulasi

    jalur = tmp_path_factory.mktemp("foto") / "simulasi.jpg"
    jalur.write_bytes(_foto_simulasi("uji sistem", benih=7))
    return jalur
