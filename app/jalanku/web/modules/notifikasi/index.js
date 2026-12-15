// Frontend modul notifikasi: halaman #/kabar (US-25). Pemilik: M1.
// Kontrak data: GET /api/notifikasi, POST /api/notifikasi/{id}/dibaca, GET/PUT /api/notifikasi/pengaturan.
// Jalur rute dipakai modul lain sebagai tautan: jangan diubah.
// Kabar di aplikasi adalah sumber kebenaran; jumlah belum dibaca dikirim ke kerangka (lencana tab Kabar)
// lewat event "jalanku:kabar-berubah".

import { api } from "/shared/api.js";
import { catatan, el, formatWaktu, ikon, keadaanKosong, kosongkan, muatCssModul, tandaiSibuk, tungguDengan, umumkan, waktuRelatif } from "/shared/ui.js";

const CSS_MODUL = "/modules/notifikasi/notifikasi.css";

function kabarkanJumlah(belum) {
  window.dispatchEvent(new CustomEvent("jalanku:kabar-berubah", { detail: { belum } }));
}

function itemKabar(k, saatDibaca) {
  const tandai = () => {
    if (k.dibaca) return;
    k.dibaca = true;
    saatDibaca();
    // Tandai dibaca sambil pindah ke detail; kegagalan tidak menghalangi navigasi.
    api.post(`/api/notifikasi/${k.id}/dibaca`).catch(() => {});
  };
  return el(
    "li",
    { class: k.dibaca ? "kabar" : "kabar baru" },
    el(
      "a",
      { class: "baris", href: `#/laporan/${encodeURIComponent(k.nomor)}`, onclick: tandai },
      el("span", { class: "kabar-titik", "aria-hidden": "true" }),
      el(
        "span",
        { class: "baris-isi" },
        el("span", { class: "kabar-pesan" }, k.dibaca ? null : el("span", { class: "sr-only" }, "Belum dibaca: "), k.pesan),
        el("span", { class: "baris-ket" }, el("span", { class: "nomor" }, k.nomor), " · ", el("time", { datetime: k.waktu, title: formatWaktu(k.waktu) }, waktuRelatif(k.waktu))),
      ),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
  );
}

function sakelar(awal) {
  const kotak = el("input", { type: "checkbox", switch: true, id: "kabar-aktif", checked: awal, "aria-describedby": "kabar-aktif-ket" });
  kotak.addEventListener("change", async () => {
    kotak.disabled = true;
    try {
      const r = await api.put("/api/notifikasi/pengaturan", { aktif: kotak.checked });
      kotak.checked = r.aktif;
      umumkan(r.aktif ? "Kabar perubahan status dinyalakan." : "Kabar perubahan status dimatikan.");
    } catch (galat) {
      kotak.checked = !kotak.checked;
      umumkan(galat.message, { nada: "galat" });
    } finally {
      kotak.disabled = false;
    }
  });
  return el(
    "div",
    { class: "grup" },
    el(
      "label",
      { class: "baris kabar-sakelar", for: "kabar-aktif" },
      el("span", { class: "petak-ikon", "data-nada": "rusak" }, ikon("bell")),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Terima kabar perubahan status"), el("span", { class: "baris-ket", id: "kabar-aktif-ket" }, "Untuk laporan yang Anda buat atau dukung.")),
      kotak,
    ),
  );
}

async function tampilKabar(wadah) {
  await muatCssModul(CSS_MODUL);
  const kepala = el(
    "header",
    { class: "kepala-halaman" },
    el("h1", {}, "Kabar"),
    el("p", {}, "Perubahan status laporan yang Anda buat atau dukung."),
  );
  wadah.append(kepala);
  let kabar;
  let aktif;
  try {
    [kabar, { aktif }] = await tungguDengan(wadah, Promise.all([api.get("/api/notifikasi"), api.get("/api/notifikasi/pengaturan")]));
  } catch (galat) {
    wadah.append(catatan("galat", el("p", {}, `Kabar gagal dimuat: ${galat.message}`)));
    return;
  }
  const isi = el("div", { class: "tumpuk lega" });
  const ringkas = el("p", { class: "redup kabar-ringkas", "aria-live": "polite" });
  wadah.append(el("div", { class: "tumpuk lega" }, sakelar(aktif), isi));

  function gambar() {
    kosongkan(isi);
    const belum = kabar.filter((k) => !k.dibaca);
    const sudah = kabar.filter((k) => k.dibaca);
    kabarkanJumlah(belum.length);
    if (!kabar.length) {
      isi.append(
        keadaanKosong({
          ikon: "bell",
          judul: "Belum ada kabar",
          teks: "Kabar muncul saat laporan yang Anda buat atau dukung berubah status.",
          aksi: el("a", { href: "#/peta", class: "tombol lembut" }, ikon("map"), "Lihat peta laporan"),
        }),
      );
      return;
    }
    ringkas.textContent = belum.length ? `${belum.length} kabar belum dibaca` : "Semua kabar sudah dibaca";
    const tombolSemua = belum.length
      ? el(
          "button",
          {
            type: "button",
            class: "polos kecil",
            onclick: async (e) => {
              const pulihkan = tandaiSibuk(e.currentTarget, "Menandai…");
              const hasil = await Promise.allSettled(belum.map((k) => api.post(`/api/notifikasi/${k.id}/dibaca`)));
              hasil.forEach((h, i) => {
                if (h.status === "fulfilled") belum[i].dibaca = true;
              });
              pulihkan();
              gambar();
              umumkan(hasil.every((h) => h.status === "fulfilled") ? "Semua kabar ditandai dibaca." : "Sebagian kabar belum bisa ditandai.", {
                nada: hasil.every((h) => h.status === "fulfilled") ? "sukses" : "galat",
              });
            },
          },
          ikon("check"),
          "Tandai semua dibaca",
        )
      : null;
    isi.append(el("div", { class: "kabar-atas" }, ringkas, tombolSemua));
    const kelompok = (judul, daftar) =>
      daftar.length
        ? el("section", { class: "bagian" }, el("h2", { class: "judul-bagian" }, judul), el("ul", { class: "grup daftar-kabar" }, daftar.map((k) => itemKabar(k, gambarUlangLencana))))
        : null;
    isi.append(...[kelompok("Belum dibaca", belum), kelompok("Sebelumnya", sudah)].filter(Boolean));
  }

  function gambarUlangLencana() {
    kabarkanJumlah(kabar.filter((k) => !k.dibaca).length);
  }

  gambar();
}

export const rute = [
  {
    jalur: "#/kabar",
    judul: "Kabar",
    menu: true,
    peran: ["pelapor", "petugas", "admin"],
    tampil: tampilKabar,
  },
];
