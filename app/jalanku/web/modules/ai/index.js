// Frontend modul ai: #/admin/ai (US-22 kinerja AI dan ekspor foto berlabel, khusus Admin). Pemilik: M4.
// Kontrak: GET /api/admin/ai/metrik?hari=, GET /api/admin/ai/ekspor (zip), GET /api/ai/info.

import { api } from "/shared/api.js";
import { angka, catatan, el, ikon, keadaanKosong, kosongkan, muatCssModul, tungguDengan } from "/shared/ui.js";

const PERIODE = [7, 30, 90];

function persen(nilai) {
  return nilai === null ? "–" : `${angka(nilai)}%`;
}

function kartuUtama(nilai, label) {
  return el("div", { class: "kartu ai-utama" }, el("p", { class: "ai-nilai" }, persen(nilai)), el("p", {}, label));
}

function baris(label, nilai) {
  return el("div", { class: "baris" }, el("dt", {}, label), el("dd", {}, nilai));
}

async function halamanKinerja(wadah) {
  await muatCssModul("/modules/ai/ai.css");
  let hari = 30;
  const isi = el("div", { class: "tumpuk lega", "aria-live": "polite" });
  const segmen = el(
    "div",
    { class: "segmen", role: "group", "aria-label": "Periode" },
    PERIODE.map((nilai) =>
      el(
        "button",
        {
          type: "button",
          "aria-pressed": String(nilai === hari),
          onclick: (e) => {
            hari = nilai;
            for (const b of segmen.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === e.currentTarget));
            muat();
          },
        },
        `${nilai} hari`,
      ),
    ),
  );
  wadah.append(
    el("header", { class: "kepala-halaman" }, el("h1", {}, "Kinerja AI")),
    el(
      "div",
      { class: "tumpuk lega" },
      segmen,
      isi,
      el(
        "section",
        { class: "bagian", "aria-labelledby": "judul-ekspor" },
        el("h2", { class: "judul-bagian", id: "judul-ekspor" }, "Data latih"),
        el("a", { class: "tombol lembut penuh", href: "/api/admin/ai/ekspor", download: "" }, ikon("images"), "Unduh foto berlabel"),
      ),
    ),
  );

  let permintaan = 0;
  async function muat() {
    const ke = ++permintaan;
    kosongkan(isi);
    let m;
    let info;
    try {
      [m, info] = await tungguDengan(isi, Promise.all([api.get(`/api/admin/ai/metrik?hari=${hari}`), api.get("/api/ai/info")]));
    } catch (galat) {
      if (ke !== permintaan) return;
      kosongkan(isi);
      isi.append(
        catatan("galat", el("p", {}, `Kinerja AI gagal dimuat: ${galat.message}`)),
        el("button", { type: "button", class: "lembut", onclick: muat }, ikon("refresh-cw"), "Coba lagi"),
      );
      return;
    }
    if (ke !== permintaan) return;
    kosongkan(isi);
    if (!info.aktif) isi.append(catatan("peringatan", el("p", {}, "Model AI tidak aktif. Semua laporan diperiksa Admin.")));
    if (!m.jumlah_laporan) {
      isi.append(keadaanKosong({ ikon: "sparkles", judul: "Belum ada laporan", teks: `Data contoh tidak dihitung. Coba periode selain ${hari} hari.` }));
      return;
    }
    isi.append(
      el("div", { class: "ai-kisi" }, kartuUtama(m.persen_kesepakatan_admin, "AI sama dengan Admin"), kartuUtama(m.persen_diputuskan_ai, "Diputuskan AI")),
      el(
        "dl",
        { class: "grup ai-rincian" },
        baris("Laporan", angka(m.jumlah_laporan)),
        baris("Banding dikabulkan", `${angka(m.banding_dikabulkan)} dari ${angka(m.banding_diajukan)}`),
        baris("Koreksi tingkat", angka(m.koreksi_tingkat)),
        baris("Versi model", info.versi || "–"),
      ),
    );
  }
  await muat();
}

export const rute = [{ jalur: "#/admin/ai", judul: "Kinerja AI", menu: true, peran: ["admin"], tampil: halamanKinerja }];
