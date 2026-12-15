// Halaman #/lapor: foto + hasil AI, lokasi (pin), kirim (US-03, US-04, US-09, NFR-SAF-01). Pemilik: M3.
// Kontrak: POST /api/ai/periksa, POST /api/lokasi, POST /api/laporan, POST /api/laporan/{nomor}/dukung.
// Diport dari jalanku-v0 app/jalanku/web/js/views/lapor.js (karya Yosua), disesuaikan: dipecah per langkah,
// tanpa style inline (CSP), kontrak baru, peringatan keselamatan disimpan di perangkat.
// Desain ulang 15 Des 2026: satu hal per halaman (pola GOV.UK) dengan "Langkah N dari 3", bar tab
// disembunyikan selama alur, tombol utama di bawah, ringkasan "Periksa lalu kirim" dengan tautan Ubah,
// dan layar akhir yang dirancang (peak-end): nomor laporan + apa yang terjadi selanjutnya.

import { api } from "/shared/api.js";
import { catatan, el, getar, ikon, keadaanKosong, konfirmasi, kosongkan, lencanaStatus, lencanaTingkat, tandaiSibuk } from "/shared/ui.js";
import { muatCss, tombolBanding } from "./bantu.js";
import { langkahFoto } from "./langkah-foto.js";
import { langkahLokasi } from "./langkah-lokasi.js";

const MAKS_KETERANGAN = 280;
const JUMLAH_LANGKAH = 3;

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
    { class: "kartu lega pl-awas", "aria-labelledby": "pl-aman" },
    el("span", { class: "pl-awas-ikon", "aria-hidden": "true" }, ikon("triangle-alert")),
    el("h2", { id: "pl-aman", tabindex: "-1" }, "Utamakan keselamatan"),
    el("p", {}, "Jangan melapor sambil berkendara. Menepilah di tempat aman sebelum memotret kerusakan jalan."),
    el("p", { class: "redup" }, "Arahkan kamera ke permukaan jalan. Hindari wajah orang dan pelat nomor kendaraan."),
    el("button", { type: "button", class: "utama besar penuh", onclick: lanjut }, "Saya mengerti"),
  );
}

/** Perkiraan di layar saja (BR-07); keputusan sebenarnya dibuat server saat laporan dikirim. */
function perkiraanAi(foto) {
  const hasil = foto.map((f) => f.ai?.keputusan);
  if (hasil.includes("terima")) return "AI mendeteksi kerusakan. Laporan kemungkinan langsung terverifikasi.";
  if (hasil.length && hasil.every((k) => k === "tolak")) {
    return "AI menilai jalan di foto masih baik. Laporan kemungkinan ditolak, dan Anda bisa meminta peninjauan Admin sekali.";
  }
  return "Admin JalanKu akan memeriksa laporan ini dulu sebelum diteruskan.";
}

/** Kepala alur: tombol Batal, "Langkah N dari 3", dan bilah kemajuan tiga ruas (bukan stepper yang bisa diketuk). */
function kepalaAlur(batal) {
  const teks = el("p", { class: "alur-kemajuan-teks" });
  const ruas = Array.from({ length: JUMLAH_LANGKAH }, () => el("span", {}));
  const elemen = el(
    "div",
    { class: "alur-kepala" },
    el("button", { type: "button", class: "tombol-bulat kaca", "aria-label": "Batalkan laporan", onclick: batal }, ikon("x")),
    el("div", { class: "alur-kemajuan" }, teks, el("div", { class: "alur-ruas", "aria-hidden": "true" }, ruas)),
  );
  return {
    elemen,
    atur(n) {
      elemen.hidden = !n;
      teks.textContent = n ? `Langkah ${n} dari ${JUMLAH_LANGKAH}` : "";
      ruas.forEach((r, i) => r.classList.toggle("isi", i < n));
    },
  };
}

/** Layar akhir alur (laporan terkirim / dukungan tercatat). */
function layarSelesai({ judul, pesan, nomor = null, rincian = [], berikutnya = [], tambahan = null, aksi = [] }) {
  return el(
    "div",
    { class: "alur-selesai-isi" },
    el("div", { class: "pl-centang-besar", "aria-hidden": "true" }, ikon("check")),
    el("h2", { tabindex: "-1" }, judul),
    pesan ? el("p", { class: "alur-sub" }, pesan) : null,
    nomor ? el("div", { class: "pl-nomor" }, el("span", { class: "redup" }, "Nomor laporan"), el("strong", { class: "nomor" }, nomor)) : null,
    rincian.length ? el("div", { class: "deret-lencana pl-rincian" }, rincian) : null,
    berikutnya.length
      ? el(
          "section",
          { class: "kartu pl-berikutnya", "aria-labelledby": "pl-judul-berikutnya" },
          el("h3", { id: "pl-judul-berikutnya" }, "Yang terjadi selanjutnya"),
          el("ol", {}, berikutnya.map((b) => el("li", {}, b))),
        )
      : null,
    tambahan,
    el("div", { class: "tumpuk rapat pl-aksi-selesai" }, aksi),
  );
}

function formulir(wadah, ulangi) {
  const mulai = performance.now();
  const keadaan = { foto: [], pin: null, lokasi: null, abaikanDuplikat: false, pinDipastikan: false };
  const selesai = el("section", { class: "alur-selesai", hidden: true });

  async function batal() {
    const adaIsi = keadaan.foto.length || keadaan.pin;
    if (!selesai.hidden || !adaIsi) {
      location.hash = "#/peta";
      return;
    }
    const ya = await konfirmasi({
      judul: "Batalkan laporan?",
      pesan: "Foto dan lokasi yang sudah diisi akan dihapus dari perangkat ini.",
      ya: "Batalkan laporan",
      tidak: "Lanjutkan mengisi",
      bahaya: true,
    });
    if (ya) location.hash = "#/peta";
  }

  const kepala = kepalaAlur(batal);
  const bagianFoto = langkahFoto(keadaan.foto, () => tampilkan(lokasi.bagian));
  const lokasi = langkahLokasi(keadaan, {
    kembali: () => tampilkan(bagianFoto),
    lanjut: () => tampilkan(bagianKirim),
    sudahDukung(d) {
      getar(12);
      tampilkanSelesai(
        layarSelesai({
          judul: d.baru ? "Dukungan tercatat" : "Anda sudah mendukung laporan ini",
          pesan: `Laporan ${d.nomor} sekarang punya ${d.jumlah_dukungan} dukungan. Terima kasih sudah ikut mengawal.`,
          aksi: [
            el("a", { href: `#/laporan/${encodeURIComponent(d.nomor)}`, class: "tombol utama besar penuh" }, "Lihat laporan"),
            el("a", { href: "#/peta", class: "tombol lembut besar penuh" }, "Kembali ke peta"),
          ],
        }),
      );
    },
  });

  const ringkasan = el("div", { class: "tumpuk" });
  const keterangan = el("textarea", {
    id: "pl-ket",
    rows: "3",
    maxlength: MAKS_KETERANGAN,
    placeholder: "Contoh: lubang di lajur kiri dekat halte",
    "aria-describedby": "pl-ket-hitung",
  });
  const hitung = el("p", { class: "bantuan pl-hitung", id: "pl-ket-hitung", "aria-live": "polite" }, `0/${MAKS_KETERANGAN} karakter`);
  keterangan.addEventListener("input", () => {
    hitung.textContent = `${keterangan.value.length}/${MAKS_KETERANGAN} karakter`;
  });
  const galatKirim = el("div", { role: "alert" });
  const tombolKirim = el("button", { type: "submit", class: "utama besar penuh" }, ikon("send"), "Kirim laporan");
  const bagianKirim = el(
    "form",
    { class: "alur-langkah", hidden: true, novalidate: true, "aria-labelledby": "pl-judul-kirim" },
    el("h2", { id: "pl-judul-kirim", tabindex: "-1" }, "Periksa lalu kirim"),
    el("p", { class: "alur-sub" }, "Pastikan foto dan lokasinya sudah benar."),
    ringkasan,
    el(
      "div",
      { class: "isian" },
      el("label", { for: "pl-ket" }, "Keterangan ", el("span", { class: "redup" }, "(opsional)")),
      keterangan,
      hitung,
    ),
    galatKirim,
    el(
      "div",
      { class: "alur-aksi" },
      tombolKirim,
      el("button", { type: "button", class: "polos penuh", onclick: () => tampilkan(lokasi.bagian) }, "Kembali ke lokasi"),
    ),
  );

  const semua = [bagianFoto, lokasi.bagian, bagianKirim, selesai];

  function tampilkan(bagian) {
    for (const s of semua) s.hidden = s !== bagian;
    const posisi = semua.indexOf(bagian);
    kepala.atur(posisi < JUMLAH_LANGKAH ? posisi + 1 : 0);
    if (bagian === lokasi.bagian) lokasi.buka();
    if (bagian === bagianKirim) gambarRingkasan();
    window.scrollTo(0, 0);
    bagian.querySelector("h2")?.focus({ preventScroll: true });
  }

  function tampilkanSelesai(isi) {
    kosongkan(selesai);
    selesai.append(isi);
    tampilkan(selesai);
  }

  function baris(namaIkon, judulBaris, ket, ubah) {
    return el(
      "div",
      { class: "baris" },
      el("span", { class: "petak-ikon" }, ikon(namaIkon)),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judulBaris), ket ? el("span", { class: "baris-ket" }, ket) : null),
      ubah ? el("button", { type: "button", class: "polos kecil", onclick: ubah, "aria-label": `Ubah ${judulBaris.toLowerCase()}` }, "Ubah") : null,
    );
  }

  function gambarRingkasan() {
    kosongkan(galatKirim);
    kosongkan(ringkasan);
    const l = keadaan.lokasi;
    ringkasan.append(
      el(
        "div",
        { class: "grup pl-ringkasan" },
        baris("images", `${keadaan.foto.length} foto`, null, () => tampilkan(bagianFoto)),
        el(
          "div",
          { class: "pl-mini" },
          keadaan.foto.map((f, i) => el("img", { class: "pl-foto-mini", src: f.url, alt: `Foto ${i + 1}` })),
        ),
        baris("map-pin", `Kec. ${l.kecamatan}, ${l.kota}`, `Diteruskan ke ${l.instansi.nama_pendek}`, () => tampilkan(lokasi.bagian)),
        baris("sparkles", "Perkiraan pemeriksaan AI", perkiraanAi(keadaan.foto)),
      ),
    );
  }

  bagianKirim.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (tombolKirim.disabled) return;
    kosongkan(galatKirim);
    const isi = new FormData();
    keadaan.foto.forEach((f, i) => isi.append("foto", f.blob, `foto-${i + 1}.jpg`));
    isi.append("lat", keadaan.pin.lat);
    isi.append("lon", keadaan.pin.lon);
    isi.append("sumber_lokasi", keadaan.pin.sumber);
    if (keadaan.pin.akurasi !== null) isi.append("akurasi_gps", keadaan.pin.akurasi);
    isi.append("keterangan", keterangan.value);
    isi.append("abaikan_duplikat", keadaan.abaikanDuplikat ? "true" : "false");
    const pulihkan = tandaiSibuk(tombolKirim, "Mengirim dan memeriksa foto…");
    try {
      const r = await api.post("/api/laporan", isi);
      const detik = Math.round((performance.now() - mulai) / 1000);
      getar(r.status === "ditolak" ? [20, 60, 20] : 15);
      const menunggu = r.status === "menunggu_verifikasi";
      const ditolak = r.status === "ditolak";
      tampilkanSelesai(
        layarSelesai({
          judul: ditolak ? "Laporan tercatat" : "Laporan terkirim",
          pesan: r.pesan,
          nomor: r.nomor,
          rincian: [lencanaTingkat(r.tingkat), lencanaStatus(r.status)],
          berikutnya: ditolak
            ? []
            : menunggu
              ? [
                  "Admin JalanKu memeriksa foto Anda.",
                  `Setelah terverifikasi, laporan diteruskan ke ${r.instansi_nama}.`,
                  "Anda mendapat kabar setiap kali statusnya berubah.",
                ]
              : [
                  `Laporan sudah diteruskan ke ${r.instansi_nama}.`,
                  "Anda mendapat kabar setiap kali statusnya berubah.",
                  "Saat selesai, foto perbaikan tampil di halaman laporan.",
                ],
          tambahan: ditolak
            ? catatan(
                "peringatan",
                el("p", {}, "Bila menurut Anda jalannya memang rusak, minta Admin meninjau ulang. Banding hanya bisa sekali."),
                tombolBanding(r.nomor),
              )
            : null,
          aksi: [
            el("a", { href: `#/laporan/${encodeURIComponent(r.nomor)}`, class: "tombol utama besar penuh" }, "Lihat status laporan"),
            el("a", { href: "#/saya", class: "tombol lembut besar penuh" }, "Laporan Saya"),
            el("button", { type: "button", class: "polos penuh", onclick: ulangi }, ikon("camera"), "Buat laporan lain"),
            el("p", { class: "redup pl-waktu" }, `Waktu melapor: ${detik} detik.`),
          ],
        }),
      );
    } catch (galat) {
      pulihkan();
      // 409 = ada laporan serupa yang muncul setelah lokasi dicek: kembali ke tawaran dukung.
      if (galat.kode === 409) {
        tampilkan(lokasi.bagian);
        lokasi.periksaUlang();
      } else {
        galatKirim.append(catatan("galat", el("p", {}, `Laporan belum terkirim: ${galat.message}`), el("p", { class: "redup" }, "Isian Anda masih tersimpan. Periksa koneksi, lalu kirim lagi.")));
      }
    }
  });

  wadah.append(kepala.elemen, ...semua);
  kepala.atur(1);
  return () => {
    lokasi.tutup();
    for (const f of keadaan.foto) if (f.url) URL.revokeObjectURL(f.url);
  };
}

export async function halamanLapor(wadah, _param, sesi) {
  await muatCss();
  const halaman = el("div", { class: "pl alur" }, el("h1", { class: "sr-only" }, "Laporkan jalan rusak"));
  wadah.append(halaman);
  const pengguna = sesi?.pengguna;

  if (!pengguna) {
    halaman.append(
      keadaanKosong({
        ikon: "camera",
        judul: "Masuk untuk melapor",
        teks: "Dengan akun, Anda bisa memantau status laporan dan mendapat kabar. Melihat peta tidak perlu akun.",
        aksi: el("div", { class: "tumpuk rapat" }, el("a", { href: "#/masuk", class: "tombol utama besar" }, "Masuk atau daftar"), el("a", { href: "#/peta", class: "tombol polos" }, "Kembali ke peta")),
      }),
    );
    return;
  }
  if (!pengguna.terverifikasi) {
    halaman.append(
      keadaanKosong({
        ikon: "mail",
        judul: "Verifikasi email dulu",
        teks: `Buka tautan yang dikirim ke ${pengguna.email}, lalu kembali ke halaman ini.`,
        aksi: el("a", { href: "#/masuk", class: "tombol utama" }, "Buka halaman akun"),
      }),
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
    isi.querySelector("h2")?.focus({ preventScroll: true });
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
