// Frontend modul peta: #/peta (US-15 laporan aktif) dan #/riwayat (US-16 laporan selesai). Pemilik: M6.
// Kontrak data: GET /api/peta?mode=aktif|riwayat&kota=&tingkat= (list TitikPetaKeluaran), GET /api/wilayah,
// GET /api/laporan/{nomor} (foto & tanggal untuk pratinjau).
// Diport dari jalanku-v0 app/jalanku/web/js/views/peta.js (karya Yosua), disesuaikan ke router & kontrak repo ini.
// Desain ulang 15 Des 2026 mengikuti pola Apple Maps: peta selebar layar, segmen Aktif | Selesai, tombol kaca,
// dan satu panel non-modal yang berganti isi: ringkasan + legenda → pratinjau laporan yang diketuk → daftar
// (padanan aksesibel peta, dengan filter yang sama). Filter dibuka di lembar.
// Desain v2 "Aspal & Marka" (17 Des 2026): panel kaca melayang di atas bar tab, legenda memuat "dikerjakan",
// keterangan penanda + catatan data + sumber peta di balik satu tombol (i), tanpa deret kartu (sudah di Beranda).

import { api } from "/shared/api.js";
import { LABEL_TINGKAT } from "/shared/konstanta.js";
import { buatPeta, kurangiGerak, saatDipilih, terbangKe, tombolSumberPeta } from "/shared/peta-dasar.js";
import {
  angka,
  bukaLembar,
  el,
  ikon,
  keadaanKosong,
  kosongkan,
  lencanaSimulasi,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  umumkan,
  waktuRelatif,
} from "/shared/ui.js";
import {
  aturSkalaBubble,
  beriNamaKlaster,
  buatCluster,
  gelembungMini,
  kelasWarna,
  markerLaporan,
  tandaiTerpilih,
} from "./bubble.js";
import { halamanBeranda } from "./beranda.js";
import { halamanUmpan } from "./umpan.js";

// Lima kota administrasi daratan, sama dengan wilayah.KOTA di backend.
const KOTA = ["Jakarta Pusat", "Jakarta Utara", "Jakarta Barat", "Jakarta Selatan", "Jakarta Timur"];
const CSS_MODUL = "/modules/peta/peta.css";
const MAKS_DAFTAR = 200;
const URUT_PARAH = { rusak: 0, "kurang-baik": 1, selesai: 2 };

/** Keterangan satu baris di daftar: tingkat (+ "dikerjakan") lalu kota. "Belum dikerjakan" tersirat. */
function ketBaris(lap) {
  const keadaan = lap.status === "selesai" ? [] : [LABEL_TINGKAT[lap.tingkat], lap.status === "sedang_dikerjakan" ? "dikerjakan" : null];
  return [...keadaan, lap.kota].filter(Boolean).join(" · ");
}

function grupChip(judul, opsi, terpilih, berubah) {
  return el(
    "fieldset",
    { class: "grup-chip" },
    el("legend", {}, judul),
    opsi.map(([nilai, label]) =>
      el(
        "button",
        {
          type: "button",
          class: "chip",
          "aria-pressed": String(terpilih.has(nilai)),
          onclick: (e) => {
            const tombol = e.currentTarget;
            const nyala = tombol.getAttribute("aria-pressed") !== "true";
            tombol.setAttribute("aria-pressed", String(nyala));
            if (nyala) terpilih.add(nilai);
            else terpilih.delete(nilai);
            berubah();
          },
        },
        label,
      ),
    ),
  );
}

async function tambahBatasKecamatan(peta) {
  try {
    const geojson = await api.get("/api/wilayah");
    window.L.geoJSON(geojson, { className: "batas-kecamatan", interactive: false, fill: false, weight: 1 }).addTo(peta);
  } catch {
    // Data batas belum tersedia (mis. 503): peta tetap dipakai tanpa garis batas.
  }
}

function tombolKaca(namaIkon, label, onclick) {
  return el("button", { type: "button", class: "tombol-bulat", "aria-label": label, title: label, onclick }, ikon(namaIkon));
}

function halamanPeta(mode) {
  return async (wadah) => {
    await muatCssModul(CSS_MODUL);
    const aktif = mode === "aktif";
    const filter = { kota: new Set(), tingkat: new Set() };
    const lebar = matchMedia("(min-width: 900px)");
    let data = [];
    let galatMuat = null;
    let tampilan = lebar.matches ? "daftar" : "ringkas";
    let terpilih = null; // { lap, marker }
    let lembarFilter = null;
    let titikSaya = null;

    const kanvas = el("div", {
      class: "peta-kanvas peta-laporan",
      id: "peta-utama",
      role: "region",
      "aria-label": aktif ? "Peta laporan jalan rusak yang aktif" : "Peta jalan yang sudah diperbaiki",
    });
    const panel = el("section", { class: "panel-peta kaca", "aria-labelledby": "panel-judul" });
    const lencanaFilter = el("span", { class: "lencana-angka", "aria-hidden": "true", hidden: true });
    const tombolFilter = el(
      "button",
      { type: "button", class: "tombol-bulat kaca", "aria-label": "Filter laporan", "aria-haspopup": "dialog", onclick: bukaFilter },
      ikon("sliders-horizontal"),
      lencanaFilter,
    );
    const tombolLokasi = tombolKaca("locate-fixed", "Ke lokasi saya", lokasiSaya);
    const tombolBesar = tombolKaca("plus", "Perbesar peta", () => peta.zoomIn());
    const tombolKecil = tombolKaca("minus", "Perkecil peta", () => peta.zoomOut());

    wadah.append(
      el("h1", { class: "sr-only" }, aktif ? "Peta laporan jalan rusak yang aktif" : "Peta jalan yang sudah diperbaiki"),
      el(
        "div",
        { class: "layar-peta" },
        kanvas,
        el(
          "div",
          { class: "peta-atas" },
          el(
            "nav",
            { class: "jenis-peta kaca", "aria-label": "Jenis peta" },
            el(
              "div",
              { class: "segmen" },
              el("a", { href: "#/peta", "aria-current": aktif ? "page" : null }, "Aktif"),
              el("a", { href: "#/riwayat", "aria-current": aktif ? null : "page" }, "Selesai"),
            ),
          ),
          tombolFilter,
        ),
        el("div", { class: "peta-kontrol kaca", role: "group", "aria-label": "Kontrol peta" }, tombolLokasi, tombolBesar, tombolKecil),
        tombolSumberPeta({ judul: "Tentang peta", isiAwal: keteranganPeta, kelas: "kaca" }),
        // Leaflet bisa dipakai dengan keyboard tetapi tidak memberi tahu tombolnya; petunjuk ini muncul
        // hanya saat peta/penanda difokus lewat keyboard (CSS :has + :focus-visible), dan dibacakan
        // pembaca layar lewat aria-describedby pada wadah peta.
        el(
          "p",
          { class: "petunjuk-keyboard kaca", id: "petunjuk-peta" },
          "Tab: pindah laporan · Panah: geser peta · + / −: perbesar atau perkecil · Enter: buka · Esc: tutup",
        ),
        panel,
      ),
    );

    const peta = buatPeta(kanvas, { kontrol: false, sumber: false });
    kanvas.setAttribute("aria-describedby", "petunjuk-peta");
    aturSkalaBubble(peta, kanvas);
    const pengamatKlaster = beriNamaKlaster(peta);
    const cluster = buatCluster().addTo(peta);
    // Klaster lewat keyboard: Enter memperbesar ke isinya (klik sudah ditangani markercluster).
    cluster.on("clusterkeypress", (e) => {
      const k = e.originalEvent?.key;
      if (k !== "Enter" && k !== " ") return;
      e.originalEvent.preventDefault();
      if (peta.getZoom() >= peta.getMaxZoom()) e.layer.spiderfy();
      else e.layer.zoomToBounds({ padding: [48, 48] });
    });
    tambahBatasKecamatan(peta);

    const perbaruiZoom = () => {
      tombolBesar.disabled = peta.getZoom() >= peta.getMaxZoom();
      tombolKecil.disabled = peta.getZoom() <= peta.getMinZoom();
    };
    peta.on("zoomend", perbaruiZoom);
    perbaruiZoom();
    peta.on("click", () => terpilih && lepasPilihan());

    const saatTombol = (e) => {
      if (e.key === "Escape" && terpilih && !document.querySelector("dialog[open]")) lepasPilihan({ fokusKePenanda: true });
    };
    document.addEventListener("keydown", saatTombol);
    window.addEventListener(
      "hashchange",
      () => {
        document.removeEventListener("keydown", saatTombol);
        pengamatKlaster.disconnect();
        peta.stop();
        peta.remove();
      },
      { once: true },
    );

    // --- Panel ----------------------------------------------------------------------------------

    function judulPanel(teks) {
      return el("h2", { id: "panel-judul", tabindex: "-1" }, teks);
    }

    function adaSimulasi() {
      return data.some((l) => l.simulasi);
    }

    /** Kepala panel: judul (fokus program) + lencana SIMULASI bila ada data contoh + aksi di kanan. */
    function kepalaPanel(judul, { sub = null, kanan = null, simulasi = adaSimulasi() } = {}) {
      return el(
        "div",
        { class: "panel-kepala" },
        el(
          "div",
          { class: "panel-judul" },
          el("div", { class: "panel-judul-baris" }, judulPanel(judul), simulasi ? lencanaSimulasi() : null),
          sub ? el("p", {}, sub) : null,
        ),
        kanan,
      );
    }

    /** Isi lembar (i): arti tiap bentuk penanda + catatan data; sumber peta ditambahkan peta-dasar.js. */
    function keteranganPeta() {
      const baris = (contoh, teks) => el("li", {}, el("div", { class: "baris" }, contoh, el("span", { class: "baris-isi" }, teks)));
      const contohSimulasi = gelembungMini({ tingkat: "rusak" });
      contohSimulasi.classList.add("simulasi");
      return [
        el(
          "ul",
          { class: "grup keterangan-peta", "aria-label": "Keterangan penanda" },
          baris(gelembungMini({ tingkat: "rusak" }), "Rusak"),
          baris(gelembungMini({ tingkat: "kurang_baik" }), "Kurang baik"),
          baris(gelembungMini({ status: "sedang_dikerjakan" }, { netral: true }), "Sedang dikerjakan"),
          baris(gelembungMini({ status: "selesai" }), "Sudah diperbaiki"),
          adaSimulasi() ? baris(contohSimulasi, "Data SIMULASI, bukan laporan warga") : null,
        ),
        el("p", { class: "redup" }, "Hanya laporan yang sudah diperiksa AI atau Admin yang tampil di peta."),
      ];
    }

    function hitung() {
      const n = (f) => data.filter(f).length;
      return {
        total: data.length,
        rusak: n((l) => l.status !== "selesai" && l.tingkat === "rusak"),
        kurang: n((l) => l.status !== "selesai" && l.tingkat !== "rusak"),
        sedang: n((l) => l.status === "sedang_dikerjakan" || l.status === "tindak_lanjut"),
      };
    }

    function legenda(h) {
      const item = (contoh, jumlah, teks, nada) =>
        el("li", { "data-nada": nada }, contoh, el("strong", {}, angka(jumlah)), " ", el("span", {}, teks));
      const isi = aktif
        ? [
            item(gelembungMini({ tingkat: "rusak" }), h.rusak, "rusak", "rusak"),
            item(gelembungMini({ tingkat: "kurang_baik" }), h.kurang, "kurang baik", "kurang-baik"),
            h.sedang ? item(gelembungMini({ status: "sedang_dikerjakan" }, { netral: true }), h.sedang, "dikerjakan", "dikerjakan") : null,
          ]
        : [item(gelembungMini({ status: "selesai" }), h.total, "selesai", "selesai")];
      return el("ul", { class: "legenda-peta", "aria-label": "Keterangan warna peta" }, isi);
    }

    function judulRingkas(h) {
      if (galatMuat) return "Peta gagal dimuat";
      if (data === null) return "Memuat laporan…";
      return aktif ? `${angka(h.total)} laporan aktif` : `${angka(h.total)} jalan sudah diperbaiki`;
    }

    function gambarRingkas() {
      const h = hitung();
      panel.append(
        kepalaPanel(judulRingkas(h), {
          kanan:
            galatMuat || !data.length
              ? null
              : el(
                  "button",
                  { type: "button", class: "lembut kecil ganti-tampilan", "aria-expanded": "false", onclick: () => ganti("daftar") },
                  ikon("list"),
                  "Daftar",
                ),
        }),
      );
      if (galatMuat) {
        panel.append(
          el("p", { class: "redup", role: "alert" }, `${galatMuat} Periksa koneksi, lalu coba lagi.`),
          el("div", { class: "baris-aksi penuh" }, el("button", { type: "button", class: "lembut", onclick: muat }, ikon("refresh-cw"), "Coba lagi")),
        );
        return;
      }
      if (data.length) panel.append(legenda(h));
      else panel.append(el("p", { class: "redup" }, filterAktif() ? "Tidak ada laporan untuk filter ini." : aktif ? "Belum ada laporan aktif di peta." : "Belum ada jalan yang selesai diperbaiki."));
    }

    function urutParah() {
      return [...data].sort((a, b) => URUT_PARAH[kelasWarna(a)] - URUT_PARAH[kelasWarna(b)] || b.jumlah_dukungan - a.jumlah_dukungan);
    }

    function gambarDaftar() {
      const h = hitung();
      panel.append(
        kepalaPanel(judulRingkas(h), {
          kanan: lebar.matches
            ? null
            : el("button", { type: "button", class: "lembut kecil ganti-tampilan", "aria-expanded": "true", onclick: () => ganti("ringkas") }, ikon("map"), "Peta"),
        }),
      );
      if (galatMuat) {
        panel.append(el("p", { class: "redup", role: "alert" }, galatMuat), el("button", { type: "button", class: "lembut", onclick: muat }, ikon("refresh-cw"), "Coba lagi"));
        return;
      }
      if (data.length) panel.append(legenda(h));
      const urut = urutParah().slice(0, MAKS_DAFTAR);
      panel.append(
        urut.length
          ? el(
              "ul",
              { class: "grup daftar-peta", "aria-label": "Daftar laporan sesuai filter" },
              urut.map((lap) =>
                el(
                  "li",
                  {},
                  el(
                    "a",
                    { class: "baris", href: `#/laporan/${encodeURIComponent(lap.nomor)}` },
                    gelembungMini(lap),
                    el(
                      "span",
                      { class: "baris-isi" },
                      el("span", { class: "baris-judul" }, lap.kecamatan || lap.nomor, lap.simulasi ? el("span", { class: "sr-only" }, " (SIMULASI)") : null),
                      el("span", { class: "baris-ket" }, ketBaris(lap)),
                    ),
                    ikon("chevron-right", { kelas: "chevron" }),
                  ),
                ),
              ),
            )
          : keadaanKosong({
              ikon: "map-pin",
              judul: filterAktif() ? "Tidak ada laporan untuk filter ini" : "Belum ada laporan",
              teks: filterAktif() ? "Ubah atau atur ulang filter." : null,
              tingkat: "h3",
            }),
      );
    }

    async function gambarPratinjau() {
      const { lap } = terpilih;
      const gambar = el("div", { class: "pratinjau-foto", "aria-hidden": "true" }, ikon("images"));
      const tanggal = el("span", { hidden: true }, ikon("clock"), el("span", {}));
      panel.append(
        kepalaPanel(lap.kecamatan || lap.nomor, {
          sub: [lap.kota, lap.nomor].filter(Boolean).join(" · "),
          simulasi: false,
          kanan: el(
            "button",
            { type: "button", class: "tombol-bulat tutup", "aria-label": "Tutup pratinjau", onclick: () => lepasPilihan({ fokusKePenanda: true }) },
            ikon("x"),
          ),
        }),
        el(
          "div",
          { class: "pratinjau" },
          gambar,
          el(
            "div",
            { class: "pratinjau-isi" },
            el("div", { class: "deret-lencana" }, lap.status !== "selesai" ? lencanaTingkat(lap.tingkat) : null, lencanaStatus(lap.status), lap.simulasi ? lencanaSimulasi() : null),
            el(
              "p",
              { class: "pratinjau-meta" },
              el("span", {}, ikon("users"), lap.jumlah_dukungan ? `${angka(lap.jumlah_dukungan)} mendukung` : "Belum ada dukungan"),
              tanggal,
            ),
          ),
        ),
        el("a", { href: `#/laporan/${encodeURIComponent(lap.nomor)}`, class: "tombol utama penuh" }, "Lihat detail", ikon("chevron-right")),
      );
      try {
        const d = await api.get(`/api/laporan/${encodeURIComponent(lap.nomor)}`);
        if (terpilih?.lap !== lap) return;
        const foto = d.foto.find((f) => f.jenis === (lap.status === "selesai" ? "sesudah" : "bukti")) || d.foto[0];
        if (foto) {
          kosongkan(gambar);
          gambar.append(el("img", { src: foto.url, alt: "", loading: "lazy", decoding: "async" }));
        }
        tanggal.lastChild.textContent = waktuRelatif(d.dibuat_pada);
        tanggal.hidden = false;
      } catch {
        // pratinjau tetap berguna tanpa foto
      }
    }

    function gambarPanel({ fokus = false } = {}) {
      kosongkan(panel);
      panel.dataset.tampilan = tampilan;
      if (tampilan === "pratinjau" && terpilih) gambarPratinjau();
      else if (tampilan === "daftar") gambarDaftar();
      else gambarRingkas();
      if (fokus) panel.querySelector("#panel-judul")?.focus({ preventScroll: true });
    }

    function ganti(baru) {
      if (terpilih) {
        tandaiTerpilih(terpilih.marker, false);
        terpilih = null;
      }
      tampilan = baru;
      gambarPanel({ fokus: true });
    }

    function pilih(lap, marker) {
      if (terpilih) tandaiTerpilih(terpilih.marker, false);
      terpilih = { lap, marker };
      tandaiTerpilih(marker, true);
      tampilan = "pratinjau";
      gambarPanel({ fokus: true });
      // Geser peta supaya gelembung terpilih tetap terlihat di atas panel (bukan tertutup).
      const tinggiPanel = lebar.matches ? 0 : panel.getBoundingClientRect().height;
      const geserX = lebar.matches ? -(panel.getBoundingClientRect().width / 2) : 0;
      const titik = peta.project(marker.getLatLng()).add([geserX, tinggiPanel / 2 - 24]);
      peta.panTo(peta.unproject(titik), { animate: !kurangiGerak() });
    }

    function lepasPilihan({ fokusKePenanda = false } = {}) {
      if (!terpilih) return;
      const { marker } = terpilih;
      tandaiTerpilih(marker, false);
      terpilih = null;
      tampilan = lebar.matches ? "daftar" : "ringkas";
      gambarPanel();
      if (fokusKePenanda) marker.getElement()?.focus({ preventScroll: true });
    }

    // --- Filter -----------------------------------------------------------------------------------

    function filterAktif() {
      return filter.kota.size + filter.tingkat.size;
    }

    function teksTampilkan() {
      return galatMuat ? "Tutup" : `Tampilkan ${angka(data.length)} ${aktif ? "laporan" : "jalan"}`;
    }

    function bukaFilter() {
      const tombolTampil = el("button", { type: "button", class: "utama besar penuh" }, teksTampilkan());
      const tombolAtur = el("button", { type: "button", class: "polos penuh" }, "Atur ulang filter");
      const ubah = async () => {
        await muat();
        tombolTampil.textContent = teksTampilkan();
      };
      lembarFilter = bukaLembar({
        judul: "Filter",
        isi: [
          grupChip("Wilayah", KOTA.map((k) => [k, k]), filter.kota, ubah),
          grupChip("Tingkat kerusakan", Object.entries(LABEL_TINGKAT), filter.tingkat, ubah),
        ],
        aksi: [tombolTampil, tombolAtur],
        saatTutup: () => {
          lembarFilter = null;
        },
      });
      tombolTampil.addEventListener("click", () => lembarFilter?.tutup());
      tombolAtur.addEventListener("click", async () => {
        filter.kota.clear();
        filter.tingkat.clear();
        for (const c of lembarFilter.dialog.querySelectorAll(".chip")) c.setAttribute("aria-pressed", "false");
        await ubah();
      });
    }

    // --- Lokasi saya -----------------------------------------------------------------------------

    function lokasiSaya() {
      if (!navigator.geolocation) {
        umumkan("Perangkat ini tidak bisa memberi lokasi.", { nada: "galat" });
        return;
      }
      tombolLokasi.setAttribute("aria-busy", "true");
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          tombolLokasi.removeAttribute("aria-busy");
          const titik = [coords.latitude, coords.longitude];
          titikSaya?.remove();
          titikSaya = window.L.layerGroup([
            window.L.circle(titik, { radius: coords.accuracy, className: "akurasi-saya", interactive: false }),
            window.L.circleMarker(titik, { radius: 7, className: "titik-saya", interactive: false }),
          ]).addTo(peta);
          terbangKe(peta, titik, 16);
        },
        () => {
          tombolLokasi.removeAttribute("aria-busy");
          umumkan("Lokasi tidak bisa dipakai. Izinkan akses lokasi atau geser peta secara manual.", { nada: "galat" });
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      );
    }

    // --- Data -------------------------------------------------------------------------------------

    let permintaan = 0;
    async function muat() {
      const ke = ++permintaan;
      const q = new URLSearchParams({ mode });
      if (filter.kota.size) q.set("kota", [...filter.kota].join(","));
      if (filter.tingkat.size) q.set("tingkat", [...filter.tingkat].join(","));
      lencanaFilter.hidden = !filterAktif();
      lencanaFilter.textContent = String(filterAktif());
      tombolFilter.setAttribute("aria-label", filterAktif() ? `Filter laporan, ${filterAktif()} aktif` : "Filter laporan");
      let hasil;
      try {
        hasil = await api.get(`/api/peta?${q}`);
      } catch (galat) {
        if (ke !== permintaan) return;
        // Kosongkan titik lama supaya peta tidak menampilkan hasil filter sebelumnya (review PR #20).
        cluster.clearLayers();
        data = [];
        galatMuat = galat.message;
        terpilih = null;
        tampilan = lebar.matches ? "daftar" : "ringkas";
        gambarPanel();
        umumkan(galat.message, { nada: "galat" });
        return;
      }
      if (ke !== permintaan) return; // abaikan jawaban lama bila filter sudah berubah lagi
      galatMuat = null;
      data = hasil;
      cluster.clearLayers();
      cluster.addLayers(
        data.map((lap) => {
          const marker = markerLaporan(lap);
          saatDipilih(marker, () => pilih(lap, marker));
          return marker;
        }),
      );
      if (terpilih && !data.some((l) => l.nomor === terpilih.lap.nomor)) terpilih = null;
      if (tampilan === "pratinjau" && !terpilih) tampilan = lebar.matches ? "daftar" : "ringkas";
      if (tampilan !== "pratinjau") gambarPanel();
    }

    panel.append(kepalaPanel("Memuat laporan…", { simulasi: false }));
    await muat();
  };
}

export const rute = [
  { jalur: "#/beranda", judul: "Beranda", menu: true, peran: null, tampil: halamanBeranda },
  { jalur: "#/peta", judul: "Peta", menu: true, peran: null, tampil: halamanPeta("aktif") },
  { jalur: "#/riwayat", judul: "Riwayat perbaikan", menu: false, peran: null, tampil: halamanPeta("riwayat") },
  { jalur: "#/umpan", judul: "Laporan warga", menu: false, peran: null, tampil: halamanUmpan },
];
