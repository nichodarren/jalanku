// Halaman #/saya: laporan milik pengguna beserta status terkini (US-11). Pemilik: M3.
// Kontrak: GET /api/saya/laporan.

import { api } from "/shared/api.js";
import { el, kosongkan } from "/shared/ui.js";
import { labelStatus, muatCss, tanggal, tombolBanding } from "./bantu.js";

function kartu(lap) {
  const tautan = `#/laporan/${encodeURIComponent(lap.nomor)}`;
  return el(
    "li",
    { class: "kartu pl-item" },
    lap.foto_url ? el("img", { class: "pl-foto", src: lap.foto_url, alt: `Foto laporan ${lap.nomor}`, loading: "lazy" }) : null,
    el(
      "div",
      { class: "pl-isi" },
      el("h2", {}, el("a", { href: tautan }, lap.nomor)),
      el("p", { class: "pl-status" }, labelStatus(lap.status, lap.tingkat)),
      el("p", { class: "redup" }, [lap.kecamatan ? `Kec. ${lap.kecamatan}` : null, lap.kota].filter(Boolean).join(", ")),
      el("p", { class: "redup" }, `Dikirim ${tanggal(lap.dibuat_pada)}`),
      lap.bisa_banding ? tombolBanding(lap.nomor) : null,
    ),
  );
}

export async function halamanSaya(wadah) {
  muatCss();
  const isi = el("div", { "aria-live": "polite" });
  const muatUlang = el("button", { type: "button", class: "pl-sekunder", onclick: () => muat() }, "Muat ulang");
  wadah.append(el("div", { class: "pl" }, el("h1", {}, "Laporan saya"), el("p", {}, muatUlang), isi));

  async function muat() {
    muatUlang.disabled = true;
    kosongkan(isi);
    isi.append(el("p", { class: "redup" }, "Memuat laporan..."));
    try {
      const daftar = await api.get("/api/saya/laporan");
      kosongkan(isi);
      if (!daftar.length) {
        isi.append(el("p", {}, "Kamu belum punya laporan. ", el("a", { href: "#/lapor" }, "Laporkan jalan rusak"), "."));
      } else {
        isi.append(el("ul", { class: "pl-daftar" }, daftar.map(kartu)));
      }
    } catch (galat) {
      kosongkan(isi);
      isi.append(el("p", { class: "galat", role: "alert" }, `Daftar gagal dimuat: ${galat.message}`));
    } finally {
      muatUlang.disabled = false;
    }
  }

  await muat();
}
