// Frontend modul statistik: #/statistik (US-23 statistik per Sudin, US-24 metrik A3, publik). Pemilik: M5.
// Kontrak: GET /api/statistik?hari=  → label_simulasi, periode_hari, persen_diputuskan_ai, instansi[], metrik_a3.
// Diport dari jalanku-v0 app/jalanku/web/js/views/statistik.js (karya Yosua), disesuaikan: field skema
// StatistikKeluaran, kartu per Sudin (bukan tabel) agar nyaman di 360 px, pilihan periode 7/30/90 hari,
// label "data uji/simulasi" wajib (BR-04), warna lewat statistik.css (CSP), hanya impor dari /shared/.
// Desain ulang 15 Des 2026: petak angka utama, bar bersegmen per Sudin (status = warna + ikon di legenda +
// angka di blok), dan tabel sebagai padanan aksesibel grafik.

import { api } from "/shared/api.js";
import { LABEL_STATUS, TAMPILAN_STATUS } from "/shared/konstanta.js";
import { angka, catatan, el, ikon, kosongkan, muatCssModul, tungguDengan } from "/shared/ui.js";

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

function statusTerurut(item) {
  const ada = Object.keys(item.jumlah_per_status);
  return [...URUT_STATUS.filter((s) => ada.includes(s)), ...ada.filter((s) => !URUT_STATUS.includes(s))];
}

/** Bar bersegmen: satu keseluruhan dibagi bagian. Lebar sebanding jumlah; angka di dalam blok bila muat. */
function barStatus(item) {
  const status = statusTerurut(item);
  const total = status.reduce((a, s) => a + item.jumlah_per_status[s], 0);
  const porsi = (n) => (total ? Math.round((n / total) * 100) : 0);
  const nama = status.map((s) => `${LABEL_STATUS[s] || s} ${item.jumlah_per_status[s]} (${porsi(item.jumlah_per_status[s])}%)`).join(", ");
  if (!total) return el("p", { class: "redup bar-kosong" }, "Belum ada laporan terverifikasi pada periode ini.");
  const bar = el("div", { class: "bar-status", role: "img", "aria-label": `Sebaran status: ${nama}` });
  for (const s of status) {
    const n = item.jumlah_per_status[s];
    if (!n) continue; // bagian bernilai nol tidak digambar
    const blok = el(
      "span",
      { class: `bar-bagian status-${s.replaceAll("_", "-")}`, title: `${LABEL_STATUS[s] || s}: ${n} (${porsi(n)}%)` },
      porsi(n) >= 14 ? String(n) : null,
    );
    blok.style.setProperty("--porsi", String(n));
    bar.append(blok);
  }
  return bar;
}

function legenda() {
  return el(
    "ul",
    { class: "legenda-status", "aria-label": "Keterangan warna status" },
    URUT_STATUS.map((s) =>
      el("li", { class: `status-${s.replaceAll("_", "-")}` }, el("span", { class: "legenda-tanda", "aria-hidden": "true" }, ikon(TAMPILAN_STATUS[s].ikon)), LABEL_STATUS[s]),
    ),
  );
}

function kartuInstansi(item) {
  const total = Object.values(item.jumlah_per_status).reduce((a, n) => a + n, 0);
  return el(
    "article",
    { class: "kartu-stat", "aria-labelledby": `stat-${item.instansi_id}` },
    el(
      "header",
      { class: "kartu-stat-kepala" },
      el("h3", { id: `stat-${item.instansi_id}` }, item.nama_pendek),
      el("span", { class: "redup" }, `${angka(total)} laporan`),
    ),
    barStatus(item),
    el(
      "dl",
      { class: "angka-median" },
      median("Median sampai dikerjakan", item.median_jam_dikerjakan, item.n_dikerjakan),
      median("Median sampai selesai", item.median_jam_selesai, item.n_selesai),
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
    el("h2", { class: "judul-bagian", id: "judul-a3" }, "Apakah warga kembali mengecek laporannya?"),
    el(
      "div",
      { class: "petak-angka" },
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, "Status dibuka lagi oleh pelapornya"), el("p", { class: "petak-nilai" }, nilai(m.persen_dibuka_pelapor, "%"))),
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, "Rata-rata dukungan per laporan"), el("p", { class: "petak-nilai" }, nilai(m.rata_dukungan, ""))),
    ),
    el(
      "p",
      { class: "grup-catatan" },
      m.persen_dibuka_pelapor === null
        ? `Butuh minimal ${N_MINIMUM} laporan untuk dihitung (baru ${m.n_laporan}). Dicatat tanpa identitas pengguna.`
        : `Dari ${m.n_laporan} laporan dalam periode ini. Dicatat tanpa identitas pengguna.`,
    ),
  );
}

async function halamanStatistik(wadah) {
  await muatCssModul(CSS_MODUL);
  let hari = 30;
  const label = el("div", { role: "note" });
  const ringkas = el("div", { class: "petak-angka" });
  const daftar = el("div", { class: "daftar-stat kisi", "aria-live": "polite" });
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
      el("h1", {}, "Statistik per Sudin"),
      el("p", {}, `Seberapa cepat laporan ditangani tiap Suku Dinas Bina Marga. Waktu dihitung sejak laporan terverifikasi; median hanya tampil bila ada minimal ${N_MINIMUM} laporan.`),
    ),
    el("div", { class: "segmen stat-periode", role: "group", "aria-label": "Periode" }, PERIODE.map(chip)),
    label,
    ringkas,
    el("section", { class: "bagian" }, el("div", { class: "kepala-bagian" }, el("h2", { class: "judul-bagian" }, "Per Sudin"), legenda()), daftar),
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
      kosongkan(ringkas);
      daftar.append(catatan("galat", el("p", {}, `Statistik gagal dimuat: ${galat.message}`)));
      return;
    }
    if (ke !== permintaan) return;
    kosongkan(label);
    if (data.label_simulasi) {
      label.append(catatan("peringatan", el("p", {}, "Data uji/simulasi: petugas pemerintah diperankan tim proyek, bukan kinerja nyata instansi.")));
    }
    const total = data.instansi.reduce((a, i) => a + Object.values(i.jumlah_per_status).reduce((x, n) => x + n, 0), 0);
    const selesai = data.instansi.reduce((a, i) => a + (i.jumlah_per_status.selesai || 0), 0);
    const ai = data.persen_diputuskan_ai;
    kosongkan(ringkas);
    ringkas.append(
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, `Laporan terverifikasi, ${data.periode_hari} hari`), el("p", { class: "petak-nilai" }, angka(total))),
      el("div", { class: "petak" }, el("p", { class: "petak-label" }, "Sudah diperbaiki"), el("p", { class: "petak-nilai" }, angka(selesai))),
      el(
        "div",
        { class: "petak lebar" },
        el("p", { class: "petak-label" }, "Diputuskan otomatis oleh AI"),
        el("p", { class: "petak-nilai" }, ai === null ? "–" : `${angka(ai)}%`),
        el(
          "p",
          { class: "petak-catatan" },
          ai === null
            ? "Belum ada laporan baru pada periode ini."
            : "Laporan yang langsung diterima atau ditolak tanpa Admin. Ini bukan ukuran ketepatan model.",
        ),
      ),
    );
    kosongkan(daftar);
    for (const item of data.instansi) daftar.append(kartuInstansi(item));
    kosongkan(sisanya);
    if (data.instansi.length) sisanya.append(tabel(data));
    if (data.metrik_a3) sisanya.append(bagianA3(data.metrik_a3));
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
