"""Alamat jalan dari koordinat lewat Nominatim (OpenStreetMap). CR #120 R3, replikasi JakLapor.

JakLapor menampilkan alamat lengkap titik laporan. JalanKu memakai reverse geocoding Nominatim
dengan mematuhi kebijakan pemakaiannya (https://operations.osmfoundation.org/policies/nominatim/):
User-Agent yang jelas, maks. 1 permintaan per detik untuk seluruh aplikasi, dan hasil disimpan di cache.

Bukan proxy terbuka: host tetap, parameter hanya angka koordinat (tidak ada SSRF). Alamat bersifat
pelengkap: setiap galat (jaringan, batas laju, jawaban aneh) menghasilkan ``None`` dan alur lapor
tetap berjalan. Atribusi "© OpenStreetMap" ditampilkan di layar yang memuat alamat.
"""

from __future__ import annotations

import json
import logging
import threading
import time
import urllib.request
from collections import OrderedDict
from urllib.parse import urlencode

from jalanku.core import pengaturan

log = logging.getLogger("jalanku.wilayah.alamat")

URL_NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
USER_AGENT = "JalanKu/1.0 (+https://github.com/nichodarren/jalanku)"
JEDA_DETIK = 1.0  # kebijakan Nominatim: maks. 1 permintaan per detik
TIMEOUT_DETIK = 4.0
MAKS_ALAMAT = 200
MAKS_CACHE = 5000
DESIMAL_CACHE = 4  # ±11 m: titik yang berdekatan memakai alamat yang sama
MAKS_BYTE_JAWABAN = 64 * 1024

# Urutan bagian alamat (kunci Nominatim) dari yang paling spesifik. Provinsi, kode pos, dan negara
# sengaja tidak dipakai: semuanya DKI Jakarta dan hanya memperpanjang teks di layar HP.
BAGIAN = ("suburb", "village", "neighbourhood", "city_district", "city")

_kunci = threading.Lock()
_cache: OrderedDict[tuple[float, float], str] = OrderedDict()
_terakhir = {"t": float("-inf")}


def _jam() -> float:
    return time.monotonic()


def _tidur(detik: float) -> None:
    time.sleep(detik)


def _ambil_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})  # noqa: S310
    with urllib.request.urlopen(req, timeout=TIMEOUT_DETIK) as r:  # noqa: S310  (host tetap)
        return json.loads(r.read(MAKS_BYTE_JAWABAN))


def kosongkan_cache() -> None:
    with _kunci:
        _cache.clear()
        _terakhir["t"] = float("-inf")


def _susun(jawaban: dict) -> str | None:
    if not isinstance(jawaban, dict) or "error" in jawaban:
        return None
    adr = jawaban.get("address") or {}
    bagian: list[str] = []
    jalan = adr.get("road") or adr.get("pedestrian") or adr.get("footway")
    if jalan:
        nomor = adr.get("house_number")
        bagian.append(f"{jalan} {nomor}" if nomor else jalan)
    for kunci in BAGIAN:
        nilai = adr.get(kunci)
        if nilai and nilai not in bagian:
            bagian.append(nilai)
    teks = ", ".join(bagian) if jalan else (jawaban.get("display_name") or ", ".join(bagian))
    teks = " ".join(str(teks).split())
    return teks[:MAKS_ALAMAT].rstrip(", ") or None


def alamat_dari_koordinat(lat: float, lon: float, *, tunggu: bool = False) -> str | None:
    """Alamat jalan ringkas untuk titik ini, atau ``None`` bila tidak tersedia.

    ``tunggu=False`` (pratinjau saat pin digeser): bila jeda 1 detik belum lewat, langsung ``None``
    supaya halaman tidak tertahan. ``tunggu=True`` (saat laporan dikirim): menunggu sisa jeda.
    """
    if not pengaturan().alamat_aktif:
        return None
    kunci_cache = (round(lat, DESIMAL_CACHE), round(lon, DESIMAL_CACHE))
    with _kunci:
        if kunci_cache in _cache:
            _cache.move_to_end(kunci_cache)
            return _cache[kunci_cache]
        sisa = _terakhir["t"] + JEDA_DETIK - _jam()
        if sisa > 0:
            if not tunggu:
                return None
            _tidur(sisa)
        _terakhir["t"] = _jam()
        # Kunci tetap dipegang selama permintaan: menjamin 1 permintaan/detik untuk seluruh aplikasi.
        url = (
            URL_NOMINATIM
            + "?"
            + urlencode(
                {
                    "format": "jsonv2",
                    "lat": f"{lat:.6f}",
                    "lon": f"{lon:.6f}",
                    "zoom": 18,
                    "addressdetails": 1,
                    "accept-language": "id",
                }
            )
        )
        try:
            hasil = _susun(_ambil_json(url))
        except Exception as galat:  # noqa: BLE001  (alamat hanya pelengkap)
            log.warning("Alamat Nominatim gagal: %s", galat)
            return None
        if hasil:
            _cache[kunci_cache] = hasil
            while len(_cache) > MAKS_CACHE:
                _cache.popitem(last=False)
        return hasil
