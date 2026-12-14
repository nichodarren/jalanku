// Frontend modul wilayah: #/admin/instansi (US-26 kanal resmi instansi, khusus Admin). Pemilik: M2.
// Kontrak: GET /api/instansi -> InstansiKeluaran[]; PATCH /api/admin/instansi/{id} {kanal_nama, kanal_url}.
// Satu form per instansi. Label membungkus input (tanpa id ganda), DOM lewat el() tanpa innerHTML (CSP).
import { api } from "/shared/api.js";
import { catatan, el, ikon, kosongkan, tandaiSibuk } from "/shared/ui.js";

// Pemeriksaan di browser hanya membantu; server tetap menolak tautan selain http/https (400).
const POLA_URL = "https?://\\S+";

function isian(judul, atribut) {
  return el("label", { class: "isian" }, judul, el("input", { required: true, autocomplete: "off", ...atribut }));
}

function formInstansi(instansi) {
  let terkini = instansi; // nilai terakhir yang tersimpan di server, untuk mendeteksi "tanpa perubahan"
  const tautan = el(
    "a",
    { class: "tombol polos kecil", href: instansi.kanal_url, rel: "noopener noreferrer", target: "_blank" },
    "Buka kanal saat ini",
    ikon("arrow-up-right"),
  );
  const simpan = el("button", { type: "submit", class: "utama" }, "Simpan");
  const pesan = el("div", { role: "status" });
  const form = el(
    "form",
    { class: "kartu lega tumpuk", "aria-label": `Kanal ${instansi.nama_pendek}` },
    el(
      "div",
      { class: "baris instansi-kepala" },
      el("span", { class: "petak-ikon", "data-nada": "netral" }, ikon("building-2")),
      el("span", { class: "baris-isi" }, el("h2", { class: "baris-judul" }, instansi.nama_pendek), el("span", { class: "baris-ket" }, instansi.kota ?? "Semua wilayah (Dinas provinsi)")),
    ),
    isian("Nama kanal", { name: "kanal_nama", maxlength: 120, value: instansi.kanal_nama }),
    isian("Tautan kanal (http:// atau https://)", {
      name: "kanal_url", type: "url", inputmode: "url", maxlength: 300, pattern: POLA_URL, value: instansi.kanal_url,
    }),
    pesan,
    el("div", { class: "baris-aksi instansi-aksi" }, tautan, simpan),
  );
  const tulis = (nada, teks) => {
    kosongkan(pesan);
    pesan.append(catatan(nada, el("p", {}, teks)));
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (simpan.disabled) return;
    const isi = Object.fromEntries(new FormData(form));
    if (isi.kanal_nama.trim() === terkini.kanal_nama && isi.kanal_url.trim() === terkini.kanal_url) {
      tulis("info", "Tidak ada perubahan.");
      return;
    }
    const pulihkan = tandaiSibuk(simpan, "Menyimpan…");
    kosongkan(pesan);
    try {
      const baru = await api.patch(`/api/admin/instansi/${encodeURIComponent(instansi.id)}`, isi);
      terkini = baru;
      tautan.setAttribute("href", baru.kanal_url);
      tulis("sukses", "Kanal tersimpan.");
    } catch (galat) {
      tulis("galat", galat.message);
    } finally {
      pulihkan();
    }
  });
  return form;
}

export const rute = [
  {
    jalur: "#/admin/instansi",
    judul: "Kanal resmi instansi",
    menu: true,
    peran: ["admin"],
    async tampil(wadah) {
      const bagian = el(
        "section",
        { class: "tumpuk lega instansi" },
        el(
          "header",
          { class: "kepala-halaman" },
          el("h1", {}, "Kanal resmi instansi"),
          el("p", {}, "Ubah nama dan tautan kanal resmi tiap instansi tanpa rilis kode. Tautan wajib diawali http:// atau https://."),
        ),
      );
      wadah.append(bagian);
      let daftar;
      try {
        daftar = await api.get("/api/instansi");
      } catch (galat) {
        if (bagian.isConnected) {
          bagian.append(el("p", { class: "galat", role: "alert" }, `Daftar instansi gagal dimuat: ${galat.message}. Muat ulang halaman.`));
        }
        return;
      }
      // Pengguna bisa pindah halaman sebelum data tiba; jangan menulis ke halaman lain.
      if (bagian.isConnected) bagian.append(el("div", { class: "kisi" }, daftar.map(formInstansi)));
    },
  },
];
