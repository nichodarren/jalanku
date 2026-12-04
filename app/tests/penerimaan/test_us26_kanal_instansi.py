"""US-26 Admin mengelola kanal instansi (pemilik M2). Skenario penerimaan lewat API, sesuai issue #84.

`diubah_pada` tidak ada di InstansiKeluaran, jadi waktu perubahan dibaca langsung dari tabel wilayah_instansi.
"""

from __future__ import annotations

from contextlib import closing

import pytest

from jalanku.core import koneksi
from jalanku.core.waktu import atur_waktu

UBAH = "/api/admin/instansi/"
SUDIN = "SUDIN_JS"
KANAL_BARU = {"kanal_nama": "Kanal SIMULASI US-26", "kanal_url": "https://contoh.test/kanal-us26"}


def _instansi(klien, instansi_id: str = SUDIN) -> dict:
    return next(i for i in klien.get("/api/instansi").json() if i["id"] == instansi_id)


def _diubah_pada(instansi_id: str = SUDIN) -> str | None:
    with closing(koneksi()) as kon:
        return kon.execute("SELECT diubah_pada FROM wilayah_instansi WHERE id = ?", (instansi_id,)).fetchone()[0]


def test_us26_admin_mengubah_kanal(buat_klien, klien):
    """Given saya Admin / When saya mengubah nama dan tautan kanal sebuah Sudin
    / Then perubahan tampak di daftar instansi dan waktu perubahan tercatat."""
    atur_waktu("2026-12-03T09:00:00+00:00")
    admin = buat_klien("admin")

    assert admin.patch(UBAH + SUDIN, json=KANAL_BARU).status_code == 200

    instansi = _instansi(klien)
    assert (instansi["kanal_nama"], instansi["kanal_url"]) == (KANAL_BARU["kanal_nama"], KANAL_BARU["kanal_url"])
    assert _diubah_pada() == "2026-12-03T09:00:00+00:00"


def test_us26_ubah_sebagian(buat_klien):
    """Given saya Admin / When saya hanya mengubah nama kanal / Then tautan kanal tetap seperti sebelumnya."""
    admin = buat_klien("admin")
    url_lama = _instansi(admin)["kanal_url"]

    assert admin.patch(UBAH + SUDIN, json={"kanal_nama": "Posko SIMULASI US-26"}).status_code == 200

    instansi = _instansi(admin)
    assert instansi["kanal_nama"] == "Posko SIMULASI US-26"
    assert instansi["kanal_url"] == url_lama


@pytest.mark.parametrize(
    ("peran", "instansi_id", "kode"),
    [(None, None, 401), ("pelapor", None, 403), ("petugas", SUDIN, 403)],
    ids=["belum masuk", "pelapor", "petugas"],
)
def test_us26_bukan_admin_ditolak(buat_klien, peran, instansi_id, kode):
    """Given saya pelapor atau petugas / When saya mencoba mengubah kanal
    / Then ditolak (403), atau 401 bila belum masuk, dan data tidak berubah."""
    pengguna = buat_klien(peran, instansi_id=instansi_id)
    lama = _instansi(pengguna)

    assert pengguna.patch(UBAH + SUDIN, json=KANAL_BARU).status_code == kode

    assert _instansi(pengguna) == lama
    assert _diubah_pada() is None


@pytest.mark.parametrize(
    "url",
    ["javascript:alert(1)", "ftp://contoh.test/kanal", "https://"],
    ids=["javascript", "ftp", "tanpa nama situs"],
)
def test_us26_tautan_bukan_http_https_ditolak(buat_klien, url):
    """Given saya Admin / When saya menyimpan tautan selain http:// atau https://
    (mis. javascript:, ftp://, tanpa nama situs) / Then ditolak dengan pesan jelas (400) dan data tidak berubah."""
    admin = buat_klien("admin")
    lama = _instansi(admin)

    respons = admin.patch(UBAH + SUDIN, json={"kanal_url": url})

    assert respons.status_code == 400
    assert "http" in respons.json()["detail"]
    assert _instansi(admin) == lama
    assert _diubah_pada() is None


def test_us26_instansi_tidak_dikenal(buat_klien):
    """Given saya Admin / When saya mengubah instansi yang tidak ada / Then 404."""
    admin = buat_klien("admin")
    assert admin.patch(UBAH + "SUDIN_XX", json=KANAL_BARU).status_code == 404
