// Langkah 3 halaman #/lapor: deskripsi wajib 20–2000 karakter (CR #120 R4, replikasi JakLapor "Detail").
// JakLapor menampilkan panduan menulis yang bisa disembunyikan dan keping frasa siap pakai; JalanKu sama,
// dengan frasa khusus kerusakan jalan. Ketuk frasa = tambahkan ke akhir teks (bukan mengganti).

import { el, ikon } from "/shared/ui.js";

export const MIN_DESKRIPSI = 20;
export const MAKS_DESKRIPSI = 2000;

const FRASA = [
  "Lubang di lajur kiri",
  "Jalan amblas",
  "Aspal retak dan mengelupas",
  "Berbahaya untuk motor",
  "Tergenang saat hujan",
  "Sudah ada yang jatuh",
];

const PANDUAN = [
  "Apa yang rusak: lubang, retak, amblas, atau aspal mengelupas.",
  "Seberapa besar atau dalam, kira-kira.",
  "Di lajur atau sisi jalan mana.",
  "Bahayanya bagi pengguna jalan.",
];

/**
 * `keadaan.deskripsi` dipakai bersama halaman induk.
 * Mengembalikan { bagian, buka() }.
 */
export function langkahDetail(keadaan, { kembali, lanjut }) {
  const isian = el("textarea", {
    id: "pl-ket",
    rows: "6",
    maxlength: MAKS_DESKRIPSI,
    required: true,
    "aria-describedby": "pl-ket-hitung pl-ket-alasan",
    placeholder: "Contoh: lubang dalam di lajur kiri dekat halte, motor sering mengerem mendadak.",
  });
  const hitung = el("p", { class: "bantuan pl-hitung", id: "pl-ket-hitung" });
  const alasan = el("p", { class: "redup pl-alasan", id: "pl-ket-alasan", "aria-live": "polite" });
  const tombolLanjut = el("button", { type: "button", class: "utama besar penuh", "aria-describedby": "pl-ket-alasan" }, "Lanjut");

  const panduan = el(
    "ul",
    { class: "pl-panduan", id: "pl-panduan", "aria-labelledby": "pl-panduan-judul" },
    PANDUAN.map((p) => el("li", {}, p)),
  );
  const tombolPanduan = el(
    "button",
    { type: "button", class: "polos kecil", "aria-expanded": "true", "aria-controls": "pl-panduan" },
    "Sembunyikan",
  );
  tombolPanduan.addEventListener("click", () => {
    const terbuka = tombolPanduan.getAttribute("aria-expanded") !== "true";
    tombolPanduan.setAttribute("aria-expanded", String(terbuka));
    tombolPanduan.textContent = terbuka ? "Sembunyikan" : "Tampilkan";
    panduan.hidden = !terbuka;
  });

  function panjang() {
    return isian.value.trim().length;
  }

  function alasanBelumBisa() {
    const n = panjang();
    if (n < MIN_DESKRIPSI) return `Tulis minimal ${MIN_DESKRIPSI} karakter (kurang ${MIN_DESKRIPSI - n}).`;
    return "";
  }

  function perbarui() {
    keadaan.deskripsi = isian.value;
    hitung.textContent = `${isian.value.length}/${MAKS_DESKRIPSI} karakter`;
    const teks = alasanBelumBisa();
    tombolLanjut.setAttribute("aria-disabled", String(Boolean(teks)));
    alasan.textContent = teks;
  }
  isian.addEventListener("input", perbarui);

  function tambahFrasa(frasa) {
    const kini = isian.value.trimEnd();
    const sambung = !kini ? "" : /[.!?]$/.test(kini) ? " " : ". ";
    isian.value = `${kini}${sambung}${frasa}`.slice(0, MAKS_DESKRIPSI);
    perbarui();
    isian.focus();
  }

  tombolLanjut.addEventListener("click", () => {
    if (alasanBelumBisa()) {
      alasan.classList.add("tegas");
      setTimeout(() => alasan.classList.remove("tegas"), 600);
      isian.focus();
      return;
    }
    lanjut();
  });

  const bagian = el(
    "section",
    { class: "alur-langkah", hidden: true, "aria-labelledby": "pl-judul-detail" },
    el("h2", { id: "pl-judul-detail", tabindex: "-1" }, "Ceritakan kerusakannya"),
    el(
      "div",
      { class: "kartu pl-panduan-kartu" },
      el("div", { class: "pl-panduan-kepala" }, el("span", { class: "tebal", id: "pl-panduan-judul" }, ikon("info"), "Panduan"), tombolPanduan),
      panduan,
    ),
    el(
      "div",
      { class: "isian" },
      el("label", { for: "pl-ket" }, "Deskripsi"),
      isian,
      hitung,
    ),
    el(
      "div",
      { class: "pl-frasa", role: "group", "aria-label": "Tambahkan frasa" },
      FRASA.map((f) => el("button", { type: "button", class: "chip", onclick: () => tambahFrasa(f) }, ikon("plus"), f)),
    ),
    el(
      "div",
      { class: "alur-aksi" },
      alasan,
      tombolLanjut,
      el("button", { type: "button", class: "polos penuh", onclick: () => kembali() }, "Kembali ke lokasi"),
    ),
  );
  perbarui();

  return {
    bagian,
    buka() {
      if (isian.value !== (keadaan.deskripsi || "")) {
        isian.value = keadaan.deskripsi || "";
        perbarui();
      }
    },
  };
}
