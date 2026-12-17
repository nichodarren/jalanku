"""Alamat jalan dari koordinat lewat Nominatim (CR #120 R3). Tanpa jaringan: pengunduh diganti."""

from __future__ import annotations

import pytest

from jalanku.core.config import muat_ulang_pengaturan
from jalanku.modules.wilayah import _alamat as alamat
from jalanku.modules.wilayah import alamat_dari_koordinat

JAWABAN_MONAS = {
    "display_name": (
        "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat, Daerah Khusus Ibukota Jakarta, Jawa, 10110, Indonesia"
    ),
    "address": {
        "road": "Jalan Medan Merdeka Barat",
        "suburb": "Gambir",
        "city_district": "Gambir",
        "city": "Jakarta Pusat",
        "state": "Daerah Khusus Ibukota Jakarta",
        "postcode": "10110",
        "country": "Indonesia",
    },
}


@pytest.fixture
def pengunduh(monkeypatch):
    """Aktifkan layanan alamat (bawaan mati di mode test) dan rekam setiap URL yang diminta."""
    monkeypatch.setenv("JALANKU_ALAMAT_AKTIF", "1")
    muat_ulang_pengaturan()
    alamat.kosongkan_cache()
    jam = {"t": 1000.0}
    tidur: list[float] = []
    monkeypatch.setattr(alamat, "_jam", lambda: jam["t"])

    def _tidur(detik):
        tidur.append(detik)
        jam["t"] += detik

    monkeypatch.setattr(alamat, "_tidur", _tidur)
    panggilan: list[str] = []
    jawaban = {"isi": JAWABAN_MONAS}

    def palsu(url: str) -> dict:
        panggilan.append(url)
        if isinstance(jawaban["isi"], Exception):
            raise jawaban["isi"]
        return jawaban["isi"]

    monkeypatch.setattr(alamat, "_ambil_json", palsu)
    yield {"panggilan": panggilan, "jawaban": jawaban, "jam": jam, "tidur": tidur}
    alamat.kosongkan_cache()


def test_mati_di_mode_test_tanpa_menyentuh_jaringan(monkeypatch):
    monkeypatch.setattr(alamat, "_ambil_json", lambda url: pytest.fail("tidak boleh mengakses jaringan"))
    alamat.kosongkan_cache()
    assert alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True) is None


def test_menyusun_alamat_ringkas_tanpa_provinsi_kode_pos_dan_negara(pengunduh):
    hasil = alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True)
    assert hasil == "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"


def test_url_tetap_ke_nominatim_dengan_koordinat_dan_bahasa_indonesia(pengunduh):
    alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True)
    (url,) = pengunduh["panggilan"]
    assert url.startswith("https://nominatim.openstreetmap.org/reverse?")
    assert "lat=-6.175400" in url and "lon=106.827200" in url
    assert "format=jsonv2" in url and "accept-language=id" in url


def test_user_agent_menyebut_aplikasi_sesuai_kebijakan_nominatim():
    assert alamat.USER_AGENT.startswith("JalanKu/")
    assert "github.com/nichodarren/jalanku" in alamat.USER_AGENT


def test_hasil_disimpan_di_cache_per_titik_sekitar_11_m(pengunduh):
    alamat_dari_koordinat(-6.17540, 106.82720, tunggu=True)
    pengunduh["jam"]["t"] += 5
    assert alamat_dari_koordinat(-6.17542, 106.82721, tunggu=True) == "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"
    assert len(pengunduh["panggilan"]) == 1


def test_satu_permintaan_per_detik_tanpa_tunggu_dilewati(pengunduh):
    alamat_dari_koordinat(-6.1754, 106.8272, tunggu=False)
    assert alamat_dari_koordinat(-6.2000, 106.8000, tunggu=False) is None
    assert len(pengunduh["panggilan"]) == 1
    pengunduh["jam"]["t"] += 1.0
    assert alamat_dari_koordinat(-6.2000, 106.8000, tunggu=False) is not None
    assert len(pengunduh["panggilan"]) == 2


def test_satu_permintaan_per_detik_dengan_tunggu_menunggu_sisa_jeda(pengunduh):
    alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True)
    pengunduh["jam"]["t"] += 0.25
    assert alamat_dari_koordinat(-6.2000, 106.8000, tunggu=True) is not None
    assert pengunduh["tidur"] == [pytest.approx(0.75)]
    assert len(pengunduh["panggilan"]) == 2


def test_galat_jaringan_menghasilkan_none_dan_tidak_disimpan(pengunduh):
    pengunduh["jawaban"]["isi"] = OSError("jaringan putus")
    assert alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True) is None
    pengunduh["jawaban"]["isi"] = JAWABAN_MONAS
    pengunduh["jam"]["t"] += 2
    assert alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True) is not None


def test_tanpa_detail_jalan_memakai_display_name_dan_dibatasi_200_karakter(pengunduh):
    pengunduh["jawaban"]["isi"] = {"display_name": "Gang " + "x" * 300, "address": {}}
    hasil = alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True)
    assert hasil.startswith("Gang ") and len(hasil) <= alamat.MAKS_ALAMAT


def test_jawaban_kosong_atau_galat_nominatim_menghasilkan_none(pengunduh):
    pengunduh["jawaban"]["isi"] = {"error": "Unable to geocode"}
    assert alamat_dari_koordinat(-6.1754, 106.8272, tunggu=True) is None


def test_nomor_rumah_ikut_bila_ada(pengunduh):
    pengunduh["jawaban"]["isi"] = {
        "address": {"road": "Jalan Kemang Raya", "house_number": "12", "suburb": "Bangka", "city": "Jakarta Selatan"}
    }
    assert alamat_dari_koordinat(-6.26, 106.81, tunggu=True) == "Jalan Kemang Raya 12, Bangka, Jakarta Selatan"
