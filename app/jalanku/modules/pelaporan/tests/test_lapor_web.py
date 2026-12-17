"""Alur web #/lapor setara JakLapor (CR #120 R2–R6): cek statis berkas JS supaya batas di layar sama dengan server.

Perilaku di browser diuji di ``tests/sistem/test_alur_web.py`` (marker ``sistem``).
"""

from __future__ import annotations

import re
from pathlib import Path

from jalanku.modules import laporan as L
from jalanku.modules.pelaporan import layanan as P

WEB = Path(__file__).resolve().parents[3] / "web"
FOLDER = WEB / "modules" / "pelaporan"


def _baca(nama: str) -> str:
    return (FOLDER / nama).read_text(encoding="utf-8")


def _konstanta(kode: str, nama: str) -> int:
    m = re.search(rf"const {nama} = (\d+);", kode)
    assert m, f"{nama} tidak ditemukan"
    return int(m.group(1))


def test_empat_langkah_foto_lokasi_detail_tinjau():
    kode = _baca("lapor.js")
    assert _konstanta(kode, "JUMLAH_LANGKAH") == 4
    assert "const semua = [bagianFoto, lokasi.bagian, detail.bagian, bagianKirim, selesai];" in kode
    assert '"Tinjau laporan"' in kode
    assert 'baris("triangle-alert", "Kategori", "Jalan rusak")' in kode  # kategori JakLapor tetap "Jalan"


def test_batas_deskripsi_di_layar_sama_dengan_server():
    kode = _baca("langkah-detail.js")
    assert _konstanta(kode, "MIN_DESKRIPSI") == P.MIN_KETERANGAN == 20
    assert _konstanta(kode, "MAKS_DESKRIPSI") == L.MAKS_KETERANGAN == 2000
    assert "maxlength: MAKS_DESKRIPSI" in kode


def test_deskripsi_punya_panduan_yang_bisa_disembunyikan_dan_keping_frasa():
    kode = _baca("langkah-detail.js")
    assert '"aria-expanded": "true"' in kode and '"aria-controls": "pl-panduan"' in kode
    assert 'class: "chip"' in kode and "tambahFrasa(f)" in kode


def test_batas_detail_alamat_di_layar_sama_dengan_server():
    kode = _baca("langkah-lokasi.js")
    assert _konstanta(kode, "MAKS_DETAIL_ALAMAT") == L.MAKS_DETAIL_ALAMAT == 100
    assert "maxlength: MAKS_DETAIL_ALAMAT" in kode


def test_sakelar_lokasi_seperti_jaklapor_dan_atribusi_osm():
    kode = _baca("langkah-lokasi.js")
    assert '"Sama dengan lokasi foto"' in kode and '"Atur lokasi sendiri"' in kode
    assert 'type: "radio", name: "pl-mode-lokasi"' in kode
    assert "© kontributor OpenStreetMap" in kode


def test_tinjau_mengirim_semua_isian_baru_dan_bawaan_publik():
    kode = _baca("lapor.js")
    for nama in ("keterangan", "detail_alamat", "visibilitas", "pernyataan", "abaikan_duplikat"):
        assert f'isi.append("{nama}"' in kode, nama
    assert 'visibilitas: "publik"' in kode
    assert 'pilihanJenis("publik"' in kode and 'pilihanJenis("privat"' in kode


def test_pernyataan_sama_persis_dengan_jaklapor_dan_mengunci_kirim():
    kode = _baca("lapor.js")
    assert 'const PERNYATAAN = "Laporan yang saya buat benar dan dapat dipertanggungjawabkan.";' in kode
    assert 'tombolKirim.setAttribute("aria-disabled", String(belum))' in kode
    assert "if (!centangPernyataan.checked) {" in kode


def test_kebijakan_privasi_menyebut_nominatim_dan_laporan_privat():
    kode = (WEB / "modules" / "akun" / "privasi.js").read_text(encoding="utf-8")
    assert "Nominatim" in kode and "OpenStreetMap Foundation" in kode
    assert "Laporan Privat hanya terlihat oleh Anda, Admin, dan petugas Sudin" in kode


def test_lencana_privat_di_detail_dan_laporan_saya():
    assert 'd.visibilitas === "privat" ? lencanaPrivat() : null' in (
        WEB / "modules" / "laporan" / "index.js"
    ).read_text(encoding="utf-8")
    assert 'lap.visibilitas === "privat" ? lencanaPrivat() : null' in _baca("saya.js")


def test_kebijakan_privasi_menyebut_simpanan_dan_penilaian():
    """CR #120 R12: data baru dari R9 (Simpan) dan R11 (penilaian) disebut di kebijakan privasi."""
    kode = (WEB / "modules" / "akun" / "privasi.js").read_text(encoding="utf-8")
    assert "laporan yang Anda simpan (hanya terlihat oleh Anda)" in kode
    assert "Penilaian tampil di halaman detail laporan tanpa nama atau email." in kode
    assert "Penilaian yang sudah Anda berikan tetap tampil tanpa identitas." in kode
