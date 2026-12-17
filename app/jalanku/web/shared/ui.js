// Pembantu DOM & komponen bersama. Pemilik: M1.
// Selalu bangun DOM dengan textContent / el(), JANGAN innerHTML dengan data dari server (OWASP A05).
// Komponen visualnya ada di shared/gaya.css; modul cukup memanggil fungsi di sini supaya status, ikon,
// keadaan kosong, dan pengumuman tampil sama di semua halaman.

import { ilustrasi } from "/shared/ilustrasi.js";
import { LABEL_STATUS, LABEL_TINGKAT, TAMPILAN_STATUS, TAMPILAN_TINGKAT } from "/shared/konstanta.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SPRITE = "/vendor/lucide/ikon.svg";
const ZONA = "Asia/Jakarta";

export function el(tag, atribut = {}, ...anak) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(atribut)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  // flat(Infinity): anak boleh berupa array bersarang (mis. hasil map yang mengembalikan array).
  for (const a of anak.flat(Infinity)) {
    if (a === null || a === undefined || a === false) continue;
    node.append(a instanceof Node ? a : document.createTextNode(String(a)));
  }
  return node;
}

export function kosongkan(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Ikon dari sprite Lucide. Tanpa `label` ikon hanya hiasan (aria-hidden); dengan `label` jadi gambar bernama. */
export function ikon(nama, { kelas = "", label = null } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", `ikon ${kelas}`.trim());
  svg.setAttribute("viewBox", "0 0 24 24");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }
  const pakai = document.createElementNS(SVG_NS, "use");
  pakai.setAttribute("href", `${SPRITE}#${nama}`);
  svg.append(pakai);
  return svg;
}

// --- Status & tingkat: warna + ikon + label, sama di semua halaman ------------------------------------

export function lencanaStatus(status) {
  const t = TAMPILAN_STATUS[status] || { nada: "netral", ikon: "info" };
  return el("span", { class: "lencana", "data-nada": t.nada }, ikon(t.ikon), LABEL_STATUS[status] || status);
}

export function lencanaTingkat(tingkat) {
  if (!tingkat) return null;
  const t = TAMPILAN_TINGKAT[tingkat] || { nada: "netral", ikon: "info" };
  return el("span", { class: "lencana", "data-nada": t.nada }, ikon(t.ikon), LABEL_TINGKAT[tingkat] || tingkat);
}

/** Laporan berjenis Privat (CR #120 R5): hanya terlihat oleh pelapor, Admin, dan petugas instansinya. */
export function lencanaPrivat() {
  return el("span", { class: "lencana", "data-nada": "netral", title: "Hanya Anda, Admin, dan petugas Sudin yang bisa melihat" }, ikon("lock"), "Privat");
}

export function lencanaSimulasi() {
  return el(
    "span",
    { class: "lencana", "data-nada": "simulasi", title: "Data contoh untuk pengembangan, bukan laporan warga nyata" },
    "SIMULASI",
  );
}

/** Catatan berwarna (info, peringatan, galat, sukses, netral, simulasi) dengan ikon. */
export function catatan(nada, ...isi) {
  const namaIkon =
    { peringatan: "triangle-alert", galat: "circle-alert", sukses: "circle-check", simulasi: "info" }[nada] || "info";
  return el("div", { class: "catatan", "data-nada": nada }, ikon(namaIkon), el("div", { class: "catatan-isi" }, ...isi));
}

/**
 * Keadaan kosong: menjelaskan apa yang terjadi dan langkah berikutnya, bukan sekadar "tidak ada data".
 * `ilustrasi` (bawaan "kosong") untuk daftar yang memang belum berisi; `ilustrasi: null` memakai ikon, untuk galat,
 * halaman terkunci, atau tidak ditemukan.
 */
export function keadaanKosong({ ikon: namaIkon = "inbox", ilustrasi: namaIlustrasi = "kosong", judul, teks = null, aksi = null, tingkat = "h2" }) {
  return el(
    "div",
    { class: "kosong" },
    el("div", { class: "kosong-ikon" }, namaIlustrasi ? ilustrasi(namaIlustrasi) : ikon(namaIkon)),
    el(tingkat, {}, judul),
    teks ? el("p", {}, teks) : null,
    aksi,
  );
}

// --- Pengganti paragraf penjelasan: pelacak status & info yang muncul hanya saat diminta ---------------

/** Langkah laporan, sama di Beranda, detail, dan Laporan Saya. */
// Tahap mengikuti JakLapor (CR #120): Tindak lanjut = bukti petugas menunggu validasi Admin sebelum Selesai.
const LANGKAH = ["Dikirim", "Diperiksa", "Diteruskan", "Proses", "Tindak lanjut", "Selesai"]; // "Proses" = istilah JAKI
const INDEKS_STATUS = {
  menunggu_verifikasi: 1,
  belum_dikerjakan: 2,
  sedang_dikerjakan: 3,
  tindak_lanjut: 4,
  selesai: 5,
};

/**
 * Pelacak status: lima langkah sebagai jalur bermarka. Langkah kini bertanda aria-current="step"; langkah yang
 * sudah lewat bercentang. Laporan ditolak berhenti di "Diperiksa". Mengembalikan null untuk status tanpa jalur
 * (mis. digabung), supaya pemanggil menampilkan catatan biasa.
 */
export function pelacakStatus(status) {
  const ditolak = status === "ditolak";
  const kini = ditolak ? 1 : INDEKS_STATUS[status];
  if (kini === undefined) return null;
  const selesai = status === "selesai";
  const daftar = el(
    "ol",
    { class: "pelacak", "aria-label": "Tahap laporan" },
    LANGKAH.map((nama, i) => {
      const lewat = i < kini || (selesai && i === kini);
      const label = ditolak && i === kini ? "Ditolak" : nama;
      return el(
        "li",
        {
          // Setelah ditolak, tahap berikutnya tidak akan terjadi: ditandai berhenti (pudar), bukan menunggu.
          "data-keadaan": ditolak && i === kini ? "ditolak" : ditolak && i > kini ? "berhenti" : lewat ? "lewat" : null,
          "aria-current": i === kini ? "step" : null,
        },
        el("i", { "aria-hidden": "true" }, ditolak && i === kini ? ikon("x") : lewat ? ikon("check") : null),
        label,
        lewat && i !== kini ? el("span", { class: "sr-only" }, " (sudah)") : null,
      );
    }),
  );
  daftar.style.setProperty("--jumlah-langkah", String(LANGKAH.length));
  daftar.style.setProperty("--jalan", `calc((100% - 100% / ${LANGKAH.length}) * ${kini / (LANGKAH.length - 1)})`);
  return daftar;
}

/** Info hanya saat diminta: tombol (i) yang membuka lembar berisi penjelasan singkat. */
export function tombolInfo({ judul, isi, label = null }) {
  return el(
    "button",
    {
      type: "button",
      class: "tombol-info",
      "aria-label": label || `Penjelasan: ${judul}`,
      // isi boleh fungsi: dibuat saat lembar dibuka (mis. catatan yang bergantung pada data terakhir).
      onclick: () => bukaLembar({ judul, isi: [typeof isi === "function" ? isi() : isi].flat() }),
    },
    ikon("info"),
  );
}

/** Kartu penanda halaman yang belum dibuat (stub). */
export function belumDibuat(judul, story, pemilik, catatanDev = "") {
  return el(
    "section",
    {},
    el("div", { class: "kepala-halaman" }, el("h1", {}, judul)),
    el(
      "div",
      { class: "kartu stub" },
      keadaanKosong({
        ikon: "hard-hat",
        judul: "Halaman ini sedang disiapkan",
        teks: `${story}, pemilik ${pemilik}.${catatanDev ? ` ${catatanDev}` : ""}`,
      }),
    ),
  );
}

// --- Memuat: kerangka statis hanya bila menunggu lebih dari ±400 ms -----------------------------------

export function kerangka(jumlah = 3) {
  const satu = () =>
    el(
      "div",
      { class: "kerangka-kartu" },
      el("div", { class: "kerangka-blok gambar" }),
      el(
        "div",
        { class: "kerangka-teks" },
        el("div", { class: "kerangka-blok" }),
        el("div", { class: "kerangka-blok" }),
        el("div", { class: "kerangka-blok" }),
      ),
    );
  return el("div", { class: "kerangka", "aria-hidden": "true" }, Array.from({ length: jumlah }, satu));
}

/** Menunggu `janji`; kerangka + teks "Memuat…" (untuk pembaca layar) baru muncul bila lambat. */
export async function tungguDengan(wadah, janji, { jumlah = 3, jeda = 400 } = {}) {
  let k = null;
  const status = el("p", { class: "sr-only", role: "status" }, "Memuat…");
  const waktu = setTimeout(() => {
    k = kerangka(jumlah);
    wadah.append(k, status);
  }, jeda);
  try {
    return await janji;
  } finally {
    clearTimeout(waktu);
    k?.remove();
    status.remove();
  }
}

/** Tombol sedang memproses: label diganti (mis. "Mengirim…") + pemutar. Mengembalikan fungsi pemulih. */
export function tandaiSibuk(tombol, teks) {
  const asli = [...tombol.childNodes];
  tombol.disabled = true;
  tombol.setAttribute("aria-busy", "true");
  kosongkan(tombol);
  tombol.append(el("span", { class: "pemutar", "aria-hidden": "true" }), teks);
  return () => {
    tombol.disabled = false;
    tombol.removeAttribute("aria-busy");
    kosongkan(tombol);
    tombol.append(...asli);
  };
}

// --- Pengumuman: live region permanen + HUD visual -------------------------------------------------

let hud = null;
let waktuHud = null;

/** Getaran singkat di Android untuk hasil penting (iOS tidak punya Vibration API; diabaikan). */
export function getar(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* tidak didukung */
  }
}

/**
 * Umumkan hasil aksi. Teks masuk live region permanen (#pengumuman-sr) supaya pasti dibacakan, dan tampil
 * sebagai HUD yang hilang sendiri (lebih lama untuk teks panjang, berhenti saat disentuh/diarahkan).
 * Hasil yang penting tetap harus ditulis di halaman juga; HUD tidak memuat tombol.
 */
export function umumkan(pesan, { nada = "sukses" } = {}) {
  const sr = document.getElementById("pengumuman-sr");
  if (sr) {
    sr.textContent = "";
    setTimeout(() => {
      sr.textContent = pesan;
    }, 60);
  }
  hud?.remove();
  clearTimeout(waktuHud);
  const ikonHud = { galat: "circle-alert", info: "info" }[nada] || "circle-check";
  const kini = el("div", { class: "pengumuman", "data-nada": nada, "aria-hidden": "true" }, ikon(ikonHud), el("span", {}, pesan));
  hud = kini;
  document.body.append(kini);
  const tutup = () => {
    kini.classList.add("keluar");
    setTimeout(() => kini.remove(), 260);
  };
  const jadwal = () => {
    clearTimeout(waktuHud);
    waktuHud = setTimeout(tutup, Math.min(10000, 4000 + pesan.length * 50));
  };
  kini.addEventListener("pointerenter", () => clearTimeout(waktuHud));
  kini.addEventListener("pointerleave", jadwal);
  jadwal();
}

// --- Lembar (dialog modal) ------------------------------------------------------------------------

let nomorLembar = 0;
const lembarTerbuka = new Set();

/**
 * Lembar bawah (layar sempit) / dialog tengah (layar lebar) memakai <dialog> + showModal():
 * judul terlihat, tombol Tutup, Esc, klik di luar, fokus kembali ke pembuka, dan tombol Back Android
 * menutup lembar (bukan meninggalkan halaman) lewat entri riwayat sementara.
 */
export function bukaLembar({ judul, isi = [], aksi = [], saatTutup = null }) {
  const pembuka = document.activeElement;
  const id = `lembar-${++nomorLembar}`;
  const tombolTutup = el("button", { type: "button", class: "tombol-bulat", "aria-label": "Tutup" }, ikon("x"));
  const dialog = el(
    "dialog",
    { class: "lembar", "aria-labelledby": `${id}-judul` },
    el("div", { class: "lembar-kepala" }, el("h2", { id: `${id}-judul` }, judul), tombolTutup),
    el("div", { class: "lembar-isi" }, ...isi),
    aksi.length ? el("div", { class: "lembar-aksi" }, ...aksi) : null,
  );
  let selesai = false;

  function tutup(nilai = null, { dariRiwayat = false, cepat = false } = {}) {
    if (selesai) return;
    selesai = true;
    lembarTerbuka.delete(entri);
    window.removeEventListener("popstate", saatMundur);
    if (!dariRiwayat && history.state?.lembar === id) history.back();
    const akhiri = () => {
      if (dialog.open) dialog.close();
      dialog.remove();
      saatTutup?.(nilai);
      if (!cepat && pembuka?.isConnected) pembuka.focus({ preventScroll: true });
    };
    if (cepat || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      akhiri();
      return;
    }
    dialog.classList.add("menutup");
    const cadangan = setTimeout(akhiri, 280); // animationend tidak selalu terpicu
    dialog.addEventListener(
      "animationend",
      () => {
        clearTimeout(cadangan);
        akhiri();
      },
      { once: true },
    );
  }

  function saatMundur() {
    if (history.state?.lembar !== id) tutup(null, { dariRiwayat: true });
  }

  const entri = { tutup };
  tombolTutup.addEventListener("click", () => tutup());
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    tutup();
  });
  dialog.addEventListener("click", (e) => {
    const k = dialog.getBoundingClientRect();
    const luar = e.clientX < k.left || e.clientX > k.right || e.clientY < k.top || e.clientY > k.bottom;
    if (e.target === dialog && luar) tutup();
  });
  document.body.append(dialog);
  dialog.showModal();
  history.pushState({ ...(history.state || {}), lembar: id }, "");
  window.addEventListener("popstate", saatMundur);
  lembarTerbuka.add(entri);
  return { dialog, tutup };
}

/** Tutup semua lembar tanpa animasi (dipanggil router saat pindah halaman). */
export function tutupSemuaLembar() {
  for (const l of [...lembarTerbuka]) l.tutup(null, { dariRiwayat: true, cepat: true });
}

/** Konfirmasi dua pilihan. Aksi destruktif berwarna merah dan tidak pernah menjadi pilihan bawaan. */
export function konfirmasi({ judul, pesan, ya, tidak = "Batal", bahaya = false }) {
  return new Promise((selesai) => {
    let hasil = false;
    const tombolYa = el("button", { type: "button", class: bahaya ? "bahaya utama besar penuh" : "utama besar penuh" }, ya);
    const tombolTidak = el("button", { type: "button", class: "besar penuh" }, tidak);
    const lembar = bukaLembar({
      judul,
      isi: [el("p", { class: "kecil" }, pesan)],
      aksi: [tombolYa, tombolTidak],
      saatTutup: () => selesai(hasil),
    });
    tombolYa.addEventListener("click", () => {
      hasil = true;
      lembar.tutup();
    });
    tombolTidak.addEventListener("click", () => lembar.tutup());
    tombolTidak.focus(); // pilihan aman lebih dulu
  });
}

// --- Format angka & waktu (selalu lewat Intl, id-ID, WIB) -------------------------------------------

const FMT_TANGGAL = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: ZONA });
const FMT_TANGGAL_PANJANG = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA });
const FMT_JAM = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: ZONA });
const FMT_RELATIF = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });

/** ISO dari server kadang tanpa zona (UTC); anggap UTC bila tanpa Z/offset. */
export function keTanggal(iso) {
  if (!iso) return null;
  const teks = String(iso);
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(teks) ? teks : `${teks}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "3 Des 2026" */
export function formatTanggal(iso, { panjang = false } = {}) {
  const d = keTanggal(iso);
  return d ? (panjang ? FMT_TANGGAL_PANJANG : FMT_TANGGAL).format(d) : "-";
}

/** "3 Des 2026, 14.30 WIB" */
export function formatWaktu(iso) {
  const d = keTanggal(iso);
  return d ? `${FMT_TANGGAL.format(d)}, ${FMT_JAM.format(d)} WIB` : "-";
}

/** "14.30 WIB" dari objek Date (mis. waktu data terakhir dimuat). */
export function formatJam(waktu) {
  return `${FMT_JAM.format(waktu)} WIB`;
}

/** "2 jam yang lalu" untuk < 7 hari, selain itu tanggal. */
export function waktuRelatif(iso) {
  const d = keTanggal(iso);
  if (!d) return "-";
  const detik = Math.round((d.getTime() - Date.now()) / 1000);
  const mutlak = Math.abs(detik);
  if (mutlak < 60) return "baru saja";
  if (mutlak < 3600) return FMT_RELATIF.format(Math.round(detik / 60), "minute");
  if (mutlak < 86400) return FMT_RELATIF.format(Math.round(detik / 3600), "hour");
  if (mutlak < 7 * 86400) return FMT_RELATIF.format(Math.round(detik / 86400), "day");
  return FMT_TANGGAL.format(d);
}

export function angka(n, opsi = {}) {
  return Number(n).toLocaleString("id-ID", opsi);
}

/** "Kec. Gambir, Jakarta Pusat" */
export function teksLokasi(lap) {
  return [lap.kecamatan ? `Kec. ${lap.kecamatan}` : null, lap.kota].filter(Boolean).join(", ");
}

/** Muat CSS modul sekali. Janjinya selesai saat CSS siap, supaya tata letak (mis. ukuran peta) sudah benar. */
export function muatCssModul(href) {
  const ada = document.querySelector(`link[href="${href}"]`);
  if (ada) return ada.sheet ? Promise.resolve() : new Promise((r) => ada.addEventListener("load", r, { once: true }));
  const tautan = el("link", { rel: "stylesheet", href });
  const siap = new Promise((r) => {
    tautan.addEventListener("load", r, { once: true });
    tautan.addEventListener("error", r, { once: true });
  });
  document.head.append(tautan);
  return siap;
}
