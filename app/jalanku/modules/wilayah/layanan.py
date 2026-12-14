"""Penentuan wilayah dan instansi (BR-01) dari batas kecamatan lokal TS-04."""

from __future__ import annotations

import json
import logging
from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from shapely import STRtree
from shapely.errors import ShapelyError
from shapely.geometry import Point, shape

from jalanku.core import GalatDomain, TidakDitemukan, TidakValid, koneksi, pengaturan, sekarang, transaksi

from .tipe import ID_DINAS, KOTA, HasilWilayah, Instansi

log = logging.getLogger(__name__)


class _DataTidakTersedia(GalatDomain):
    kode_http = 503


@dataclass(frozen=True)
class _Indeks:
    geojson: dict
    nama: list[tuple[str, str]]
    pohon: STRtree


@lru_cache(maxsize=1)
def _muat_indeks(jalur: Path, revisi: int) -> _Indeks:
    """Gunakan ulang indeks sampai berkas di jalur itu diperbarui."""
    data = json.loads(jalur.read_text(encoding="utf-8"))
    if data["type"] != "FeatureCollection" or not data["features"]:
        raise ValueError("FeatureCollection wilayah kosong atau tidak valid.")
    nama = []
    geometri = []
    for fitur in data["features"]:
        properti = fitur["properties"]
        kota, kecamatan = properti["kota"], properti["kecamatan"]
        batas = shape(fitur["geometry"])
        if kota not in KOTA or not isinstance(kecamatan, str) or not kecamatan.strip():
            raise ValueError("Identitas kecamatan tidak valid.")
        if batas.geom_type not in {"Polygon", "MultiPolygon"} or batas.is_empty or not batas.is_valid:
            raise ValueError("Poligon kecamatan tidak valid.")
        nama.append((kota, kecamatan))
        geometri.append(batas)
    return _Indeks(data, nama, STRtree(geometri))


def _indeks() -> _Indeks:
    jalur = pengaturan().folder_data / "wilayah-dki-jakarta.geojson"
    try:
        return _muat_indeks(jalur, jalur.stat().st_mtime_ns)
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, ShapelyError) as galat:
        raise _DataTidakTersedia(
            "Data batas kecamatan belum tersedia atau rusak. Dari app/, jalankan "
            "python -m jalanku.modules.wilayah.data.setup_wilayah"
        ) from galat


def _ke_instansi(b) -> Instansi:
    return Instansi(b["id"], b["nama"], b["nama_pendek"], b["kota"], b["kanal_nama"], b["kanal_url"])


def daftar_instansi() -> list[Instansi]:
    kon = koneksi()
    try:
        return [_ke_instansi(b) for b in kon.execute("SELECT * FROM wilayah_instansi ORDER BY id")]
    finally:
        kon.close()


def ambil_instansi(instansi_id: str) -> Instansi:
    kon = koneksi()
    try:
        b = kon.execute("SELECT * FROM wilayah_instansi WHERE id = ?", (instansi_id,)).fetchone()
    finally:
        kon.close()
    if b is None:
        raise TidakDitemukan("Instansi tidak ditemukan.")
    return _ke_instansi(b)


def _kanal_url_sah(url: str) -> bool:
    """Hanya http/https dengan nama situs, tanpa spasi atau karakter kontrol.

    Memakai hostname, bukan netloc: `https://@` dan `https://:80` punya netloc tapi tanpa nama situs.
    Userinfo ditolak supaya `https://situs-resmi@situs-lain` tidak bisa menyamar sebagai situs resmi.
    """
    bagian = urlsplit(url)
    return (
        bagian.scheme in {"http", "https"}
        and bool(bagian.hostname)
        and "@" not in bagian.netloc
        and not any(c.isspace() or ord(c) < 0x20 for c in url)
    )


def ubah_instansi(
    instansi_id: str, kanal_nama: str | None = None, kanal_url: str | None = None, *, oleh: int | None = None
) -> Instansi:
    """FR-WIL-03: ubah kanal resmi instansi. Field None tidak diubah.

    Nilai yang sama dengan yang tersimpan dianggap tidak dikirim: bila tidak ada yang berbeda, baris tidak disentuh
    dan ``diubah_pada`` tetap. Perubahan dicatat di log beserta nilai lama dan baru, karena kanal ini dipakai di
    paket penerusan ke instansi. ``oleh`` = id Admin yang mengubah, untuk log.
    """
    if kanal_nama is not None:
        kanal_nama = kanal_nama.strip()
        if not kanal_nama:
            raise TidakValid("Nama kanal tidak boleh kosong.")
    if kanal_url is not None:
        kanal_url = kanal_url.strip()
        if not _kanal_url_sah(kanal_url):
            raise TidakValid("Tautan kanal wajib diawali http:// atau https:// dan berisi alamat situs tanpa @.")
    if kanal_nama is None and kanal_url is None:
        raise TidakValid("Isi nama kanal atau tautan kanal yang ingin diubah.")
    with transaksi() as kon:
        lama = kon.execute("SELECT * FROM wilayah_instansi WHERE id = ?", (instansi_id,)).fetchone()
        if lama is None:
            raise TidakDitemukan("Instansi tidak ditemukan.")
        if kanal_nama == lama["kanal_nama"]:
            kanal_nama = None
        if kanal_url == lama["kanal_url"]:
            kanal_url = None
        if kanal_nama is None and kanal_url is None:
            return _ke_instansi(lama)
        b = kon.execute(
            "UPDATE wilayah_instansi SET kanal_nama = COALESCE(?, kanal_nama), kanal_url = COALESCE(?, kanal_url), "
            "diubah_pada = ? WHERE id = ? RETURNING *",
            (kanal_nama, kanal_url, sekarang(), instansi_id),
        ).fetchone()
    log.info(
        "Admin %s mengubah kanal instansi %s: nama %r -> %r, tautan %r -> %r",
        oleh,
        instansi_id,
        lama["kanal_nama"],
        b["kanal_nama"],
        lama["kanal_url"],
        b["kanal_url"],
    )
    return _ke_instansi(b)


def tentukan_wilayah(lat: float, lon: float) -> HasilWilayah:
    """Cari kecamatan yang mencakup titik, termasuk tepi poligonnya."""
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise TidakValid("Koordinat di luar rentang yang diizinkan.")
    indeks = _indeks()
    cocok = indeks.pohon.query(Point(lon, lat), predicate="covered_by")
    if len(cocok) == 0:
        return HasilWilayah(di_dalam=False, kota=None, kecamatan=None, instansi=None)
    # Di batas bersama, pilih pasangan kota/kecamatan pertama secara alfabetis.
    kota, kecamatan = min(indeks.nama[i] for i in cocok)
    for instansi in daftar_instansi():
        if instansi.kota == kota:
            return HasilWilayah(True, kota, kecamatan, instansi)
    raise _DataTidakTersedia("Sudin untuk kota ini belum tersedia.")


def boleh_menangani(instansi_id: str, kota: str | None) -> bool:
    """BR-01 d: Dinas provinsi boleh semua kota; Sudin hanya kotanya sendiri."""
    if instansi_id == ID_DINAS:
        return True
    try:
        return ambil_instansi(instansi_id).kota == kota
    except TidakDitemukan:
        return False


def batas_wilayah_geojson() -> dict:
    """Kembalikan salinan batas kecamatan untuk peta."""
    return deepcopy(_indeks().geojson)
