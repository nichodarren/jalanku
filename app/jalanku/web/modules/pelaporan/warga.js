// Pintu masuk #/laporan-warga (CR #120 R7, replikasi JakLapor "Laporan Warga"). Pemilik: M3.
// Tombol Lapor di tengah bar tab membuka halaman ini seperti di JAKI: Buat laporan, panduan untuk yang baru
// pertama melapor, lalu Eksplor (laporan warga lain dan laporan Anda). Tanpa endpoint.

import { ilustrasi } from "/shared/ilustrasi.js";
import { bukaLembar, el, ikon } from "/shared/ui.js";
import { muatCss } from "./bantu.js";

const LANGKAH = [
  ["Foto", "Potret kerusakannya, 1–3 foto. Utamakan keselamatan, menepi dulu."],
  ["Lokasi", "Pakai lokasi foto atau atur sendiri di peta, lalu tambahkan patokan."],
  ["Detail", "Ceritakan kerusakannya, minimal 20 karakter."],
  ["Tinjau", "Pilih Publik atau Privat, centang pernyataan, lalu kirim."],
];

const SETELAHNYA = [
  "AI JalanKu memeriksa foto. Bila ragu, Admin yang memeriksa.",
  "Laporan diteruskan ke Sudin Bina Marga kota tempat kerusakannya.",
  "Petugas mengirim tindak lanjut dengan foto, lalu Admin memvalidasinya.",
  "Anda mendapat kabar di setiap tahap.",
];

function bukaPanduan() {
  bukaLembar({
    judul: "Cara melapor",
    isi: [
      el("ol", { class: "warga-langkah" }, LANGKAH.map(([judul, teks]) => el("li", {}, el("strong", {}, `${judul}. `), teks))),
      el("h3", {}, "Setelah terkirim"),
      el("ul", { class: "warga-langkah" }, SETELAHNYA.map((t) => el("li", {}, t))),
    ],
    aksi: [el("a", { href: "#/lapor", class: "tombol utama besar penuh" }, ikon("camera"), "Buat laporan")],
  });
}

function barisTautan(href, namaIkon, judul, ket) {
  return el(
    "li",
    {},
    el(
      "a",
      { class: "baris", href },
      el("span", { class: "petak-ikon" }, ikon(namaIkon)),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judul), el("span", { class: "baris-ket" }, ket)),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
  );
}

export async function halamanWarga(wadah, _param, sesi) {
  await muatCss();
  const warga = Boolean(sesi?.pengguna);
  wadah.append(
    el(
      "div",
      { class: "pl warga" },
      el("header", { class: "kepala-halaman" }, el("h1", {}, "Laporan Warga")),
      el(
        "section",
        { class: "kartu lega warga-buat", "aria-labelledby": "warga-buat-judul" },
        el("div", { class: "pl-adegan" }, ilustrasi("menu-lapor")),
        el("h2", { id: "warga-buat-judul" }, "Lihat jalan rusak?"),
        el("p", { class: "redup" }, "Foto, tandai lokasinya, lalu kirim. Laporan diteruskan ke Sudin Bina Marga."),
        el("a", { href: "#/lapor", class: "tombol utama besar penuh" }, ikon("camera"), "Buat laporan"),
      ),
      el(
        "section",
        { class: "kartu", "aria-labelledby": "warga-baru-judul" },
        el("h2", { id: "warga-baru-judul" }, "Belum pernah melapor?"),
        el("p", { class: "redup" }, "Lihat langkahnya dan apa yang terjadi setelah laporan terkirim."),
        el("button", { type: "button", class: "lembut", onclick: bukaPanduan }, ikon("circle-help"), "Lihat caranya"),
      ),
      el(
        "section",
        { class: "bagian", "aria-labelledby": "warga-eksplor" },
        el("h2", { class: "judul-bagian", id: "warga-eksplor" }, "Eksplor"),
        el(
          "ul",
          { class: "grup" },
          barisTautan("#/umpan", "users", "Lihat laporan warga lainnya", "Di sekitar Anda dan yang terbaru"),
          warga
            ? barisTautan("#/saya", "clipboard-list", "Pantau laporan Anda", "Laporan Saya dan yang disimpan")
            : barisTautan("#/masuk", "log-in", "Masuk untuk memantau laporan", "Laporan Anda dan yang disimpan"),
        ),
      ),
    ),
  );
}
