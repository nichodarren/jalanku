// Frontend modul akun. Pemilik: M2. Kontrak: /api/akun/* (app/kontrak/openapi.json, /api/docs)
// Desain ulang 15 Des 2026 mengikuti halaman Pengaturan iOS: belum masuk = segmen Masuk | Daftar;
// sudah masuk = kartu profil + daftar berkelompok (Laporan Saya, Kabar, alat Admin, Tentang, Keluar, Hapus akun).
// Isian memakai autocomplete dan boleh ditempel (WCAG 3.3.8); kata sandi bisa ditampilkan.
import { api } from "/shared/api.js";
import { bukaLembar, catatan, el, ikon, konfirmasi, kosongkan, muatCssModul, tandaiSibuk, umumkan } from "/shared/ui.js";
import { halamanPrivasi } from "/modules/akun/privasi.js";

const CSS_MODUL = "/modules/akun/akun.css";
const LABEL_PERAN = { pelapor: "Warga", admin: "Admin", petugas: "Petugas" };

function muatCss() {
  return muatCssModul(CSS_MODUL);
}

// Simpan hanya tujuan internal yang didukung saat pengguna datang dari form laporan.
let kembaliKeLaporan = false;
window.addEventListener("hashchange", (e) => {
  if (new URL(e.oldURL).hash === "#/lapor" && location.hash === "#/masuk") kembaliKeLaporan = true;
  else if (location.hash !== "#/masuk") kembaliKeLaporan = false;
});

function sesiBerubah() {
  if (kembaliKeLaporan) {
    kembaliKeLaporan = false;
    location.hash = "#/lapor";
  }
  window.dispatchEvent(new Event("jalanku:akun-berubah"));
}

let nomorIsian = 0;

/** Isian berlabel di atas kolom, dengan teks bantuan yang diikat aria-describedby. */
function isian(judul, atribut, bantuan = null) {
  const id = `akun-${++nomorIsian}`;
  const masukan = el("input", { id, required: true, ...atribut, "aria-describedby": bantuan ? `${id}-bantuan` : null });
  const kolom =
    atribut.type === "password"
      ? el(
          "div",
          { class: "akun-sandi" },
          masukan,
          el(
            "button",
            {
              type: "button",
              class: "tombol-bulat akun-lihat",
              "aria-label": "Tampilkan kata sandi",
              "aria-pressed": "false",
              onclick: (e) => {
                const tampil = masukan.type === "password";
                masukan.type = tampil ? "text" : "password";
                e.currentTarget.setAttribute("aria-pressed", String(tampil));
                e.currentTarget.replaceChildren(ikon(tampil ? "eye-off" : "eye"));
              },
            },
            ikon("eye"),
          ),
        )
      : masukan;
  return el("div", { class: "isian" }, el("label", { for: id }, judul), kolom, bantuan ? el("p", { class: "bantuan", id: `${id}-bantuan` }, bantuan) : null);
}

// Kotak centang dulu, lalu teks, sebaris (lihat akun.css).
function centang(judul, atribut) {
  return el("label", { class: "centang" }, el("input", { required: true, type: "checkbox", ...atribut }), judul);
}

function formulir({ bidang, tombol, kirim, teksSibuk = "Memproses…" }) {
  const submit = el("button", { type: "submit", class: "utama besar penuh" }, tombol);
  const pesan = el("div", { "aria-live": "polite" });
  const form = el("form", { class: "kartu lega akun-form" }, ...bidang, submit, pesan);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    kosongkan(pesan);
    const pulihkan = tandaiSibuk(submit, teksSibuk);
    try {
      const hasil = await kirim(Object.fromEntries(new FormData(form)));
      if (hasil) pesan.append(catatan("sukses", el("p", {}, hasil)));
    } catch (galat) {
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    } finally {
      pulihkan();
    }
  });
  return form;
}

function email(nilai = "") {
  return isian("Email", { name: "email", type: "email", autocomplete: "email", inputmode: "email", maxlength: 254, value: nilai });
}

function formKirimUlang(nilai) {
  return formulir({
    bidang: [email(nilai)],
    tombol: "Kirim tautan verifikasi",
    teksSibuk: "Mengirim…",
    kirim: async (data) => (await api.post("/api/akun/kirim-ulang", data)).detail,
  });
}

function bukaKirimUlang(nilai = "") {
  bukaLembar({
    judul: "Kirim ulang verifikasi",
    isi: [el("p", { class: "redup" }, "Tautan verifikasi akan dikirim lagi ke email yang terdaftar."), formKirimUlang(nilai)],
  });
}

function formMasuk() {
  return formulir({
    bidang: [
      email(),
      isian("Kata sandi", { name: "password", type: "password", autocomplete: "current-password", maxlength: 128 }),
    ],
    tombol: "Masuk",
    teksSibuk: "Masuk…",
    kirim: async (data) => {
      await api.post("/api/akun/masuk", data);
      sesiBerubah();
    },
  });
}

function formDaftar() {
  return formulir({
    bidang: [
      isian("Nama tampilan", { name: "nama", maxlength: 40, autocomplete: "nickname" }, "Tampil di laporan Anda. Boleh nama panggilan."),
      email(),
      isian(
        "Kata sandi",
        { name: "password", type: "password", minlength: 8, maxlength: 128, autocomplete: "new-password" },
        "Minimal 8 karakter.",
      ),
      // Satu span: label .centang berupa flex dengan gap, jadi teks dan tautan harus satu anak.
      // Tab baru supaya isian form tidak hilang saat membaca kebijakan.
      centang(
        el("span", {}, "Saya menyetujui ", el("a", { href: "#/privasi", target: "_blank", rel: "noopener" }, "kebijakan privasi")),
        { name: "privasi" },
      ),
    ],
    tombol: "Buat akun",
    teksSibuk: "Membuat akun…",
    kirim: async ({ nama, email: alamat, password, privasi }) =>
      (await api.post("/api/akun/daftar", { nama, email: alamat, password, setuju_privasi: privasi === "on" })).detail,
  });
}

function formMasukDev() {
  const email = el("input", { id: "dev-email", type: "email", value: "warga@contoh.test", required: true });
  const peran = el(
    "select",
    { id: "dev-peran" },
    el("option", { value: "pelapor" }, "Pelapor"),
    el("option", { value: "admin" }, "Admin"),
    el("option", { value: "petugas" }, "Petugas"),
  );
  const instansi = el("input", { id: "dev-instansi", value: "SUDIN_JP", placeholder: "mis. SUDIN_JP (wajib untuk petugas)" });
  const tombol = el("button", { type: "submit", class: "lembut penuh" }, "Masuk cepat");
  const form = el(
    "form",
    { class: "kartu lega akun-form akun-dev" },
    el("h2", {}, ikon("hard-hat"), "Masuk cepat (khusus pengembangan)"),
    el("p", { class: "redup" }, "Hanya ada di server pengembangan. Jangan dibuka ke internet."),
    el("div", { class: "isian" }, el("label", { for: "dev-email" }, "Email"), email),
    el("div", { class: "isian" }, el("label", { for: "dev-peran" }, "Peran"), peran),
    el("div", { class: "isian" }, el("label", { for: "dev-instansi" }, "Instansi (petugas)"), instansi),
    tombol,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pulihkan = tandaiSibuk(tombol, "Masuk…");
    try {
      await api.post("/api/dev/masuk", {
        email: email.value,
        peran: peran.value,
        instansi_id: peran.value === "petugas" ? instansi.value : null,
      });
      umumkan("Berhasil masuk.");
      sesiBerubah();
    } catch (galat) {
      pulihkan();
      umumkan(galat.kode === 404 ? "Masuk cepat tidak tersedia di server ini." : galat.message, { nada: "galat" });
    }
  });
  return form;
}

async function keluar() {
  try {
    umumkan((await api.post("/api/akun/keluar"))?.detail || "Anda sudah keluar.");
  } finally {
    window.dispatchEvent(new Event("jalanku:akun-berubah"));
  }
}

// US-02: konfirmasi di lembar terpisah; pilihan aman ("Batal") yang difokus lebih dulu.
async function hapusAkun() {
  const ya = await konfirmasi({
    judul: "Hapus akun?",
    pesan:
      "Nama dan email Anda dihapus permanen. Laporan yang sudah Anda buat tetap ada untuk publik, tetapi tidak lagi terhubung ke identitas apa pun. Tindakan ini tidak bisa dibatalkan.",
    ya: "Hapus akun permanen",
    bahaya: true,
  });
  if (!ya) return;
  try {
    umumkan((await api.hapus("/api/akun/saya")).detail);
    window.dispatchEvent(new Event("jalanku:akun-berubah"));
  } catch (galat) {
    umumkan(galat.message, { nada: "galat" });
  }
}

async function bukaTentang() {
  let versi = null;
  try {
    versi = (await api.get("/api/kesehatan")).versi;
  } catch {
    /* versi pelengkap */
  }
  bukaLembar({
    judul: "Tentang JalanKu",
    isi: [
      el("div", { class: "akun-tentang" }, el("img", { src: "/ikon/ikon.svg", alt: "", width: "64", height: "64" }), el("p", { class: "tebal" }, "JalanKu"), el("p", { class: "redup" }, "Jepret lubangnya, kawal perbaikannya.")),
      el("p", {}, "Laporkan jalan rusak di Jakarta cukup dengan foto. AI membantu memeriksa foto, laporan diteruskan ke Sudin Bina Marga kota terkait, dan statusnya bisa dipantau sampai diperbaiki."),
      catatan("peringatan", el("p", {}, "Proyek akademik COMP6100001 Software Engineering, bukan kanal resmi pemerintah. Data pada versi ini sebagian berupa SIMULASI.")),
      el(
        "ul",
        { class: "grup" },
        el("li", {}, el("div", { class: "baris" }, el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Peta")), el("span", { class: "baris-nilai" }, "© kontributor OpenStreetMap"))),
        el("li", {}, el("div", { class: "baris" }, el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Batas wilayah")), el("span", { class: "baris-nilai" }, "© GADM"))),
        el("li", {}, el("div", { class: "baris" }, el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Ikon")), el("span", { class: "baris-nilai" }, "Lucide (ISC)"))),
        versi ? el("li", {}, el("div", { class: "baris" }, el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, "Versi")), el("span", { class: "baris-nilai angka" }, versi))) : null,
      ),
    ],
  });
}

function barisTautan(href, namaIkon, judul, { nada = null, ket = null } = {}) {
  return el(
    "li",
    {},
    el(
      "a",
      { class: "baris", href },
      el("span", { class: "petak-ikon", "data-nada": nada }, ikon(namaIkon)),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judul), ket ? el("span", { class: "baris-ket" }, ket) : null),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
  );
}

function barisTombol(namaIkon, judul, onclick, { nada = "netral" } = {}) {
  return el(
    "li",
    {},
    el(
      "button",
      { type: "button", class: "baris", onclick },
      el("span", { class: "petak-ikon", "data-nada": nada }, ikon(namaIkon)),
      el("span", { class: "baris-isi" }, el("span", { class: "baris-judul" }, judul)),
      ikon("chevron-right", { kelas: "chevron" }),
    ),
  );
}

function inisial(nama) {
  return (nama || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0].toUpperCase())
    .join("");
}

function halamanProfil(wadah, pengguna) {
  const peran = LABEL_PERAN[pengguna.peran] || pengguna.peran;
  const kelompok = (judul, ...baris) =>
    el("section", { class: "bagian" }, judul ? el("h2", { class: "judul-bagian" }, judul) : null, el("ul", { class: "grup" }, ...baris));
  const bagian = [
    el(
      "header",
      { class: "akun-profil" },
      el("span", { class: "akun-avatar", "aria-hidden": "true" }, inisial(pengguna.nama)),
      el("h1", {}, pengguna.nama),
      el("p", { class: "redup" }, pengguna.email),
      el("span", { class: "lencana", "data-nada": "aksen" }, ikon(pengguna.peran === "pelapor" ? "user-round" : "building-2"), pengguna.instansi_id ? `${peran} · ${pengguna.instansi_id}` : peran),
    ),
    pengguna.terverifikasi
      ? null
      : catatan(
          "peringatan",
          el("p", { class: "tebal" }, "Verifikasi email Anda"),
          el("p", {}, "Buka tautan yang dikirim ke email Anda untuk mulai melapor."),
          el("button", { type: "button", class: "lembut kecil", onclick: () => bukaKirimUlang(pengguna.email) }, "Kirim ulang tautan"),
        ),
    kelompok(
      "Laporan",
      barisTautan("#/saya", "clipboard-list", "Laporan Saya"),
      barisTautan("#/kabar", "bell", "Kabar", { nada: "rusak" }),
      barisTautan("#/lapor", "camera", "Laporkan jalan rusak", { nada: "selesai" }),
    ),
    pengguna.peran === "admin"
      ? kelompok("Alat Admin", barisTautan("#/admin", "inbox", "Antrean verifikasi", { nada: "dikerjakan" }), barisTautan("#/admin/instansi", "landmark", "Kanal resmi instansi", { nada: "netral" }), barisTautan("#/admin/ai", "sparkles", "Kinerja AI", { nada: "netral" }))
      : null,
    pengguna.peran === "petugas" ? kelompok("Petugas", barisTautan("#/petugas", "hard-hat", "Tugas wilayah saya", { nada: "dikerjakan" })) : null,
    kelompok(
      "Lainnya",
      barisTautan("#/statistik", "chart-column", "Statistik per Sudin", { nada: "netral" }),
      barisTautan("#/privasi", "shield-check", "Kebijakan privasi", { nada: "netral" }),
      barisTombol("info", "Tentang JalanKu", bukaTentang),
    ),
    kelompok(null, el("li", {}, el("button", { type: "button", class: "baris bahaya", onclick: keluar }, ikon("log-out"), "Keluar"))),
    // Akun staf tidak bisa dihapus sendiri (server menjawab 403), jadi tombolnya hanya untuk pelapor.
    pengguna.peran === "pelapor"
      ? el(
          "section",
          { class: "bagian" },
          el("ul", { class: "grup" }, el("li", {}, el("button", { type: "button", class: "baris bahaya", onclick: hapusAkun }, "Hapus akun"))),
          el("p", { class: "grup-catatan" }, "Laporan Anda tetap tersimpan untuk publik tanpa identitas."),
        )
      : null,
  ];
  wadah.append(...bagian.filter(Boolean)); // append() bawaan mengubah null menjadi teks "null"
}

function halamanTamu(wadah) {
  const isi = el("div", { class: "tumpuk lega" });
  const pilih = (mode) => {
    kosongkan(isi);
    isi.append(mode === "daftar" ? formDaftar() : formMasuk());
    for (const t of segmen.querySelectorAll("button")) t.setAttribute("aria-pressed", String(t.dataset.mode === mode));
    isi.querySelector("input")?.focus({ preventScroll: true });
  };
  const segmen = el(
    "div",
    { class: "segmen akun-segmen", role: "group", "aria-label": "Pilih masuk atau daftar" },
    el("button", { type: "button", "data-mode": "masuk", "aria-pressed": "true", onclick: () => pilih("masuk") }, "Masuk"),
    el("button", { type: "button", "data-mode": "daftar", "aria-pressed": "false", onclick: () => pilih("daftar") }, "Daftar"),
  );
  const bagian = el(
    "section",
    { class: "tumpuk lega" },
    el(
      "header",
      { class: "kepala-halaman akun-kepala" },
      el("img", { class: "akun-logo", src: "/ikon/ikon.svg", alt: "", width: "56", height: "56" }),
      el("h1", {}, "Masuk ke JalanKu"),
      el("p", {}, "Masuk untuk melapor dan memantau laporan Anda. Melihat peta dan statistik tidak perlu akun."),
    ),
    segmen,
    isi,
    el("button", { type: "button", class: "polos", onclick: () => bukaKirimUlang() }, "Belum menerima email verifikasi?"),
  );
  wadah.append(bagian);
  isi.append(formMasuk());
  // Router memindahkan fokus setelah tampil selesai. Muat opsi dev secara terpisah.
  api
    .get("/api/openapi.json")
    .then((skema) => {
      if (bagian.isConnected && skema.paths?.["/api/dev/masuk"]?.post) bagian.append(formMasukDev());
    })
    .catch(() => {
      // Form akun biasa tetap dapat digunakan jika skema tidak tersedia.
    });
}

export const rute = [
  {
    jalur: "#/masuk",
    judul: "Akun",
    menu: true,
    peran: null,
    async tampil(wadah, _param, sesi) {
      await muatCss();
      if (sesi.pengguna) halamanProfil(wadah, sesi.pengguna);
      else halamanTamu(wadah);
    },
  },
  {
    jalur: "#/privasi",
    judul: "Kebijakan privasi",
    menu: false,
    peran: null,
    async tampil(wadah) {
      await muatCss();
      wadah.append(...halamanPrivasi());
    },
  },
  {
    jalur: "#/verifikasi/:token",
    judul: "Verifikasi email",
    menu: false,
    peran: null,
    async tampil(wadah, { token }) {
      await muatCss();
      const tombol = el("button", { type: "button", class: "utama besar penuh" }, "Verifikasi akun");
      const pesan = el("div", { "aria-live": "polite" });
      tombol.addEventListener("click", async () => {
        const pulihkan = tandaiSibuk(tombol, "Memverifikasi…");
        kosongkan(pesan);
        try {
          await api.post("/api/akun/verifikasi", { token });
          umumkan("Email terverifikasi. Selamat datang!");
          location.replace("#/masuk");
          sesiBerubah();
        } catch (galat) {
          pulihkan();
          pesan.append(catatan("galat", el("p", {}, galat.message)));
        }
      });
      wadah.append(
        el(
          "section",
          { class: "kartu lega akun-verifikasi" },
          el("span", { class: "akun-avatar" }, ikon("mail")),
          el("h1", {}, "Verifikasi email"),
          el("p", { class: "redup" }, "Ketuk tombol di bawah untuk mengaktifkan akun Anda."),
          tombol,
          pesan,
          el("button", { type: "button", class: "polos", onclick: () => bukaKirimUlang() }, "Tautan kedaluwarsa? Kirim ulang"),
        ),
      );
    },
  },
];
