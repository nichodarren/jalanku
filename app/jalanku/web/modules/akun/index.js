// Frontend modul akun. Pemilik: M2. Kontrak: /api/akun/* (app/kontrak/openapi.json, /api/docs)
import { api } from "/shared/api.js";
import { el, umumkan } from "/shared/ui.js";
import { halamanPrivasi } from "/modules/akun/privasi.js";

const CSS_MODUL = "/modules/akun/akun.css";

function muatCss() {
  if (!document.querySelector(`link[href="${CSS_MODUL}"]`)) {
    document.head.append(el("link", { rel: "stylesheet", href: CSS_MODUL }));
  }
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

function isian(judul, atribut) {
  return el("label", {}, judul, el("input", { required: true, ...atribut }));
}

// Kotak centang dulu, lalu teks, sebaris (lihat akun.css). `judul` boleh berisi node (mis. tautan).
function centang(atribut, ...judul) {
  return el("label", { class: "centang" }, el("input", { required: true, type: "checkbox", ...atribut }), el("span", {}, ...judul));
}

function formulir(judul, bidang, tombol, kirim) {
  const submit = el("button", { type: "submit" }, tombol);
  const pesan = el("p", { role: "status" });
  const form = el("form", { class: "kartu" }, el("h2", {}, judul), ...bidang, submit, pesan);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const hasil = await kirim(Object.fromEntries(new FormData(form)));
      pesan.textContent = hasil || "";
    } catch (galat) {
      pesan.textContent = galat.message;
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function email(nilai = "") {
  return isian("Email", { name: "email", type: "email", autocomplete: "email", maxlength: 254, value: nilai });
}

function kirimUlang(nilai) {
  return formulir("Kirim ulang tautan verifikasi", [email(nilai)], "Kirim tautan", async (data) =>
    (await api.post("/api/akun/kirim-ulang", data)).detail);
}

function formMasuk() {
  return formulir("Masuk", [email(), isian("Password", {
    name: "password", type: "password", autocomplete: "current-password", maxlength: 128,
  })], "Masuk", async (data) => {
    await api.post("/api/akun/masuk", data);
    sesiBerubah();
  });
}

function formDaftar() {
  muatCss();
  const bidang = [
    isian("Nama tampilan", { name: "nama", maxlength: 40, autocomplete: "nickname" }),
    email(),
    isian("Password (minimal 8 karakter)", {
      name: "password", type: "password", minlength: 8, maxlength: 128, autocomplete: "new-password",
    }),
    // Tab baru supaya isian form tidak hilang saat membaca kebijakan.
    centang({ name: "privasi" }, "Saya menyetujui ",
      el("a", { href: "#/privasi", target: "_blank", rel: "noopener" }, "kebijakan privasi")),
  ];
  return formulir("Daftar akun", bidang, "Daftar", async ({ nama, email, password, privasi }) =>
    (await api.post("/api/akun/daftar", { nama, email, password, setuju_privasi: privasi === "on" })).detail);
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
  const form = el(
    "form",
    { class: "kartu" },
    el("h2", {}, "Masuk cepat (khusus pengembangan)"),
    el("label", { for: "dev-email" }, "Email"),
    email,
    el("label", { for: "dev-peran" }, "Peran"),
    peran,
    el("label", { for: "dev-instansi" }, "Instansi (petugas)"),
    instansi,
    el("p", {}, el("button", { type: "submit" }, "Masuk")),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api.post("/api/dev/masuk", {
        email: email.value,
        peran: peran.value,
        instansi_id: peran.value === "petugas" ? instansi.value : null,
      });
      umumkan("Berhasil masuk.");
      sesiBerubah();
    } catch (galat) {
      umumkan(galat.kode === 404 ? "Masuk cepat tidak tersedia di server ini." : galat.message);
    }
  });
  return form;
}

async function keluar() {
  await api.post("/api/akun/keluar");
  window.dispatchEvent(new Event("jalanku:akun-berubah"));
}

// US-02: dua langkah supaya tidak terhapus karena salah klik. Fokus awal ke "Batal" (pilihan aman).
function bagianHapusAkun() {
  const pesan = el("p", { role: "status" });
  const mulai = el("button", { type: "button" }, "Hapus akun saya");
  const yakin = el("button", { type: "button" }, "Ya, hapus permanen");
  const batal = el("button", { type: "button" }, "Batal");
  const konfirmasi = el(
    "div",
    { hidden: true },
    el("p", {}, "Yakin ingin menghapus akun? Tindakan ini tidak bisa dibatalkan."),
    yakin,
    " ",
    batal,
  );
  mulai.addEventListener("click", () => {
    mulai.hidden = true;
    konfirmasi.hidden = false;
    batal.focus();
  });
  batal.addEventListener("click", () => {
    konfirmasi.hidden = true;
    mulai.hidden = false;
    mulai.focus();
  });
  yakin.addEventListener("click", async () => {
    if (yakin.disabled) return;
    yakin.disabled = true;
    try {
      umumkan((await api.hapus("/api/akun/saya")).detail);
      window.dispatchEvent(new Event("jalanku:akun-berubah"));
    } catch (galat) {
      pesan.className = "galat";
      pesan.textContent = galat.message;
      yakin.disabled = false;
    }
  });
  return el(
    "section",
    { class: "kartu" },
    el("h2", {}, "Hapus akun"),
    el("p", { class: "redup" }, "Nama dan email kamu dihapus. Laporan yang sudah kamu buat tetap ada untuk publik, tetapi tidak lagi terhubung ke identitas apa pun."),
    mulai,
    konfirmasi,
    pesan,
  );
}

export const rute = [
  {
    jalur: "#/masuk",
    judul: "Akun",
    menu: true,
    peran: null,
    tampil(wadah, _param, sesi) {
      if (sesi.pengguna) {
        wadah.append(
          el("section", { class: "kartu" }, el("h1", {}, `Halo, ${sesi.pengguna.nama}`),
            el("p", {}, `Peran: ${sesi.pengguna.peran}`), el("button", { onclick: keluar }, "Keluar")),
        );
        if (!sesi.pengguna.terverifikasi) wadah.append(kirimUlang(sesi.pengguna.email));
        // Akun staf tidak bisa dihapus sendiri (server menjawab 403), jadi tombolnya hanya untuk pelapor.
        if (sesi.pengguna.peran === "pelapor") wadah.append(bagianHapusAkun());
        return;
      }
      const bagian = el("section", {}, el("h1", {}, "Akun"), formMasuk(), formDaftar(), kirimUlang(""));
      wadah.append(bagian);
      // Router memindahkan fokus setelah tampil selesai. Muat opsi dev secara terpisah.
      api.get("/api/openapi.json").then((skema) => {
        if (bagian.isConnected && skema.paths?.["/api/dev/masuk"]?.post) bagian.append(formMasukDev());
      }).catch(() => {
        // Form akun biasa tetap dapat digunakan jika skema tidak tersedia.
      });
    },
  },
  {
    jalur: "#/privasi",
    judul: "Kebijakan privasi",
    menu: false,
    peran: null,
    tampil(wadah) {
      muatCss();
      wadah.append(...halamanPrivasi());
    },
  },
  {
    jalur: "#/verifikasi/:token",
    judul: "Verifikasi email",
    menu: false,
    peran: null,
    tampil(wadah, { token }) {
      wadah.append(formulir("Verifikasi email", [], "Verifikasi akun", async () => {
        await api.post("/api/akun/verifikasi", { token });
        location.replace("#/masuk");
        sesiBerubah();
      }), kirimUlang(""));
    },
  },
];
