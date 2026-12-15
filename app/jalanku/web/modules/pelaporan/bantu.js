// Pembantu bersama halaman #/lapor dan #/saya. Pemilik: M3.

import { api } from "/shared/api.js";
import { LABEL_STATUS, LABEL_TINGKAT } from "/shared/konstanta.js";
import { el, kosongkan } from "/shared/ui.js";

const CSS_MODUL = "/modules/pelaporan/pelaporan.css";

export function muatCss() {
  if (!document.querySelector(`link[href="${CSS_MODUL}"]`)) {
    document.head.append(el("link", { rel: "stylesheet", href: CSS_MODUL }));
  }
}

export function labelStatus(status, tingkat) {
  const s = LABEL_STATUS[status] || status;
  return tingkat ? `${s}, ${LABEL_TINGKAT[tingkat] || tingkat}` : s;
}

export function tanggal(iso) {
  if (!iso) return "-";
  const d = new Date(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

/** Tombol "Minta peninjauan" (US-13, endpoint milik modul moderasi) beserta tempat pesan hasilnya. */
export function tombolBanding(nomor, setelahBerhasil) {
  const pesan = el("p", { role: "status" });
  const tombol = el("button", { type: "button" }, "Minta peninjauan");
  tombol.addEventListener("click", async () => {
    tombol.disabled = true;
    kosongkan(pesan);
    pesan.className = "";
    try {
      await api.post(`/api/laporan/${encodeURIComponent(nomor)}/banding`);
      tombol.remove();
      pesan.textContent = "Permintaan terkirim. Admin akan meninjau laporanmu.";
      setelahBerhasil?.();
    } catch (galat) {
      pesan.className = "galat";
      pesan.textContent = galat.message;
      tombol.disabled = false;
    }
  });
  return el("div", {}, tombol, pesan);
}
