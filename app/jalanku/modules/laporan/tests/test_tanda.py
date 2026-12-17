"""Simpan / Ditandai (CR #120 R9, replikasi JakLapor "Simpan" + Aktivitas "Ditandai").

Aturan: hanya pengguna masuk; hanya laporan yang boleh ia lihat (BR-06 + Privat) — selain itu 404 seperti
nomor yang tidak ada; menandai dua kali tidak menggandakan; daftar Ditandai terbaru dulu dan hanya berisi
laporan yang masih boleh dilihat; tanda ikut terhapus bersama akun (FR-AKN-04) dan bersama laporannya.
"""

from __future__ import annotations

import pytest

from conftest import TITIK, foto_bytes
from jalanku.core import db
from jalanku.core.kejadian import terbitkan
from jalanku.modules import laporan as L
from jalanku.modules.akun import AkunDihapus


def _buat(pelapor_id: int = 7, keputusan: str = "terverifikasi", titik: str = "monas", **ubah) -> L.Laporan:
    lat, lon = TITIK[titik]
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=pelapor_id,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes(64, 48)],
            keputusan_ai=keputusan,
            tingkat=L.TINGKAT_RUSAK if keputusan == "terverifikasi" else None,
            **ubah,
        )
    )


def test_tandai_dan_hapus_tanda_di_domain():
    lap = _buat()
    assert L.tandai(lap.id, 5) is True
    assert L.tandai(lap.id, 5) is False  # tidak dobel
    assert [x.nomor for x in L.ditandai_oleh(5)] == [lap.nomor]
    assert L.tanda_massal(5, [lap.id, 999]) == {lap.id}
    assert L.hapus_tanda(lap.id, 5) is True
    assert L.hapus_tanda(lap.id, 5) is False
    assert L.ditandai_oleh(5) == []


def test_ditandai_terbaru_dulu():
    a, b = _buat(), _buat(titik="blok_m")
    L.tandai(b.id, 5)
    L.tandai(a.id, 5)
    assert [x.nomor for x in L.ditandai_oleh(5)] == [a.nomor, b.nomor]


def test_tanda_terhapus_bersama_akun():
    L.pasang()
    lap = _buat()
    L.tandai(lap.id, 5)
    terbitkan(AkunDihapus(5))
    assert L.ditandai_oleh(5) == []


def test_tanda_terhapus_bersama_laporan():
    lap = _buat()
    L.tandai(lap.id, 5)
    kon = db.koneksi()
    try:
        kon.execute("DELETE FROM laporan WHERE id = ?", (lap.id,))
        kon.commit()
        assert kon.execute("SELECT COUNT(*) FROM laporan_tanda").fetchone()[0] == 0
    finally:
        kon.close()


@pytest.fixture
def warga(buat_klien):
    return buat_klien("pelapor", email="penanda@uji.test")


def test_api_simpan_lalu_daftar_ditandai_lalu_hapus(warga):
    lap = _buat()
    r = warga.put(f"/api/laporan/{lap.nomor}/tanda")
    assert r.status_code == 200 and r.json() == {"nomor": lap.nomor, "ditandai": True}
    assert warga.put(f"/api/laporan/{lap.nomor}/tanda").json()["ditandai"] is True  # idempoten
    daftar = warga.get("/api/saya/ditandai").json()
    assert [d["nomor"] for d in daftar] == [lap.nomor]
    assert daftar[0]["foto_url"].startswith("/api/foto/")
    assert {"status", "tingkat", "kecamatan", "kota", "alamat", "dibuat_pada", "jumlah_dukungan"} <= daftar[0].keys()
    r = warga.delete(f"/api/laporan/{lap.nomor}/tanda")
    assert r.status_code == 200 and r.json()["ditandai"] is False
    assert warga.get("/api/saya/ditandai").json() == []


def test_api_wajib_masuk(klien):
    lap = _buat()
    assert klien.put(f"/api/laporan/{lap.nomor}/tanda").status_code == 401
    assert klien.get("/api/saya/ditandai").status_code == 401


@pytest.mark.parametrize(
    "ubah",
    [
        {"keputusan": "perlu_admin"},  # menunggu verifikasi milik orang lain
        {"visibilitas": "privat"},  # Privat milik orang lain
    ],
    ids=["menunggu-orang-lain", "privat-orang-lain"],
)
def test_api_laporan_yang_tidak_boleh_dilihat_404(warga, ubah):
    lap = _buat(**ubah)
    assert warga.put(f"/api/laporan/{lap.nomor}/tanda").status_code == 404
    assert warga.put("/api/laporan/JK-99999/tanda").status_code == 404


def test_daftar_ditandai_hanya_yang_masih_boleh_dilihat(warga):
    lap = _buat()
    warga.put(f"/api/laporan/{lap.nomor}/tanda")
    # Dibuat privat langsung di DB untuk mensimulasikan laporan yang tidak lagi boleh dilihat penanda.
    kon = db.koneksi()
    try:
        kon.execute("UPDATE laporan SET visibilitas = 'privat' WHERE id = ?", (lap.id,))
        kon.commit()
    finally:
        kon.close()
    assert warga.get("/api/saya/ditandai").json() == []
