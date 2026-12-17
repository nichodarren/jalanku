// Frontend modul penanganan: #/petugas (US-18 laporan wilayah petugas, US-19 ubah status + foto, US-20 prioritas). Pemilik: M6.
// Kontrak: GET /api/petugas/laporan?urut=waktu|prioritas  dan  POST /api/petugas/laporan/{nomor}/status (multipart ke, catatan, foto).
// Diport dari jalanku-v0 app/jalanku/web/js/views/petugas.js (karya Yosua), disesuaikan: kartu (bukan tabel)
// agar nyaman di 360 px, skor prioritas dan bobot BR-05 terlihat, warna lewat kelas CSS (CSP style-src 'self'),
// dan hanya impor dari /shared/.
// Desain ulang 15 Des 2026: petak status yang sekaligus filter (pola daftar pintar Pengingat iOS), segmen urutan,
// peta dengan penanda yang bisa difokus keyboard, dan form "Kirim tindak lanjut" di lembar bawah.
// CR #120 (replikasi JakLapor): petugas mengirim Tindak Lanjut (foto + komentar) yang divalidasi Admin, bukan menandai
// Selesai sendiri; petugas juga bisa menetapkan Estimasi tanggal selesai.

import { api } from "/shared/api.js";
import { LABEL_STATUS, TAMPILAN_STATUS } from "/shared/konstanta.js";
import { buatPeta, penandaTitik, saatDipilih } from "/shared/peta-dasar.js";
import {
  angka,
  bukaLembar,
  catatan,
  el,
  formatTanggal,
  ikon,
  keadaanKosong,
  kosongkan,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  tandaiSibuk,
  teksLokasi,
  tombolInfo,
  umumkan,
} from "/shared/ui.js";

const CSS_MODUL = "/modules/penanganan/penanganan.css";
const FILTER_STATUS = [
  ["", "Semua", "list"],
  ["belum_dikerjakan", "Belum dikerjakan", "clock"],
  ["sedang_dikerjakan", "Sedang dikerjakan", "wrench"],
  ["tindak_lanjut", "Tindak lanjut", "send"],
  ["selesai", "Selesai", "circle-check"],
];
const PILIHAN_URUT = [
  ["waktu", "Terbaru"],
  ["prioritas", "Prioritas"],
];
// BR-05 (srs.md), sama dengan BOBOT di modules/penanganan/layanan.py.
const TEKS_BOBOT =
  "Skor prioritas = 3 × tingkat (Kurang baik 1, Rusak 2) + 0,5 × dukungan (maks. 10) " +
  "+ 0,2 × hari sejak terverifikasi (maks. 14).";

function nadaTitik(lap) {
  if (lap.status === "selesai") return ["selesai", "check"];
  if (lap.status === "sedang_dikerjakan") return ["dikerjakan", "wrench"];
  if (lap.status === "tindak_lanjut") return ["dikerjakan", "send"];
  return lap.tingkat === "rusak" ? ["rusak", "seru"] : ["kurang-baik", "minus"];
}

// US-31: hasil AI atas foto setelah perbaikan, dari respons POST .../status (field verifikasi_foto).
function teksVerifikasi(verifikasi) {
  if (!verifikasi) return "";
  return verifikasi.perlu_ditinjau
    ? "AI JalanKu belum bisa memastikan jalan sudah baik; Admin akan memeriksanya lebih teliti."
    : "AI JalanKu: jalan tampak sudah baik.";
}

async function kirimStatus(nomor, ke, { catatan: isiCatatan = "", foto = null } = {}) {
  const fd = new FormData();
  fd.append("ke", ke);
  fd.append("catatan", isiCatatan);
  if (foto) fd.append("foto", foto);
  return api.post(`/api/petugas/laporan/${encodeURIComponent(nomor)}/status`, fd);
}

/** Lembar "Kirim tindak lanjut": foto setelah perbaikan (wajib, BR-08) + komentar petugas opsional. */
function bukaFormTindakLanjut(lap, setelahBerhasil) {
  const id = `foto-${lap.nomor}`;
  const pesan = el("div", { role: "alert" });
  const inputFoto = el("input", { id, type: "file", name: "foto", accept: "image/*", capture: "environment" });
  const inputCatatan = el("textarea", { id: `catatan-${lap.nomor}`, name: "catatan", rows: "2", maxlength: "200" });
  const tombol = el("button", { type: "submit", class: "utama besar penuh" }, ikon("send"), "Kirim tindak lanjut");
  const form = el(
    "form",
    { class: "tumpuk" },
    el("p", { class: "redup" }, `${lap.nomor} · ${teksLokasi(lap)}`),
    el("div", { class: "isian" }, el("label", { for: id }, "Foto setelah perbaikan"), inputFoto, el("p", { class: "bantuan" }, "Foto ini tampil publik sebagai bukti perbaikan.")),
    el("div", { class: "isian" }, el("label", { for: `catatan-${lap.nomor}` }, "Komentar petugas (opsional, maks. 200 karakter)"), inputCatatan),
    pesan,
    tombol,
  );
  const lembar = bukaLembar({ judul: "Kirim tindak lanjut", isi: [form] });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    const pulihkan = tandaiSibuk(tombol, "Mengirim…");
    try {
      const hasil = await kirimStatus(lap.nomor, "tindak_lanjut", { catatan: inputCatatan.value, foto: inputFoto.files[0] || null });
      lembar.tutup();
      const verifikasi = hasil?.verifikasi_foto;
      umumkan(`Tindak lanjut ${lap.nomor} terkirim dan menunggu validasi Admin. ${teksVerifikasi(verifikasi)}`.trim(), {
        nada: verifikasi?.perlu_ditinjau ? "info" : "sukses",
      });
      setelahBerhasil();
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
}

/** Tanggal WIB hari ini ditambah ``hari`` dalam format YYYY-MM-DD (untuk batas input tanggal). */
function tanggalWib(hari = 0) {
  return new Date(Date.now() + (7 * 60 + hari * 24 * 60) * 60 * 1000).toISOString().slice(0, 10);
}

/** Lembar "Estimasi": tanggal target selesai (JakLapor: status Estimasi) + catatan opsional. */
function bukaFormEstimasi(lap, setelahBerhasil) {
  const id = `estimasi-${lap.nomor}`;
  const pesan = el("div", { role: "alert" });
  const inputTanggal = el("input", {
    id,
    type: "date",
    name: "tanggal",
    required: true,
    min: tanggalWib(0),
    max: tanggalWib(365),
    value: lap.estimasi_selesai || tanggalWib(7),
  });
  const inputCatatan = el("textarea", { id: `${id}-catatan`, name: "catatan", rows: "2", maxlength: "200" });
  const tombol = el("button", { type: "submit", class: "utama besar penuh" }, ikon("calendar"), "Simpan estimasi");
  const form = el(
    "form",
    { class: "tumpuk" },
    el("p", { class: "redup" }, `${lap.nomor} · ${teksLokasi(lap)}`),
    el("div", { class: "isian" }, el("label", { for: id }, "Perkiraan selesai"), inputTanggal),
    el("div", { class: "isian" }, el("label", { for: `${id}-catatan` }, "Catatan (opsional)"), inputCatatan),
    pesan,
    tombol,
  );
  const lembar = bukaLembar({ judul: "Estimasi selesai", isi: [form] });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    const pulihkan = tandaiSibuk(tombol, "Menyimpan…");
    try {
      const fd = new FormData();
      fd.append("tanggal", inputTanggal.value);
      fd.append("catatan", inputCatatan.value);
      await api.post(`/api/petugas/laporan/${encodeURIComponent(lap.nomor)}/estimasi`, fd);
      lembar.tutup();
      umumkan(`Estimasi ${lap.nomor}: selesai ${formatTanggal(inputTanggal.value)}.`, { nada: "sukses" });
      setelahBerhasil();
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
}

function kartuLaporan(lap, muatUlang) {
  const aksi = el("div", { class: "baris-aksi" });
  const kartu = el(
    "article",
    { class: "kartu-petugas", id: `kartu-${lap.nomor}`, tabindex: "-1", "aria-labelledby": `judul-${lap.nomor}` },
    el(
      "div",
      { class: "kartu-petugas-kepala" },
      el("h2", { id: `judul-${lap.nomor}` }, el("a", { href: `#/laporan/${encodeURIComponent(lap.nomor)}`, class: "nomor" }, lap.nomor)),
      typeof lap.skor_prioritas === "number"
        ? el("span", { class: "skor-prioritas", title: TEKS_BOBOT }, `Skor ${lap.skor_prioritas.toLocaleString("id-ID")}`)
        : null,
    ),
    el("div", { class: "deret-lencana" }, lap.status !== "selesai" ? lencanaTingkat(lap.tingkat) : null, lencanaStatus(lap.status)),
    el("p", { class: "kartu-petugas-lokasi" }, ikon("map-pin", { kelas: "kecil" }), teksLokasi(lap)),
    el(
      "p",
      { class: "redup" },
      `${lap.jumlah_dukungan ? `${angka(lap.jumlah_dukungan)} warga mendukung · ` : ""}${formatTanggal(lap.diverifikasi_pada)}`,
    ),
    lap.estimasi_selesai && lap.status !== "selesai"
      ? el("p", { class: "kartu-petugas-estimasi" }, ikon("calendar", { kelas: "kecil" }), `Estimasi selesai ${formatTanggal(lap.estimasi_selesai)}`)
      : null,
    aksi,
  );

  if (lap.status === "belum_dikerjakan") {
    aksi.append(
      el(
        "button",
        {
          type: "button",
          class: "utama",
          onclick: async (e) => {
            const pulihkan = tandaiSibuk(e.currentTarget, "Menyimpan…");
            try {
              await kirimStatus(lap.nomor, "sedang_dikerjakan");
              umumkan(`${lap.nomor} mulai dikerjakan.`);
              muatUlang();
            } catch (galat) {
              pulihkan();
              umumkan(galat.message, { nada: "galat" });
            }
          },
        },
        ikon("wrench"),
        "Mulai dikerjakan",
      ),
    );
  }
  if (lap.status === "belum_dikerjakan" || lap.status === "sedang_dikerjakan") {
    aksi.append(
      el("button", { type: "button", class: "lembut", onclick: () => bukaFormTindakLanjut(lap, muatUlang) }, ikon("send"), "Kirim tindak lanjut"),
      el("button", { type: "button", class: "polos", onclick: () => bukaFormEstimasi(lap, muatUlang) }, ikon("calendar"), "Estimasi"),
    );
  }
  if (lap.status === "tindak_lanjut") {
    aksi.append(el("p", { class: "redup" }, ikon("hourglass", { kelas: "kecil" }), " Menunggu validasi Admin"));
  }
  return kartu;
}

async function halamanPetugas(wadah, _param, sesi) {
  await muatCssModul(CSS_MODUL);
  let filter = "";
  let urut = "waktu";
  let semuaTerakhir = [];
  const instansi = sesi?.pengguna?.instansi_id;
  const petak = el("div", { class: "petak-status", role: "group", "aria-label": "Saring menurut status" });
  const daftar = el("div", { class: "daftar-petugas", "aria-live": "polite" });
  const kanvas = el("div", { class: "peta peta-petugas", role: "region", "aria-label": "Peta laporan di wilayah instansi Anda" });
  // Rumus skor hanya muncul saat diminta (tombol i), bukan paragraf tetap.
  const infoSkor = tombolInfo({ judul: "Skor prioritas", isi: el("p", {}, TEKS_BOBOT) });

  const judulHalaman = el("h1", {}, "Tugas wilayah");
  if (instansi) {
    // Nama wilayah hanya pelengkap: bila gagal dimuat, judul umum di atas tetap dipakai.
    api
      .get("/api/instansi")
      .then((semua) => {
        const milik = semua.find((i) => (i.id ?? i.instansi_id) === instansi);
        if (milik?.kota) judulHalaman.textContent = `Tugas ${milik.kota}`;
      })
      .catch(() => {});
  }

  function gambarPetak() {
    kosongkan(petak);
    const n = (s) => (s ? semuaTerakhir.filter((l) => l.status === s).length : semuaTerakhir.length);
    for (const [nilai, label, namaIkon] of FILTER_STATUS) {
      const nada = nilai ? TAMPILAN_STATUS[nilai].nada : "aksen";
      petak.append(
        el(
          "button",
          {
            type: "button",
            class: "petak-tombol",
            "data-nada": nada,
            "aria-pressed": String(nilai === filter),
            onclick: () => {
              filter = nilai;
              gambarPetak();
              gambarDaftar();
            },
          },
          el("span", { class: "petak-ikon-bulat", "aria-hidden": "true" }, ikon(namaIkon)),
          el("span", { class: "petak-jumlah" }, angka(n(nilai))),
          el("span", { class: "petak-nama" }, label),
        ),
      );
    }
  }

  const segmenUrut = el(
    "div",
    { class: "segmen", role: "group", "aria-label": "Urutkan" },
    PILIHAN_URUT.map(([nilai, label]) =>
      el(
        "button",
        {
          type: "button",
          "aria-pressed": String(nilai === urut),
          onclick: (e) => {
            urut = nilai;
            for (const b of segmenUrut.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === e.currentTarget));
            muat();
          },
        },
        label,
      ),
    ),
  );

  wadah.append(
    el(
      "header",
      { class: "kepala-halaman" },
      judulHalaman,
    ),
    petak,
    el("div", { class: "tata-petugas" }, el("div", { class: "tumpuk" }, el("div", { class: "urutan" }, el("span", { class: "urutan-label" }, el("span", { class: "tebal" }, "Urutkan"), infoSkor), segmenUrut), daftar), kanvas),
  );

  const peta = buatPeta(kanvas);
  window.addEventListener(
    "hashchange",
    () => {
      peta.stop();
      peta.remove();
    },
    { once: true },
  );
  const lapisan = window.L.featureGroup().addTo(peta);

  function gambarDaftar() {
    const tampil = filter ? semuaTerakhir.filter((l) => l.status === filter) : semuaTerakhir;
    lapisan.clearLayers();
    kosongkan(daftar);
    for (const lap of tampil) {
      const [nada, namaIkon] = nadaTitik(lap);
      const penanda = penandaTitik([lap.lat, lap.lon], { nada, namaIkon, judul: `${lap.nomor}: ${LABEL_STATUS[lap.status] || lap.status}`, interaktif: true });
      saatDipilih(penanda, () => {
        const kartu = document.getElementById(`kartu-${lap.nomor}`);
        kartu?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        kartu?.focus({ preventScroll: true });
      }).addTo(lapisan);
      daftar.append(kartuLaporan(lap, muat));
    }
    if (!tampil.length) {
      daftar.append(
        keadaanKosong({
          ikon: filter ? "list" : "circle-check",
          judul: filter ? "Tidak ada laporan untuk filter ini" : "Belum ada laporan di wilayah Anda",
          teks: filter ? "Pilih status lain atau Semua." : "Laporan baru muncul setelah terverifikasi.",
          tingkat: "h3",
        }),
      );
    }
    if (tampil.length) peta.fitBounds(lapisan.getBounds(), { maxZoom: 15, padding: [40, 40] });
  }

  let permintaan = 0;
  async function muat() {
    const ke = ++permintaan;
    let semua;
    try {
      semua = await api.get(`/api/petugas/laporan?urut=${urut}`);
    } catch (galat) {
      if (ke !== permintaan) return;
      // Jangan tampilkan daftar/titik lama yang mungkin sudah tidak benar (pelajaran review PR #20).
      lapisan.clearLayers();
      kosongkan(daftar);
      semuaTerakhir = [];
      gambarPetak();
      daftar.append(catatan("galat", el("p", {}, `Daftar gagal dimuat: ${galat.message}`)));
      umumkan(galat.message, { nada: "galat" });
      return;
    }
    if (ke !== permintaan) return;
    semuaTerakhir = semua;
    gambarPetak();
    gambarDaftar();
  }
  gambarPetak();
  await muat();
}

export const rute = [
  {
    jalur: "#/petugas",
    judul: "Tugas wilayah",
    menu: true,
    peran: ["petugas"],
    tampil: halamanPetugas,
  },
];
