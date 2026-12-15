"""Penjaga statis frontend akun (#/masuk). Repo belum punya test runner JavaScript; tampilan dicek manual (lihat PR)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

FOLDER = Path(__file__).resolve().parents[3] / "web" / "modules" / "akun"


def _baca(nama: str) -> str:
    return (FOLDER / nama).read_text(encoding="utf-8")


@pytest.mark.parametrize("nama", ["index.js", "akun.css", "privasi.js"])
def test_aset_tersaji(klien, nama):
    r = klien.get(f"/modules/akun/{nama}")
    assert r.status_code == 200
    assert r.text == _baca(nama)


def test_centang_privasi_sebaris_dengan_labelnya():
    """Aturan global `input { width: 100% }` membuat kotak centang privasi melebar dan terpisah dari teksnya.
    Kotak centang memakai kelas `centang` (kotak dulu, lalu teks) dan CSS modul mengembalikan ukurannya."""
    kode = _baca("index.js")
    assert '"/modules/akun/akun.css"' in kode
    assert 'class: "centang"' in kode
    assert 'type: "checkbox"' in kode
    css = _baca("akun.css")
    assert ".centang" in css and "display: flex" in css
    assert ".centang input" in css and "width: 22px" in css


@pytest.mark.parametrize("nama", ["index.js", "privasi.js"])
def test_tanpa_innerhtml_dan_inline_style(nama):
    kode = _baca(nama)
    assert ".innerHTML" not in kode and ".style." not in kode and '"style"' not in kode


def test_halaman_kebijakan_privasi_terdaftar_tanpa_menu():
    """NFR-PRI-03: form daftar meminta persetujuan, jadi teks kebijakannya harus bisa dibuka di aplikasi."""
    kode = _baca("index.js")
    assert 'from "/modules/akun/privasi.js"' in kode
    assert 'jalur: "#/privasi"' in kode
    blok = kode.split('jalur: "#/privasi"', 1)[1].split("},", 1)[0]
    assert "menu: false" in blok and "peran: null" in blok
    assert "muatCss()" in blok  # gaya .privasi ada di akun.css
    css = _baca("akun.css")
    assert ".privasi h2" in css and "var(--teks-subjudul)" in css  # token sistem desain, bukan ukuran mentah


def test_form_daftar_menautkan_kebijakan_privasi():
    """Tautan dibuka di tab baru supaya isian form daftar tidak hilang. Teks + tautan dibungkus satu span:
    label .centang berupa flex dengan gap, jadi tanpa span ada jarak lebar di depan tautan."""
    kode = _baca("index.js")
    form = kode.split("function formDaftar()", 1)[1].split("\n}\n", 1)[0]
    assert 'href: "#/privasi"' in form
    assert 'target: "_blank"' in form and 'rel: "noopener"' in form
    assert re.search(r'el\(\s*"span",\s*\{\},\s*"Saya menyetujui ",\s*el\(\s*"a"', form)


def test_kebijakan_privasi_bisa_dibuka_lagi_dari_profil():
    kode = _baca("index.js")
    profil = kode.split("function halamanProfil(", 1)[1].split("\n}\n", 1)[0]
    assert 'barisTautan("#/privasi"' in profil


def test_kebijakan_privasi_mengikuti_pola_halaman_dan_istilah_ui():
    """Judul memakai kepala-halaman seperti halaman lain; nama tombol dan istilah sama dengan yang tampil di UI."""
    kode = _baca("privasi.js")
    assert '"kepala-halaman"' in kode
    assert '"Hapus akun"' in kode and "Hapus akun saya" not in kode
    assert "password" not in kode.lower() and "kata sandi" in kode.lower()


@pytest.mark.parametrize(
    "isi",
    [
        "Data yang kami simpan",
        "Foto laporan",
        "EXIF",
        "melatih ulang model",  # NFR-PRI-03 menyebut pemakaian ini secara eksplisit
        "tidak pernah ditampilkan",  # NFR-PRI-01: identitas pelapor tidak muncul di publik
        "Menghapus akun",
        "#/masuk",
    ],
)
def test_isi_kebijakan_privasi(isi):
    assert isi in _baca("privasi.js")


def test_kebijakan_menyebut_semua_tempat_foto_tampil_untuk_publik():
    """Kebijakan mengikuti tempat foto benar-benar tampil untuk publik: halaman detail selalu, lalu Beranda dan
    pratinjau peta selama modulnya memuat foto laporan (catatan Yosua di #112). Kalau salah satunya berubah, gagal."""
    kode = _baca("privasi.js")
    peta = (FOLDER.parent / "peta" / "index.js").read_text(encoding="utf-8")
    beranda = (FOLDER.parent / "peta" / "beranda.js").read_text(encoding="utf-8")
    assert "halaman detail laporan" in kode
    assert ("pratinjau peta" in kode) == ("foto.url" in peta)
    assert ("beranda" in kode.lower()) == ("foto.url" in beranda)
