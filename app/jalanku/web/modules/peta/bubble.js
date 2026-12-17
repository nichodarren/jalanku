// Gelembung dan klaster laporan di peta (US-15 aktif, US-16 riwayat). Pemilik: M6.
// Diport dari jalanku-v0 app/jalanku/web/js/peta.js (karya Yosua), disesuaikan:
// - warna lewat kelas CSS di peta.css, karena CSP style-src 'self' memblokir atribut style;
// - ikon dibangun dengan el() / sprite ikon, tanpa string HTML;
// - hanya memakai field kontrak TitikPetaKeluaran.
// Desain ulang (15 Des 2026): status dibedakan glyph + polaritas warna, bukan warna saja (WCAG 1.4.1):
// Rusak = isian gelap + "!" putih, Kurang baik = isian terang + "−" gelap + tepi gelap, Selesai = centang,
// Sedang dikerjakan = cincin putus-putus biru. Klaster netral berangka + cincin keparahan terparah.

import { LABEL_STATUS, LABEL_TINGKAT } from "/shared/konstanta.js";
import { el, ikon } from "/shared/ui.js";

/** Kelas warna satu laporan: selesai = hijau; selain itu menurut tingkat. */
export function kelasWarna(lap) {
  if (lap.status === "selesai") return "selesai";
  return lap.tingkat === "rusak" ? "rusak" : "kurang-baik";
}

const GLYPH = { rusak: "seru", "kurang-baik": "minus", selesai: "check" };

export function labelLaporan(lap) {
  const tingkat = LABEL_TINGKAT[lap.tingkat];
  const status = LABEL_STATUS[lap.status] || lap.status;
  return tingkat && lap.status !== "selesai" ? `${tingkat}, ${status.toLowerCase()}` : status;
}

/** Gelembung kecil yang sama dengan penanda peta, dipakai di legenda dan daftar.
 *  `netral`: hanya menunjukkan cincin "sedang dikerjakan" (legenda), tanpa warna tingkat. */
export function gelembungMini(lap, { netral = false } = {}) {
  const kelas = ["gelembung-mini", netral ? "netral" : kelasWarna(lap)];
  if (lap.status === "sedang_dikerjakan" || lap.status === "tindak_lanjut") kelas.push("sedang");
  return el("span", { class: kelas.join(" "), "aria-hidden": "true" }, ikon(netral ? "wrench" : GLYPH[kelasWarna(lap)]));
}

function ikonBubble(lap) {
  const kelas = ["bubble", kelasWarna(lap)];
  if (lap.status === "sedang_dikerjakan" || lap.status === "tindak_lanjut") kelas.push("sedang");
  if (lap.simulasi) kelas.push("simulasi");
  const isi = el("div", { class: kelas.join(" ") }, ikon(GLYPH[kelasWarna(lap)]));
  return window.L.divIcon({ className: "bubble-wrap", html: isi, iconSize: [40, 48], iconAnchor: [20, 46] });
}

export function markerLaporan(lap) {
  const nama = `${lap.nomor}: ${labelLaporan(lap)}${lap.simulasi ? " (SIMULASI)" : ""}`;
  const marker = window.L.marker([lap.lat, lap.lon], {
    icon: ikonBubble(lap),
    keyboard: true,
    title: nama,
    alt: nama,
    riseOnHover: true,
  });
  marker.options.jalankuWarna = kelasWarna(lap);
  marker.options.jalankuNomor = lap.nomor;
  return marker;
}

/** Tandai gelembung yang sedang dipratinjau (garis tepi + skala, bukan warna saja). */
export function tandaiTerpilih(marker, nyala) {
  marker?.getElement()?.querySelector(".bubble")?.classList.toggle("terpilih", nyala);
}

// Klaster netral berangka; cincinnya mengikuti laporan terparah di dalamnya (rusak > kurang baik > selesai).
// Warna tidak berganti menurut jumlah (bawaan markercluster), supaya tidak disangka tingkat keparahan.
const URUTAN_PARAH = ["rusak", "kurang-baik", "selesai"];
const LABEL_PARAH = { rusak: "terparah Rusak", "kurang-baik": "terparah Kurang baik", selesai: "semua Selesai" };

function ukuranCluster(n) {
  if (n < 10) return ["kecil", 38];
  if (n < 50) return ["menengah", 46];
  return ["besar", 56];
}

export function buatCluster() {
  return window.L.markerClusterGroup({
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    maxClusterRadius: 64, // > lebar gelembung + jarak, supaya penanda tidak bertumpuk (WCAG 2.5.8)
    chunkedLoading: true,
    animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    iconCreateFunction(cluster) {
      const anak = cluster.getAllChildMarkers();
      const warna = anak.map((m) => URUTAN_PARAH.indexOf(m.options.jalankuWarna)).reduce((a, b) => Math.min(a, b), 2);
      const [ukuran, d] = ukuranCluster(anak.length);
      const parah = URUTAN_PARAH[warna];
      const isi = el(
        "div",
        { class: `bubble-cluster ${parah} ${ukuran}`, "data-nama": `${anak.length} laporan, ${LABEL_PARAH[parah]}` },
        el("span", {}, String(anak.length)),
      );
      return window.L.divIcon({ className: "bubble-wrap", html: isi, iconSize: [d, d] });
    },
  });
}

/**
 * Nama aksesibel klaster ditaruh di elemen yang bisa difokus (pembungkus .leaflet-marker-icon), bukan di
 * div generik di dalamnya (ARIA 1.2 melarang nama pada role generic).
 */
export function beriNamaKlaster(peta) {
  const panel = peta.getPane("markerPane");
  const beri = (node) => {
    const dalam = node.querySelector?.("[data-nama]");
    if (dalam && node.classList?.contains("leaflet-marker-icon")) {
      node.setAttribute("aria-label", `${dalam.dataset.nama}. Tekan Enter untuk memperbesar.`);
      node.setAttribute("role", "button");
    }
  };
  const pengamat = new MutationObserver((catatan) => catatan.forEach((c) => c.addedNodes.forEach(beri)));
  pengamat.observe(panel, { childList: true });
  return pengamat;
}

/** Bubble membesar saat zoom in (seperti pin peta). Lewat CSSOM, bukan atribut style. */
export function aturSkalaBubble(peta, wadah) {
  const atur = () => {
    const z = peta.getZoom();
    const skala = z <= 11 ? 0.72 : z <= 13 ? 0.86 : z <= 15 ? 1 : 1.15;
    wadah.style.setProperty("--skala-bubble", String(skala));
  };
  peta.on("zoomend", atur);
  atur();
}
