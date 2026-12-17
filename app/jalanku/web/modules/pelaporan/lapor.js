// Halaman #/lapor: foto + hasil AI, lokasi (pin), kirim (US-03, US-04, US-09, NFR-SAF-01). Pemilik: M3.
// Kontrak: POST /api/ai/periksa, POST /api/lokasi, POST /api/laporan, POST /api/laporan/{nomor}/dukung.
// Diport dari jalanku-v0 app/jalanku/web/js/views/lapor.js (karya Yosua), disesuaikan: dipecah per langkah,
// tanpa style inline (CSP), kontrak baru, peringatan keselamatan disimpan di perangkat.
// Desain ulang 15 Des 2026: satu hal per halaman (pola GOV.UK) dengan "Langkah N dari 3", bar tab
// disembunyikan selama alur, tombol utama di bawah, ringkasan "Periksa lalu kirim" dengan tautan Ubah,
// dan layar akhir yang dirancang (peak-end): nomor laporan + apa yang terjadi selanjutnya.
// Desain v2 "Aspal & Marka" (17 Des 2026): adegan ilustrasi inline (ikut tema), kepala alur polos dengan
// kemajuan tiga ruas, dan layar berhasil memakai pelacak tahap alih-alih paragraf.
// Replikasi JakLapor (CR #120 R2–R6): Foto → Lokasi → Detail → Tinjau. Kategori JakLapor selalu "Jalan"
// di JalanKu, jadi tidak perlu langkah sendiri; tampil di Tinjau. Tinjau memuat jenis laporan Publik/Privat
// dan pernyataan wajib; Kirim terkunci sampai pernyataan dicentang.

import { api } from "/shared/api.js";
import { ilustrasi } from "/shared/ilustrasi.js";
import { catatan, el, getar, ikon, keadaanKosong, konfirmasi, kosongkan, pelacakStatus, tandaiSibuk } from "/shared/ui.js";
import { muatCss, tombolBanding } from "./bantu.js";
import { langkahDetail } from "./langkah-detail.js";
import { langkahFoto } from "./langkah-foto.js";
import { langkahLokasi } from "./langkah-lokasi.js";

const JUMLAH_LANGKAH = 4;
const PERNYATAAN = "Laporan yang saya buat benar dan dapat dipertanggungjawabkan.";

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
    { class: "pl-awas", "aria-labelledby": "pl-aman" },
    el("div", { class: "pl-adegan" }, ilustrasi("adegan-aman")),
    el("h2", { id: "pl-aman", tabindex: "-1" }, "Utamakan keselamatan"),
    el("p", {}, "Menepi dulu. Jangan memotret sambil berkendara."),
    el("button", { type: "button", class: "utama besar penuh", onclick: lanjut }, "Saya mengerti"),
  );
}

/** Perkiraan di layar saja (BR-07); keputusan sebenarnya dibuat server saat laporan dikirim. */
function perkiraanAi(foto) {
  const hasil = foto.map((f) => f.ai?.keputusan);
  if (hasil.includes("terima")) return "Kemungkinan langsung terverifikasi";
  if (hasil.length && hasil.every((k) => k === "tolak")) {
    return "Kemungkinan ditolak AI, bisa ditinjau Admin";
  }
  return "Diperiksa Admin dulu";
}

/** Kepala alur: tombol Batal, "Langkah N dari 4", dan bilah kemajuan per langkah (bukan stepper yang bisa diketuk). */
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
function layarSelesai({ judul, pesan, nomor = null, rincian = [], tambahan = null, aksi = [] }) {
  return el(
    "div",
    { class: "alur-selesai-isi" },
    el("div", { class: "pl-adegan pl-rayakan" }, ilustrasi("adegan-sukses")),
    el("h2", { tabindex: "-1" }, judul),
    pesan ? el("p", { class: "alur-sub" }, pesan) : null,
    nomor ? el("div", { class: "pl-nomor" }, el("span", { class: "redup" }, "Nomor laporan"), el("strong", { class: "nomor" }, nomor)) : null,
    rincian.length ? el("div", { class: "kartu pl-rincian" }, rincian) : null,
    tambahan,
    el("div", { class: "tumpuk rapat pl-aksi-selesai" }, aksi),
  );
}

function formulir(wadah, ulangi) {
  const keadaan = {
    foto: [],
    pin: null,
    lokasi: null,
    abaikanDuplikat: false,
    pinDipastikan: false,
    modeLokasi: null,
    detailAlamat: "",
    deskripsi: "",
    visibilitas: "publik",
  };
  const selesai = el("section", { class: "alur-selesai", hidden: true });

  async function batal() {
    const adaIsi = keadaan.foto.length || keadaan.pin || keadaan.deskripsi.trim();
    if (!selesai.hidden || !adaIsi) {
      location.hash = "#/beranda";
      return;
    }
    const ya = await konfirmasi({
      judul: "Batalkan laporan?",
      pesan: "Foto, lokasi, dan deskripsi yang sudah diisi akan dihapus dari perangkat ini.",
      ya: "Batalkan laporan",
      tidak: "Lanjutkan mengisi",
      bahaya: true,
    });
    if (ya) location.hash = "#/beranda";
  }

  const kepala = kepalaAlur(batal);
  const bagianFoto = langkahFoto(keadaan.foto, () => tampilkan(lokasi.bagian));
  const lokasi = langkahLokasi(keadaan, {
    kembali: () => tampilkan(bagianFoto),
    lanjut: () => tampilkan(detail.bagian),
    sudahDukung(d) {
      getar(12);
      tampilkanSelesai(
        layarSelesai({
          judul: d.baru ? "Dukungan tercatat" : "Anda sudah mendukung laporan ini",
          pesan: `${d.nomor} kini punya ${d.jumlah_dukungan} dukungan. Terima kasih sudah ikut mengawal.`,
          aksi: [
            el("a", { href: `#/laporan/${encodeURIComponent(d.nomor)}`, class: "tombol utama besar penuh" }, "Lihat laporan"),
            el("a", { href: "#/beranda", class: "tombol polos penuh" }, "Ke Beranda"),
          ],
        }),
      );
    },
  });

  const detail = langkahDetail(keadaan, {
    kembali: () => tampilkan(lokasi.bagian),
    lanjut: () => tampilkan(bagianKirim),
  });

  const ringkasan = el("div", { class: "tumpuk" });

  // Jenis laporan (JakLapor: Privat/Rahasia | Publik). Bawaan Publik (keputusan user, CR #120 R5).
  function pilihanJenis(nilai, namaIkon, judulPilihan, ket) {
    const radio = el("input", { type: "radio", name: "pl-jenis", value: nilai, checked: keadaan.visibilitas === nilai });
    radio.addEventListener("change", () => (keadaan.visibilitas = nilai));
    return el(
      "label",
      { class: "pl-jenis-pilihan" },
      radio,
      el("span", { class: "petak-ikon" }, ikon(namaIkon)),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judulPilihan), el("span", { class: "baris-ket" }, ket)),
    );
  }
  const jenis = el(
    "fieldset",
    { class: "pl-jenis" },
    el("legend", {}, "Jenis laporan"),
    pilihanJenis("publik", "users", "Publik", "Tampil di peta dan bisa didukung warga lain."),
    pilihanJenis("privat", "lock", "Privat", "Hanya Anda, Admin, dan petugas Sudin yang bisa melihat."),
  );

  const centangPernyataan = el("input", { id: "pl-pernyataan", type: "checkbox" });
  const alasanKirim = el("p", { class: "redup pl-alasan", id: "pl-alasan-kirim", "aria-live": "polite" });
  const galatKirim = el("div", { role: "alert" });
  const tombolKirim = el("button", { type: "submit", class: "utama besar penuh", "aria-describedby": "pl-alasan-kirim" }, ikon("send"), "Kirim laporan");
  function perbaruiKirim() {
    const belum = !centangPernyataan.checked;
    tombolKirim.setAttribute("aria-disabled", String(belum));
    alasanKirim.textContent = belum ? "Centang pernyataan untuk mengirim." : "";
  }
  centangPernyataan.addEventListener("change", perbaruiKirim);

  const bagianKirim = el(
    "form",
    { class: "alur-langkah", hidden: true, novalidate: true, "aria-labelledby": "pl-judul-kirim" },
    el("h2", { id: "pl-judul-kirim", tabindex: "-1" }, "Tinjau laporan"),
    ringkasan,
    jenis,
    el(
      "div",
      { class: "kartu pl-pernyataan" },
      el("p", { class: "pl-pernyataan-judul" }, "Pernyataan"),
      el("label", { class: "centang", for: "pl-pernyataan" }, centangPernyataan, PERNYATAAN),
    ),
    galatKirim,
    el(
      "div",
      { class: "alur-aksi" },
      alasanKirim,
      tombolKirim,
      el("button", { type: "button", class: "polos penuh", onclick: () => tampilkan(detail.bagian) }, "Kembali ke deskripsi"),
    ),
  );
  perbaruiKirim();

  const semua = [bagianFoto, lokasi.bagian, detail.bagian, bagianKirim, selesai];

  function tampilkan(bagian) {
    for (const s of semua) s.hidden = s !== bagian;
    const posisi = semua.indexOf(bagian);
    kepala.atur(posisi < JUMLAH_LANGKAH ? posisi + 1 : 0);
    if (bagian === lokasi.bagian) lokasi.buka();
    if (bagian === detail.bagian) detail.buka();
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
    const wilayah = `Kec. ${l.kecamatan}, ${l.kota}`;
    const patokan = keadaan.detailAlamat.trim();
    const deskripsi = keadaan.deskripsi.trim();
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
        baris(
          "map-pin",
          l.alamat || wilayah,
          [l.alamat ? wilayah : null, patokan ? `Patokan: ${patokan}` : null, `Diteruskan ke ${l.instansi.nama_pendek}`].filter(Boolean).join(" · "),
          () => tampilkan(lokasi.bagian),
        ),
        baris("file-text", "Deskripsi", deskripsi.length > 140 ? `${deskripsi.slice(0, 140)}…` : deskripsi, () => tampilkan(detail.bagian)),
        baris("triangle-alert", "Kategori", "Jalan rusak"),
        baris("sparkles", perkiraanAi(keadaan.foto)),
      ),
    );
  }

  bagianKirim.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (tombolKirim.disabled) return;
    if (!centangPernyataan.checked) {
      alasanKirim.classList.add("tegas");
      setTimeout(() => alasanKirim.classList.remove("tegas"), 600);
      centangPernyataan.focus();
      return;
    }
    kosongkan(galatKirim);
    const isi = new FormData();
    keadaan.foto.forEach((f, i) => isi.append("foto", f.blob, `foto-${i + 1}.jpg`));
    isi.append("lat", keadaan.pin.lat);
    isi.append("lon", keadaan.pin.lon);
    isi.append("sumber_lokasi", keadaan.pin.sumber);
    if (keadaan.pin.akurasi !== null) isi.append("akurasi_gps", keadaan.pin.akurasi);
    isi.append("keterangan", keadaan.deskripsi.trim());
    isi.append("detail_alamat", keadaan.detailAlamat.trim());
    isi.append("visibilitas", keadaan.visibilitas);
    isi.append("pernyataan", "true");
    isi.append("abaikan_duplikat", keadaan.abaikanDuplikat ? "true" : "false");
    const pulihkan = tandaiSibuk(tombolKirim, "Mengirim dan memeriksa foto…");
    try {
      const r = await api.post("/api/laporan", isi);
      getar(r.status === "ditolak" ? [20, 60, 20] : 15);
      const ditolak = r.status === "ditolak";
      tampilkanSelesai(
        layarSelesai({
          judul: ditolak ? "Laporan tercatat" : "Laporan terkirim",
          pesan: r.pesan,
          nomor: r.nomor,
          rincian: [pelacakStatus(r.status)].filter(Boolean),
          tambahan: ditolak
            ? catatan(
                "peringatan",
                el("p", {}, "Jalannya memang rusak? Minta Admin meninjau, sekali per laporan."),
                tombolBanding(r.nomor),
              )
            : null,
          aksi: [
            el("a", { href: `#/laporan/${encodeURIComponent(r.nomor)}`, class: "tombol utama besar penuh" }, "Lihat status laporan"),
            el("button", { type: "button", class: "polos penuh", onclick: ulangi }, ikon("camera"), "Buat laporan lain"),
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
        teks: "Supaya status laporan bisa Anda pantau.",
        ilustrasi: "menu-lapor",
        aksi: el("a", { href: "#/masuk", class: "tombol utama besar" }, "Masuk atau daftar"),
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
      el(
        "div",
        { class: "alur-kepala" },
        el("a", { href: "#/beranda", class: "tombol-bulat kaca", "aria-label": "Tutup" }, ikon("x")),
        el("p", { class: "alur-kemajuan-teks alur-judul" }, "Sebelum melapor"),
      ),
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
