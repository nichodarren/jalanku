// Frontend modul moderasi: #/admin (US-12 antrean + verifikasi/tolak/gabung, US-13 banding di atas,
// US-14 paket penerusan, US-21 koreksi tingkat). Pemilik: M5. Kontrak: GET /api/admin/antrean,
// POST /api/admin/laporan/{nomor}/verifikasi|tolak|gabung|tingkat, GET /api/admin/laporan/{nomor}/paket.
// Diport dari jalanku-v0 app/jalanku/web/js/views/admin.js (tab Antrean, karya Yosua), disesuaikan:
// field skema ItemAntreanKeluaran, paket penerusan tampil setelah verifikasi + bisa diambil per nomor,
// warna lewat moderasi.css (CSP), dan hanya impor dari /shared/. Tab Kinerja AI (M4) & Instansi (Should)
// tidak ikut diport.
// Des 2026: tampilan memakai sistem desain bersama (kartu, lencana, catatan, lembar). Form tolak, paket,
// dan koreksi tampil di lembar supaya kartu tetap ringkas; setelah keputusan, fokus pindah ke laporan
// berikutnya (layar ahli, bukan wizard).
// CR #120: segmen Verifikasi | Tindak lanjut. Validasi tindak lanjut petugas ada di validasi.js.

import { api } from "/shared/api.js";
import { LABEL_TINGKAT } from "/shared/konstanta.js";
import {
  angka,
  bukaLembar,
  catatan,
  el,
  formatWaktu,
  ikon,
  keadaanKosong,
  kosongkan,
  muatCssModul,
  tandaiSibuk,
  tungguDengan,
  umumkan,
} from "/shared/ui.js";
import { muatTindakLanjut } from "./validasi.js";

const CSS_MODUL = "/modules/moderasi/moderasi.css";
const MIN_ALASAN = 5; // BR-03: sama dengan laporan.ubah_status
const POLA_NOMOR = "[Jj][Kk]-\\d{5}";
const LABEL_KELAS = { baik: "Baik", kurang_baik: "Kurang baik", rusak: "Rusak" };
const LABEL_KEPUTUSAN = { terima: "diterima", tolak: "ditolak", admin: "perlu Admin" };

function persen(nilai) {
  return typeof nilai === "number" ? `${Math.round(nilai * 100)}%` : "-";
}

function ringkasAi(hasil) {
  if (!hasil) return "AI tidak menilai foto ini.";
  if (!hasil.kelas) return hasil.alasan || "Model AI tidak aktif.";
  const kelas = LABEL_KELAS[hasil.kelas] || hasil.kelas;
  const keputusan = LABEL_KEPUTUSAN[hasil.keputusan] || hasil.keputusan || "-";
  return `AI: ${kelas} (yakin ${persen(hasil.confidence)}, mirip jalan ${persen(hasil.kemiripan)}), ${keputusan}.`;
}

function tampilkanGalat(wadah, teks) {
  kosongkan(wadah);
  wadah.append(catatan("galat", el("p", {}, teks)));
}

/** Teks tautan keluar: kata terakhir + ikon ↗ tidak boleh terpisah baris. */
function teksTautanLuar(teks) {
  const i = teks.lastIndexOf(" ");
  return [
    i > 0 ? teks.slice(0, i + 1) : "",
    el("span", { class: "tanpa-putus" }, i > 0 ? teks.slice(i + 1) : teks, ikon("arrow-up-right", { kelas: "kecil", label: "(membuka tab baru)" })),
  ];
}

/** Isi lembar paket penerusan (US-14): teks siap salin + tautan kanal resmi, tanpa identitas pelapor. */
function isiPaket(paket) {
  const id = `paket-${paket.nomor}`;
  const teks = el("textarea", { id, class: "teks-paket", readonly: true, rows: "9" }, paket.teks);
  return el(
    "div",
    { class: "tumpuk" },
    el(
      "p",
      {},
      "Kirim ringkasan ini ke kanal resmi ",
      el("a", { href: paket.kanal_url, target: "_blank", rel: "noopener noreferrer" }, teksTautanLuar(paket.kanal_nama)),
      ` (${paket.instansi_id}). Identitas pelapor tidak disertakan.`,
    ),
    el("div", { class: "isian" }, el("label", { for: id }, "Ringkasan"), teks),
    el(
      "button",
      {
        type: "button",
        class: "utama besar penuh",
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(paket.teks);
            umumkan("Paket disalin.");
          } catch {
            teks.select();
            umumkan("Salin manual: teks sudah dipilih.", { nada: "info" });
          }
        },
      },
      ikon("copy"),
      "Salin paket",
    ),
  );
}

async function bukaPaket(nomor, { saatTutup = null } = {}) {
  const paket = await api.get(`/api/admin/laporan/${encodeURIComponent(nomor)}/paket`);
  bukaLembar({ judul: `Paket penerusan ${paket.nomor}`, isi: [isiPaket(paket)], saatTutup });
}

function bukaFoto(src, judul, keterangan) {
  bukaLembar({
    judul,
    isi: [el("img", { src, alt: judul, class: "foto-besar" }), el("p", { class: "redup" }, keterangan)],
  });
}

/** Lembar tolak: alasan wajib (BR-03, terlihat oleh pelapor) + label opsional untuk data latih AI. */
function bukaTolak(item, jalankan, fokusAntrean) {
  const id = `alasan-${item.nomor}`;
  const alasan = el("textarea", {
    id,
    name: "alasan",
    rows: "3",
    required: true,
    minlength: "5",
    maxlength: "200",
    // Tanpa ini pesan custom validity menempel: browser memblokir submit berikutnya sebelum onsubmit jalan.
    oninput: (e) => e.currentTarget.setCustomValidity(""),
  });
  alasan.setAttribute("aria-describedby", `${id}-bantuan`);
  const label = el(
    "select",
    { id: `label-${item.nomor}`, name: "label" },
    el("option", { value: "" }, "Tidak perlu label"),
    el("option", { value: "bukan_jalan" }, "Bukan foto jalan"),
    el("option", { value: "baik" }, "Jalan tampak baik"),
  );
  const pesan = el("div", { role: "alert" });
  const tombol = el("button", { type: "submit", class: "bahaya utama besar penuh" }, ikon("circle-x"), "Tolak laporan");
  const form = el(
    "form",
    { class: "tumpuk" },
    el(
      "div",
      { class: "isian" },
      el("label", { for: id }, "Alasan penolakan"),
      alasan,
      el("p", { class: "bantuan", id: `${id}-bantuan` }, `Wajib, ${MIN_ALASAN}–200 karakter. Pelapor akan membaca alasan ini.`),
    ),
    el("div", { class: "isian" }, el("label", { for: `label-${item.nomor}` }, "Label untuk data latih AI (opsional)"), label),
    pesan,
    tombol,
  );
  // Batal: fokus kembali ke tombol Tolak (pembuka). Berhasil: kartunya hilang, fokus ke laporan berikutnya.
  const lembar = bukaLembar({ judul: `Tolak laporan ${item.nomor}`, isi: [form], saatTutup: fokusAntrean });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const isi = alasan.value.trim();
    if (isi.length < MIN_ALASAN) {
      alasan.setCustomValidity(`Alasan minimal ${MIN_ALASAN} karakter.`);
      alasan.reportValidity();
      return;
    }
    alasan.setCustomValidity("");
    jalankan(tombol, pesan, {
      aksi: () =>
        api.post(`/api/admin/laporan/${encodeURIComponent(item.nomor)}/tolak`, {
          alasan: isi,
          label: label.value || null,
        }),
      sukses: `${item.nomor} ditolak. Alasannya tampil untuk pelapor.`,
      sebelumMuat: () => lembar.tutup(),
    });
  });
}

/** Lembar ambil paket untuk laporan yang sudah terverifikasi (tidak ada lagi di antrean). */
function bukaAmbilPaket() {
  const input = el("input", {
    id: "nomor-paket",
    name: "nomor",
    required: true,
    placeholder: "JK-00001",
    pattern: POLA_NOMOR,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
  });
  const pesan = el("div", { role: "alert" });
  const hasil = el("div", {});
  const tombol = el("button", { type: "submit", class: "utama besar penuh" }, "Ambil paket");
  const form = el(
    "form",
    { class: "tumpuk" },
    el("div", { class: "isian" }, el("label", { for: "nomor-paket" }, "Nomor laporan terverifikasi"), input),
    pesan,
    tombol,
  );
  bukaLembar({ judul: "Ambil paket penerusan", isi: [form, hasil] });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    kosongkan(hasil);
    const pulihkan = tandaiSibuk(tombol, "Memuat…");
    try {
      const nomor = input.value.trim().toUpperCase();
      const paket = await api.get(`/api/admin/laporan/${encodeURIComponent(nomor)}/paket`);
      hasil.append(el("h3", { class: "judul-paket" }, `Paket ${paket.nomor}`), isiPaket(paket));
      hasil.querySelector("textarea")?.focus();
    } catch (galat) {
      tampilkanGalat(pesan, galat.message);
    } finally {
      pulihkan();
    }
  });
}

/** US-21: koreksi tingkat laporan terverifikasi (sudah tidak ada di antrean, jadi lewat nomor). */
function bukaKoreksi() {
  const nomor = el("input", {
    id: "nomor-koreksi",
    name: "nomor",
    required: true,
    placeholder: "JK-00001",
    pattern: POLA_NOMOR,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
  });
  const tingkat = el(
    "select",
    { id: "tingkat-koreksi", name: "tingkat", required: true },
    el("option", { value: "rusak" }, LABEL_TINGKAT.rusak),
    el("option", { value: "kurang_baik" }, LABEL_TINGKAT.kurang_baik),
  );
  const alasan = el("textarea", {
    id: "alasan-koreksi",
    name: "alasan",
    rows: "3",
    required: true,
    minlength: "5",
    maxlength: "200",
    oninput: (e) => e.currentTarget.setCustomValidity(""),
  });
  alasan.setAttribute("aria-describedby", "alasan-koreksi-bantuan");
  const pesan = el("div", { role: "alert" });
  const tombol = el("button", { type: "submit", class: "utama besar penuh" }, "Simpan koreksi");
  const form = el(
    "form",
    { class: "tumpuk" },
    el("p", { class: "redup" }, "Untuk laporan yang sudah terverifikasi. Koreksi tercatat di jejak audit laporan."),
    el("div", { class: "isian" }, el("label", { for: "nomor-koreksi" }, "Nomor laporan"), nomor),
    el("div", { class: "isian" }, el("label", { for: "tingkat-koreksi" }, "Tingkat yang benar"), tingkat),
    el(
      "div",
      { class: "isian" },
      el("label", { for: "alasan-koreksi" }, "Alasan koreksi"),
      alasan,
      el("p", { class: "bantuan", id: "alasan-koreksi-bantuan" }, `Wajib, ${MIN_ALASAN}–200 karakter.`),
    ),
    pesan,
    tombol,
  );
  const lembar = bukaLembar({ judul: "Koreksi tingkat kerusakan", isi: [form] });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    const isi = alasan.value.trim();
    if (isi.length < MIN_ALASAN) {
      alasan.setCustomValidity(`Alasan minimal ${MIN_ALASAN} karakter.`);
      alasan.reportValidity();
      return;
    }
    alasan.setCustomValidity("");
    const pulihkan = tandaiSibuk(tombol, "Menyimpan…");
    try {
      const no = nomor.value.trim().toUpperCase();
      const hasil = await api.post(`/api/admin/laporan/${encodeURIComponent(no)}/tingkat`, {
        tingkat: tingkat.value,
        alasan: isi,
      });
      lembar.tutup();
      umumkan(`Tingkat ${hasil.nomor} kini ${LABEL_TINGKAT[hasil.tingkat] || hasil.tingkat}.`);
    } catch (galat) {
      pulihkan();
      tampilkanGalat(pesan, galat.message);
    }
  });
}

function barisAlat(namaIkon, judul, onclick) {
  return el(
    "button",
    { type: "button", class: "baris", onclick },
    el("span", { class: "petak-ikon" }, ikon(namaIkon)),
    el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judul)),
    ikon("chevron-right", { kelas: "chevron" }),
  );
}

function kartuAntrean(item, { muatUlang, fokusAntrean }) {
  const pesan = el("div", { role: "alert" });
  const tombolKartu = [];

  /** Satu keputusan Admin: kunci tombol kartu, kirim, umumkan, lalu muat ulang antrean. */
  async function jalankan(tombol, wadahPesan, { aksi, sukses, sebelumMuat = null, setelah = null }) {
    kosongkan(wadahPesan);
    for (const b of tombolKartu) b.disabled = true;
    const pulihkan = tandaiSibuk(tombol, "Memproses…");
    let hasil;
    try {
      hasil = await aksi();
    } catch (galat) {
      pulihkan();
      for (const b of tombolKartu) b.disabled = false;
      tampilkanGalat(wadahPesan, galat.message);
      return;
    }
    umumkan(sukses);
    sebelumMuat?.();
    await muatUlang({ fokus: !setelah });
    if (setelah) {
      try {
        await setelah(hasil);
      } catch (galat) {
        // Keputusan sudah tersimpan; hanya paketnya yang gagal dimuat (bisa diambil lewat "Ambil paket").
        umumkan(`Paket penerusan belum bisa dimuat: ${galat.message}`, { nada: "galat" });
        fokusAntrean();
      }
    }
  }

  const verifikasi = (tingkat, namaIkon) => {
    const tombol = el(
      "button",
      {
        type: "button",
        class: "tombol-putusan",
        // Keping glyph status (warna + bentuk) membedakan dua tombol verifikasi, bukan tint kuning yang sama.
        "data-nada": tingkat === "rusak" ? "rusak" : "kurang-baik",
        onclick: () =>
          jalankan(tombol, pesan, {
            aksi: () => api.post(`/api/admin/laporan/${encodeURIComponent(item.nomor)}/verifikasi`, { tingkat: tingkat }),
            sukses: `${item.nomor} terverifikasi sebagai ${LABEL_TINGKAT[tingkat]}.`,
            setelah: () => bukaPaket(item.nomor, { saatTutup: fokusAntrean }),
          }),
      },
      el("i", { "aria-hidden": "true" }, ikon(tingkat === "rusak" ? "seru" : "minus")),
      `Verifikasi: ${LABEL_TINGKAT[tingkat]}`,
    );
    tombolKartu.push(tombol);
    return tombol;
  };

  const gabung = (dup) => {
    const tombol = el(
      "button",
      {
        type: "button",
        class: "lembut",
        onclick: () =>
          jalankan(tombol, pesan, {
            aksi: () => api.post(`/api/admin/laporan/${encodeURIComponent(item.nomor)}/gabung`, { induk_nomor: dup.nomor }),
            sukses: `${item.nomor} digabung ke ${dup.nomor}.`,
          }),
      },
      ikon("merge"),
      `Gabung ke ${dup.nomor}`,
    );
    tombolKartu.push(tombol);
    return tombol;
  };

  const tolak = el("button", { type: "button", class: "bahaya", onclick: () => bukaTolak(item, jalankan, fokusAntrean) }, ikon("circle-x"), "Tolak laporan");
  tombolKartu.push(tolak);

  const foto = item.foto.map((f, i) => {
    const judul = `Foto ${i + 1} laporan ${item.nomor}`;
    const keterangan = ringkasAi(f.hasil_ai);
    return el(
      "figure",
      { class: "foto-mod" },
      el(
        "button",
        { type: "button", class: "foto-mod-tombol", "aria-label": `Perbesar foto ${i + 1}`, onclick: () => bukaFoto(f.url, judul, keterangan) },
        el("img", { src: f.url, alt: judul, loading: "lazy" }),
      ),
      el("figcaption", {}, ikon("sparkles", { kelas: "kecil" }), keterangan),
    );
  });

  return el(
    "article",
    { class: item.banding ? "kartu-mod banding" : "kartu-mod", "aria-labelledby": `judul-${item.nomor}` },
    el(
      "h2",
      { id: `judul-${item.nomor}`, tabindex: "-1" },
      el("a", { href: `#/laporan/${encodeURIComponent(item.nomor)}`, class: "nomor" }, item.nomor),
      item.banding ? el("span", { class: "lencana-banding" }, ikon("rotate-ccw"), "Banding") : null,
    ),
    el(
      "div",
      { class: "kartu-mod-meta" },
      el("span", {}, ikon("map-pin", { kelas: "kecil" }), `Kec. ${item.kecamatan || "-"}, ${item.kota || "-"}`),
      el("span", {}, ikon("clock", { kelas: "kecil" }), `Masuk ${formatWaktu(item.dibuat_pada)}`),
    ),
    item.banding ? catatan("peringatan", el("p", {}, "Pelapor tidak setuju dengan penolakan AI.")) : null,
    foto.length ? el("div", { class: "galeri-mod" }, foto) : el("p", { class: "redup" }, "Tanpa foto bukti."),
    item.keterangan ? el("div", { class: "keterangan-mod" }, el("h3", {}, "Keterangan pelapor"), el("p", {}, item.keterangan)) : null,
    item.duplikat.length
      ? catatan(
          "info",
          el(
            "p",
            {},
            "Kemungkinan duplikat dalam 25 m: ",
            item.duplikat.map((d, i) => [
              i ? ", " : "",
              el("a", { href: `#/laporan/${encodeURIComponent(d.nomor)}` }, d.nomor),
              ` (${d.jarak_m} m)`,
            ]),
          ),
        )
      : null,
    pesan,
    el("div", { class: "aksi-mod" }, verifikasi("rusak", "triangle-alert"), verifikasi("kurang_baik", "circle-minus"), item.duplikat.map((d) => gabung(d)), tolak),
  );
}

async function halamanAdmin(wadah) {
  await muatCssModul(CSS_MODUL);
  const info = el("p", { class: "ringkas-antrean" });
  const daftar = el("div", { class: "daftar-mod" });

  /** Setelah keputusan: fokus ke laporan berikutnya (atau keadaan kosong), bukan hilang ke <body>. */
  function fokusAntrean() {
    if (document.querySelector("dialog[open]")) return;
    const sasaran = daftar.querySelector(".kartu-mod h2") || daftar.querySelector(".kosong h2") || wadah.querySelector("h1");
    if (!sasaran) return;
    if (!sasaran.hasAttribute("tabindex")) sasaran.setAttribute("tabindex", "-1");
    sasaran.focus();
  }

  const daftarTl = el("div", { class: "daftar-mod", hidden: true });
  const jumlahTl = el("span", { class: "lencana-segmen", hidden: true });
  const tabVerifikasi = el("button", { type: "button", "aria-pressed": "true" }, "Verifikasi");
  const tabTl = el("button", { type: "button", "aria-pressed": "false" }, "Tindak lanjut", jumlahTl);
  function pilih(tl) {
    tabVerifikasi.setAttribute("aria-pressed", String(!tl));
    tabTl.setAttribute("aria-pressed", String(tl));
    daftar.hidden = tl;
    info.hidden = tl;
    daftarTl.hidden = !tl;
  }
  async function muatTl(opsi) {
    const n = await muatTindakLanjut(daftarTl, opsi);
    jumlahTl.textContent = String(n);
    jumlahTl.hidden = !n;
  }
  tabVerifikasi.addEventListener("click", () => pilih(false));
  tabTl.addEventListener("click", () => {
    pilih(true);
    muatTl();
  });

  wadah.append(
    el(
      "header",
      { class: "kepala-halaman" },
      el("h1", {}, "Antrean"),
    ),
    el("div", { class: "segmen segmen-antrean", role: "group", "aria-label": "Jenis antrean" }, tabVerifikasi, tabTl),
    info,
    daftar,
    daftarTl,
    el(
      "section",
      { class: "bagian alat-admin", "aria-labelledby": "judul-alat-admin" },
      el("h2", { class: "judul-bagian", id: "judul-alat-admin" }, "Alat lain"),
      el(
        "ul",
        { class: "grup" },
        el("li", {}, barisAlat("send", "Ambil paket penerusan", bukaAmbilPaket)),
        el("li", {}, barisAlat("pencil", "Koreksi tingkat kerusakan", bukaKoreksi)),
      ),
    ),
  );

  let permintaan = 0;
  async function muat({ fokus = false } = {}) {
    const ke = ++permintaan;
    let antrean;
    try {
      antrean = await tungguDengan(daftar, api.get("/api/admin/antrean"), { jumlah: 2 });
    } catch (galat) {
      if (ke !== permintaan) return;
      kosongkan(daftar);
      info.textContent = "";
      daftar.append(
        catatan(
          "galat",
          el("p", {}, `Antrean gagal dimuat: ${galat.message}`),
          el("button", { type: "button", class: "lembut kecil", onclick: () => muat({ fokus: true }) }, ikon("refresh-cw"), "Coba lagi"),
        ),
      );
      return;
    }
    if (ke !== permintaan) return;
    kosongkan(daftar);
    const banding = antrean.filter((i) => i.banding).length;
    info.textContent = antrean.length
      ? `${angka(antrean.length)} menunggu verifikasi${banding ? `, ${angka(banding)} banding` : ""}`
      : "";
    if (antrean.length) {
      for (const item of antrean) daftar.append(kartuAntrean(item, { muatUlang: muat, fokusAntrean }));
    } else {
      daftar.append(
        keadaanKosong({
          ikon: "circle-check",
          judul: "Antrean kosong",
          teks: "Semua laporan sudah diperiksa.",
        }),
      );
    }
    if (fokus) fokusAntrean();
  }
  await Promise.all([muat(), muatTl()]);
}

export const rute = [
  {
    jalur: "#/admin",
    judul: "Antrean",
    menu: true,
    peran: ["admin"],
    tampil: halamanAdmin,
  },
];
