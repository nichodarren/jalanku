"""Isian alur lapor setara JakLapor (CR #120 R3–R6) lewat API.

- R3: alamat jalan dari server (Nominatim) + detail alamat/patokan ≤ 100.
- R4: deskripsi wajib 20–2000 karakter (spasi di tepi tidak dihitung).
- R5: jenis laporan Publik (bawaan) / Privat; Privat tidak ditawarkan sebagai duplikat & tidak bisa didukung orang lain.
- R6: pernyataan "benar dan dapat dipertanggungjawabkan" wajib dicentang.

Teknik: boundary value (19/20, 2000/2001, 100/101), equivalence partition (publik/privat/tidak dikenal).
"""

from __future__ import annotations

import pytest

from conftest import ISIAN_LAPOR, TITIK, foto_bytes
from jalanku.modules import laporan as L
from jalanku.modules.pelaporan import layanan as P

MONAS = TITIK["monas"]


def _kirim(klien, titik=MONAS, **ubah):
    isi = {"lat": str(titik[0]), "lon": str(titik[1]), "sumber_lokasi": "manual", **ISIAN_LAPOR, **ubah}
    isi = {k: v for k, v in isi.items() if v is not None}
    return klien.post("/api/laporan", data=isi, files=[("foto", ("a.jpg", foto_bytes(64, 48), "image/jpeg"))])


@pytest.fixture
def pelapor(buat_klien):
    return buat_klien("pelapor")


def test_isian_wajib_contoh_di_conftest_memenuhi_aturan():
    assert len(ISIAN_LAPOR["keterangan"].strip()) >= P.MIN_KETERANGAN
    assert ISIAN_LAPOR["pernyataan"] == "true"


@pytest.mark.parametrize("keterangan", [None, "", " " * 30, "a" * 19, "  " + "a" * 19 + "  "])
def test_deskripsi_kurang_dari_20_karakter_ditolak(pelapor, keterangan):
    r = _kirim(pelapor, keterangan=keterangan)
    assert r.status_code == 400
    assert "minimal 20 karakter" in r.json()["detail"]


def test_deskripsi_tepat_20_dan_2000_karakter_diterima(pelapor):
    assert _kirim(pelapor, keterangan="a" * 20).status_code == 201
    r = _kirim(pelapor, titik=TITIK["blok_m"], keterangan="b" * 2000)
    assert r.status_code == 201, r.text
    assert len(L.ambil_laporan(r.json()["nomor"]).keterangan) == 2000


def test_deskripsi_2001_karakter_ditolak(pelapor):
    r = _kirim(pelapor, keterangan="a" * 2001)
    assert r.status_code == 400
    assert "2000 karakter" in r.json()["detail"]


@pytest.mark.parametrize("pernyataan", [None, "false"])
def test_tanpa_centang_pernyataan_ditolak(pelapor, pernyataan):
    r = _kirim(pelapor, pernyataan=pernyataan)
    assert r.status_code == 400
    assert "pernyataan" in r.json()["detail"]


def test_waktu_pernyataan_tercatat(pelapor):
    r = _kirim(pelapor)
    assert L.ambil_laporan(r.json()["nomor"]).pernyataan_pada is not None


def test_detail_alamat_tersimpan_dan_tampil_di_detail(pelapor, buat_klien):
    r = _kirim(pelapor, detail_alamat="  Depan halte Monas, lajur kiri  ")
    nomor = r.json()["nomor"]
    assert L.ambil_laporan(nomor).detail_alamat == "Depan halte Monas, lajur kiri"
    assert pelapor.get(f"/api/laporan/{nomor}").json()["detail_alamat"] == "Depan halte Monas, lajur kiri"


def test_detail_alamat_100_lolos_101_ditolak(pelapor):
    assert _kirim(pelapor, detail_alamat="d" * 100).status_code == 201
    r = _kirim(pelapor, titik=TITIK["blok_m"], detail_alamat="d" * 101, abaikan_duplikat="true")
    assert r.status_code == 400
    assert "100 karakter" in r.json()["detail"]


def test_alamat_diambil_server_dengan_menunggu_jeda(pelapor, monkeypatch):
    panggilan = []

    def palsu(lat, lon, *, tunggu=False):
        panggilan.append(tunggu)
        return "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"

    monkeypatch.setattr(P, "alamat_dari_koordinat", palsu)
    r = _kirim(pelapor, alamat="Alamat palsu dari klien")
    assert r.status_code == 201
    assert L.ambil_laporan(r.json()["nomor"]).alamat == "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"
    assert panggilan == [True]


def test_alamat_tidak_tersedia_laporan_tetap_terkirim(pelapor):
    r = _kirim(pelapor)  # mode test: layanan alamat mati → None
    assert r.status_code == 201
    assert L.ambil_laporan(r.json()["nomor"]).alamat is None


def test_pratinjau_lokasi_memuat_alamat_tanpa_menunggu(klien, monkeypatch):
    panggilan = []

    def palsu(lat, lon, *, tunggu=False):
        panggilan.append(tunggu)
        return "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"

    monkeypatch.setattr(P, "alamat_dari_koordinat", palsu)
    j = klien.post("/api/lokasi", json={"lat": MONAS[0], "lon": MONAS[1]}).json()
    assert j["alamat"] == "Jalan Medan Merdeka Barat, Gambir, Jakarta Pusat"
    assert panggilan == [False]


def test_pratinjau_di_luar_jakarta_tidak_meminta_alamat(klien, monkeypatch):
    monkeypatch.setattr(P, "alamat_dari_koordinat", lambda *a, **k: pytest.fail("tidak perlu alamat"))
    j = klien.post("/api/lokasi", json={"lat": -6.9, "lon": 107.6}).json()
    assert j["di_dalam"] is False and j["alamat"] is None


def test_bawaan_publik(pelapor):
    r = _kirim(pelapor)
    assert L.ambil_laporan(r.json()["nomor"]).visibilitas == "publik"


def test_privat_tersimpan_dan_tersembunyi_dari_pengunjung(pelapor, buat_klien):
    r = _kirim(pelapor, visibilitas="privat")
    nomor = r.json()["nomor"]
    assert L.ambil_laporan(nomor).visibilitas == "privat"
    assert pelapor.get(f"/api/laporan/{nomor}").status_code == 200
    assert buat_klien().get(f"/api/laporan/{nomor}").status_code == 404


def test_jenis_laporan_tidak_dikenal_ditolak(pelapor):
    r = _kirim(pelapor, visibilitas="rahasia")
    assert r.status_code == 400
    assert "publik atau privat" in r.json()["detail"]


def test_laporan_privat_tidak_ditawarkan_sebagai_duplikat_dan_tidak_bisa_didukung(buat_klien, monkeypatch):
    from jalanku.modules.ai import KeputusanAI

    monkeypatch.setattr(
        P, "putuskan", lambda hasil: KeputusanAI("terverifikasi", L.TINGKAT_RUSAK, list(hasil), "uji-1")
    )
    pertama = buat_klien("pelapor", email="satu@uji.test")
    nomor = _kirim(pertama, visibilitas="privat").json()["nomor"]
    assert L.ambil_laporan(nomor).status == L.STATUS_BELUM

    kedua = buat_klien("pelapor", email="dua@uji.test")
    lokasi = kedua.post("/api/lokasi", json={"lat": MONAS[0], "lon": MONAS[1]}).json()
    assert lokasi["duplikat"] == []
    assert kedua.post(f"/api/laporan/{nomor}/dukung").status_code == 404
    assert _kirim(kedua).status_code == 201  # tidak 409: laporan privat bukan tawaran duplikat


def test_laporan_saya_memuat_jenis_dan_alamat(pelapor):
    _kirim(pelapor, visibilitas="privat", detail_alamat="Depan halte")
    (item,) = pelapor.get("/api/saya/laporan").json()
    assert item["visibilitas"] == "privat"
    assert item["detail_alamat"] == "Depan halte"
    assert "alamat" in item
