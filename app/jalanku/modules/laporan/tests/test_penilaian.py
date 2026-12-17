"""Penilaian warga setelah Selesai (CR #120 R11, replikasi JakLapor: penilaian layanan + "Belum beres").

Aturan (keputusan user 17 Des 2026: bintang 1–5 + komentar opsional + "Belum beres"; bentuk sementara, disesuaikan
bila bentuk asli JAKI terlihat):
- Hanya pelapor laporan itu, hanya saat status Selesai, sekali per laporan.
- "Belum beres" = buka ulang Selesai → Sedang Dikerjakan dengan alasan ≥ 5 karakter; tidak bisa setelah dinilai.
- Setelah dibuka ulang lalu Selesai lagi, pelapor bisa menilai.
- Penilaian tampil di detail tanpa identitas; komentar ≤ 500 karakter.
Teknik: decision table peran × status × sudah dinilai; boundary bintang 0/1/5/6 dan komentar 500/501.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes, selesaikan
from jalanku.modules import laporan as L


def _selesai(klien_pelapor) -> L.Laporan:
    """Laporan milik pengguna klien ini (id dari /api/akun/saya), dibawa sampai Selesai."""
    pid = klien_pelapor.get("/api/akun/saya").json()["id"]
    lat, lon = TITIK["monas"]
    lap = L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=pid,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(64, 48)],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
        )
    )
    selesaikan(lap.nomor)
    return L.ambil_laporan(lap.nomor)


@pytest.fixture
def pelapor(buat_klien):
    return buat_klien("pelapor", email="pemilik@uji.test")


def test_pelapor_menilai_laporan_selesai_dan_tampil_di_detail(pelapor, buat_klien):
    lap = _selesai(pelapor)
    r = pelapor.post(
        f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 4, "komentar": "  Sudah rata, terima kasih  "}
    )
    assert r.status_code == 200, r.text
    assert r.json()["bintang"] == 4 and r.json()["komentar"] == "Sudah rata, terima kasih"
    d = buat_klien().get(f"/api/laporan/{lap.nomor}").json()
    assert d["penilaian"]["bintang"] == 4 and d["penilaian"]["komentar"] == "Sudah rata, terima kasih"
    assert "pengguna_id" not in d["penilaian"]


def test_komentar_opsional(pelapor):
    lap = _selesai(pelapor)
    r = pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5})
    assert r.status_code == 200 and r.json()["komentar"] == ""


@pytest.mark.parametrize("bintang", [0, 6])
def test_bintang_di_luar_1_sampai_5_ditolak(pelapor, bintang):
    lap = _selesai(pelapor)
    assert pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": bintang}).status_code == 422


def test_komentar_500_lolos_501_ditolak(pelapor):
    lap = _selesai(pelapor)
    assert (
        pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 3, "komentar": "a" * 501}).status_code
        == 422
    )
    assert (
        pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 3, "komentar": "a" * 500}).status_code
        == 200
    )


def test_hanya_sekali(pelapor):
    lap = _selesai(pelapor)
    pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 4})
    r = pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 1})
    assert r.status_code == 409
    assert L.ambil_penilaian(lap.id).bintang == 4


def test_bukan_pelapor_tidak_bisa_menilai(pelapor, buat_klien):
    lap = _selesai(pelapor)
    lain = buat_klien("pelapor", email="lain@uji.test")
    assert lain.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5}).status_code == 403
    admin = buat_klien("admin")
    assert admin.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5}).status_code == 403
    assert buat_klien().post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5}).status_code == 401


def test_belum_selesai_tidak_bisa_dinilai(pelapor):
    lap = _selesai(pelapor)
    pelapor.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "Lubangnya muncul lagi"})
    r = pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5})
    assert r.status_code == 409


def test_belum_beres_membuka_ulang_dengan_alasan(pelapor):
    lap = _selesai(pelapor)
    r = pelapor.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "Lubangnya muncul lagi"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == L.STATUS_SEDANG
    entri = L.timeline(lap.id)[-1]
    assert (entri.dari_status, entri.ke_status, entri.pelaku) == (L.STATUS_SELESAI, L.STATUS_SEDANG, L.PELAKU_PELAPOR)
    assert entri.catatan == "Lubangnya muncul lagi"


def test_belum_beres_wajib_alasan(pelapor):
    lap = _selesai(pelapor)
    r = pelapor.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "ok"})
    assert r.status_code == 400
    assert L.ambil_laporan(lap.nomor).status == L.STATUS_SELESAI


def test_belum_beres_tidak_bisa_setelah_dinilai(pelapor):
    lap = _selesai(pelapor)
    pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 2})
    r = pelapor.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "Lubangnya muncul lagi"})
    assert r.status_code == 409


def test_belum_beres_hanya_pelapor(pelapor, buat_klien):
    lap = _selesai(pelapor)
    lain = buat_klien("pelapor", email="lain@uji.test")
    assert (
        lain.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "Lubangnya muncul lagi"}).status_code == 403
    )


def test_setelah_dibuka_ulang_dan_selesai_lagi_bisa_dinilai(pelapor):
    lap = _selesai(pelapor)
    pelapor.post(f"/api/laporan/{lap.nomor}/buka-ulang", json={"alasan": "Lubangnya muncul lagi"})
    selesaikan(lap.nomor)
    assert pelapor.post(f"/api/laporan/{lap.nomor}/penilaian", json={"bintang": 5}).status_code == 200


def test_laporan_yang_tidak_boleh_dilihat_404(buat_klien):
    lain = buat_klien("pelapor", email="lain@uji.test")
    assert lain.post("/api/laporan/JK-99999/penilaian", json={"bintang": 5}).status_code == 404
    assert lain.post("/api/laporan/JK-99999/buka-ulang", json={"alasan": "Lubangnya muncul lagi"}).status_code == 404


def test_detail_tanpa_penilaian_null(pelapor, buat_klien):
    lap = _selesai(pelapor)
    assert buat_klien().get(f"/api/laporan/{lap.nomor}").json()["penilaian"] is None
