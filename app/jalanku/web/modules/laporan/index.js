// Frontend modul laporan: halaman detail #/laporan/:nomor (US-17). Pemilik: M1.
// Kontrak data: GET /api/laporan/{nomor} (DetailLaporanKeluaran) + GET /api/instansi (nama & kanal resmi).
// Diport dari jalanku-v0 app/jalanku/web/js/views/laporan.js (karya Yosua), bagian tampilan publik saja:
// panel Admin ada di modul moderasi (M5) dan panel Petugas di modul penanganan (M6).
// Jalur rute dipakai modul lain sebagai tautan: jangan diubah.
// Urutan isi mengikuti "jurang evaluasi" (Norman): status + siapa yang bertindak berikutnya lebih dulu,
// lalu bukti foto, lokasi, instansi, dan riwayat status yang bisa diperiksa.

import { api } from "/shared/api.js";
import { LABEL_PELAKU, LABEL_STATUS, LABEL_TINGKAT, TAMPILAN_STATUS } from "/shared/konstanta.js";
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
  kosongkan,
  lencanaSimulasi,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  tandaiSibuk,
  teksLokasi,
  tungguDengan,
  umumkan,
} from "/shared/ui.js";

const CSS_MODUL = "/modules/laporan/laporan.css";
const POLA_NOMOR = /\bJK-\d{5}\b/g;
const ALUR_AKTIF = ["belum_dikerjakan", "sedang_dikerjakan", "selesai"];
// Laporan yang bisa didukung dari halaman ini (publik & aktif, BR-02/BR-06).
const BISA_DIDUKUNG = new Set(["belum_dikerjakan", "sedang_dikerjakan"]);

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

/** Siapa yang bertindak berikutnya: menutup "jurang evaluasi" warga. */
function catatanStatus(d, instansi) {
  const sudin = instansi?.nama || "Sudin Bina Marga";
  const terakhir = d.timeline.at(-1);
  switch (d.status) {
    case "menunggu_verifikasi":
      return catatan("netral", el("p", {}, "Menunggu pemeriksaan Admin JalanKu sebelum diteruskan ke instansi."));
    case "belum_dikerjakan":
      return catatan("info", el("p", {}, `Sudah diteruskan ke ${sudin}. Menunggu mulai dikerjakan.`));
    case "sedang_dikerjakan":
      return catatan("info", el("p", {}, `${sudin} sedang memperbaiki jalan ini.`));
    case "selesai":
      return catatan(
        "sukses",
        el("p", {}, `Selesai diperbaiki${d.selesai_pada ? ` pada ${formatTanggal(d.selesai_pada, { panjang: true })}` : ""}. Bandingkan foto sebelum dan sesudahnya.`),
      );
    case "ditolak":
      return catatan(
        "peringatan",
        el("p", { class: "tebal" }, "Laporan ditolak"),
        terakhir?.catatan ? el("p", {}, teksBertaut(terakhir.catatan)) : null,
      );
    case "digabung":
      return catatan(
        "netral",
        el("p", {}, "Laporan ini digabung ke laporan lain yang menunjuk kerusakan yang sama."),
        terakhir?.catatan ? el("p", {}, teksBertaut(terakhir.catatan)) : null,
      );
    default:
      return null;
  }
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
  const ket = el(
    "p",
    { class: "bantuan", id: "ket-dukung" },
    "Dukungan berarti Anda juga mengalami kerusakan ini. Jumlah dukungan ikut menentukan urutan prioritas petugas.",
  );
  if (!pengguna) {
    return el("div", { class: "detail-dukung" }, el("a", { href: "#/masuk", class: "tombol lembut penuh" }, ikon("hand-heart"), "Masuk untuk mendukung"), ket);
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
      teksJumlah.textContent = `${angka(hasil.jumlah_dukungan)} warga`;
      const teks = hasil.baru ? "Dukungan Anda tercatat. Terima kasih." : "Anda sudah mendukung laporan ini.";
      tombol.replaceWith(el("p", { class: "dukung-tercatat" }, ikon("circle-check"), teks));
      umumkan(teks);
      getar(12);
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
  return el("div", { class: "detail-dukung" }, tombol, ket, pesan);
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

function kepala(d, instansi, sesi, milikSaya) {
  const pemeriksa = d.diperiksa_oleh ? LABEL_PELAKU[d.diperiksa_oleh] || d.diperiksa_oleh : null;
  const teksJumlah = el("dd", {}, `${angka(d.jumlah_dukungan)} warga`);
  return el(
    "header",
    { class: "detail-kepala" },
    el("p", { class: "detail-nomor nomor" }, d.nomor),
    el("h1", {}, judul(d)),
    el(
      "div",
      { class: "deret-lencana" },
      d.status !== "selesai" ? lencanaTingkat(d.tingkat) : null,
      lencanaStatus(d.status),
      d.simulasi ? lencanaSimulasi() : null,
    ),
    el("p", { class: "detail-lokasi" }, ikon("map-pin", { kelas: "kecil" }), teksLokasi(d) || "Lokasi tidak diketahui"),
    d.simulasi ? el("p", { class: "redup" }, "SIMULASI: data contoh untuk pengembangan, bukan laporan warga nyata.") : null,
    catatanStatus(d, instansi),
    el(
      "dl",
      { class: "grup detail-angka" },
      el("div", { class: "baris" }, ikon("users"), el("dt", {}, "Dukungan"), teksJumlah),
      el("div", { class: "baris" }, ikon("calendar"), el("dt", {}, "Dilaporkan"), el("dd", {}, formatWaktu(d.dibuat_pada))),
      pemeriksa ? el("div", { class: "baris" }, ikon("sparkles"), el("dt", {}, "Diperiksa oleh"), el("dd", {}, pemeriksa)) : null,
    ),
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
  const peta = el("div", { class: "peta detail-peta", role: "img", "aria-label": `Lokasi laporan ${d.nomor} di peta` });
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
            "div",
            { class: "baris" },
            el("span", { class: "petak-ikon", "data-nada": "netral" }, ikon("map-pin")),
            el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, teksLokasi(d) || "Lokasi"), el("span", { class: "baris-ket angka" }, `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`)),
          ),
        ),
        el(
          "li",
          {},
          el(
            "a",
            { class: "baris", href: tujuan, target: "_blank", rel: "noopener noreferrer" },
            el("span", { class: "petak-ikon" }, ikon("navigation")),
            el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Petunjuk arah"), el("span", { class: "baris-ket" }, "Buka di Google Maps")),
            ikon("arrow-up-right", { kelas: "chevron" }),
          ),
        ),
        el(
          "li",
          {},
          el(
            "div",
            { class: "baris" },
            el("span", { class: "petak-ikon", "data-nada": "netral" }, ikon("building-2")),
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
          el(
            "div",
            {},
            el("p", { class: "tebal" }, "Riwayat terverifikasi"),
            el("p", { class: "redup" }, "Setiap perubahan status tercatat berurutan, dan perubahan diam-diam bisa terdeteksi."),
          ),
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

/** Linimasa status: garis penuh untuk yang sudah lewat, garis putus untuk langkah yang masih akan datang. */
function bagianTimeline(d, jejak) {
  const lewat = d.timeline.map((t, i) => {
    const tampilan = TAMPILAN_STATUS[t.ke_status] || { nada: "netral", ikon: "info" };
    return el(
      "li",
      { class: `status-${t.ke_status}${i === d.timeline.length - 1 ? " kini" : ""}`, "data-nada": tampilan.nada },
      el("span", { class: "lini-titik", "aria-hidden": "true" }, ikon(tampilan.ikon)),
      el(
        "div",
        { class: "lini-isi" },
        el("span", { class: "detail-langkah" }, LABEL_STATUS[t.ke_status] || t.ke_status),
        el("span", { class: "redup" }, `${formatWaktu(t.waktu)} · ${LABEL_PELAKU[t.pelaku] || t.pelaku}`),
        t.catatan ? el("span", { class: "lini-catatan" }, teksBertaut(t.catatan)) : null,
      ),
    );
  });
  const posisi = ALUR_AKTIF.indexOf(d.status);
  const datang =
    posisi >= 0
      ? ALUR_AKTIF.slice(posisi + 1).map((s) =>
          el(
            "li",
            { class: "nanti" },
            el("span", { class: "lini-titik", "aria-hidden": "true" }),
            el("div", { class: "lini-isi" }, el("span", { class: "detail-langkah" }, LABEL_STATUS[s]), el("span", { class: "redup" }, "Belum terjadi")),
          ),
        )
      : [];
  return el(
    "section",
    { class: "bagian", "aria-labelledby": "judul-riwayat" },
    el("h2", { class: "judul-bagian", id: "judul-riwayat" }, "Riwayat status"),
    el("div", { class: "kartu" }, jejak, el("ol", { class: "detail-timeline", "aria-label": "Riwayat status, terlama di atas" }, lewat, datang)),
  );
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
        aksi: el("a", { href: "#/peta", class: "tombol utama" }, "Kembali ke peta"),
        tingkat: "p",
      }),
    );
    return;
  }
  document.title = `${d.nomor} · JalanKu`;
  const [instansi, milikSaya] = await Promise.all([ambilInstansi(d.instansi_id), milikSendiri(d.nomor, sesi)]);
  const { bagian, peta } = bagianLokasi(d, instansi);
  const jejak = el("div", { "aria-live": "polite" });
  wadah.append(
    el(
      "article",
      { class: "detail" },
      bagianFoto(d),
      kepala(d, instansi, sesi, milikSaya),
      bagianKeterangan(d),
      bagian,
      bagianTimeline(d, jejak),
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
