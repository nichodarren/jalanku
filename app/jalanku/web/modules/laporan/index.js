// Frontend modul laporan: halaman detail #/laporan/:nomor (US-17). Pemilik: M1.
// Kontrak data: GET /api/laporan/{nomor} (DetailLaporanKeluaran) + GET /api/instansi (nama & kanal resmi).
// Diport dari jalanku-v0 app/jalanku/web/js/views/laporan.js (karya Yosua), bagian tampilan publik saja:
// panel Admin ada di modul moderasi (M5) dan panel Petugas di modul penanganan (M6).
// Jalur rute dipakai modul lain sebagai tautan: jangan diubah.
// Urutan isi mengikuti "jurang evaluasi" (Norman): status + siapa yang bertindak berikutnya lebih dulu,
// lalu bukti foto, lokasi, instansi, dan riwayat status yang bisa diperiksa.
// Desain v2 "Aspal & Marka" (17 Des 2026): pelacak tahap menggantikan paragraf status, angka ringkas dalam satu
// strip tiga kolom, dan penjelasan (dukungan, riwayat terverifikasi) hanya muncul lewat tombol (i).
// Replikasi JakLapor (CR #120 R10–R11): riwayat terbaru di atas (3 entri + Lihat semua), nama instansi per entri,
// "Komentar petugas", foto tindak lanjut di entrinya, salin nomor, Simpan, serta penilaian pelapor dan
// "Belum beres" setelah Selesai.

import { api } from "/shared/api.js";
import { AWALAN_ESTIMASI, LABEL_PELAKU, LABEL_STATUS, LABEL_TINGKAT, TAMPILAN_STATUS } from "/shared/konstanta.js";
import { buatPeta, penandaTitik } from "/shared/peta-dasar.js";
import {
  angka,
  bukaLembar,
  catatan,
  el,
  formatTanggal,
  formatWaktu,
  getar,
  ikon,
  keadaanKosong,
  keTanggal,
  kosongkan,
  lencanaPrivat,
  lencanaSimulasi,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  pelacakStatus,
  tandaiSibuk,
  teksLokasi,
  tombolInfo,
  tungguDengan,
  umumkan,
} from "/shared/ui.js";

const CSS_MODUL = "/modules/laporan/laporan.css";
const POLA_NOMOR = /\bJK-\d{5}\b/g;
const ZONA = "Asia/Jakarta";
const FMT_HARI = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: ZONA });
const FMT_TAHUN = new Intl.DateTimeFormat("id-ID", { year: "numeric", timeZone: ZONA });
// Pemeriksa singkat untuk strip angka; nama lengkapnya (LABEL_PELAKU) dipakai di riwayat status.
const PEMERIKSA_SINGKAT = { ai: "AI", admin: "Admin" };
// Laporan yang bisa didukung dari halaman ini (publik & aktif, BR-02/BR-06).
const BISA_DIDUKUNG = new Set(["belum_dikerjakan", "sedang_dikerjakan", "tindak_lanjut"]);
const RIWAYAT_RINGKAS = 3;
const MIN_ALASAN = 5;
const MAKS_KOMENTAR = 500;

/** Teks biasa, tetapi nomor laporan (mis. "Digabung ke JK-00012") menjadi tautan. Tanpa HTML mentah. */
function teksBertaut(teks) {
  const hasil = [];
  let akhir = 0;
  for (const m of teks.matchAll(POLA_NOMOR)) {
    hasil.push(teks.slice(akhir, m.index), el("a", { href: `#/laporan/${m[0]}` }, m[0]));
    akhir = m.index + m[0].length;
  }
  hasil.push(teks.slice(akhir));
  return hasil;
}

function judul(d) {
  if (d.status === "selesai") return "Jalan sudah diperbaiki";
  if (d.tingkat) return `Jalan ${(LABEL_TINGKAT[d.tingkat] || d.tingkat).toLowerCase()}`;
  return "Laporan jalan";
}

/**
 * Tahap laporan sebagai pelacak (Dikirim → Selesai), menggantikan paragraf status. Laporan ditolak berhenti di
 * tahap Diperiksa dan menampilkan alasannya; laporan digabung (tanpa pelacak) memakai satu catatan bertaut.
 */
function bagianStatus(d) {
  const terakhir = d.timeline.at(-1);
  const pelacak = pelacakStatus(d.status);
  if (!pelacak) {
    if (d.status !== "digabung") return null;
    // Dukungan dan kabar berlanjut di laporan induk: beri satu jalan ke sana.
    const induk = terakhir?.catatan?.match(POLA_NOMOR)?.[0];
    return catatan(
      "netral",
      el("p", {}, "Kerusakan yang sama sudah dilaporkan. Kabarnya berlanjut di laporan itu."),
      induk
        ? el("a", { href: `#/laporan/${induk}`, class: "tombol lembut kecil" }, `Buka ${induk}`, ikon("chevron-right"))
        : terakhir?.catatan
          ? el("p", {}, teksBertaut(terakhir.catatan))
          : null,
    );
  }
  return el(
    "div",
    { class: "kartu detail-status" },
    pelacak,
    d.status === "ditolak" && terakhir?.catatan
      ? el("p", { class: "detail-alasan" }, el("span", { class: "tebal" }, "Alasan: "), teksBertaut(terakhir.catatan))
      : null,
  );
}

function lihatFoto(foto, i, semua, judulSet) {
  const gambar = el("img", { class: "foto-penuh", src: foto.url, alt: `${judulSet} ${i + 1} dari ${semua.length}` });
  bukaLembar({ judul: `${judulSet} ${i + 1} dari ${semua.length}`, isi: [gambar] });
}

function galeri(foto, judulSet) {
  const penghitung = el("span", { class: "galeri-hitung", "aria-hidden": "true" }, `1/${foto.length}`);
  const jalur = el(
    "div",
    { class: "galeri", tabindex: foto.length > 1 ? "0" : null, "aria-label": foto.length > 1 ? `${judulSet}, geser untuk foto lain` : null },
    foto.map((f, i) =>
      el(
        "button",
        { type: "button", class: "galeri-item", "aria-label": `Perbesar ${judulSet.toLowerCase()} ${i + 1} dari ${foto.length}`, onclick: () => lihatFoto(f, i, foto, judulSet) },
        el("img", { src: f.url, alt: "", loading: i ? "lazy" : "eager", decoding: "async" }),
      ),
    ),
  );
  if (foto.length > 1) {
    jalur.addEventListener(
      "scroll",
      () => {
        const ke = Math.round(jalur.scrollLeft / Math.max(1, jalur.clientWidth)) + 1;
        penghitung.textContent = `${Math.min(ke, foto.length)}/${foto.length}`;
      },
      { passive: true },
    );
  }
  return el("div", { class: "galeri-bingkai" }, jalur, foto.length > 1 ? penghitung : null);
}

/** Foto bukti; bila selesai, segmen Sebelum | Sesudah supaya warga bisa membandingkan hasil perbaikan. */
function bagianFoto(d) {
  const sebelum = d.foto.filter((f) => f.jenis === "bukti");
  const sesudah = d.foto.filter((f) => f.jenis === "sesudah");
  if (!sebelum.length && !sesudah.length) return null;
  if (!sesudah.length) return el("div", { class: "detail-foto" }, galeri(sebelum, "Foto jalan"));
  const wadah = el("div", { class: "foto-banding" });
  const tampil = (set) => {
    wadah.replaceChildren(set === "sesudah" ? galeri(sesudah, "Foto setelah perbaikan") : galeri(sebelum, "Foto sebelum perbaikan"));
    for (const t of pilihan.querySelectorAll("button")) t.setAttribute("aria-pressed", String(t.dataset.set === set));
  };
  const pilihan = el(
    "div",
    { class: "segmen", role: "group", "aria-label": "Pilih foto" },
    el("button", { type: "button", "data-set": "sebelum", onclick: () => tampil("sebelum") }, "Sebelum"),
    el("button", { type: "button", "data-set": "sesudah", onclick: () => tampil("sesudah") }, "Sesudah"),
  );
  tampil("sesudah");
  return el("div", { class: "detail-foto tumpuk rapat" }, pilihan, wadah);
}

/**
 * US-10 / FR-PEL-06 "saya juga mengalami": dukung langsung dari halaman detail, lewat
 * POST /api/laporan/{nomor}/dukung (modul pelaporan). Hanya untuk warga (bukan Admin/petugas) dan laporan
 * aktif. Satu dukungan per akun per laporan; laporan sendiri ditolak server dengan pesan yang ditampilkan.
 */
function bagianDukung(d, sesi, teksJumlah, milikSaya) {
  if (!BISA_DIDUKUNG.has(d.status) || milikSaya) return null;
  const pengguna = sesi?.pengguna;
  if (pengguna && pengguna.peran !== "pelapor") return null;
  // Penjelasan dibacakan bersama tombol (aria-describedby), tampil bagi mata hanya lewat tombol (i).
  const ket = el("p", { class: "sr-only", id: "ket-dukung" }, "Makin banyak dukungan, makin tinggi prioritasnya.");
  const info = tombolInfo({
    judul: "Dukungan",
    isi: [
      el("p", {}, "Makin banyak warga mendukung, makin tinggi prioritas perbaikannya."),
      el("p", {}, "Satu akun, satu dukungan untuk tiap laporan."),
    ],
  });
  if (!pengguna) {
    return el(
      "div",
      { class: "detail-dukung" },
      el("div", { class: "detail-dukung-baris" }, el("a", { href: "#/masuk", class: "tombol lembut penuh" }, ikon("hand-heart"), "Masuk untuk mendukung"), info),
    );
  }
  if (!pengguna.terverifikasi) {
    return el(
      "div",
      { class: "detail-dukung" },
      catatan("info", el("p", {}, "Verifikasi email Anda dulu untuk mendukung laporan."), el("a", { href: "#/masuk" }, "Buka Akun")),
    );
  }
  const pesan = el("div", { role: "alert" });
  const tombol = el("button", { type: "button", class: "utama penuh", "aria-describedby": "ket-dukung" }, ikon("hand-heart"), "Dukung laporan ini");
  tombol.addEventListener("click", async () => {
    kosongkan(pesan);
    const pulihkan = tandaiSibuk(tombol, "Mengirim…");
    try {
      const hasil = await api.post(`/api/laporan/${encodeURIComponent(d.nomor)}/dukung`);
      teksJumlah.textContent = angka(hasil.jumlah_dukungan);
      const teks = hasil.baru ? "Dukungan Anda tercatat. Terima kasih." : "Anda sudah mendukung laporan ini.";
      tombol.replaceWith(el("p", { class: "dukung-tercatat" }, ikon("circle-check"), teks));
      info.remove();
      umumkan(teks);
      getar(12);
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
  return el("div", { class: "detail-dukung" }, el("div", { class: "detail-dukung-baris" }, tombol, info), ket, pesan);
}

/** Laporan milik pengguna yang sedang masuk? Supaya tidak ditawari mendukung laporannya sendiri. */
async function milikSendiri(nomor, sesi) {
  if (sesi?.pengguna?.peran !== "pelapor") return false;
  try {
    return (await api.get("/api/saya/laporan")).some((l) => l.nomor === nomor);
  } catch {
    return false; // pelengkap saja: server tetap menolak dukungan untuk laporan sendiri
  }
}

/** Strip angka ala App Store: label kecil, nilai besar, keterangan; satu baris tiga kolom. */
function stripFakta(d, teksJumlah) {
  const dibuat = keTanggal(d.dibuat_pada);
  const kolom = (label, nilai, sub) => el("div", {}, el("dt", {}, label), el("dd", {}, nilai, " ", el("span", {}, sub)));
  return el(
    "dl",
    { class: "kartu detail-fakta" },
    kolom("Dukungan", teksJumlah, "warga"),
    kolom("Dilaporkan", dibuat ? FMT_HARI.format(dibuat) : "-", dibuat ? FMT_TAHUN.format(dibuat) : ""),
    d.diperiksa_oleh ? kolom("Diperiksa", PEMERIKSA_SINGKAT[d.diperiksa_oleh] || LABEL_PELAKU[d.diperiksa_oleh] || d.diperiksa_oleh, "JalanKu") : null,
  );
}

function tombolSalin(nomor) {
  const tombol = el("button", { type: "button", class: "tombol-bulat lembut kecil", "aria-label": `Salin nomor ${nomor}`, title: "Salin nomor" }, ikon("copy"));
  tombol.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(nomor);
      umumkan("Nomor laporan disalin");
    } catch {
      umumkan("Nomor belum bisa disalin di peramban ini", { nada: "galat" });
    }
  });
  return tombol;
}

/** Simpan (JakLapor "Simpan"; daftar di Aktivitas → Ditandai). Hanya untuk pengguna yang masuk. */
function tombolSimpan(nomor, sesi, ditandai) {
  if (!sesi?.pengguna) return null;
  const teks = el("span", {}, ditandai ? "Disimpan" : "Simpan");
  const tombol = el("button", { type: "button", class: "lembut kecil", "aria-pressed": String(ditandai) }, ikon("bookmark"), teks);
  tombol.addEventListener("click", async () => {
    const simpan = tombol.getAttribute("aria-pressed") !== "true";
    tombol.disabled = true;
    try {
      const url = `/api/laporan/${encodeURIComponent(nomor)}/tanda`;
      await (simpan ? api.put(url) : api.hapus(url));
      tombol.setAttribute("aria-pressed", String(simpan));
      teks.textContent = simpan ? "Disimpan" : "Simpan";
      umumkan(simpan ? "Disimpan ke Aktivitas" : "Dihapus dari simpanan");
    } catch (galat) {
      umumkan(galat.message, { nada: "galat" });
    } finally {
      tombol.disabled = false;
    }
  });
  return tombol;
}

function kepala(d, sesi, milikSaya, ditandai) {
  const teksJumlah = el("strong", {}, angka(d.jumlah_dukungan));
  const status = bagianStatus(d);
  return el(
    "header",
    { class: "detail-kepala" },
    el("div", { class: "detail-nomor-baris" }, el("p", { class: "detail-nomor nomor" }, d.nomor), tombolSalin(d.nomor), tombolSimpan(d.nomor, sesi, ditandai)),
    el("h1", {}, judul(d)),
    // CR #120 R3: alamat jalan (Nominatim/OSM) bila ada, lalu patokan dari pelapor.
    el("p", { class: "detail-lokasi" }, ikon("map-pin", { kelas: "kecil" }), d.alamat || teksLokasi(d) || "Lokasi tidak diketahui"),
    d.detail_alamat ? el("p", { class: "detail-patokan" }, `Patokan: ${d.detail_alamat}`) : null,
    el(
      "div",
      { class: "deret-lencana" },
      d.status !== "selesai" ? lencanaTingkat(d.tingkat) : null,
      status?.classList.contains("detail-status") ? null : lencanaStatus(d.status),
      d.simulasi ? lencanaSimulasi() : null,
      d.visibilitas === "privat" ? lencanaPrivat() : null,
    ),
    status,
    stripFakta(d, teksJumlah),
    bagianDukung(d, sesi, teksJumlah, milikSaya),
  );
}

function bagianKeterangan(d) {
  if (!d.keterangan) return null;
  return el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-keterangan" },
    el("h2", { class: "judul-bagian", id: "judul-keterangan" }, "Keterangan pelapor"),
    el("blockquote", { class: "kartu detail-kutipan" }, el("p", {}, d.keterangan)),
  );
}

function bagianLokasi(d, instansi) {
  const peta = el("div", { class: "peta detail-peta", role: "group", "aria-label": `Lokasi laporan ${d.nomor} di peta` });
  const tujuan = `https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lon}`;
  const bagian = el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-lokasi" },
    el("h2", { class: "judul-bagian", id: "judul-lokasi" }, "Lokasi & instansi"),
    el(
      "div",
      { class: "grup" },
      peta,
      el(
        "ul",
        { class: "grup-dalam" },
        el(
          "li",
          {},
          el(
            "a",
            { class: "baris", href: tujuan, target: "_blank", rel: "noopener noreferrer" },
            el("span", { class: "petak-ikon" }, ikon("navigation")),
            el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Petunjuk arah")),
            ikon("arrow-up-right", { kelas: "chevron" }),
          ),
        ),
        el(
          "li",
          {},
          el(
            "div",
            { class: "baris" },
            el("span", { class: "petak-ikon" }, ikon("building-2")),
            el(
              "span",
              { class: "baris-isi" },
              el("span", { class: "baris-ket" }, "Ditangani oleh"),
              el("span", { class: "baris-judul" }, instansi ? instansi.nama : d.instansi_id),
            ),
          ),
        ),
        instansi
          ? el(
              "li",
              {},
              el(
                "a",
                { class: "baris", href: instansi.kanal_url, target: "_blank", rel: "noopener noreferrer" },
                el("span", { class: "petak-ikon" }, ikon("landmark")),
                el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, instansi.kanal_nama), el("span", { class: "baris-ket" }, "Kanal resmi instansi")),
                ikon("arrow-up-right", { kelas: "chevron" }),
              ),
            )
          : null,
      ),
    ),
  );
  return { bagian, peta };
}

/** US-32: lencana keutuhan riwayat (rantai hash), dijelaskan apa adanya. Disembunyikan bila jejak tidak tersedia. */
async function isiLencanaJejak(wadah, nomor) {
  let jejak;
  try {
    jejak = await api.get(`/api/laporan/${encodeURIComponent(nomor)}/jejak`);
  } catch {
    return; // mis. 501 sebelum US-32 aktif: tidak menampilkan apa pun
  }
  wadah.append(
    jejak.utuh
      ? el(
          "div",
          { class: "detail-jejak utuh" },
          ikon("shield-check"),
          el("p", { class: "tebal" }, "Riwayat terverifikasi"),
          tombolInfo({
            judul: "Riwayat terverifikasi",
            isi: [
              el("p", {}, "Setiap perubahan status dicatat dengan sidik digital yang saling berantai."),
              el("p", {}, "Bila satu catatan diubah tanpa lewat aplikasi, rantainya putus dan tanda ini berganti menjadi peringatan."),
            ],
          }),
        )
      : el(
          "div",
          { class: "detail-jejak", role: "status" },
          ikon("shield-alert"),
          el("div", {}, el("p", { class: "tebal" }, "Riwayat ini tidak bisa dibuktikan utuh"), el("p", { class: "redup" }, "Hubungi Admin JalanKu.")),
        ),
  );
}

/**
 * US-24 (FR-STAT-02, metrik hipotesis A3): catat bahwa halaman status dibuka. Anonim: kiriman hanya
 * jenis + nomor; server (modul statistik) sendiri yang tahu dari sesi apakah pembukanya pelapor laporan
 * ini, tanpa menyimpan identitas. Galat apa pun, termasuk 501 selama endpoint masih stub, ditelan.
 */
function catatBukaStatus(nomor) {
  api.post("/api/statistik/kejadian", { jenis: "buka_status", nomor }).catch(() => {});
}

/** Riwayat status yang sudah terjadi: kapan dan oleh siapa. Tahap yang akan datang sudah tampil di pelacak. */
function pelakuEntri(t, instansi) {
  const nama = LABEL_PELAKU[t.pelaku] || t.pelaku;
  return t.pelaku === "petugas" && instansi ? `${nama} ${instansi.nama_pendek}` : nama;
}

function entriRiwayat(t, d, instansi, terbaru) {
  // CR #120 (JakLapor: Estimasi): entri tanggal target petugas, status tidak berubah.
  if (t.dari_status === t.ke_status && t.catatan?.startsWith(AWALAN_ESTIMASI)) {
    const [tanggal, ...sisa] = t.catatan.slice(AWALAN_ESTIMASI.length).split(". ");
    return el(
      "li",
      { class: `status-estimasi${terbaru ? " kini" : ""}`, "data-nada": "dikerjakan" },
      el("span", { class: "lini-titik", "aria-hidden": "true" }, ikon("calendar")),
      el(
        "div",
        { class: "lini-isi" },
        el("span", { class: "detail-langkah" }, `Estimasi selesai ${formatTanggal(tanggal)}`),
        el("span", { class: "redup" }, `${formatWaktu(t.waktu)} · ${pelakuEntri(t, instansi)}`),
        sisa.length ? el("span", { class: "lini-label" }, "Komentar petugas") : null,
        sisa.length ? el("span", { class: "lini-catatan" }, sisa.join(". ")) : null,
      ),
    );
  }
  const tampilan = TAMPILAN_STATUS[t.ke_status] || { nada: "netral", ikon: "info" };
  const komentarPetugas = t.pelaku === "petugas" && t.catatan;
  // Foto tindak lanjut tampil di entrinya (JakLapor: bukti di entri Tindak Lanjut).
  const fotoTl =
    t.ke_status === "tindak_lanjut" ? (d.foto || []).filter((f) => f.jenis === "sesudah").map((f) => el("img", { class: "lini-foto", src: f.url, alt: "Foto tindak lanjut", loading: "lazy" })) : [];
  return el(
    "li",
    { class: `status-${t.ke_status}${terbaru ? " kini" : ""}`, "data-nada": tampilan.nada },
    el("span", { class: "lini-titik", "aria-hidden": "true" }, ikon(tampilan.ikon)),
    el(
      "div",
      { class: "lini-isi" },
      el("span", { class: "detail-langkah" }, LABEL_STATUS[t.ke_status] || t.ke_status),
      el("span", { class: "redup" }, `${formatWaktu(t.waktu)} · ${pelakuEntri(t, instansi)}`),
      komentarPetugas ? el("span", { class: "lini-label" }, "Komentar petugas") : null,
      t.catatan ? el("span", { class: "lini-catatan" }, teksBertaut(t.catatan)) : null,
      fotoTl.length ? el("span", { class: "lini-foto-deret" }, fotoTl) : null,
    ),
  );
}

function bagianTimeline(d, jejak, instansi) {
  // Terbaru di atas seperti JakLapor; 3 entri dulu, sisanya lewat "Lihat semua".
  const urut = [...d.timeline].reverse();
  const daftar = el("ol", { class: "detail-timeline", "aria-label": "Riwayat status, terbaru di atas" });
  function gambar(semua) {
    kosongkan(daftar);
    const tampil = semua ? urut : urut.slice(0, RIWAYAT_RINGKAS);
    daftar.append(...tampil.map((t, i) => entriRiwayat(t, d, instansi, i === 0)));
  }
  gambar(false);
  let tombol = null;
  if (urut.length > RIWAYAT_RINGKAS) {
    tombol = el("button", { type: "button", class: "polos penuh", "aria-expanded": "false" }, `Lihat semua riwayat (${urut.length})`);
    tombol.addEventListener("click", () => {
      const buka = tombol.getAttribute("aria-expanded") !== "true";
      tombol.setAttribute("aria-expanded", String(buka));
      tombol.textContent = buka ? "Tampilkan lebih sedikit" : `Lihat semua riwayat (${urut.length})`;
      gambar(buka);
    });
  }
  return el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-riwayat" },
    el("h2", { class: "judul-bagian", id: "judul-riwayat" }, "Riwayat status"),
    el("div", { class: "kartu" }, jejak, daftar, tombol),
  );
}

// --- Penilaian pelapor & "Belum beres" (CR #120 R11) ---------------------------------------------

function bintangStatis(n) {
  return el(
    "span",
    { class: "bintang-statis", role: "img", "aria-label": `${n} dari 5 bintang` },
    [1, 2, 3, 4, 5].map((i) => el("span", { class: i <= n ? "isi" : "" }, ikon("star"))),
  );
}

function bagianPenilaian(d, milikSaya) {
  if (d.penilaian) {
    return el(
      "section",
      { class: "bagian", "aria-labelledby": "judul-penilaian" },
      el("h2", { class: "judul-bagian", id: "judul-penilaian" }, "Penilaian pelapor"),
      el(
        "div",
        { class: "kartu penilaian-hasil" },
        bintangStatis(d.penilaian.bintang),
        d.penilaian.komentar ? el("p", {}, d.penilaian.komentar) : null,
        el("p", { class: "redup" }, formatTanggal(d.penilaian.waktu)),
      ),
    );
  }
  if (!milikSaya || d.status !== "selesai") return null;

  let nilai = 0;
  const label = [];
  const pilihan = [1, 2, 3, 4, 5].map((i) => {
    const radio = el("input", { type: "radio", name: "nilai-bintang", value: String(i), class: "sr-only" });
    const l = el("label", { class: "bintang-pilih" }, radio, ikon("star"), el("span", { class: "sr-only" }, `${i} bintang`));
    label.push(l);
    radio.addEventListener("change", () => {
      nilai = i;
      label.forEach((x, k) => x.classList.toggle("isi", k < i));
      kirim.setAttribute("aria-disabled", "false");
    });
    return l;
  });
  const komentar = el("textarea", { id: "penilaian-komentar", rows: "3", maxlength: MAKS_KOMENTAR, placeholder: "Contoh: jalannya sudah rata dan aman dilewati." });
  const pesan = el("div", { role: "alert" });
  const kirim = el("button", { type: "submit", class: "utama penuh", "aria-disabled": "true" }, "Kirim penilaian");
  const form = el(
    "form",
    { class: "kartu penilaian-form", novalidate: true },
    el("fieldset", { class: "bintang-grup" }, el("legend", {}, "Seberapa puas dengan perbaikannya?"), pilihan),
    el("div", { class: "isian" }, el("label", { for: "penilaian-komentar" }, "Komentar ", el("span", { class: "redup" }, "(opsional)")), komentar),
    pesan,
    kirim,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    if (!nilai) {
      pesan.append(catatan("galat", el("p", {}, "Pilih 1 sampai 5 bintang dulu.")));
      return;
    }
    const pulihkan = tandaiSibuk(kirim, "Mengirim…");
    try {
      await api.post(`/api/laporan/${encodeURIComponent(d.nomor)}/penilaian`, { bintang: nilai, komentar: komentar.value });
      umumkan("Terima kasih atas penilaian Anda");
      getar(12);
      location.reload();
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });

  const belumBeres = el("button", { type: "button", class: "polos penuh" }, ikon("rotate-ccw"), "Belum beres? Buka ulang laporan");
  belumBeres.addEventListener("click", () => bukaUlang(d.nomor));

  return el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-penilaian" },
    el("h2", { class: "judul-bagian", id: "judul-penilaian" }, "Nilai perbaikannya"),
    form,
    belumBeres,
  );
}

function bukaUlang(nomor) {
  const alasan = el("textarea", { id: "alasan-buka-ulang", rows: "3", maxlength: MAKS_KOMENTAR, placeholder: "Contoh: lubangnya muncul lagi setelah hujan." });
  const pesan = el("div", { role: "alert" });
  const kirim = el("button", { type: "button", class: "utama penuh" }, "Buka ulang laporan");
  const lembar = bukaLembar({
    judul: "Jalannya belum beres?",
    isi: [
      el("p", { class: "redup" }, "Laporan kembali ke petugas untuk dikerjakan lagi. Setelah dibuka ulang, laporan belum bisa dinilai sampai selesai lagi."),
      el("div", { class: "isian" }, el("label", { for: "alasan-buka-ulang" }, "Alasan"), alasan),
      pesan,
    ],
    aksi: [kirim],
  });
  kirim.addEventListener("click", async () => {
    kosongkan(pesan);
    if (alasan.value.trim().length < MIN_ALASAN) {
      pesan.append(catatan("galat", el("p", {}, `Tulis alasannya, minimal ${MIN_ALASAN} karakter.`)));
      alasan.focus();
      return;
    }
    const pulihkan = tandaiSibuk(kirim, "Mengirim…");
    try {
      await api.post(`/api/laporan/${encodeURIComponent(nomor)}/buka-ulang`, { alasan: alasan.value.trim() });
      umumkan("Laporan dibuka ulang dan dikembalikan ke petugas");
      lembar.tutup();
      setTimeout(() => location.reload(), 300); // tunggu riwayat lembar selesai dimundurkan
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
}

/** Sudah ditandai pengguna ini? Pelengkap tombol Simpan; gagal → anggap belum. */
async function sudahDitandai(nomor, sesi) {
  if (!sesi?.pengguna) return false;
  try {
    return (await api.get("/api/saya/ditandai")).some((l) => l.nomor === nomor);
  } catch {
    return false;
  }
}

async function ambilInstansi(id) {
  try {
    return (await api.get("/api/instansi")).find((i) => i.id === id) || null;
  } catch {
    return null; // nama instansi pelengkap: halaman tetap tampil walau daftar instansi gagal dimuat
  }
}

async function tampilDetail(wadah, param, sesi) {
  await muatCssModul(CSS_MODUL);
  const nomor = String(param.nomor || "").toUpperCase();
  let d;
  try {
    d = await tungguDengan(wadah, api.get(`/api/laporan/${encodeURIComponent(nomor)}`), { jumlah: 2 });
  } catch (galat) {
    const tidakAda = galat.kode === 404;
    wadah.append(
      el("h1", { class: "sr-only" }, tidakAda ? "Laporan tidak ditemukan" : "Laporan gagal dimuat"),
      keadaanKosong({
        ikon: tidakAda ? "file-text" : "circle-alert",
        judul: tidakAda ? "Laporan tidak ditemukan" : "Laporan gagal dimuat",
        teks: tidakAda ? `Laporan ${nomor} tidak ada atau belum bisa dilihat publik.` : galat.message,
        aksi: el("a", { href: "#/peta", class: "tombol utama" }, "Buka peta"),
        ilustrasi: tidakAda ? "kosong" : null,
        tingkat: "p",
      }),
    );
    return;
  }
  document.title = `${d.nomor} · JalanKu`;
  const [instansi, milikSaya, ditandai] = await Promise.all([ambilInstansi(d.instansi_id), milikSendiri(d.nomor, sesi), sudahDitandai(d.nomor, sesi)]);
  const { bagian, peta } = bagianLokasi(d, instansi);
  const jejak = el("div", { "aria-live": "polite" });
  wadah.append(
    el(
      "article",
      { class: "detail" },
      bagianFoto(d),
      kepala(d, sesi, milikSaya, ditandai),
      bagianPenilaian(d, milikSaya),
      bagianKeterangan(d),
      bagian,
      bagianTimeline(d, jejak, instansi),
    ),
  );
  isiLencanaJejak(jejak, d.nomor);
  catatBukaStatus(d.nomor);

  const map = buatPeta(peta, { zoom: 17, pusat: [d.lat, d.lon], interaktif: false });
  const tampilan = d.status === "selesai" || d.status === "sedang_dikerjakan" ? TAMPILAN_STATUS[d.status] : null;
  const nada = tampilan ? tampilan.nada : d.tingkat === "rusak" ? "rusak" : d.tingkat ? "kurang-baik" : "netral";
  penandaTitik([d.lat, d.lon], { nada, namaIkon: tampilan ? tampilan.ikon : d.tingkat === "rusak" ? "seru" : "minus" }).addTo(map);
  window.addEventListener("hashchange", () => map.remove(), { once: true });
}

export const rute = [
  {
    jalur: "#/laporan/:nomor",
    judul: "Detail laporan",
    menu: false,
    peran: null,
    tampil: tampilDetail,
  },
];
