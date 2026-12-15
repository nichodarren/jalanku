// Halaman #/saya: laporan milik pengguna beserta status terkini (US-11). Pemilik: M3.
// Kontrak: GET /api/saya/laporan.
// Daftar berkelompok ala iOS: foto kecil, nomor, status (warna + ikon + label), lokasi, tanggal; aksi
// "Lapor" ada di kepala halaman dan di keadaan kosong (Lapor adalah aksi, bukan tab).

import { api } from "/shared/api.js";
import { catatan, el, formatTanggal, ikon, keadaanKosong, kosongkan, lencanaStatus, lencanaTingkat, teksLokasi, tungguDengan } from "/shared/ui.js";
import { muatCss, tombolBanding } from "./bantu.js";

function barisLaporan(lap) {
  const tautan = `#/laporan/${encodeURIComponent(lap.nomor)}`;
  return el(
    "li",
    {},
    el(
      "a",
      { class: "baris pl-baris", href: tautan },
      lap.foto_url
        ? el("img", { class: "gambar-kecil", src: lap.foto_url, alt: "", loading: "lazy", decoding: "async" })
        : el("span", { class: "gambar-kecil pl-tanpa-foto", "aria-hidden": "true" }, ikon("images")),
      el(
        "span",
        { class: "baris-isi" },
        el("span", { class: "baris-judul nomor" }, lap.nomor),
        el("span", { class: "deret-lencana" }, lap.status !== "selesai" ? lencanaTingkat(lap.tingkat) : null, lencanaStatus(lap.status)),
        el("span", { class: "baris-ket" }, teksLokasi(lap)),
        el("span", { class: "baris-ket" }, `Dikirim ${formatTanggal(lap.dibuat_pada)}`),
      ),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
    lap.bisa_banding
      ? el(
          "div",
          { class: "pl-baris-banding" },
          el("p", { class: "redup" }, "Ditolak AI. Bila menurut Anda jalannya rusak, minta peninjauan sekali."),
          tombolBanding(lap.nomor),
        )
      : null,
  );
}

export async function halamanSaya(wadah) {
  await muatCss();
  const isi = el("div", { "aria-live": "polite" });
  const perbarui = el(
    "button",
    { type: "button", class: "tombol-bulat lembut", "aria-label": "Perbarui daftar", title: "Perbarui daftar", onclick: () => muat() },
    ikon("refresh-cw"),
  );
  wadah.append(
    el(
      "div",
      { class: "pl" },
      el(
        "header",
        { class: "kepala-halaman" },
        el("div", { class: "kepala-halaman-baris" }, el("h1", {}, "Laporan Saya"), el("div", { class: "baris-aksi" }, perbarui, el("a", { href: "#/lapor", class: "tombol utama kecil" }, ikon("camera"), "Lapor"))),
        el("p", {}, "Status setiap laporan yang Anda kirim."),
      ),
      isi,
    ),
  );

  async function muat() {
    perbarui.disabled = true;
    kosongkan(isi);
    try {
      const daftar = await tungguDengan(isi, api.get("/api/saya/laporan"));
      kosongkan(isi);
      if (!daftar.length) {
        isi.append(
          keadaanKosong({
            ikon: "camera",
            judul: "Belum ada laporan",
            teks: "Laporan yang Anda kirim akan muncul di sini, lengkap dengan statusnya.",
            aksi: el("a", { href: "#/lapor", class: "tombol utama" }, ikon("camera"), "Laporkan jalan rusak"),
          }),
        );
      } else {
        const aktif = daftar.filter((l) => !["selesai", "ditolak", "digabung"].includes(l.status));
        const lain = daftar.filter((l) => !aktif.includes(l));
        const kelompok = (judul, item) =>
          item.length
            ? el("section", { class: "bagian" }, el("h2", { class: "judul-bagian" }, `${judul} · ${item.length}`), el("ul", { class: "grup" }, item.map(barisLaporan)))
            : null;
        isi.append(...[kelompok("Sedang berjalan", aktif), kelompok("Selesai & lainnya", lain)].filter(Boolean));
      }
    } catch (galat) {
      kosongkan(isi);
      isi.append(
        catatan("galat", el("p", {}, `Daftar gagal dimuat: ${galat.message}`)),
        el("button", { type: "button", class: "lembut", onclick: () => muat() }, ikon("refresh-cw"), "Coba lagi"),
      );
    } finally {
      perbarui.disabled = false;
    }
  }

  await muat();
}
