"""US-22 (FR-AI-03): metrik kinerja AI dan ekspor foto berlabel. Semua laporan di sini data uji SIMULASI."""

from __future__ import annotations

import csv
import io
from zipfile import ZipFile

import pytest

from conftest import foto_bytes
from jalanku.core import hapus_berkas
from jalanku.core.waktu import atur_waktu
from jalanku.modules import laporan as L

METRIK = "/api/admin/ai/metrik"
EKSPOR = "/api/admin/ai/ekspor"


def _hasil(kelas: str | None, kemiripan: float = 0.95) -> dict:
    return {"kelas": kelas, "confidence": 0.9 if kelas else None, "kemiripan": kemiripan if kelas else None}


def _laporan(keputusan: str = "perlu_admin", hasil: list[dict] | None = None, **ubah) -> L.Laporan:
    hasil = [_hasil("rusak")] if hasil is None else hasil
    data = {
        "pelapor_id": 1,
        "lat": -6.1754,
        "lon": 106.8272,
        "sumber_lokasi": "gps",
        "kota": "Jakarta Pusat",
        "kecamatan": "Gambir",
        "instansi_id": "SUDIN_JP",
        "foto": [foto_bytes(warna=(60 + 20 * i, 60, 60)) for i in range(len(hasil))],
        "keputusan_ai": keputusan,
        "tingkat": L.TINGKAT_RUSAK if keputusan == "terverifikasi" else None,
        "hasil_ai": hasil,
        "keterangan": "Keterangan rahasia pelapor",
        "versi_model": "uji-1",
    } | ubah
    return L.buat_laporan(L.LaporanBaru(**data))


def _nilai(lap: L.Laporan, label: str) -> None:
    """Admin memberi label akhir: verifikasi untuk kelas rusak, tolak untuk sisanya."""
    if label in L.URUTAN_TINGKAT:
        L.ubah_status(lap.nomor, L.STATUS_BELUM, L.PELAKU_ADMIN, tingkat=label, label_akhir=label)
    else:
        L.ubah_status(lap.nomor, L.STATUS_DITOLAK, L.PELAKU_ADMIN, catatan="Bukan jalan rusak", label_akhir=label)


@pytest.fixture
def admin(buat_klien):
    return buat_klien("admin")


def _arsip(respons) -> tuple[ZipFile, list[dict]]:
    arsip = ZipFile(io.BytesIO(respons.content))
    return arsip, list(csv.DictReader(io.StringIO(arsip.read("label.csv").decode("utf-8"))))


# --- Hak akses -----------------------------------------------------------------------------------


@pytest.mark.parametrize("jalur", [METRIK, EKSPOR])
def test_hanya_admin(klien, buat_klien, jalur):
    assert klien.get(jalur).status_code == 401
    assert buat_klien("pelapor").get(jalur).status_code == 403
    assert buat_klien("petugas", instansi_id="SUDIN_JP").get(jalur).status_code == 403


# --- Metrik --------------------------------------------------------------------------------------


def test_metrik_kosong_bernilai_null(admin):
    r = admin.get(METRIK)

    assert r.status_code == 200
    assert r.json() == {
        "periode_hari": 30,
        "jumlah_laporan": 0,
        "persen_diputuskan_ai": None,
        "persen_kesepakatan_admin": None,
        "banding_diajukan": 0,
        "banding_dikabulkan": 0,
        "koreksi_tingkat": 0,
    }


def test_metrik_menghitung_keputusan_dan_kesepakatan(admin):
    _laporan("terverifikasi")
    _laporan("ditolak", [_hasil("baik")])
    _nilai(_laporan(hasil=[_hasil("rusak")]), "rusak")  # sepakat
    _nilai(_laporan(hasil=[_hasil("kurang_baik")]), "rusak")  # berbeda

    data = admin.get(METRIK).json()

    assert data["jumlah_laporan"] == 4
    assert data["persen_diputuskan_ai"] == 50.0
    assert data["persen_kesepakatan_admin"] == 50.0


@pytest.mark.parametrize(
    ("hasil", "label"),
    [
        ([_hasil("baik"), _hasil("rusak")], "rusak"),  # kelas terparah mewakili laporan (BR-07)
        ([_hasil("rusak", kemiripan=0.2)], "bukan_jalan"),  # tidak mirip jalan = AI menebak bukan jalan
        ([_hasil("rusak", kemiripan=0.2), _hasil("kurang_baik")], "kurang_baik"),
    ],
)
def test_tebakan_ai_per_laporan(admin, hasil, label):
    _nilai(_laporan(hasil=hasil), label)

    assert admin.get(METRIK).json()["persen_kesepakatan_admin"] == 100.0


def test_label_tanpa_hasil_ai_tidak_dihitung_sebagai_kesepakatan(admin):
    _nilai(_laporan("tidak_aktif", [_hasil(None)]), "rusak")

    data = admin.get(METRIK).json()

    assert data["jumlah_laporan"] == 1
    assert data["persen_diputuskan_ai"] == 0.0
    assert data["persen_kesepakatan_admin"] is None


def test_banding_dikabulkan_hanya_bila_admin_membatalkan_penolakan(admin):
    menunggu, ditolak_lagi, dikabulkan = (_laporan("ditolak", [_hasil("baik")]) for _ in range(3))
    for lap in (menunggu, ditolak_lagi, dikabulkan):
        L.ubah_status(lap.nomor, L.STATUS_MENUNGGU, L.PELAKU_PELAPOR, pengguna_id=1, catatan="Banding")
    _nilai(ditolak_lagi, "baik")
    _nilai(dikabulkan, "rusak")

    data = admin.get(METRIK).json()

    assert (data["banding_diajukan"], data["banding_dikabulkan"]) == (3, 1)


def test_koreksi_tingkat_dihitung_per_koreksi_dan_mengubah_label_akhir(admin):
    lap = _laporan("terverifikasi", [_hasil("rusak")])
    L.ubah_tingkat(lap.nomor, "kurang_baik", 1, "Salah tingkat")
    L.ubah_tingkat(lap.nomor, "rusak", 1, "Ternyata dalam")

    data = admin.get(METRIK).json()

    assert data["koreksi_tingkat"] == 2
    assert data["persen_kesepakatan_admin"] == 100.0


def test_laporan_contoh_dan_di_luar_periode_tidak_ikut(admin):
    atur_waktu("2026-10-01T00:00:00+00:00")
    _laporan("terverifikasi")
    atur_waktu("2026-12-01T00:00:00+00:00")
    _laporan("terverifikasi", simulasi=True)
    _laporan("perlu_admin")

    assert admin.get(METRIK, params={"hari": 30}).json()["jumlah_laporan"] == 1
    assert admin.get(METRIK, params={"hari": 90}).json()["jumlah_laporan"] == 2


@pytest.mark.parametrize("hari", [0, 366])
def test_periode_di_luar_batas_ditolak(admin, hari):
    assert admin.get(METRIK, params={"hari": hari}).status_code == 400


# --- Ekspor --------------------------------------------------------------------------------------


def test_ekspor_berisi_foto_dan_label_tanpa_identitas(admin):
    lap = _laporan(hasil=[_hasil("rusak"), _hasil("kurang_baik")])
    _nilai(lap, "rusak")
    _laporan("terverifikasi")  # diputuskan AI tanpa label Admin: bukan data latih

    r = admin.get(EKSPOR)

    assert r.status_code == 200
    assert r.headers["content-type"] == "application/zip"
    assert "attachment" in r.headers["content-disposition"] and r.headers["cache-control"] == "private, no-store"
    arsip, baris = _arsip(r)
    assert [b["berkas"] for b in baris] == [f"foto/{lap.nomor}-1.jpg", f"foto/{lap.nomor}-2.jpg"]
    assert {b["label"] for b in baris} == {"rusak"} and [b["kelas_ai"] for b in baris] == ["rusak", "kurang_baik"]
    assert set(arsip.namelist()) == {"label.csv", *(b["berkas"] for b in baris)}
    assert all(arsip.read(b["berkas"]).startswith(b"\xff\xd8") for b in baris)
    teks = arsip.read("label.csv").decode("utf-8")
    assert "rahasia" not in teks and "pelapor" not in teks and "106.8272" not in teks


def test_ekspor_tanpa_foto_sesudah_dan_laporan_contoh(admin):
    lap = _laporan()
    _nilai(lap, "rusak")
    L.ubah_status(lap.nomor, L.STATUS_SEDANG, L.PELAKU_PETUGAS)
    L.ubah_status(lap.nomor, L.STATUS_SELESAI, L.PELAKU_PETUGAS, foto_sesudah=foto_bytes())
    _nilai(_laporan(simulasi=True), "rusak")

    _, baris = _arsip(admin.get(EKSPOR))

    assert [b["nomor"] for b in baris] == [lap.nomor]


def test_ekspor_kosong_tetap_zip_dengan_kepala_kolom(admin):
    arsip, baris = _arsip(admin.get(EKSPOR))

    assert baris == [] and arsip.read("label.csv").startswith(b"berkas,nomor,label")


def test_ekspor_melewati_berkas_yang_hilang(admin):
    lap = _laporan()
    _nilai(lap, "rusak")
    hapus_berkas(L.daftar_foto(lap.id)[0].berkas)

    r = admin.get(EKSPOR)

    assert r.status_code == 200 and _arsip(r)[1] == []
