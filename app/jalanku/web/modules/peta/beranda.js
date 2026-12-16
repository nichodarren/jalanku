// Beranda warga #/beranda: sapaan, ringkasan laporan Jakarta, menu, banner, dan laporan terparah. Pemilik: M6.
// Kontrak data: GET /api/peta?mode=aktif|riwayat dan GET /api/laporan/{nomor} (foto kartu). Tanpa endpoint baru.

import { api } from "/shared/api.js";
import { angka, catatan, el, ikon, lencanaTingkat, muatCssModul, teksLokasi } from "/shared/ui.js";

const JUMLAH_KARTU = 5;

function itemMenu(href, gambar, label) {
  return el("li", {}, el("a", { href }, el("img", { src: `/ikon/ilustrasi/menu-${gambar}.svg`, alt: "", width: "60", height: "60" }), el("span", {}, label)));
}

function banner({ nada, href, judul, tombol, gambar }) {
  return el(
    "li",
    {},
    el(
      "a",
      { class: "banner", "data-nada": nada, href },
      el("span", { class: "banner-isi" }, el("strong", {}, judul), el("span", { class: "banner-tombol" }, tombol, ikon("arrow-right"))),
      el("img", { src: `/ikon/ilustrasi/banner-${gambar}.svg`, alt: "", width: "216", height: "172" }),
    ),
  );
}

function angkaStatus(nada, namaIkon, jumlah, label, href) {
  return el("a", { class: "angka-status", "data-nada": nada, href }, el("i", { "aria-hidden": "true" }, ikon(namaIkon)), el("strong", {}, jumlah), el("span", {}, label));
}

/** Kartu laporan berfoto. Foto menyusul dari detail laporan; bila gagal, latar bergradasi tetap tampil. */
function kartuLaporan(lap) {
  const bingkai = el("span", { class: "kartu-foto-gambar" }, lencanaTingkat(lap.tingkat));
  api
    .get(`/api/laporan/${encodeURIComponent(lap.nomor)}`)
    .then((d) => {
      const foto = (d.foto || []).find((f) => f.jenis === "bukti") || d.foto?.[0];
      if (foto) bingkai.prepend(el("img", { src: foto.url, alt: "", loading: "lazy" }));
    })
    .catch(() => {});
  return el(
    "li",
    {},
    el(
      "a",
      { class: "kartu-foto", href: `#/laporan/${encodeURIComponent(lap.nomor)}` },
      bingkai,
      el("strong", {}, lap.kecamatan || lap.nomor),
      el("span", { class: "redup" }, lap.kota || teksLokasi(lap)),
    ),
  );
}

export async function halamanBeranda(wadah, _param, sesi) {
  await muatCssModul("/modules/peta/peta.css");
  const pengguna = sesi?.pengguna;
  const warga = pengguna?.peran === "pelapor";
  const ringkasan = el("section", { class: "beranda-ringkasan", "aria-label": "Laporan jalan di Jakarta" });
  const parah = el("section", { class: "bagian", "aria-labelledby": "judul-parah", hidden: true });
  const banners = el("ul", { class: "deret-banner", "aria-label": "Sorotan" });

  const isiRingkasan = (belum, dikerjakan, selesai) =>
    ringkasan.replaceChildren(
      angkaStatus("rusak", "seru", belum, "Belum dikerjakan", "#/peta"),
      angkaStatus("dikerjakan", "wrench", dikerjakan, "Dikerjakan", "#/peta"),
      angkaStatus("selesai", "check", selesai, "Selesai", "#/riwayat"),
    );
  isiRingkasan("–", "–", "–");

  wadah.append(
    el(
      "header",
      { class: "beranda-atas" },
      el(
        "div",
        { class: "beranda-merek" },
        el("img", { src: "/ikon/ikon.svg", alt: "", width: "36", height: "36" }),
        el("span", {}, "JalanKu"),
        pengguna ? null : el("a", { class: "beranda-masuk", href: "#/masuk" }, "Masuk"),
      ),
      el("h1", {}, pengguna ? `Halo, ${pengguna.nama}` : "Halo, warga Jakarta"),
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
        itemMenu("#/riwayat", "selesai", "Perbaikan"),
        itemMenu("#/statistik", "statistik", "Statistik"),
      ),
    ),
    banners,
    parah,
  );
  banners.append(
    banner({ nada: "hijau", href: "#/lapor", judul: "Lihat jalan rusak? Foto saja.", tombol: "Lapor", gambar: "warga" }),
    banner({ nada: "biru", href: "#/riwayat", judul: "Lihat jalan yang sudah mulus", tombol: "Cek hasilnya", gambar: "petugas" }),
  );

  try {
    const [aktif, selesai] = await Promise.all([api.get("/api/peta?mode=aktif"), api.get("/api/peta?mode=riwayat")]);
    const dikerjakan = aktif.filter((l) => l.status === "sedang_dikerjakan").length;
    isiRingkasan(angka(aktif.length - dikerjakan), angka(dikerjakan), angka(selesai.length));
    const urut = [...aktif].sort((a, b) => (b.tingkat === "rusak") - (a.tingkat === "rusak") || b.jumlah_dukungan - a.jumlah_dukungan);
    if (urut.length) {
      parah.hidden = false;
      parah.append(
        el("div", { class: "beranda-judul" }, el("h2", { class: "judul-bagian", id: "judul-parah" }, "Paling parah"), el("a", { href: "#/peta" }, "Lihat semua")),
        el("ul", { class: "deret-geser" }, urut.slice(0, JUMLAH_KARTU).map(kartuLaporan)),
      );
    }
    if ([...aktif, ...selesai].some((l) => l.simulasi)) wadah.append(el("p", { class: "catatan-simulasi" }, ikon("info", { kelas: "kecil" }), "Sebagian data SIMULASI"));
  } catch (galat) {
    ringkasan.after(catatan("galat", el("p", {}, galat.message)));
  }
}
