// Halaman #/saya "Aktivitas": laporan milik pengguna beserta status terkini (US-11) dan laporan yang disimpan
// (CR #120 R9, replikasi JakLapor Aktivitas: Laporan Saya | Ditandai). Pemilik: M3.
// Kontrak: GET /api/saya/laporan, GET /api/saya/ditandai.
// Daftar berkelompok ala iOS. Desain v2: tiap baris = foto, kecamatan, satu lencana status, lalu nomor + tanggal
// (tiga baris, bukan lima); aksi "Lapor" ada di bar tab, bar atas layar lebar, dan keadaan kosong.

import { api } from "/shared/api.js";
import { catatan, el, formatTanggal, ikon, keadaanKosong, kosongkan, lencanaPrivat, lencanaStatus, tungguDengan } from "/shared/ui.js";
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
        el("span", { class: "baris-judul" }, lap.kecamatan ? `Kec. ${lap.kecamatan}` : lap.nomor),
        el("span", { class: "deret-lencana" }, lencanaStatus(lap.status), lap.visibilitas === "privat" ? lencanaPrivat() : null),
        el("span", { class: "baris-ket" }, el("span", { class: "nomor" }, lap.nomor), ` · ${formatTanggal(lap.dibuat_pada)}`),
      ),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
    lap.bisa_banding
      ? el(
          "div",
          { class: "pl-baris-banding" },
          el("p", { class: "redup" }, "Jalannya memang rusak?"),
          tombolBanding(lap.nomor),
        )
      : null,
  );
}

export async function halamanSaya(wadah) {
  await muatCss();
  let tab = "saya";
  const isi = el("div", { "aria-live": "polite" });
  const perbarui = el(
    "button",
    { type: "button", class: "tombol-bulat lembut", "aria-label": "Perbarui daftar", title: "Perbarui daftar", onclick: () => muat() },
    ikon("refresh-cw"),
  );
  const segmen = el(
    "div",
    { class: "segmen aktivitas-segmen", role: "group", "aria-label": "Pilih daftar" },
    [
      ["saya", "Laporan Saya"],
      ["ditandai", "Ditandai"],
    ].map(([nilai, label]) =>
      el(
        "button",
        {
          type: "button",
          "aria-pressed": String(nilai === tab),
          "data-tab": nilai,
          onclick: () => {
            if (tab === nilai) return;
            tab = nilai;
            for (const b of segmen.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
            muat();
          },
        },
        label,
      ),
    ),
  );
  wadah.append(
    el(
      "div",
      { class: "pl" },
      el(
        "header",
        { class: "kepala-halaman" },
        el("div", { class: "kepala-halaman-baris" }, el("h1", {}, "Aktivitas"), el("div", { class: "baris-aksi" }, perbarui, el("a", { href: "#/lapor", class: "tombol utama kecil hanya-lebar" }, ikon("camera"), "Lapor"))),
      ),
      segmen,
      isi,
    ),
  );

  function tampilkanSaya(daftar) {
    if (!daftar.length) {
      isi.append(
        keadaanKosong({
          ikon: "camera",
          judul: "Belum ada laporan",
          ilustrasi: "menu-laporan",
          teks: "Laporan yang Anda kirim tampil di sini.",
          aksi: el("a", { href: "#/lapor", class: "tombol utama" }, ikon("camera"), "Lapor"),
        }),
      );
      return;
    }
    const aktif = daftar.filter((l) => !["selesai", "ditolak", "digabung"].includes(l.status));
    const lain = daftar.filter((l) => !aktif.includes(l));
    const kelompok = (judul, item) =>
      item.length
        ? el("section", { class: "bagian" }, el("h2", { class: "judul-bagian" }, `${judul} · ${item.length}`), el("ul", { class: "grup" }, item.map(barisLaporan)))
        : null;
    isi.append(...[kelompok("Sedang berjalan", aktif), kelompok("Selesai & lainnya", lain)].filter(Boolean));
  }

  function tampilkanDitandai(daftar) {
    if (!daftar.length) {
      isi.append(
        keadaanKosong({
          ikon: "bookmark",
          judul: "Belum ada yang disimpan",
          teks: "Ketuk Simpan pada laporan warga untuk memantaunya di sini.",
          aksi: el("a", { href: "#/umpan", class: "tombol utama" }, ikon("users"), "Lihat laporan warga"),
        }),
      );
      return;
    }
    isi.append(el("section", { class: "bagian" }, el("h2", { class: "judul-bagian" }, `Disimpan · ${daftar.length}`), el("ul", { class: "grup" }, daftar.map(barisLaporan))));
  }

  async function muat() {
    perbarui.disabled = true;
    const ini = tab;
    kosongkan(isi);
    try {
      const daftar = await tungguDengan(isi, api.get(ini === "saya" ? "/api/saya/laporan" : "/api/saya/ditandai"));
      if (ini !== tab) return;
      kosongkan(isi);
      (ini === "saya" ? tampilkanSaya : tampilkanDitandai)(daftar);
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
