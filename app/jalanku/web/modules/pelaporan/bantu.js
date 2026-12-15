// Pembantu bersama halaman #/lapor dan #/saya. Pemilik: M3.

import { api } from "/shared/api.js";
import { LABEL_STATUS, LABEL_TINGKAT } from "/shared/konstanta.js";
import { el, formatTanggal, ikon, muatCssModul, tandaiSibuk } from "/shared/ui.js";

const CSS_MODUL = "/modules/pelaporan/pelaporan.css";

export function muatCss() {
  return muatCssModul(CSS_MODUL);
}

export function labelStatus(status, tingkat) {
  const s = LABEL_STATUS[status] || status;
  return tingkat ? `${s}, ${(LABEL_TINGKAT[tingkat] || tingkat).toLowerCase()}` : s;
}

export function tanggal(iso) {
  return formatTanggal(iso);
}

/** Tombol "Minta peninjauan Admin" (US-13, endpoint milik modul moderasi) beserta tempat pesan hasilnya. */
export function tombolBanding(nomor, setelahBerhasil) {
  const pesan = el("p", { role: "status", class: "redup" });
  const tombol = el("button", { type: "button", class: "lembut" }, ikon("send"), "Minta peninjauan Admin");
  tombol.addEventListener("click", async () => {
    const pulihkan = tandaiSibuk(tombol, "Mengirim…");
    pesan.className = "redup";
    pesan.textContent = "";
    try {
      await api.post(`/api/laporan/${encodeURIComponent(nomor)}/banding`);
      tombol.remove();
      pesan.className = "pl-berhasil";
      pesan.textContent = "Permintaan terkirim. Admin akan meninjau laporan Anda.";
      setelahBerhasil?.();
    } catch (galat) {
      pulihkan();
      pesan.className = "galat";
      pesan.textContent = galat.message;
    }
  });
  return el("div", { class: "pl-banding" }, tombol, pesan);
}
