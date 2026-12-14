// Kerangka aplikasi: router hash + navigasi. Pemilik: M1.
// Setiap modul frontend ada di /modules/<modul>/index.js dan mengekspor `rute`:
//   export const rute = [{ jalur: "#/peta", judul: "Peta", menu: true, peran: null, tampil(wadah, param) {...} }]
// `peran`: null = semua orang; ["admin"] = hanya peran itu (pengecekan sesungguhnya tetap di server).
// Menambah modul frontend = tambahkan import di DAFTAR_MODUL (perubahan file milik M1, lewat PR).

import { api } from "/shared/api.js";
import { el, kosongkan } from "/shared/ui.js";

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
const RUTE_AWAL = "#/peta";

export const sesi = { pengguna: null };

async function muatPengguna() {
  try {
    sesi.pengguna = await api.get("/api/akun/saya");
  } catch {
    sesi.pengguna = null;
  }
  const status = document.getElementById("status-akun");
  status.textContent = sesi.pengguna ? `${sesi.pengguna.nama} (${sesi.pengguna.peran})` : "Belum masuk";
}

function bolehLihat(r) {
  return !r.peran || (sesi.pengguna && r.peran.includes(sesi.pengguna.peran));
}

// Layar sempit: bar bawah berisi paling banyak MAKS_BAR item (4 menu + "Lainnya"); sisanya di panel.
// Yang masuk bar dipilih menurut PRIORITAS_BAR (halaman kerja petugas/Admin dulu, lalu alur warga).
const MAKS_BAR = 5;
const PRIORITAS_BAR = ["#/petugas", "#/admin", "#/peta", "#/lapor", "#/saya", "#/kabar"];
// Label pendek untuk bar sempit saja (360 px); panel dan layar lebar tetap memakai judul lengkap.
const JUDUL_BAR = { "#/saya": "Laporanku", "#/petugas": "Tugas" };

function bagiMenu(menu) {
  if (menu.length <= MAKS_BAR) return { bar: menu, lainnya: [] };
  const peringkat = (r) => (PRIORITAS_BAR.includes(r.jalur) ? PRIORITAS_BAR.indexOf(r.jalur) : PRIORITAS_BAR.length);
  const bar = [...menu].sort((a, b) => peringkat(a) - peringkat(b)).slice(0, MAKS_BAR - 1);
  return { bar, lainnya: menu.filter((r) => !bar.includes(r)) };
}

// Menu aktif = rute menu yang jalurnya sama persis dengan hash atau menjadi awalannya per segmen
// ("#/admin" untuk "#/admin/…"); bila beberapa cocok, yang terpanjang menang. Tanpa batas segmen,
// halaman detail "#/laporan/JK-00001" ikut menandai "#/lapor" (Laporkan) sebagai halaman aktif.
function ruteMenuAktif(menu, hash) {
  const cocok = menu.filter((r) => hash === r.jalur || hash.startsWith(`${r.jalur}/`));
  return cocok.sort((a, b) => b.jalur.length - a.jalur.length)[0] ?? null;
}

function tautanMenu(r, aktif) {
  const pendek = JUDUL_BAR[r.jalur];
  const label = pendek
    ? [el("span", { class: "judul-panjang" }, r.judul), el("span", { class: "judul-pendek" }, pendek)]
    : [r.judul];
  return el("a", { href: r.jalur, class: aktif ? "aktif" : "", "aria-current": aktif ? "page" : null }, ...label);
}

function tutupLainnya({ fokusKeTombol = false } = {}) {
  const panel = document.getElementById("nav-lainnya");
  const tombol = document.getElementById("tombol-lainnya");
  if (!panel?.classList.contains("terbuka")) return;
  panel.classList.remove("terbuka");
  tombol.setAttribute("aria-expanded", "false");
  if (fokusKeTombol) tombol.focus();
}

function gambarNavigasi() {
  const nav = document.getElementById("navigasi");
  kosongkan(nav);
  const hash = location.hash || RUTE_AWAL;
  const menu = SEMUA_RUTE.filter((r) => r.menu && bolehLihat(r));
  const aktif = ruteMenuAktif(menu, hash);
  const { bar, lainnya } = bagiMenu(menu);
  nav.append(...bar.map((r) => tautanMenu(r, r === aktif)));
  if (lainnya.length) {
    const panel = el("div", { id: "nav-lainnya" }, ...lainnya.map((r) => tautanMenu(r, r === aktif)));
    const tombol = el(
      "button",
      {
        type: "button",
        id: "tombol-lainnya",
        "aria-expanded": "false",
        "aria-controls": "nav-lainnya",
        onclick() {
          const buka = !panel.classList.contains("terbuka");
          panel.classList.toggle("terbuka", buka);
          tombol.setAttribute("aria-expanded", String(buka));
          if (buka) panel.querySelector("a")?.focus();
        },
      },
      "Lainnya",
    );
    // menu aktif yang ada di panel tetap ditandai lewat tombolnya
    if (panel.querySelector("a.aktif")) tombol.classList.add("aktif");
    nav.append(tombol, panel);
  }
  // Cadangan bila label tetap tidak muat: bar bisa digeser, pastikan menu aktif kelihatan.
  nav.querySelector(":scope > a.aktif")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") tutupLainnya({ fokusKeTombol: true });
});
document.addEventListener("click", (e) => {
  // klik di luar panel, atau memilih salah satu menunya, menutup panel
  if (e.target.closest?.("#tombol-lainnya")) return;
  if (!e.target.closest?.("#nav-lainnya") || e.target.closest("a")) tutupLainnya();
});
document.addEventListener("focusout", (e) => {
  // fokus pindah keluar dari tombol Lainnya dan panelnya (mis. Tab) menutup panel tanpa memindah fokus;
  // relatedTarget kosong (pindah jendela/aplikasi) dibiarkan supaya panel tetap seperti semula
  const grup = "#nav-lainnya, #tombol-lainnya";
  if (e.target.closest?.(grup) && e.relatedTarget && !e.relatedTarget.closest?.(grup)) tutupLainnya();
});

function cocokkan(hash) {
  // "#/laporan/JK-00001" cocok dengan jalur "#/laporan/:nomor"
  for (const r of SEMUA_RUTE) {
    const pola = r.jalur.split("/");
    const bagian = hash.split("/");
    if (pola.length !== bagian.length) continue;
    const param = {};
    if (pola.every((p, i) => (p.startsWith(":") ? ((param[p.slice(1)] = decodeURIComponent(bagian[i])), true) : p === bagian[i]))) {
      return { r, param };
    }
  }
  return null;
}

async function tampilkan() {
  const hash = location.hash || RUTE_AWAL;
  const wadah = document.getElementById("isi");
  kosongkan(wadah);
  gambarNavigasi();
  const hasil = cocokkan(hash);
  if (!hasil) {
    wadah.append(el("h1", {}, "Halaman tidak ditemukan"), el("p", {}, el("a", { href: RUTE_AWAL }, "Kembali ke peta")));
    return;
  }
  if (!bolehLihat(hasil.r)) {
    wadah.append(el("h1", {}, "Perlu masuk"), el("p", {}, el("a", { href: "#/masuk" }, "Masuk dulu")));
    return;
  }
  document.title = `${hasil.r.judul} · JalanKu`;
  try {
    await hasil.r.tampil(wadah, hasil.param, sesi);
  } catch (galat) {
    wadah.append(el("p", { class: "galat", role: "alert" }, galat.message || String(galat)));
  }
  wadah.focus({ preventScroll: true }); // fokus untuk pembaca layar tanpa membuat halaman melompat
}

window.addEventListener("hashchange", tampilkan);
window.addEventListener("jalanku:akun-berubah", async () => {
  await muatPengguna();
  tampilkan();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

await muatPengguna();
tampilkan();
