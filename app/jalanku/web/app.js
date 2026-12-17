// Kerangka aplikasi: router hash, navigasi per peran, bar atas, dan keadaan koneksi. Pemilik: M1.
// Setiap modul frontend ada di /modules/<modul>/index.js dan mengekspor `rute`:
//   export const rute = [{ jalur: "#/peta", judul: "Peta", menu: true, peran: null, tampil(wadah, param, sesi) {...} }]
// `peran`: null = semua orang; ["admin"] = hanya peran itu (pengecekan sesungguhnya tetap di server).
// Menambah modul frontend = tambahkan import di DAFTAR_MODUL (perubahan file milik M1, lewat PR).
//
// Navigasi mengikuti Apple HIG (Tab bars): bar tab berisi paling banyak 5 tujuan per peran (TAB_PERAN), tanpa
// menu "Lainnya"; "Lapor" adalah aksi (tombol terangkat di tengah bar tab dan di bar atas layar lebar), bukan tab.
// Bar tab pelapor mengikuti JakLapor (CR #120 R13): Beranda · Aktivitas · Lapor · Kabar · Akun; Peta dan Statistik
// dicapai dari menu Beranda.
// Tujuan lain (Riwayat, Kanal instansi, Laporan Saya untuk staf) dicapai dari Peta atau halaman Akun.

import { api, waktuDataTerakhir } from "/shared/api.js";
import { el, formatJam, ikon, keadaanKosong, kosongkan, tutupSemuaLembar, umumkan } from "/shared/ui.js";

import * as akun from "/modules/akun/index.js";
import * as pelaporan from "/modules/pelaporan/index.js";
import * as laporan from "/modules/laporan/index.js";
import * as peta from "/modules/peta/index.js";
import * as moderasi from "/modules/moderasi/index.js";
import * as penanganan from "/modules/penanganan/index.js";
import * as statistik from "/modules/statistik/index.js";
import * as notifikasi from "/modules/notifikasi/index.js";
import * as ai from "/modules/ai/index.js";
import * as wilayah from "/modules/wilayah/index.js";

const DAFTAR_MODUL = [peta, pelaporan, laporan, statistik, notifikasi, moderasi, ai, wilayah, penanganan, akun];
const SEMUA_RUTE = DAFTAR_MODUL.flatMap((m) => m.rute);
const RUTE_AWAL = "#/beranda";

export const sesi = { pengguna: null };

// --- Struktur navigasi ---------------------------------------------------------------------------

/** Tujuan bar tab per peran, maksimal 5. Halaman kerja staf di depan, lalu peta. */
const MAKS_TAB = 5;
const TAB_PERAN = {
  tamu: ["#/beranda", "#/peta", "#/statistik", "#/masuk"],
  pelapor: ["#/beranda", "#/saya", "#/kabar", "#/masuk"], // JakLapor: Beranda · Aktivitas · Lapor · Notifikasi · Profil
  admin: ["#/admin", "#/peta", "#/statistik", "#/kabar", "#/masuk"],
  petugas: ["#/petugas", "#/peta", "#/kabar", "#/masuk"],
};

/** Label tab ≤ 10 karakter (muat 72 px di layar 360 px) + ikon. Judul halaman tetap lengkap. */
const TAB = {
  "#/beranda": { label: "Beranda", ikon: "house" },
  "#/peta": { label: "Peta", ikon: "map" },
  "#/saya": { label: "Aktivitas", ikon: "clipboard-list" },
  "#/statistik": { label: "Statistik", ikon: "chart-column" },
  "#/kabar": { label: "Kabar", ikon: "bell" },
  "#/masuk": { label: "Akun", ikon: "circle-user-round" },
  "#/admin": { label: "Antrean", ikon: "inbox" },
  "#/petugas": { label: "Tugas", ikon: "hard-hat" },
};

/** Rute di luar bar tab menandai tab induknya. Rute detail mengikuti tab yang terakhir dibuka. */
const INDUK_TAB = {
  "#/riwayat": "#/peta",
  "#/saya": "#/beranda", // dibuka dari menu Beranda (atau Akun; tombol Kembali membawa ke asalnya)
  "#/lapor": "#/beranda",
  "#/laporan-warga": "#/beranda", // pintu masuk tombol Lapor (CR #120 R7)
  "#/umpan": "#/beranda",
  "#/admin/instansi": "#/masuk",
  "#/admin/ai": "#/masuk",
  "#/verifikasi/:token": "#/masuk",
};

/** Tata letak per rute (body[data-tata]): peta = layar penuh, lebar = 1120 px, alur = tanpa bar tab. */
const TATA = {
  "#/beranda": "lebar",
  "#/peta": "peta",
  "#/riwayat": "peta",
  "#/lapor": "alur",
  "#/statistik": "lebar",
  "#/admin": "lebar",
  "#/petugas": "lebar",
  "#/admin/instansi": "lebar",
  "#/laporan/:nomor": "lebar",
};

/** Halaman yang dibuka dari halaman lain: bar atas memberi tombol Kembali. */
const BERKEMBALI = new Set(["#/laporan/:nomor", "#/saya", "#/admin/instansi", "#/admin/ai", "#/verifikasi/:token"]);

function peranKini() {
  return sesi.pengguna?.peran && TAB_PERAN[sesi.pengguna.peran] ? sesi.pengguna.peran : "tamu";
}

function bolehLihat(r) {
  return !r.peran || (sesi.pengguna && r.peran.includes(sesi.pengguna.peran));
}

// --- Sesi & kabar belum dibaca --------------------------------------------------------------------

let jumlahKabarBaru = 0;
let kabarDiperbarui = 0;

async function muatPengguna() {
  try {
    sesi.pengguna = await api.get("/api/akun/saya");
  } catch {
    sesi.pengguna = null;
  }
  kabarDiperbarui = 0;
}

async function perbaruiKabar() {
  if (!sesi.pengguna || Date.now() - kabarDiperbarui < 30000) return;
  kabarDiperbarui = Date.now();
  try {
    const kabar = await api.get("/api/notifikasi");
    jumlahKabarBaru = kabar.filter((k) => !k.dibaca).length;
  } catch {
    jumlahKabarBaru = 0;
  }
  gambarLencanaKabar();
}

window.addEventListener("jalanku:kabar-berubah", (e) => {
  jumlahKabarBaru = Number(e.detail?.belum ?? jumlahKabarBaru);
  kabarDiperbarui = Date.now();
  gambarLencanaKabar();
});

// Nama aksesibel diambil dari isi tautan, bukan aria-label, supaya teks yang terlihat ("Kabar 3") selalu
// menjadi bagian dari nama yang dibacakan (WCAG 2.5.3 Label in Name): "Kabar 3 belum dibaca".
function gambarLencanaKabar() {
  for (const tautan of document.querySelectorAll('a[data-tab="#/kabar"]')) {
    tautan.querySelector(".lencana-angka")?.remove();
    tautan.querySelector(".kabar-belum-dibaca")?.remove();
    tautan.removeAttribute("aria-label");
    if (!jumlahKabarBaru) continue;
    if (tautan.closest("#bar-tab")) {
      const angkaTampil = jumlahKabarBaru > 99 ? "99+" : String(jumlahKabarBaru);
      tautan.append(el("span", { class: "lencana-angka" }, angkaTampil, el("span", { class: "sr-only" }, " belum dibaca")));
    } else {
      tautan.append(el("span", { class: "sr-only kabar-belum-dibaca" }, `, ${jumlahKabarBaru} belum dibaca`));
    }
  }
}

// --- Navigasi ---------------------------------------------------------------------------------------

let tabTerakhir = RUTE_AWAL;

/** Tab yang aktif untuk sebuah rute (null bila tidak ada yang cocok di bar peran ini). */
function tabAktif(jalur, daftarTab) {
  if (!jalur) return null;
  if (daftarTab.includes(jalur)) return jalur;
  const induk = INDUK_TAB[jalur];
  if (induk && daftarTab.includes(induk)) return induk;
  return daftarTab.includes(tabTerakhir) ? tabTerakhir : null;
}

function tautanTab(jalur, aktif) {
  const t = TAB[jalur];
  const label = jalur === "#/masuk" && !sesi.pengguna ? "Masuk" : t.label;
  return el(
    "a",
    { href: jalur, "data-tab": jalur, "aria-current": jalur === aktif ? "page" : null },
    // Pil di belakang ikon (aspal + ikon kuning; di mode gelap kuning + ikon aspal) menandai tab aktif.
    el("span", { class: "pil-tab", "aria-hidden": "true" }, ikon(t.ikon)),
    el("span", {}, label),
  );
}

function gambarNavigasi(jalur) {
  const daftar = TAB_PERAN[peranKini()].slice(0, MAKS_TAB);
  const aktif = tabAktif(jalur, daftar);
  if (daftar.includes(jalur)) tabTerakhir = jalur;
  const bar = document.getElementById("bar-tab");
  const lebar = document.getElementById("nav-lebar");
  kosongkan(bar);
  kosongkan(lebar);
  const tab = daftar.map((j) => tautanTab(j, aktif));
  // Warga: aksi Lapor terangkat di tengah bar (bukan tab; tidak pernah berstatus aktif). Staf memakai tab kerja saja.
  if (peranKini() === "tamu" || peranKini() === "pelapor") {
    tab.splice(2, 0, el("a", { href: "#/laporan-warga", class: "lapor-tengah" }, el("i", { "aria-hidden": "true" }, ikon("camera")), el("span", {}, "Lapor")));
  }
  bar.append(...tab);
  lebar.append(...daftar.map((j) => tautanTab(j, aktif)));
  gambarLencanaKabar();
}

// --- Bar atas: tombol kembali, judul ringkas saat digulir, aksi layar lebar ------------------------

let pengamatJudul = null;
const tumpukan = [];

function kembali() {
  if (tumpukan.length > 1) history.back();
  else location.hash = tabTerakhir || RUTE_AWAL;
}

function gambarBarAtas(jalur, berkembali, judulRute = "") {
  const bar = document.getElementById("bar-atas");
  const kiri = document.getElementById("bar-atas-kiri");
  const kanan = document.getElementById("bar-atas-kanan");
  kosongkan(kiri);
  kosongkan(kanan);
  bar.classList.remove("tergulir");
  document.getElementById("bar-atas-judul").textContent = berkembali ? judulRute : "";
  if (berkembali) {
    kiri.append(
      el("button", { type: "button", class: "tombol-bulat kaca", "aria-label": "Kembali", onclick: kembali }, ikon("chevron-left")),
    );
  }
  if (jalur !== "#/lapor" && jalur !== "#/laporan-warga") {
    kanan.append(el("a", { href: "#/laporan-warga", class: "tombol utama kecil aksi-lebar" }, ikon("camera"), "Lapor"));
  }
}

/** Judul besar menggulir keluar → judul ringkas muncul di bar atas berlatar kaca (pola iOS). */
function pantauJudul(wadah, aktif) {
  pengamatJudul?.disconnect();
  const bar = document.getElementById("bar-atas");
  const h1 = wadah.querySelector("h1");
  if (!aktif || !h1 || !("IntersectionObserver" in window)) return;
  if (!document.body.hasAttribute("data-kembali")) document.getElementById("bar-atas-judul").textContent = h1.textContent;
  pengamatJudul = new IntersectionObserver(
    ([e]) => bar.classList.toggle("tergulir", !e.isIntersecting && e.boundingClientRect.top < 0),
    { rootMargin: "-56px 0px 0px 0px" },
  );
  pengamatJudul.observe(h1);
}

// --- Router -----------------------------------------------------------------------------------------

function cocokkan(hash) {
  // "#/laporan/JK-00001" cocok dengan jalur "#/laporan/:nomor"
  const bagian = hash.split("?")[0].split("/");
  for (const r of SEMUA_RUTE) {
    const pola = r.jalur.split("/");
    if (pola.length !== bagian.length) continue;
    const param = {};
    if (pola.every((p, i) => (p.startsWith(":") ? ((param[p.slice(1)] = decodeURIComponent(bagian[i])), true) : p === bagian[i]))) {
      return { r, param };
    }
  }
  return null;
}

const posisiGulir = new Map();

function catatPerjalanan(hash) {
  // Mundur = kembali ke halaman sebelum yang terakhir; posisi gulir halaman itu dipulihkan.
  if (tumpukan.length > 1 && tumpukan.at(-2) === hash) {
    tumpukan.pop();
    return "mundur";
  }
  tumpukan.push(hash);
  if (tumpukan.length > 50) tumpukan.shift();
  return "maju";
}

function halamanKhusus(wadah, { judul, ikonNama, teks, aksi }) {
  wadah.append(
    el("h1", { class: "sr-only" }, judul),
    keadaanKosong({ ikon: ikonNama, ilustrasi: null, judul, teks, aksi, tingkat: "p" }),
  );
}

async function tampilkan(arah = "maju") {
  const hash = location.hash || TAB_PERAN[peranKini()][0]; // warga: Beranda, staf: halaman kerjanya
  const wadah = document.getElementById("isi");
  tutupSemuaLembar();
  kosongkan(wadah);
  wadah.classList.remove("masuk");

  const hasil = cocokkan(hash);
  const jalur = hasil?.r.jalur ?? null;
  const tata = TATA[jalur] || "baca";
  const berkembali = BERKEMBALI.has(jalur);
  document.body.dataset.tata = tata;
  document.body.toggleAttribute("data-kembali", berkembali);
  gambarNavigasi(jalur);
  gambarBarAtas(jalur, berkembali, hasil?.r.judul);

  if (!hasil) {
    document.title = "Halaman tidak ditemukan · JalanKu";
    halamanKhusus(wadah, {
      judul: "Halaman tidak ditemukan",
      ikonNama: "map-pin",
      teks: "Tautannya keliru atau halamannya sudah dipindah.",
      aksi: el("a", { href: RUTE_AWAL, class: "tombol utama" }, "Kembali ke Beranda"),
    });
  } else if (!bolehLihat(hasil.r)) {
    document.title = `${hasil.r.judul} · JalanKu`;
    halamanKhusus(wadah, {
      judul: sesi.pengguna ? "Halaman ini untuk peran lain" : "Masuk untuk membuka halaman ini",
      ikonNama: "lock",
      teks: sesi.pengguna
        ? "Akun Anda tidak punya akses ke halaman ini."
        : "Peta dan statistik bisa dilihat tanpa akun.",
      aksi: sesi.pengguna ? el("a", { href: RUTE_AWAL, class: "tombol" }, "Kembali ke Beranda") : el("a", { href: "#/masuk", class: "tombol utama" }, "Masuk"),
    });
  } else {
    document.title = `${hasil.r.judul} · JalanKu`;
    try {
      await hasil.r.tampil(wadah, hasil.param, sesi);
    } catch (galat) {
      wadah.append(
        keadaanKosong({
          ikon: "circle-alert",
          ilustrasi: null,
          judul: "Halaman gagal dimuat",
          teks: galat?.message || String(galat),
          aksi: el("button", { type: "button", class: "utama", onclick: () => tampilkan() }, ikon("refresh-cw"), "Coba lagi"),
        }),
      );
    }
  }
  if ((location.hash || RUTE_AWAL) !== hash) return; // pengguna sudah pindah halaman lagi

  window.scrollTo(0, arah === "mundur" ? posisiGulir.get(hash) || 0 : 0);
  // Fokus ke judul halaman: terbukti paling jelas bagi pengguna pembaca layar setelah pindah rute.
  const judul = wadah.querySelector("h1");
  if (judul) {
    judul.setAttribute("tabindex", "-1");
    judul.focus({ preventScroll: true });
  } else {
    wadah.focus({ preventScroll: true });
  }
  void wadah.offsetWidth; // mulai ulang animasi masuk
  wadah.classList.add("masuk");
  pantauJudul(wadah, tata !== "peta");
  perbaruiKabar();
}

window.addEventListener("hashchange", (e) => {
  posisiGulir.set(new URL(e.oldURL).hash || RUTE_AWAL, window.scrollY);
  tampilkan(catatPerjalanan(location.hash || RUTE_AWAL));
});

window.addEventListener("jalanku:akun-berubah", async () => {
  await muatPengguna();
  tampilkan();
});

// --- Koneksi: banner tetap yang menyebut apa yang masih berfungsi ---------------------------------

function gambarKoneksi() {
  let banner = document.getElementById("banner-koneksi");
  if (navigator.onLine) {
    if (banner) {
      banner.remove();
      umumkan("Koneksi internet kembali.");
    }
    return;
  }
  // Sebut apa yang masih bisa dipakai: data yang sudah tampil di layar, beserta jam terakhir dimuat.
  const terakhir = waktuDataTerakhir();
  const teks = terakhir
    ? `Tidak ada koneksi internet. Data di layar terakhir dimuat pukul ${formatJam(terakhir)}.`
    : "Tidak ada koneksi internet. Data terbaru belum bisa dimuat.";
  if (!banner) {
    banner = el("div", { id: "banner-koneksi", class: "banner-koneksi kaca", role: "status" }, ikon("wifi-off"), el("span", {}, teks));
    document.body.append(banner);
  } else {
    banner.querySelector("span").textContent = teks;
  }
}

window.addEventListener("online", gambarKoneksi);
window.addEventListener("offline", gambarKoneksi);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

await muatPengguna();
tumpukan.push(location.hash || RUTE_AWAL);
if (!navigator.onLine) gambarKoneksi();
tampilkan();
