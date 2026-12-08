"""US-26 / FR-WIL-03: Admin mengubah kanal resmi instansi lewat PATCH /api/admin/instansi/{instansi_id}."""

from contextlib import closing

import pytest

from jalanku.core import koneksi
from jalanku.core.waktu import atur_waktu

UBAH = "/api/admin/instansi/"
KANAL_BARU = {"kanal_nama": "Kanal SIMULASI Sudin JS", "kanal_url": "https://contoh.test/kanal-js"}


def _instansi(klien, instansi_id: str) -> dict:
    return next(i for i in klien.get("/api/instansi").json() if i["id"] == instansi_id)


def _diubah_pada(instansi_id: str) -> str | None:
    with closing(koneksi()) as kon:
        return kon.execute("SELECT diubah_pada FROM wilayah_instansi WHERE id = ?", (instansi_id,)).fetchone()[0]


def test_admin_mengubah_kanal_dan_terlihat_di_daftar_instansi(buat_klien, klien):
    atur_waktu("2026-12-02T08:00:00+00:00")
    admin = buat_klien("admin")
    assert _diubah_pada("SUDIN_JS") is None

    respons = admin.patch(UBAH + "SUDIN_JS", json=KANAL_BARU)

    assert respons.status_code == 200
    assert respons.json() | KANAL_BARU == respons.json()
    assert respons.json()["id"] == "SUDIN_JS"
    assert _instansi(klien, "SUDIN_JS") == respons.json()
    assert _diubah_pada("SUDIN_JS") == "2026-12-02T08:00:00+00:00"
    assert _instansi(klien, "SUDIN_JP")["kanal_url"] == "https://jaki.jakarta.go.id/"


def test_ubah_sebagian_hanya_mengganti_field_yang_dikirim(buat_klien):
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JT")

    respons = admin.patch(UBAH + "SUDIN_JT", json={"kanal_nama": "  Posko SIMULASI  "})

    assert respons.status_code == 200
    assert respons.json() == lama | {"kanal_nama": "Posko SIMULASI"}


def test_tanpa_login_401(klien):
    assert klien.patch(UBAH + "SUDIN_JS", json=KANAL_BARU).status_code == 401


@pytest.mark.parametrize(("peran", "instansi_id"), [("pelapor", None), ("petugas", "SUDIN_JS")])
def test_bukan_admin_403(buat_klien, peran, instansi_id):
    pengguna = buat_klien(peran, instansi_id=instansi_id)
    lama = _instansi(pengguna, "SUDIN_JS")
    assert pengguna.patch(UBAH + "SUDIN_JS", json=KANAL_BARU).status_code == 403
    assert _instansi(pengguna, "SUDIN_JS") == lama


@pytest.mark.parametrize(
    "url",
    [
        "javascript:alert(1)",
        "ftp://contoh.test/kanal",
        "contoh.test/kanal",
        "https://",
        "https:contoh.test",
        "https://contoh .test/kanal",
        "",
        "https://@",
        "https://:80",
        "https://jaki.jakarta.go.id@situs-lain.test",
    ],
)
def test_url_bukan_http_https_400_dan_data_tetap(buat_klien, url):
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JS")

    respons = admin.patch(UBAH + "SUDIN_JS", json={"kanal_url": url})

    assert respons.status_code == 400
    assert "http" in respons.json()["detail"]
    assert _instansi(admin, "SUDIN_JS") == lama
    assert _diubah_pada("SUDIN_JS") is None


@pytest.mark.parametrize("isi", [{}, {"kanal_nama": None, "kanal_url": None}, {"kanal_nama": "   "}])
def test_tanpa_perubahan_atau_nama_kosong_400(buat_klien, isi):
    admin = buat_klien("admin")
    assert admin.patch(UBAH + "SUDIN_JS", json=isi).status_code == 400
    assert _diubah_pada("SUDIN_JS") is None


def test_url_terlalu_panjang_422(buat_klien):
    admin = buat_klien("admin")
    url = "https://contoh.test/" + "a" * 281
    assert admin.patch(UBAH + "SUDIN_JS", json={"kanal_url": url}).status_code == 422


def test_instansi_tidak_dikenal_404(buat_klien):
    admin = buat_klien("admin")
    respons = admin.patch(UBAH + "SUDIN_XX", json=KANAL_BARU)
    assert respons.status_code == 404
    assert respons.json()["detail"] == "Instansi tidak ditemukan."


# --- Lanjutan review #82 (Yosua): nilai sama tidak mengubah apa pun, log mencatat tautan lama dan baru ---


def test_nilai_sama_200_tanpa_mengisi_diubah_pada(buat_klien):
    """Form selalu mengirim kedua field; menekan Simpan tanpa mengubah apa pun tidak boleh mengisi diubah_pada."""
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JS")

    sama = {"kanal_nama": f"  {lama['kanal_nama']} ", "kanal_url": lama["kanal_url"]}

    respons = admin.patch(UBAH + "SUDIN_JS", json=sama)

    assert respons.status_code == 200
    assert respons.json() == lama
    assert _diubah_pada("SUDIN_JS") is None


def test_satu_field_sama_satu_berubah_tetap_tercatat(buat_klien):
    atur_waktu("2026-12-04T09:00:00+00:00")
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JS")

    respons = admin.patch(UBAH + "SUDIN_JS", json={"kanal_nama": "Kanal SIMULASI baru", "kanal_url": lama["kanal_url"]})

    assert respons.status_code == 200
    assert respons.json() == lama | {"kanal_nama": "Kanal SIMULASI baru"}
    assert _diubah_pada("SUDIN_JS") == "2026-12-04T09:00:00+00:00"


def test_log_mencatat_admin_serta_tautan_lama_dan_baru(buat_klien, caplog):
    """Kanal dipakai di paket penerusan ke instansi, jadi perubahan tautan harus bisa ditelusuri dari log."""
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JS")
    admin_id = admin.get("/api/akun/saya").json()["id"]

    with caplog.at_level("INFO", logger="jalanku.modules.wilayah"):
        assert admin.patch(UBAH + "SUDIN_JS", json=KANAL_BARU).status_code == 200

    pesan = [r.getMessage() for r in caplog.records if "SUDIN_JS" in r.getMessage()]
    assert len(pesan) == 1
    assert f"Admin {admin_id}" in pesan[0]
    for nilai in (lama["kanal_url"], KANAL_BARU["kanal_url"], lama["kanal_nama"], KANAL_BARU["kanal_nama"]):
        assert nilai in pesan[0], nilai


def test_nilai_sama_tidak_dicatat_sebagai_perubahan(buat_klien, caplog):
    admin = buat_klien("admin")
    lama = _instansi(admin, "SUDIN_JS")

    with caplog.at_level("INFO", logger="jalanku.modules.wilayah"):
        admin.patch(UBAH + "SUDIN_JS", json={"kanal_nama": lama["kanal_nama"], "kanal_url": lama["kanal_url"]})

    assert not [r for r in caplog.records if "mengubah kanal" in r.getMessage()]
