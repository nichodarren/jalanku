// Frontend modul wilayah: #/admin/instansi (US-26 kanal resmi instansi, khusus Admin). Pemilik: M2.
// Kontrak: GET /api/instansi -> InstansiKeluaran[]; PATCH /api/admin/instansi/{id} {kanal_nama, kanal_url}.
// Satu form per instansi. Label membungkus input (tanpa id ganda), DOM lewat el() tanpa innerHTML (CSP).
import { api } from "/shared/api.js";
import { el } from "/shared/ui.js";

// Pemeriksaan di browser hanya membantu; server tetap menolak tautan selain http/https (400).
const POLA_URL = "https?://\\S+";

function isian(judul, atribut) {
  return el("label", {}, judul, el("input", { required: true, autocomplete: "off", ...atribut }));
}

function formInstansi(instansi) {
  let terkini = instansi; // nilai terakhir yang tersimpan di server, untuk mendeteksi "tanpa perubahan"
  const tautan = el("a", { href: instansi.kanal_url, rel: "noopener noreferrer", target: "_blank" }, "Buka kanal saat ini");
  const simpan = el("button", { type: "submit" }, "Simpan");
  const pesan = el("p", { role: "status" });
  const form = el(
    "form",
    { class: "kartu", "aria-label": `Kanal ${instansi.nama_pendek}` },
    el("h2", {}, instansi.nama_pendek),
    el("p", { class: "redup" }, instansi.kota ?? "Semua wilayah (Dinas provinsi)"),
    isian("Nama kanal", { name: "kanal_nama", maxlength: 120, value: instansi.kanal_nama }),
    isian("Tautan kanal (http:// atau https://)", {
      name: "kanal_url", type: "url", maxlength: 300, pattern: POLA_URL, value: instansi.kanal_url,
    }),
    el("p", {}, tautan),
    simpan,
    pesan,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (simpan.disabled) return;
    const isi = Object.fromEntries(new FormData(form));
    if (isi.kanal_nama.trim() === terkini.kanal_nama && isi.kanal_url.trim() === terkini.kanal_url) {
      pesan.className = "";
      pesan.textContent = "Tidak ada perubahan.";
      return;
    }
    simpan.disabled = true;
    pesan.className = "";
    pesan.textContent = "Menyimpan...";
    try {
      const baru = await api.patch(`/api/admin/instansi/${encodeURIComponent(instansi.id)}`, isi);
      terkini = baru;
      tautan.setAttribute("href", baru.kanal_url);
      pesan.textContent = "Kanal tersimpan.";
    } catch (galat) {
      pesan.className = "galat";
      pesan.textContent = galat.message;
    } finally {
      simpan.disabled = false;
    }
  });
  return form;
}

export const rute = [
  {
    jalur: "#/admin/instansi",
    judul: "Instansi",
    menu: true,
    peran: ["admin"],
    async tampil(wadah) {
      const bagian = el(
        "section",
        {},
        el("h1", {}, "Kanal resmi instansi"),
        el("p", { class: "redup" }, "Ubah nama dan tautan kanal resmi tiap instansi tanpa rilis kode. Tautan wajib diawali http:// atau https://."),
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
      if (bagian.isConnected) bagian.append(...daftar.map(formInstansi));
    },
  },
];
