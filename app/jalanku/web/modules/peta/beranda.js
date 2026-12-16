// Beranda #/beranda: sapaan, ringkasan laporan Jakarta, menu cepat, laporan terakhir warga, sorotan, dan laporan
// terparah. Pemilik: M6 (modul peta). Rancangan awal Ivan (#114); ditata ulang dengan bahasa visual Aspal & Marka.
// Kontrak data: GET /api/peta?mode=aktif|riwayat, GET /api/laporan/{nomor} (foto kartu), GET /api/saya/laporan
// (hanya warga yang masuk). Tanpa endpoint baru.

import { api } from "/shared/api.js";
import { ilustrasi } from "/shared/ilustrasi.js";
import {
  angka,
  catatan,
  el,
  ikon,
  lencanaSimulasi,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  pelacakStatus,
  teksLokasi,
  tombolInfo,
  waktuRelatif,
} from "/shared/ui.js";

const JUMLAH_KARTU = 6;
const STATUS_AKHIR = new Set(["selesai", "ditolak", "digabung"]);

function itemMenu(href, gambar, label) {
  return el("li", {}, el("a", { href }, el("span", { class: "ubin-ilus" }, ilustrasi(`menu-${gambar}`)), el("span", {}, label)));
}

function angkaStatus(nada, namaIkon, jumlah, label, href) {
  return el(
    "a",
    { class: "angka-status", "data-nada": nada, href },
    el("i", { "aria-hidden": "true" }, ikon(namaIkon)),
    el("strong", { class: "angka" }, jumlah),
    el("span", {}, label),
  );
}

/** Kartu laporan berfoto. Foto menyusul dari detail laporan; bila gagal, latar aspal tetap tampil. */
function kartuLaporan(lap) {
  const gambar = el("span", { class: "kartu-foto-gambar" }, lap.simulasi ? lencanaSimulasi() : null, lencanaTingkat(lap.tingkat));
  api
    .get(`/api/laporan/${encodeURIComponent(lap.nomor)}`)
    .then((d) => {
      const foto = (d.foto || []).find((f) => f.jenis === "bukti") || d.foto?.[0];
      if (!foto) return;
      gambar.prepend(el("img", { src: foto.url, alt: "", loading: "lazy", decoding: "async" }));
      // Foto contoh sudah bertuliskan SIMULASI di kiri atas; lencana tambahan hanya untuk kartu tanpa foto.
      if (lap.simulasi) gambar.querySelector('.lencana[data-nada="simulasi"]')?.remove();
    })
    .catch(() => {});
  return el(
    "li",
    {},
    el(
      "a",
      { class: "kartu-foto", href: `#/laporan/${encodeURIComponent(lap.nomor)}` },
      gambar,
      el(
        "span",
        { class: "kartu-foto-teks" },
        el("strong", {}, lap.kecamatan || lap.nomor),
        el("span", { class: "redup" }, lap.kota || teksLokasi(lap)),
        lap.jumlah_dukungan
          ? el("span", { class: "kartu-foto-dukung angka" }, ikon("users"), `${angka(lap.jumlah_dukungan)} dukungan`)
          : null,
      ),
    ),
  );
}

/** Laporan terakhir warga: baris atas = tautan ke detail; pelacak status di bawahnya menggantikan paragraf status. */
function kartuLaporanAnda(lap) {
  const tautan = `#/laporan/${encodeURIComponent(lap.nomor)}`;
  return el(
    "div",
    { class: "kartu laporan-anda" },
    el(
      "a",
      { class: "laporan-anda-atas", href: tautan },
      lap.foto_url
        ? el("img", { class: "gambar-kecil", src: lap.foto_url, alt: "", loading: "lazy", decoding: "async" })
        : el("span", { class: "gambar-kecil pl-tanpa-foto", "aria-hidden": "true" }, ikon("images")),
      el(
        "span",
        { class: "laporan-anda-teks" },
        el("strong", {}, teksLokasi(lap) || lap.nomor),
        el("span", { class: "redup angka" }, `${lap.nomor} · ${waktuRelatif(lap.dibuat_pada)}`),
      ),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
    pelacakStatus(lap.status) || el("div", { class: "deret-lencana" }, lencanaStatus(lap.status)),
  );
}

function bannerLapor() {
  return el(
    "a",
    { class: "banner-merek", href: "#/lapor" },
    el(
      "span",
      { class: "banner-merek-teks" },
      el("strong", {}, "Lihat jalan rusak?"),
      el("span", {}, "Jepret, kirim, lalu kawal sampai diperbaiki."),
    ),
    el("span", { class: "banner-merek-gambar" }, ilustrasi("bidik")),
    el("span", { class: "tombol utama kecil" }, ikon("camera"), "Lapor"),
  );
}

function kakiProyek() {
  return el(
    "p",
    { class: "kaki-proyek" },
    "Proyek akademik, bukan kanal resmi pemerintah.",
    tombolInfo({
      judul: "Tentang JalanKu",
      isi: [
        el("p", {}, "JalanKu menampung laporan jalan rusak di Jakarta, meneruskannya ke Sudin Bina Marga kota terkait, dan menampilkan status perbaikannya."),
        el("p", {}, "Dibuat mahasiswa untuk mata kuliah Software Engineering (COMP6100001), bukan layanan resmi Pemprov DKI Jakarta."),
        el("p", {}, "Titik berlabel SIMULASI adalah data contoh, bukan laporan warga nyata."),
      ],
    }),
  );
}

export async function halamanBeranda(wadah, _param, sesi) {
  await muatCssModul("/modules/peta/beranda.css");
  const pengguna = sesi?.pengguna;
  const warga = pengguna?.peran === "pelapor";
  const bolehLapor = !pengguna || warga;
  const sapaan = pengguna?.nama ? `Halo, ${pengguna.nama.trim().split(/\s+/)[0]}` : "Halo, warga Jakarta";

  const ringkasan = el("section", { class: "beranda-ringkasan", "aria-label": "Laporan jalan di Jakarta" });
  const isiRingkasan = (belum, dikerjakan, selesai) =>
    ringkasan.replaceChildren(
      angkaStatus("tinta", "seru", belum, "Belum dikerjakan", "#/peta"),
      angkaStatus("dikerjakan", "wrench", dikerjakan, "Dikerjakan", "#/peta"),
      angkaStatus("selesai", "check", selesai, "Selesai", "#/riwayat"),
    );
  isiRingkasan("–", "–", "–");

  const laporanAnda = el("section", { class: "bagian", "aria-labelledby": "judul-laporan-anda", hidden: true });
  const parah = el("section", { class: "bagian", "aria-labelledby": "judul-parah", hidden: true });

  wadah.append(
    el(
      "div",
      { class: "beranda" },
      el(
        "header",
        { class: "beranda-kepala" },
        el(
          "picture",
          { class: "beranda-latar" },
          el("source", { srcset: "/ikon/ilustrasi/beranda-gelap.svg", media: "(prefers-color-scheme: dark)" }),
          el("img", { src: "/ikon/ilustrasi/beranda-terang.svg", alt: "", width: "390", height: "320" }),
        ),
        el(
          "div",
          { class: "beranda-baris" },
          el("span", { class: "beranda-merek" }, el("img", { src: "/ikon/ikon.svg", alt: "", width: "32", height: "32" }), "JalanKu"),
          pengguna ? null : el("a", { class: "beranda-masuk kaca", href: "#/masuk" }, "Masuk"),
        ),
        el("h1", {}, sapaan),
      ),
      ringkasan,
      el(
        "nav",
        { "aria-label": "Menu cepat" },
        el(
          "ul",
          { class: "menu-cepat" },
          warga ? itemMenu("#/saya", "laporan", "Laporan Saya") : itemMenu("#/lapor", "lapor", "Lapor"),
          itemMenu("#/peta", "peta", "Peta"),
          itemMenu("#/riwayat", "perbaikan", "Perbaikan"),
          itemMenu("#/statistik", "statistik", "Statistik"),
        ),
      ),
      laporanAnda,
      bolehLapor ? bannerLapor() : null,
      parah,
      kakiProyek(),
    ),
  );

  const muatLaporanAnda = warga
    ? api
        .get("/api/saya/laporan")
        .then((daftar) => {
          if (!daftar.length) return;
          const urut = [...daftar].sort((a, b) => String(b.dibuat_pada).localeCompare(String(a.dibuat_pada)));
          const terpilih = urut.find((l) => !STATUS_AKHIR.has(l.status)) || urut[0];
          laporanAnda.hidden = false;
          laporanAnda.append(
            el(
              "div",
              { class: "kepala-bagian" },
              el("h2", { class: "judul-bagian", id: "judul-laporan-anda" }, "Laporan Anda"),
              daftar.length > 1 ? el("a", { href: "#/saya" }, "Semua") : null,
            ),
            kartuLaporanAnda(terpilih),
          );
        })
        .catch(() => {}) // kartu pelengkap; daftar lengkap tetap ada di Laporan Saya
    : null;

  try {
    const [aktif, selesai] = await Promise.all([api.get("/api/peta?mode=aktif"), api.get("/api/peta?mode=riwayat")]);
    const dikerjakan = aktif.filter((l) => l.status === "sedang_dikerjakan").length;
    isiRingkasan(angka(aktif.length - dikerjakan), angka(dikerjakan), angka(selesai.length));
    const urut = [...aktif].sort(
      (a, b) => (b.tingkat === "rusak") - (a.tingkat === "rusak") || (b.jumlah_dukungan || 0) - (a.jumlah_dukungan || 0),
    );
    if (urut.length) {
      parah.hidden = false;
      parah.append(
        el(
          "div",
          { class: "kepala-bagian" },
          el("h2", { class: "judul-bagian", id: "judul-parah" }, "Paling parah"),
          el("a", { href: "#/peta" }, "Lihat semua"),
        ),
        el("ul", { class: "deret-geser" }, urut.slice(0, JUMLAH_KARTU).map(kartuLaporan)),
      );
    }
  } catch (galat) {
    ringkasan.after(catatan("galat", el("p", {}, galat.message)));
  }
  await muatLaporanAnda;
}
