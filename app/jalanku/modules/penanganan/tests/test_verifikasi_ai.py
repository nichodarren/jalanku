"""US-31 bukti perbaikan diverifikasi AI (FR-TGN-04).

Saat petugas menandai Selesai dengan foto, foto sesudah diperiksa ``ai.periksa_foto``; hasilnya disimpan lewat
``laporan.ubah_status(..., hasil_ai_sesudah=...)``, tampil publik di detail laporan, dan dikembalikan sebagai
``verifikasi_foto``. Foto yang tidak dinilai ``baik`` (atau model mati / galat) tetap Selesai tetapi ditandai
``perlu_ditinjau`` untuk Admin.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import muat_ulang_pengaturan
from jalanku.modules import laporan
from jalanku.modules.ai import FOTO_ADMIN, FOTO_TERIMA, FOTO_TOLAK, KELAS_BAIK, KELAS_RUSAK, HasilFoto, model_aktif
from jalanku.modules.penanganan import layanan

URL = "/api/petugas/laporan"

AI_BAIK = HasilFoto(
    kelas=KELAS_BAIK, confidence=0.93, kemiripan=0.9, keputusan=FOTO_TOLAK, alasan="Jalan tampak baik (SIMULASI)."
)
AI_RUSAK = HasilFoto(
    kelas=KELAS_RUSAK, confidence=0.88, kemiripan=0.9, keputusan=FOTO_TERIMA, alasan="Masih ada lubang (SIMULASI)."
)
AI_RAGU = HasilFoto(
    kelas=KELAS_BAIK, confidence=0.55, kemiripan=0.9, keputusan=FOTO_ADMIN, alasan="AI kurang yakin (SIMULASI)."
)


def _buat_laporan(sedang: bool = True) -> laporan.Laporan:
    """Laporan terverifikasi di Monas (SUDIN_JP); ``sedang=False`` membiarkannya Belum Dikerjakan."""
    lat, lon = TITIK["monas"]
    lap = laporan.buat_laporan(
        laporan.LaporanBaru(
            pelapor_id=7,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Kecamatan Uji",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(64, 64)],
            keputusan_ai="terverifikasi",
            tingkat=laporan.TINGKAT_RUSAK,
        )
    )
    if sedang:
        laporan.ubah_status(lap.nomor, laporan.STATUS_SEDANG, laporan.PELAKU_PETUGAS)
    return lap


@pytest.fixture
def petugas_jp(buat_klien):
    return buat_klien("petugas", email="petugas.jp@uji.test", instansi_id="SUDIN_JP")


@pytest.fixture
def panggilan_ai(monkeypatch):
    """Ganti ``periksa_foto`` dengan hasil tetap dan catat berapa kali dipanggil."""
    dipanggil: list[bytes] = []

    def pasang(hasil: HasilFoto | Exception):
        def palsu(data: bytes) -> HasilFoto:
            dipanggil.append(data)
            if isinstance(hasil, Exception):
                raise hasil
            return hasil

        monkeypatch.setattr(layanan, "periksa_foto", palsu)
        return dipanggil

    return pasang


def _selesai(klien, nomor: str):
    berkas = {"foto": ("sesudah.jpg", foto_bytes(64, 64, warna=(40, 40, 40)), "image/jpeg")}
    return klien.post(f"{URL}/{nomor}/status", data={"ke": laporan.STATUS_TINDAK_LANJUT, "catatan": ""}, files=berkas)


def _hasil_ai_publik(klien, nomor: str) -> dict:
    detail = klien.get(f"/api/laporan/{nomor}")
    assert detail.status_code == 200, detail.text
    sesudah = [f for f in detail.json()["foto"] if f["jenis"] == "sesudah"]
    assert len(sesudah) == 1
    return sesudah[0]["hasil_ai"]


# --- Fungsi murni --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("hasil", "tinjau"),
    [(AI_BAIK, False), (AI_RUSAK, True), (AI_RAGU, True)],
    ids=["baik dan yakin", "masih rusak", "AI ragu"],
)
def test_perlu_ditinjau_bila_bukan_baik_atau_keputusan_admin(hasil, tinjau):
    assert layanan.perlu_ditinjau(hasil) is tinjau


# --- API -----------------------------------------------------------------------------------------


def test_foto_dinilai_baik_tersimpan_dan_tampil_publik(petugas_jp, klien, panggilan_ai):
    """Given laporan Sedang Dikerjakan / When petugas menandai Selesai dan AI menilai jalan sudah baik
    / Then status Selesai, verifikasi_foto berisi hasil AI tanpa tanda tinjau, dan hasilnya publik."""
    dipanggil = panggilan_ai(AI_BAIK)
    lap = _buat_laporan()

    r = _selesai(petugas_jp, lap.nomor)

    assert r.status_code == 200, r.text
    assert r.json()["status"] == laporan.STATUS_TINDAK_LANJUT
    verifikasi = r.json()["verifikasi_foto"]
    assert verifikasi["kelas"] == KELAS_BAIK and verifikasi["perlu_ditinjau"] is False
    assert len(dipanggil) == 1
    assert _hasil_ai_publik(klien, lap.nomor) == verifikasi


@pytest.mark.parametrize("hasil", [AI_RUSAK, AI_RAGU], ids=["masih rusak", "AI ragu"])
def test_foto_tidak_dinilai_baik_tetap_selesai_tetapi_perlu_ditinjau(petugas_jp, klien, panggilan_ai, hasil):
    panggilan_ai(hasil)
    lap = _buat_laporan()

    r = _selesai(petugas_jp, lap.nomor)

    assert r.status_code == 200, r.text
    assert laporan.ambil_laporan(lap.nomor).status == laporan.STATUS_TINDAK_LANJUT
    assert r.json()["verifikasi_foto"]["perlu_ditinjau"] is True
    assert _hasil_ai_publik(klien, lap.nomor)["perlu_ditinjau"] is True


def test_model_tidak_aktif_ditandai_perlu_ditinjau(petugas_jp, klien, monkeypatch):
    """AC 3: model dimatikan lewat JALANKU_AI_AKTIF=0, jadi modul ai asli (bukan tiruan) menyerahkan ke Admin.

    Review #89 (Neilson): tanpa mematikan model, setelah #97 test ini menguji model aktif dan hanya lulus kebetulan.
    """
    monkeypatch.setenv("JALANKU_AI_AKTIF", "0")
    muat_ulang_pengaturan()
    assert model_aktif() is False
    lap = _buat_laporan()

    r = _selesai(petugas_jp, lap.nomor)

    assert r.status_code == 200, r.text
    verifikasi = r.json()["verifikasi_foto"]
    assert verifikasi["kelas"] is None
    assert verifikasi["keputusan"] == FOTO_ADMIN and verifikasi["perlu_ditinjau"] is True
    assert _hasil_ai_publik(klien, lap.nomor)["perlu_ditinjau"] is True


def test_galat_ai_tidak_menggagalkan_selesai(petugas_jp, panggilan_ai):
    panggilan_ai(RuntimeError("model rusak"))
    lap = _buat_laporan()

    r = _selesai(petugas_jp, lap.nomor)

    assert r.status_code == 200, r.text
    assert laporan.ambil_laporan(lap.nomor).status == laporan.STATUS_TINDAK_LANJUT
    verifikasi = r.json()["verifikasi_foto"]
    assert verifikasi["perlu_ditinjau"] is True
    assert verifikasi["alasan"] == layanan.ALASAN_AI_GAGAL
    assert "model rusak" not in r.text  # detail galat internal tidak bocor ke klien


def test_mulai_dikerjakan_tidak_memanggil_ai(petugas_jp, panggilan_ai):
    dipanggil = panggilan_ai(AI_BAIK)
    lap = _buat_laporan(sedang=False)

    r = petugas_jp.post(f"{URL}/{lap.nomor}/status", data={"ke": laporan.STATUS_SEDANG, "catatan": ""})

    assert r.status_code == 200, r.text
    assert r.json()["verifikasi_foto"] is None
    assert dipanggil == []


def test_petugas_wilayah_lain_tidak_memicu_ai(buat_klien, panggilan_ai):
    """Otorisasi wilayah dicek sebelum model dijalankan: tidak ada kerja AI untuk permintaan yang ditolak."""
    dipanggil = panggilan_ai(AI_BAIK)
    lap = _buat_laporan()
    petugas_js = buat_klien("petugas", email="petugas.js@uji.test", instansi_id="SUDIN_JS")

    assert _selesai(petugas_js, lap.nomor).status_code == 403
    assert dipanggil == []
