// Peta dasar Leaflet + tile OSM + atribusi (NFR-LEG-01). Pemilik: M1; dipakai peta, laporan, pelaporan, penanganan.
// Tile diambil lewat server sendiri (/api/tile, core/tile.py) karena di sebagian jaringan tile OSM yang
// diminta langsung dari browser dibalas "Access blocked" (issue #22). Server hanya melayani zoom 10–19
// di kotak DKI Jakarta; BATAS_TILE harus sama dengan BATAS di core/tile.py.
// Aksesibilitas: label kontrol berbahasa Indonesia, animasi Leaflet (JS) ikut prefers-reduced-motion,
// dan peta kecil yang hanya hiasan dibuat `inert` (lokasinya selalu juga ditulis sebagai teks).
// Atribusi wajib lisensi ODbL, jadi tidak boleh hilang: teksnya dibuka lewat tombol info kecil di peta.

import { PUSAT_JAKARTA } from "/shared/konstanta.js";
import { bukaLembar, el, ikon } from "/shared/ui.js";

const ZOOM_MIN = 10;
const ZOOM_MAKS = 19;
const BATAS_TILE = [
  [-6.5, 106.3],
  [-5.1, 107.2],
];

export function kurangiGerak() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Tombol info kecil yang membuka sumber data peta.
 * @param {{judul?: string, isiAwal?: () => Node[], kelas?: string}} opsi
 *   isiAwal: isi tambahan di atas daftar sumber (mis. keterangan penanda peta utama), dibuat saat lembar dibuka.
 */
export function tombolSumberPeta({ judul = "Sumber peta", isiAwal = null, kelas = "" } = {}) {
  const baris = (nama, href, teks) =>
    el(
      "li",
      {},
      el("div", { class: "baris" }, el("span", { class: "baris-isi" }, nama), el("a", { href, target: "_blank", rel: "noopener noreferrer" }, teks)),
    );
  const sumber = () =>
    el(
      "ul",
      { class: "grup", "aria-label": "Sumber peta" },
      baris("Peta", "https://www.openstreetmap.org/copyright", "© OpenStreetMap"),
      baris("Batas wilayah", "https://gadm.org/license.html", "© GADM"),
      baris("Pustaka", "https://leafletjs.com", "Leaflet"),
    );
  return el(
    "button",
    {
      type: "button",
      class: `sumber-peta ${kelas}`.trim(),
      "aria-label": judul,
      "aria-haspopup": "dialog",
      onclick: () => bukaLembar({ judul, isi: [...(isiAwal ? isiAwal() : []), sumber()] }),
    },
    ikon("info"),
  );
}

/**
 * @param {HTMLElement} wadah
 * @param {{zoom?: number, pusat?: number[], kontrol?: string|false, interaktif?: boolean}} opsi
 *   kontrol: posisi tombol zoom ("topright", "bottomright", ...) atau false.
 *   sumber: false bila halaman menaruh `tombolSumberPeta()` sendiri.
 *   interaktif: false untuk peta hiasan (tanpa geser/zoom, tidak bisa difokus).
 */
export function buatPeta(wadah, { zoom = 12, pusat = PUSAT_JAKARTA, kontrol = "topright", interaktif = true, sumber = true } = {}) {
  if (!window.L) throw new Error("Pustaka peta belum termuat. Muat ulang halaman.");
  const L = window.L;
  const tenang = kurangiGerak();
  const peta = L.map(wadah, {
    zoomControl: false,
    attributionControl: false,
    minZoom: ZOOM_MIN,
    maxZoom: ZOOM_MAKS,
    zoomAnimation: !tenang,
    fadeAnimation: !tenang,
    markerZoomAnimation: !tenang,
    dragging: interaktif,
    touchZoom: interaktif,
    scrollWheelZoom: interaktif,
    doubleClickZoom: interaktif,
    boxZoom: interaktif,
    keyboard: interaktif,
    tapHold: false,
  }).setView(pusat, zoom);
  L.tileLayer("/api/tile/{z}/{x}/{y}.png", {
    minZoom: ZOOM_MIN,
    maxZoom: ZOOM_MAKS,
    bounds: BATAS_TILE, // jangan minta tile di luar wilayah yang dilayani server
  }).addTo(peta);
  if (interaktif && kontrol) {
    L.control.zoom({ position: kontrol, zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" }).addTo(peta);
    peta.getContainer().querySelector(".leaflet-control-zoom")?.classList.add("kaca");
  }
  if (!interaktif) peta.getPane("mapPane").setAttribute("inert", "");
  if (sumber) {
    const kontrolSumber = L.control({ position: "bottomright" });
    kontrolSumber.onAdd = () => {
      const bungkus = el("div", {}, tombolSumberPeta());
      L.DomEvent.disableClickPropagation(bungkus);
      return bungkus;
    };
    kontrolSumber.addTo(peta);
  }
  // Wadah bisa berubah ukuran setelah peta dibuat (CSS modul termuat, lembar dibuka, layar diputar).
  if ("ResizeObserver" in window) {
    const pengamat = new ResizeObserver(() => peta.invalidateSize({ animate: false }));
    pengamat.observe(wadah);
    peta.on("unload", () => pengamat.disconnect());
  }
  return peta;
}

/** Pindah ke titik dengan animasi, atau langsung bila gerak dikurangi. */
export function terbangKe(peta, latlng, zoom) {
  if (kurangiGerak()) peta.setView(latlng, zoom, { animate: false });
  else peta.flyTo(latlng, zoom, { duration: 0.6 });
}

/** Penanda bulat berikon (status/tingkat) untuk peta kecil; bisa difokus bila `judul` diberikan. */
export function penandaTitik(latlng, { nada = "netral", namaIkon = "map-pin", judul = null, interaktif = false } = {}) {
  const L = window.L;
  const isi = el("div", { class: "titik", "data-nada": nada }, ikon(namaIkon));
  return L.marker(latlng, {
    icon: L.divIcon({ className: "penanda", html: isi, iconSize: [32, 32], iconAnchor: [16, 16] }),
    keyboard: interaktif,
    interactive: interaktif,
    title: judul || "",
    alt: judul || "",
  });
}

/** Aksi penanda: klik, atau Enter/Spasi saat penanda difokus keyboard (Leaflet 1.9 hanya membuka popup). */
export function saatDipilih(lapisan, aksi, awalan = "") {
  lapisan.on(`${awalan}click`, aksi);
  lapisan.on(`${awalan}keypress`, (e) => {
    const k = e.originalEvent?.key;
    if (k === "Enter" || k === " ") {
      e.originalEvent.preventDefault();
      aksi(e);
    }
  });
  return lapisan;
}
