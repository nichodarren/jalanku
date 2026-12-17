// Frontend modul statistik: #/statistik (US-23 statistik per Sudin, US-24 metrik A3, publik). Pemilik: M5.
// Kontrak: GET /api/statistik?hari=  → label_simulasi, periode_hari, persen_diputuskan_ai, instansi[], metrik_a3.
// Diport dari jalanku-v0 app/jalanku/web/js/views/statistik.js (karya Yosua), disesuaikan: field skema
// StatistikKeluaran, kartu per Sudin (bukan tabel) agar nyaman di 360 px, pilihan periode 7/30/90 hari,
// label "data uji/simulasi" wajib (BR-04), warna lewat statistik.css (CSP), hanya impor dari /shared/.
// Desain ulang 16 Des 2026: kartu sorotan, cincin selesai per Sudin, dan tabel untuk rincian tiap status.

import { api } from "/shared/api.js";
import { LABEL_STATUS } from "/shared/konstanta.js";
import { angka, catatan, el, ikon, kosongkan, muatCssModul, tombolInfo, tungguDengan } from "/shared/ui.js";

const CSS_MODUL = "/modules/statistik/statistik.css";
const PERIODE = [7, 30, 90];
const N_MINIMUM = 5; // BR-04, sama dengan server
const URUT_STATUS = ["belum_dikerjakan", "sedang_dikerjakan", "selesai"];

function formatJam(jam) {
  if (jam === null || jam === undefined) return null;
  if (jam < 24) return `${angka(jam, { maximumFractionDigits: 1 })} jam`;
  return `${angka(jam / 24, { maximumFractionDigits: 1 })} hari`;
}

function median(label, jam, n) {
  const teks = formatJam(jam);
  return el(
    "div",
    { class: "median" },
    el("dt", {}, label),
    el("dd", { class: "median-angka" }, teks ?? "–"),
    el("dd", { class: "redup" }, teks ? `dari ${n} laporan` : `butuh minimal 5 laporan (baru ${n})`),
  );
}

/** Cincin porsi selesai. Angkanya selalu ditulis juga di sampingnya, jadi cincin disembunyikan dari pembaca layar. */
function cincin(selesai, total, kelas = "") {
  const persen = total ? Math.round((selesai / total) * 100) : 0;
  const elemen = el("div", { class: `cincin ${kelas}`.trim(), "aria-hidden": "true" }, el("span", {}, total ? `${persen}%` : "–"));
  elemen.style.setProperty("--isi", `${persen}%`);
  return elemen;
}

function sorotan(selesai, total) {
  return el(
    "div",
    { class: "stat-sorotan" },
    cincin(selesai, total, "besar"),
    el("div", {}, el("p", { class: "stat-sorotan-angka" }, angka(selesai), el("small", {}, ` dari ${angka(total)}`)), el("p", {}, "jalan sudah diperbaiki")),
  );
}

function petakAngka(namaIkon, label, nilai, keterangan = null) {
  return el(
    "div",
    { class: "petak" },
    el("span", { class: "petak-simbol", "aria-hidden": "true" }, ikon(namaIkon)),
    el("p", { class: "petak-nilai" }, nilai),
    el("p", { class: "petak-label" }, label),
    keterangan ? el("p", { class: "petak-catatan" }, keterangan) : null,
  );
}

/** Satu baris per Sudin: cincin selesai + kalimat. Rincian status lengkap ada di tabel. */
function barisInstansi(item) {
  const total = Object.values(item.jumlah_per_status).reduce((a, n) => a + n, 0);
  const adaMedian = item.median_jam_dikerjakan !== null || item.median_jam_selesai !== null;
  const selesai = item.jumlah_per_status.selesai || 0;
  return el(
    "li",
    { class: "stat-baris" },
    cincin(selesai, total),
    el(
      "div",
      { class: "stat-baris-isi" },
      el("h3", {}, item.nama_pendek.replace("Sudin Bina Marga ", "")),
      el("p", { class: "redup" }, total ? `${angka(selesai)} dari ${angka(total)} selesai` : "Belum ada laporan"),
      adaMedian
        ? el(
            "dl",
            { class: "angka-median" },
            median("Median sampai dikerjakan", item.median_jam_dikerjakan, item.n_dikerjakan),
            median("Median sampai selesai", item.median_jam_selesai, item.n_selesai),
          )
        : null,
    ),
  );
}

/** Tabel: padanan aksesibel semua angka di grafik (juga untuk dibaca ulang/disalin). */
function tabel(data) {
  const kolom = URUT_STATUS;
  return el(
    "details",
    { class: "kartu tabel-stat" },
    el("summary", {}, ikon("list"), "Lihat sebagai tabel"),
    el(
      "div",
      { class: "tabel-gulir" },
      el(
        "table",
        {},
        el("caption", { class: "sr-only" }, `Statistik per Sudin, ${data.periode_hari} hari terakhir`),
        el(
          "thead",
          {},
          el("tr", {}, el("th", { scope: "col" }, "Instansi"), kolom.map((s) => el("th", { scope: "col" }, LABEL_STATUS[s])), el("th", { scope: "col" }, "Median selesai")),
        ),
        el(
          "tbody",
          {},
          data.instansi.map((item) =>
            el(
              "tr",
              {},
              el("th", { scope: "row" }, item.nama_pendek),
              kolom.map((s) => el("td", {}, angka(item.jumlah_per_status[s] ?? 0))),
              el("td", {}, formatJam(item.median_jam_selesai) ?? "–"),
            ),
          ),
        ),
      ),
    ),
  );
}

function bagianA3(m) {
  const nilai = (n, satuan) => (n === null ? "–" : `${angka(n)}${satuan}`);
  return el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-a3" },
    el("h2", { class: "judul-bagian", id: "judul-a3" }, "Keterlibatan warga"),
    el(
      "div",
      { class: "petak-angka" },
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, "Pelapor cek ulang"), el("p", { class: "petak-nilai" }, nilai(m.persen_dibuka_pelapor, "%"))),
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, "Dukungan per laporan"), el("p", { class: "petak-nilai" }, nilai(m.rata_dukungan, ""))),
    ),
    el(
      "p",
      { class: "grup-catatan" },
      `Dari ${m.n_laporan} laporan.`,
    ),
  );
}

async function halamanStatistik(wadah) {
  await muatCssModul(CSS_MODUL);
  let hari = 30;
  const label = el("div", { class: "stat-label", role: "note" });
  // Catatan cara membaca angka: hanya muncul lewat (i), bukan paragraf tetap di halaman.
  let catatanInfo = [];
  const info = tombolInfo({ judul: "Cara membaca angka", isi: () => catatanInfo });
  const utama = el("div", {});
  const ringkas = el("div", { class: "petak-angka" });
  const daftar = el("div", { class: "daftar-stat", "aria-live": "polite" });
  const sisanya = el("div", { class: "tumpuk lega" });

  const chip = (nilai) =>
    el(
      "button",
      {
        type: "button",
        "aria-pressed": String(nilai === hari),
        onclick: (e) => {
          hari = nilai;
          for (const b of e.currentTarget.parentElement.querySelectorAll("button")) {
            b.setAttribute("aria-pressed", String(b === e.currentTarget));
          }
          muat();
        },
      },
      `${nilai} hari`,
    );

  wadah.append(
    el(
      "header",
      { class: "kepala-halaman" },
      el("div", { class: "kepala-halaman-baris" }, el("h1", {}, "Statistik"), info),
      label,
    ),
    el("div", { class: "segmen stat-periode", role: "group", "aria-label": "Periode" }, PERIODE.map(chip)),
    utama,
    ringkas,
    el("section", { class: "bagian" }, el("h2", { class: "judul-bagian" }, "Per Sudin"), daftar),
    sisanya,
  );

  let permintaan = 0;
  async function muat() {
    const ke = ++permintaan;
    let data;
    try {
      kosongkan(daftar);
      data = await tungguDengan(daftar, api.get(`/api/statistik?hari=${hari}`), { jumlah: 2 });
    } catch (galat) {
      if (ke !== permintaan) return;
      kosongkan(daftar);
      kosongkan(utama);
      kosongkan(ringkas);
      daftar.append(catatan("galat", el("p", {}, `Statistik gagal dimuat: ${galat.message}`)));
      return;
    }
    if (ke !== permintaan) return;
    kosongkan(label);
    // BR-04: label data uji/simulasi wajib terlihat; penjelasannya di (i).
    if (data.label_simulasi) label.append(el("span", { class: "lencana", "data-nada": "simulasi" }, "DATA UJI/SIMULASI"));
    catatanInfo = [
      data.label_simulasi ? el("p", {}, "Data uji/simulasi, bukan kinerja nyata instansi.") : null,
      el("p", {}, `Median waktu tampil mulai ${N_MINIMUM} laporan.`),
      el("p", {}, "Porsi AI bukan ukuran ketepatan model."),
    ].filter(Boolean);
    const total = data.instansi.reduce((a, i) => a + Object.values(i.jumlah_per_status).reduce((x, n) => x + n, 0), 0);
    const selesai = data.instansi.reduce((a, i) => a + (i.jumlah_per_status.selesai || 0), 0);
    const ai = data.persen_diputuskan_ai;
    kosongkan(utama);
    utama.append(sorotan(selesai, total));
    kosongkan(ringkas);
    ringkas.append(
      petakAngka(
        "sparkles",
        "Diputuskan AI tanpa Admin",
        ai === null ? "–" : `${angka(ai)}%`,
      ),
    );
    kosongkan(daftar);
    daftar.append(el("ul", { class: "grup stat-daftar" }, data.instansi.map(barisInstansi)));
    kosongkan(sisanya);
    if (data.instansi.length) sisanya.append(tabel(data));
    if (data.metrik_a3 && data.metrik_a3.persen_dibuka_pelapor !== null) sisanya.append(bagianA3(data.metrik_a3));
  }
  await muat();
}

export const rute = [
  {
    jalur: "#/statistik",
    judul: "Statistik",
    menu: true,
    peran: null,
    tampil: halamanStatistik,
  },
];
