"""Penjaga sistem desain JalanKu (web/shared/gaya.css dan seluruh web/), pemilik M1.

Desain ala Apple hanya layak bila tetap lolos WCAG 2.2 AA, jadi tabel kontras dihitung ulang di setiap
perubahan token: mode terang dan gelap, lencana status (tint 12%), tombol, dan bahan kaca pada kasus
terburuk (konten hitam/putih di bawahnya). Selain itu: semua token yang dipakai harus terdefinisi, semua
ikon harus ada di sprite, dan tidak ada HTML mentah atau style inline (CSP style-src 'self').
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[2] / "jalanku" / "web"
GAYA = WEB / "shared" / "gaya.css"
SPRITE = WEB / "vendor" / "lucide" / "ikon.svg"
JS = sorted(p for p in WEB.rglob("*.js") if "vendor" not in p.parts)
CSS = sorted(p for p in WEB.rglob("*.css") if "vendor" not in p.parts)


# --- Perhitungan kontras (rumus WCAG 2.x, komposit di ruang sRGB seperti browser) ---------------------


def _rgb(warna: str) -> tuple[int, int, int]:
    return tuple(int(warna[i : i + 2], 16) for i in (1, 3, 5))  # type: ignore[return-value]


def _hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{round(c):02x}" for c in rgb)


def _luminansi(warna: str) -> float:
    def kanal(c: int) -> float:
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (kanal(c) for c in _rgb(warna))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _kontras(a: str, b: str) -> float:
    la, lb = sorted((_luminansi(a), _luminansi(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def _campur(depan: str, belakang: str, alfa: float) -> str:
    return _hex(tuple(alfa * x + (1 - alfa) * y for x, y in zip(_rgb(depan), _rgb(belakang), strict=True)))


def _blok_root(css: str, setelah: str = "") -> str:
    awal = css.index(setelah) if setelah else 0
    m = re.search(r":root \{(.*?)\n\s*\}", css[awal:], re.S)
    assert m, f":root setelah {setelah!r} tidak ada"
    return m.group(1)


def _baca_token(blok: str) -> dict[str, str]:
    token = {k: v for k, v in re.findall(r"(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b", blok)}
    for k, r, g, b, a in re.findall(r"(--[\w-]+):\s*rgb\((\d+) (\d+) (\d+) / ([\d.]+)\)", blok):
        token[k] = f"rgba:{_hex((int(r), int(g), int(b)))}:{a}"
    return token


def _tema() -> dict[str, dict[str, str]]:
    css = GAYA.read_text(encoding="utf-8")
    terang = _baca_token(_blok_root(css))
    gelap = {**terang, **_baca_token(_blok_root(css, "@media (prefers-color-scheme: dark)"))}
    return {"terang": terang, "gelap": gelap}


TEMA = _tema()


def _tint(t: dict[str, str], nada: str, persen: float, dasar: str = "--warna-permukaan") -> str:
    return _campur(t[nada], t[dasar], persen)


# --- Kontras teks (4,5:1) dan objek grafis (3:1) di kedua tema --------------------------------------------

PASANGAN_TEKS = [
    ("--warna-teks", "--warna-latar"),
    ("--warna-teks", "--warna-permukaan"),
    ("--warna-teks", "--warna-permukaan-tinggi"),
    ("--warna-teks-redup", "--warna-latar"),
    ("--warna-teks-redup", "--warna-permukaan"),
    ("--warna-teks-redup", "--warna-permukaan-tinggi"),
    ("--warna-aksen", "--warna-latar"),
    ("--warna-aksen", "--warna-permukaan"),
    ("--warna-pada-aksen", "--warna-aksen"),
    ("--warna-bahaya-teks", "--warna-permukaan"),
    ("--warna-pada-rusak", "--warna-rusak"),
    ("--warna-pada-kurang-baik", "--warna-kurang-baik"),
    ("--warna-pada-dikerjakan", "--warna-dikerjakan"),
    ("--warna-pada-selesai", "--warna-selesai"),
    ("--warna-pada-netral", "--warna-netral"),
]


@pytest.mark.parametrize("tema", ["terang", "gelap"])
@pytest.mark.parametrize(("depan", "belakang"), PASANGAN_TEKS)
def test_kontras_teks_token(tema, depan, belakang):
    t = TEMA[tema]
    k = _kontras(t[depan], t[belakang])
    assert k >= 4.5, f"{tema}: {depan} {t[depan]} di atas {belakang} {t[belakang]} = {k:.2f}:1"


NADA_LENCANA = [
    "--warna-netral",
    "--warna-rusak",
    "--warna-kurang-baik-teks",
    "--warna-dikerjakan",
    "--warna-selesai",
    "--warna-aksen",
]


@pytest.mark.parametrize("tema", ["terang", "gelap"])
@pytest.mark.parametrize("nada", NADA_LENCANA)
def test_lencana_status_teks_dan_ikon_terbaca(tema, nada):
    """Lencana = tint 12% + label --warna-teks (>= 4,5:1) + ikon berwarna nada (objek grafis, >= 3:1)."""
    t = TEMA[tema]
    latar = _tint(t, nada, 0.12)
    assert _kontras(t["--warna-teks"], latar) >= 4.5
    assert _kontras(t[nada], latar) >= 3, f"{tema}: ikon {nada} {_kontras(t[nada], latar):.2f}:1"


@pytest.mark.parametrize("tema", ["terang", "gelap"])
def test_tombol_lembut_dan_bahaya_terbaca(tema):
    t = TEMA[tema]
    assert _kontras(t["--warna-aksen"], _tint(t, "--warna-aksen", 0.12)) >= 4.5
    assert _kontras(t["--warna-bahaya-teks"], _tint(t, "--warna-bahaya", 0.12)) >= 4.5


@pytest.mark.parametrize("tema", ["terang", "gelap"])
@pytest.mark.parametrize("latar", ["--warna-latar", "--warna-permukaan"])
def test_batas_isian_dan_cincin_fokus_minimal_3(tema, latar):
    t = TEMA[tema]
    assert _kontras(t["--warna-garis-kontrol"], t[latar]) >= 3  # WCAG 1.4.11
    assert _kontras(t["--warna-fokus"], t[latar]) >= 3  # WCAG 2.4.13 / 1.4.11


@pytest.mark.parametrize(("tema", "terburuk"), [("terang", "#000000"), ("gelap", "#ffffff")])
def test_kaca_terbaca_pada_kasus_terburuk(tema, terburuk):
    """Teks di bar kaca diuji terhadap komposit kaca di atas konten paling kontras (F83)."""
    t = TEMA[tema]
    _, warna, alfa = t["--kaca-latar"].split(":")
    komposit = _campur(warna, terburuk, float(alfa))
    for teks in ("--warna-teks", "--kaca-teks-redup", "--kaca-aksen"):
        assert _kontras(t[teks], komposit) >= 4.5, (
            f"{tema}: {teks} di atas kaca {komposit} = {_kontras(t[teks], komposit):.2f}:1"
        )


@pytest.mark.parametrize(
    ("isian", "depan"),
    [
        ("--warna-merek", "--warna-pada-merek"),
        ("--warna-hijau", "--warna-permukaan"),
        ("--isi-rusak", "--warna-permukaan"),
        ("--isi-kurang-baik", "--warna-teks"),
        ("--isi-dikerjakan", "--warna-permukaan"),
        ("--isi-selesai", "--warna-permukaan"),
    ],
)
def test_isian_cerah_hanya_untuk_teks_besar_dan_ikon(isian, depan):
    """Warna palet produk yang cerah: minimal 3:1 (WCAG 1.4.3 teks besar >= 18,66 px tebal, 1.4.11 ikon)."""
    t = TEMA["terang"]
    assert _kontras(t[isian], t[depan]) >= 3


# --- Struktur CSS ---------------------------------------------------------------------------------------


def test_preferensi_pengguna_dihormati():
    css = GAYA.read_text(encoding="utf-8")
    for media in (
        "@media (prefers-color-scheme: dark)",
        "@media (prefers-reduced-motion: reduce)",
        "@media (prefers-contrast: more)",
        "prefers-reduced-transparency: reduce",
        "@media (forced-colors: active)",
    ):
        assert media in css, media
    # backdrop-filter wajib berprefiks untuk Safari < 18, dengan fallback padat lewat @supports
    assert "-webkit-backdrop-filter" in css and "@supports ((-webkit-backdrop-filter" in css


def test_semua_token_yang_dipakai_terdefinisi():
    global_ = set(re.findall(r"(--[\w-]+):", GAYA.read_text(encoding="utf-8")))
    hilang = []
    for berkas in CSS:
        teks = berkas.read_text(encoding="utf-8")
        lokal = set(re.findall(r"(--[\w-]+):", teks))
        for nama, fallback in re.findall(r"var\((--[\w-]+)(\s*,)?", teks):
            if nama not in global_ | lokal and not fallback:
                hilang.append(f"{berkas.relative_to(WEB)}: {nama}")
    assert not hilang, hilang


# --- JavaScript: aman CSP & XSS, ikon tersedia -------------------------------------------------------------


def _tanpa_komentar(kode: str) -> str:
    """Buang komentar blok & baris (komentar boleh menyebut larangan seperti "tanpa innerHTML")."""
    return re.sub(r"/\*.*?\*/|^\s*//.*$|(?<=[;,{}()\s])//[^\n\"'`]*$", "", kode, flags=re.S | re.M)


@pytest.mark.parametrize("berkas", JS, ids=lambda p: str(p.relative_to(WEB)))
def test_js_tanpa_html_mentah_dan_style_inline(berkas):
    kode = _tanpa_komentar(berkas.read_text(encoding="utf-8"))
    for terlarang in (
        "innerHTML",
        "outerHTML",
        "insertAdjacentHTML",
        "document.write",
        ".cssText",
        'setAttribute("style"',
    ):
        assert terlarang not in kode, terlarang
    assert not re.search(r"""["'{,\s]style["']?\s*[:=]""", kode), "atribut style diblokir CSP; pakai kelas/setProperty"


def _simbol_sprite() -> set[str]:
    return set(re.findall(r'<symbol id="([a-z0-9-]+)"', SPRITE.read_text(encoding="utf-8")))


def test_sprite_ikon_berlisensi_dan_tanpa_style():
    teks = SPRITE.read_text(encoding="utf-8")
    assert "style" not in teks.split("-->", 1)[1]
    assert (SPRITE.parent / "LICENSE").read_text(encoding="utf-8").startswith("ISC License")


def test_semua_ikon_yang_dipakai_ada_di_sprite():
    ada = _simbol_sprite()
    dipakai = set()
    for berkas in JS:
        kode = berkas.read_text(encoding="utf-8")
        dipakai |= set(re.findall(r'\bikon\("([a-z0-9-]+)"', kode))
        dipakai |= set(re.findall(r'\b(?:ikon|namaIkon|ikonNama): "([a-z0-9-]+)"', kode))
    glyph = re.search(
        r"const GLYPH = \{(.*?)\};", (WEB / "modules" / "peta" / "bubble.js").read_text(encoding="utf-8"), re.S
    )
    dipakai |= set(re.findall(r':\s*"([a-z0-9-]+)"', glyph.group(1)))
    assert len(dipakai) > 30
    assert dipakai <= ada, sorted(dipakai - ada)


def test_kartu_modul_tetap_berbatas_di_forced_colors():
    """Mode kontras tinggi membuang latar dan bayangan; kartu yang batasnya hanya dari keduanya butuh border."""
    blok = re.search(r"@media \(forced-colors: active\) \{(.*?)\n\}", GAYA.read_text(encoding="utf-8"), re.S).group(1)
    for kelas in (".kartu-mod", ".kartu-petugas", ".kartu-stat", ".petak", ".panel-peta", "dialog.lembar"):
        assert kelas in blok, kelas


# --- Teks antarmuka: sapaan "Anda", kalimat perintah yang hemat kata ----------------------------------------

PY = sorted(p for p in WEB.parent.rglob("*.py") if "tests" not in p.parts)
KATA_TERLARANG = re.compile(r"\b(silakan|mohon|tolong|kamu|oops)\b", re.IGNORECASE)


def test_teks_antarmuka_tanpa_kamu_dan_basa_basi():
    """Sapaan "Anda" (tidak bercampur "kamu") dan tanpa silakan/mohon/tolong/oops di web maupun pesan server.

    Acuan: laporan riset desain JalanKu (pedoman gaya Microsoft bahasa Indonesia dan HIG Writing).
    """
    temuan = {}
    for berkas in [*JS, WEB / "index.html", *PY]:
        kata = KATA_TERLARANG.findall(berkas.read_text(encoding="utf-8"))
        if kata:
            temuan[str(berkas.relative_to(WEB.parent))] = kata
    assert len(PY) > 20
    assert not temuan, temuan


def test_bantuan_nama_tampilan_tidak_menjanjikan_tampil_di_publik():
    """NFR-PRI-01: nama pelapor tidak pernah tampil di halaman atau API publik, jadi teks bantuan form daftar
    harus mengatakan hal yang sama (bukan "tampil di laporan")."""
    kode = (WEB / "modules" / "akun" / "index.js").read_text(encoding="utf-8")
    baris = next(b for b in kode.splitlines() if '"Nama tampilan"' in b)
    assert "Tidak ditampilkan ke publik" in baris
    assert "Tampil di laporan" not in kode


# --- Aset PWA ---------------------------------------------------------------------------------------------------


def test_berkas_inti_service_worker_ada():
    sw = (WEB / "sw.js").read_text(encoding="utf-8")
    inti = re.search(r"const INTI = \[(.*?)\];", sw, re.S).group(1)
    for jalur in re.findall(r'"(/[^"]*)"', inti):
        target = WEB / "index.html" if jalur == "/" else WEB / jalur.lstrip("/")
        assert target.is_file(), jalur


def test_ikon_manifest_ada():
    manifest = json.loads((WEB / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert any(i.get("purpose") == "maskable" for i in manifest["icons"])
    for ikon in manifest["icons"]:
        assert (WEB / ikon["src"].lstrip("/")).is_file(), ikon["src"]
    assert 'rel="apple-touch-icon"' in (WEB / "index.html").read_text(encoding="utf-8")
