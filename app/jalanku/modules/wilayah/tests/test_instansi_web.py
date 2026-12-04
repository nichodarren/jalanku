"""Penjaga statis frontend #/admin/instansi (US-26). Repo belum punya test runner JavaScript; perilaku di browser dicek
manual (lihat PR)."""

from __future__ import annotations

from pathlib import Path

INDEX = Path(__file__).resolve().parents[3] / "web" / "modules" / "wilayah" / "index.js"


def _kode() -> str:
    return INDEX.read_text(encoding="utf-8")


def test_aset_tersaji(klien):
    r = klien.get("/modules/wilayah/index.js")
    assert r.status_code == 200
    assert r.text == _kode()


def test_gagal_memuat_daftar_instansi_menampilkan_pesan():
    """Bila GET /api/instansi gagal, halaman menampilkan pesan galat, bukan hanya judul."""
    kode = _kode()
    sesudah = kode.split('await api.get("/api/instansi")', 1)
    assert len(sesudah) == 2
    sebelum_get = sesudah[0].rsplit("try {", 1)
    assert len(sebelum_get) == 2, "api.get harus berada di dalam try"
    blok_catch = sesudah[1].split("} catch (galat) {", 1)
    assert len(blok_catch) == 2
    isi_catch = blok_catch[1].split("finally", 1)[0].split("\n    }", 1)[0]
    assert "Daftar instansi gagal dimuat" in isi_catch
    assert 'role: "alert"' in isi_catch


def test_simpan_tanpa_perubahan_tidak_mengirim_permintaan():
    """Saran review #82: tombol Simpan tanpa perubahan memberi tahu pengguna, tanpa PATCH ke server."""
    kode = _kode()
    assert "Tidak ada perubahan." in kode
    bagian = kode.split("Tidak ada perubahan.", 1)[0].rsplit('addEventListener("submit"', 1)
    assert len(bagian) == 2, "pengecekan perubahan harus di handler submit"
    assert "api.patch" not in bagian[1], "pengecekan harus sebelum PATCH"


def test_tanpa_innerhtml_dan_inline_style():
    kode = _kode()
    assert ".innerHTML" not in kode and ".style." not in kode and '"style"' not in kode
