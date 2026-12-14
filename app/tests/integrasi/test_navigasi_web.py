"""Penjaga statis kerangka navigasi (web/app.js + web/shared/gaya.css), masukan UX M6.

Di layar sempit menu utama pindah ke bar bawah yang menempel, supaya tidak menumpuk di atas dan
mendorong peta ke bawah. Repo belum punya test runner JS; perilaku visual dicek di Chrome headless
(lihat PR). Yang dijaga di sini: aturan CSS-nya ada dan menu aktif ditandai untuk pembaca layar.
"""

from __future__ import annotations

import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[2] / "jalanku" / "web"


def _blok_media_sempit(css: str) -> str:
    m = re.search(r"@media \(max-width: 719px\) \{(.*?)\n\}", css, re.S)
    assert m, "blok @media (max-width: 719px) tidak ada"
    return m.group(1)


def test_menu_jadi_bar_bawah_di_layar_sempit():
    blok = _blok_media_sempit((WEB / "shared" / "gaya.css").read_text(encoding="utf-8"))
    nav = re.search(r"#navigasi \{(.*?)\}", blok, re.S).group(1)
    for aturan in ("position: fixed", "bottom: 0", "flex-wrap: nowrap", "overflow-x: auto", "safe-area-inset-bottom"):
        assert aturan in nav, aturan
    # isi halaman & toast tidak tertutup bar
    assert re.search(r"body \{[^}]*padding-bottom", blok)
    assert re.search(r"\.toast \{[^}]*bottom", blok)
    # bar di atas kontrol peta Leaflet (z-index 1000)
    assert int(re.search(r"z-index: (\d+)", nav).group(1)) > 1000


def test_item_menu_tetap_mudah_disentuh():
    css = (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")
    assert "min-height: var(--sentuh-min)" in re.search(r"#navigasi a \{(.*?)\}", css, re.S).group(1)


def test_menu_aktif_ditandai_dan_terlihat():
    js = (WEB / "app.js").read_text(encoding="utf-8")
    assert '"aria-current"' in js
    assert "scrollIntoView" in js


def test_tampilan_lebar_tidak_berubah():
    # di luar blok media sempit, navigasi tetap di header (tidak fixed)
    css = (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")
    luar = css.replace(_blok_media_sempit(css), "")
    assert "position: fixed" not in re.search(r"#navigasi \{(.*?)\}", luar, re.S).group(1)


def test_membuka_halaman_tidak_menggulir_sendiri():
    # Saran review #32: fokus ke isi untuk pembaca layar tanpa membuat halaman melompat.
    assert "wadah.focus({ preventScroll: true })" in (WEB / "app.js").read_text(encoding="utf-8")


# --- Menu "Lainnya" di layar sempit (temuan QA M5, 3 Des): bar bawah maksimal 5 isi ---------------


def _js() -> str:
    return (WEB / "app.js").read_text(encoding="utf-8")


def test_bar_bawah_maksimal_lima_isi():
    js = _js()
    assert re.search(r"const MAKS_BAR = 5;", js), "batas isi bar bawah harus 5 (4 menu + Lainnya)"
    # prioritas per peran: halaman kerja petugas/Admin dulu, lalu alur warga
    urutan = re.search(r"const PRIORITAS_BAR = \[(.*?)\];", js, re.S).group(1)
    jalur = re.findall(r'"(#/[a-z/]+)"', urutan)
    assert jalur[:2] == ["#/petugas", "#/admin"]
    assert jalur.index("#/peta") < jalur.index("#/lapor") < jalur.index("#/saya") < jalur.index("#/kabar")


def test_tombol_lainnya_aksesibel():
    js = _js()
    for wajib in ('"aria-expanded"', '"aria-controls"', '"nav-lainnya"', '"Escape"', "Lainnya"):
        assert wajib in js, wajib
    # menu aktif yang tersembunyi di panel tetap ditandai lewat tombolnya
    assert re.search(r"tombol\.classList\.add\(\"aktif\"\)|class: .*aktif", js)


def test_panel_lainnya_tertutup_saat_fokus_keluar():
    # Review Ivan #98: panel jangan tetap terbuka setelah fokus (Tab) pindah ke luar tombol dan panelnya.
    m = re.search(r'addEventListener\("focusout", \(e\) => \{(.*?)\n\}\);', _js(), re.S)
    assert m, "listener focusout untuk panel Lainnya tidak ada"
    for wajib in ("#nav-lainnya", "#tombol-lainnya", "relatedTarget", "tutupLainnya()"):
        assert wajib in m.group(1), wajib


def test_menu_aktif_dicocokkan_per_segmen_jalur():
    # "#/laporan/JK-00001" diawali "#/lapor": dulu "Laporkan" ikut ditandai halaman aktif (aria-current)
    # di halaman detail. Sekarang cocok bila sama persis atau awalan per segmen, dan yang terpanjang menang.
    js = _js()
    assert "hash.startsWith(r.jalur)" not in js
    m = re.search(r"function ruteMenuAktif\(menu, hash\) \{(.*?)\n\}", js, re.S)
    assert m, "fungsi ruteMenuAktif tidak ada"
    assert "hash === r.jalur || hash.startsWith(`${r.jalur}/`)" in m.group(1)
    assert "b.jalur.length - a.jalur.length" in m.group(1)


def test_tombol_memakai_font_halaman():
    # Tanpa ini browser memakai font bawaan tombol (Arial), beda dari teks lain (system-ui), termasuk "Lainnya".
    css = (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")
    aturan = re.search(r"button, \.tombol \{(.*?)\}", css, re.S)
    assert aturan, "aturan button, .tombol tidak ada"
    assert "font-family: inherit" in aturan.group(1)


def test_panel_lainnya_hanya_di_layar_sempit():
    css = (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")
    blok = _blok_media_sempit(css)
    luar = css.replace(blok, "")
    # layar lebar: tombol disembunyikan dan isi panel tampil sebaris seperti menu biasa
    assert re.search(r"#tombol-lainnya \{[^}]*display: none", luar)
    assert re.search(r"#nav-lainnya \{[^}]*display: contents", luar)
    # layar sempit: panel melayang di atas bar dan tertutup sampai dibuka
    panel = re.search(r"#nav-lainnya \{(.*?)\}", blok, re.S).group(1)
    assert "position: fixed" in panel and "display: none" in panel
    assert re.search(r"#nav-lainnya\.terbuka \{[^}]*display: flex", blok)
    assert re.search(r"#tombol-lainnya \{[^}]*display: inline-flex", blok)


def test_label_pendek_hanya_di_bar_sempit():
    js = _js()
    pendek = re.search(r"const JUDUL_BAR = \{(.*?)\};", js, re.S).group(1)
    assert '"#/saya": "Laporanku"' in pendek and '"#/petugas": "Tugas"' in pendek
    css = (WEB / "shared" / "gaya.css").read_text(encoding="utf-8")
    blok = _blok_media_sempit(css)
    luar = css.replace(blok, "")
    assert re.search(r"\.judul-pendek \{[^}]*display: none", luar)
    # hanya item bar (anak langsung #navigasi) yang memakai label pendek; panel tetap judul lengkap
    assert re.search(r"#navigasi > a \.judul-pendek \{[^}]*display: inline", blok)
    assert re.search(r"#navigasi > a \.judul-panjang \{[^}]*display: none", blok)
