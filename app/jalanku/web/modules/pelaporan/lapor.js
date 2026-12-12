// Halaman #/lapor: foto + hasil AI, lokasi (pin), kirim (US-03, US-04, US-09, NFR-SAF-01). Pemilik: M3.
// Kontrak: POST /api/ai/periksa, POST /api/lokasi, POST /api/laporan, POST /api/laporan/{nomor}/dukung.
// Diport dari jalanku-v0 app/jalanku/web/js/views/lapor.js (karya Yosua), disesuaikan: dipecah per langkah,
// tanpa style inline (CSP), kontrak baru, peringatan keselamatan disimpan di perangkat.

import { api } from "/shared/api.js";
import { el, kosongkan } from "/shared/ui.js";
import { labelStatus, muatCss, tombolBanding } from "./bantu.js";
import { langkahFoto } from "./langkah-foto.js";
import { langkahLokasi } from "./langkah-lokasi.js";

const MAKS_KETERANGAN = 280;

function sudahLihatPeringatan(kunci) {
  try {
    return localStorage.getItem(kunci) === "1";
  } catch {
    return false;
  }
}

function catatPeringatan(kunci) {
  try {
    localStorage.setItem(kunci, "1");
  } catch {
    /* penyimpanan diblokir: peringatan tampil lagi lain kali */
  }
}

/** NFR-SAF-01: tampil sebelum laporan pertama di perangkat ini. */
function peringatanKeselamatan(lanjut) {
  return el(
    "section",
    { class: "kartu pl-awas", "aria-labelledby": "pl-aman" },
    el("h2", { id: "pl-aman" }, "Utamakan keselamatan"),
    el("p", {}, "Jangan melapor sambil berkendara. Menepilah di tempat aman sebelum memotret kerusakan jalan."),
    el("p", { class: "redup" }, "Arahkan kamera ke permukaan jalan. Hindari wajah orang atau pelat nomor."),
    el("button", { type: "button", onclick: lanjut }, "Saya mengerti"),
  );
}

/** Perkiraan di layar saja (BR-07); keputusan sebenarnya dibuat server saat laporan dikirim. */
function perkiraanAi(foto) {
  const hasil = foto.map((f) => f.ai?.keputusan);
  if (hasil.includes("terima")) return "AI mendeteksi kerusakan. Laporan kemungkinan langsung terverifikasi.";
  if (hasil.every((k) => k === "tolak")) {
    return "AI menilai jalan di foto masih baik. Laporan kemungkinan ditolak, dan kamu bisa minta peninjauan Admin.";
  }
  return "Laporan akan diperiksa Admin dulu sebelum diteruskan.";
}

function formulir(wadah, ulangi) {
  const mulai = performance.now();
  const keadaan = { foto: [], pin: null, lokasi: null, abaikanDuplikat: false, pinDipastikan: false };
  const selesai = el("section", { hidden: true });

  const bagianFoto = langkahFoto(keadaan.foto, () => tampilkan(lokasi.bagian));
  const lokasi = langkahLokasi(keadaan, {
    kembali: () => tampilkan(bagianFoto),
    lanjut: () => tampilkan(bagianKirim),
    sudahDukung(d) {
      tampilkanSelesai(
        el("h2", { tabindex: "-1" }, d.baru ? "Dukunganmu tercatat" : "Kamu sudah mendukung laporan ini"),
        el("p", {}, `Laporan ${d.nomor} sekarang punya ${d.jumlah_dukungan} dukungan.`),
        el("p", {}, el("a", { href: "#/peta" }, "Lihat peta")),
      );
    },
  });

  const ringkasan = el("div");
  const keterangan = el("textarea", {
    id: "pl-ket",
    rows: "3",
    maxlength: MAKS_KETERANGAN,
    placeholder: "Contoh: lubang di lajur kiri dekat halte",
  });
  const hitung = el("p", { class: "redup", "aria-live": "polite" }, `0/${MAKS_KETERANGAN}`);
  keterangan.addEventListener("input", () => {
    hitung.textContent = `${keterangan.value.length}/${MAKS_KETERANGAN}`;
  });
  const galatKirim = el("p", { class: "galat", role: "alert" });
  const tombolKirim = el("button", { type: "submit" }, "Kirim laporan");
  const bagianKirim = el(
    "form",
    { hidden: true, novalidate: true },
    el("h2", { tabindex: "-1" }, "3 dari 3: Periksa lalu kirim"),
    ringkasan,
    el("label", { for: "pl-ket" }, "Keterangan (opsional)"),
    keterangan,
    hitung,
    galatKirim,
    el(
      "div",
      { class: "pl-aksi" },
      tombolKirim,
      el("button", { type: "button", class: "pl-sekunder", onclick: () => tampilkan(lokasi.bagian) }, "Kembali ke lokasi"),
    ),
  );

  const semua = [bagianFoto, lokasi.bagian, bagianKirim, selesai];

  function tampilkan(bagian) {
    for (const s of semua) s.hidden = s !== bagian;
    if (bagian === lokasi.bagian) lokasi.buka();
    if (bagian === bagianKirim) gambarRingkasan();
    window.scrollTo(0, 0);
    bagian.querySelector("h2")?.focus({ preventScroll: true });
  }

  function tampilkanSelesai(...isi) {
    kosongkan(selesai);
    selesai.append(
      el("div", { class: "kartu" }, isi, el("button", { type: "button", onclick: ulangi }, "Buat laporan lain")),
    );
    tampilkan(selesai);
  }

  function gambarRingkasan() {
    galatKirim.textContent = "";
    kosongkan(ringkasan);
    const l = keadaan.lokasi;
    ringkasan.append(
      el(
        "div",
        { class: "pl-mini" },
        keadaan.foto.map((f, i) => el("img", { class: "pl-foto", src: f.url, alt: `Foto ${i + 1}` })),
      ),
      el(
        "div",
        { class: "kartu" },
        el("p", {}, perkiraanAi(keadaan.foto)),
        el("p", { class: "pl-tebal" }, `Kec. ${l.kecamatan}, ${l.kota}`),
        el("p", { class: "redup" }, `Diteruskan ke ${l.instansi.nama_pendek}`),
      ),
    );
  }

  bagianKirim.addEventListener("submit", async (e) => {
    e.preventDefault();
    galatKirim.textContent = "";
    const isi = new FormData();
    keadaan.foto.forEach((f, i) => isi.append("foto", f.blob, `foto-${i + 1}.jpg`));
    isi.append("lat", keadaan.pin.lat);
    isi.append("lon", keadaan.pin.lon);
    isi.append("sumber_lokasi", keadaan.pin.sumber);
    if (keadaan.pin.akurasi !== null) isi.append("akurasi_gps", keadaan.pin.akurasi);
    isi.append("keterangan", keterangan.value);
    isi.append("abaikan_duplikat", keadaan.abaikanDuplikat ? "true" : "false");
    tombolKirim.disabled = true;
    tombolKirim.textContent = "Mengirim dan memeriksa foto...";
    try {
      const r = await api.post("/api/laporan", isi);
      const detik = Math.round((performance.now() - mulai) / 1000);
      tampilkanSelesai(
        el("h2", { tabindex: "-1" }, "Laporan terkirim"),
        el("p", {}, r.pesan),
        el(
          "dl",
          { class: "pl-rincian" },
          el("dt", {}, "Nomor laporan"),
          el("dd", {}, r.nomor),
          el("dt", {}, "Hasil verifikasi"),
          el("dd", {}, labelStatus(r.status, r.tingkat)),
          el("dt", {}, "Instansi tujuan"),
          el("dd", {}, r.instansi_nama),
        ),
        el("p", {}, el("a", { href: `#/laporan/${encodeURIComponent(r.nomor)}` }, "Lihat status laporan")),
        el("p", {}, el("a", { href: "#/saya" }, "Laporan saya")),
        r.status === "ditolak" ? tombolBanding(r.nomor) : null,
        el("p", { class: "redup" }, `Waktu melapor: ${detik} detik.`),
      );
    } catch (galat) {
      // 409 = ada laporan serupa yang muncul setelah lokasi dicek: kembali ke tawaran dukung.
      if (galat.kode === 409) {
        tampilkan(lokasi.bagian);
        lokasi.periksaUlang();
      } else {
        galatKirim.textContent = galat.message;
      }
    } finally {
      tombolKirim.disabled = false;
      tombolKirim.textContent = "Kirim laporan";
    }
  });

  wadah.append(...semua);
  return () => {
    lokasi.tutup();
    for (const f of keadaan.foto) if (f.url) URL.revokeObjectURL(f.url);
  };
}

export function halamanLapor(wadah, _param, sesi) {
  muatCss();
  const halaman = el("div", { class: "pl" }, el("h1", {}, "Laporkan jalan rusak"));
  wadah.append(halaman);
  const pengguna = sesi?.pengguna;

  if (!pengguna) {
    halaman.append(
      el(
        "section",
        { class: "kartu" },
        el("p", {}, "Masuk dulu untuk melapor, supaya kamu bisa memantau laporanmu. Melihat peta tidak perlu akun."),
        el("p", {}, el("a", { href: "#/masuk" }, "Masuk atau daftar")),
      ),
    );
    return;
  }
  if (!pengguna.terverifikasi) {
    halaman.append(
      el(
        "section",
        { class: "kartu" },
        el("p", {}, `Verifikasi email dulu. Buka tautan yang dikirim ke ${pengguna.email}, lalu kembali ke halaman ini.`),
        el("p", {}, el("a", { href: "#/masuk" }, "Buka halaman akun")),
      ),
    );
    return;
  }

  const isi = el("div");
  halaman.append(isi);
  let bersihkan = null;

  function mulaiFormulir() {
    bersihkan?.();
    kosongkan(isi);
    bersihkan = formulir(isi, mulaiFormulir);
    window.scrollTo(0, 0);
  }

  const kunci = `jalanku:peringatan-keselamatan:${pengguna.id}`;
  if (sudahLihatPeringatan(kunci)) {
    mulaiFormulir();
  } else {
    isi.append(
      peringatanKeselamatan(() => {
        catatPeringatan(kunci);
        mulaiFormulir();
      }),
    );
  }

  // Router tidak punya kait "keluar halaman": lepaskan peta dan URL foto saat pindah halaman atau ganti akun.
  const keluar = () => {
    window.removeEventListener("hashchange", keluar);
    window.removeEventListener("jalanku:akun-berubah", keluar);
    bersihkan?.();
    bersihkan = null;
  };
  window.addEventListener("hashchange", keluar);
  window.addEventListener("jalanku:akun-berubah", keluar);
}
