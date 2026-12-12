// Langkah 1 halaman #/lapor: pilih 1–3 foto, baca GPS, kompres, pratinjau AI (US-03, US-04). Pemilik: M3.
// Kontrak: POST /api/ai/periksa (foto tidak disimpan server).

import { api } from "/shared/api.js";
import { LABEL_TINGKAT } from "/shared/konstanta.js";
import { el, kosongkan } from "/shared/ui.js";
import { bacaGpsExif } from "./exif.js";
import { kompresFoto } from "./foto.js";

const MAKS_FOTO = 3;

function teksHasil(foto) {
  if (foto.memproses) return ["", "Memeriksa foto..."];
  if (foto.galatPeriksa) {
    return ["admin", `Foto belum bisa diperiksa: ${foto.galatPeriksa} Laporan tetap bisa dikirim.`];
  }
  const { keputusan, kelas, confidence, alasan } = foto.ai;
  const yakin = confidence === null ? "" : ` (keyakinan AI ${Math.round(confidence * 100)}%)`;
  if (keputusan === "terima") return ["terima", `Terdeteksi ${LABEL_TINGKAT[kelas] || kelas}${yakin}. ${alasan}`];
  if (keputusan === "tolak") return ["tolak", `Jalan terlihat baik${yakin}. ${alasan}`];
  return ["admin", alasan];
}

/** `daftar` dipakai bersama dengan halaman induk; `lanjut()` dipanggil bila foto sudah siap. */
export function langkahFoto(daftar, lanjut) {
  const pesan = el("p", { class: "galat", role: "alert" });
  const wadahFoto = el("ul", { class: "pl-daftar", "aria-live": "polite" });
  const input = el("input", { id: "pl-foto", type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true });
  const bagianInput = el("div", {}, el("label", { for: "pl-foto" }, "Ambil atau pilih foto jalan (1 sampai 3)"), input);

  function gambar() {
    kosongkan(wadahFoto);
    daftar.forEach((foto, i) => {
      const [jenis, teks] = teksHasil(foto);
      wadahFoto.append(
        el(
          "li",
          { class: "kartu pl-item" },
          foto.url ? el("img", { class: "pl-foto", src: foto.url, alt: `Foto ${i + 1}` }) : null,
          el(
            "div",
            { class: "pl-isi" },
            el("p", { class: `pl-hasil ${jenis}` }, teks),
            el(
              "button",
              {
                type: "button",
                class: "pl-sekunder",
                "aria-label": `Hapus foto ${i + 1}`,
                onclick: () => {
                  if (foto.url) URL.revokeObjectURL(foto.url);
                  daftar.splice(daftar.indexOf(foto), 1);
                  gambar();
                  input.focus();
                },
              },
              "Hapus foto",
            ),
          ),
        ),
      );
    });
    bagianInput.hidden = daftar.length >= MAKS_FOTO;
  }

  async function proses(foto, berkas) {
    try {
      foto.gps = await bacaGpsExif(berkas); // wajib dari berkas asli: kompresi membuang EXIF
      foto.blob = await kompresFoto(berkas);
    } catch (galat) {
      const posisi = daftar.indexOf(foto);
      if (posisi >= 0) daftar.splice(posisi, 1);
      pesan.textContent = galat.message;
      gambar();
      return;
    }
    if (!daftar.includes(foto)) return; // sudah dihapus pengguna selagi diproses
    foto.url = URL.createObjectURL(foto.blob);
    gambar();
    const isi = new FormData();
    isi.append("foto", foto.blob, "foto.jpg");
    try {
      foto.ai = await api.post("/api/ai/periksa", isi);
    } catch (galat) {
      foto.galatPeriksa = galat.message;
    }
    foto.memproses = false;
    gambar();
  }

  input.addEventListener("change", () => {
    const berkas = [...input.files];
    input.value = "";
    pesan.textContent = "";
    const muat = MAKS_FOTO - daftar.length;
    if (berkas.length > muat) pesan.textContent = `Maksimal ${MAKS_FOTO} foto per laporan.`;
    for (const satu of berkas.slice(0, muat)) {
      const foto = { memproses: true, blob: null, url: null, gps: null, ai: null, galatPeriksa: null };
      daftar.push(foto);
      proses(foto, satu);
    }
    gambar();
  });

  const tombolLanjut = el(
    "button",
    {
      type: "button",
      onclick: () => {
        if (!daftar.length) pesan.textContent = "Tambahkan minimal 1 foto jalan.";
        else if (daftar.some((f) => f.memproses)) pesan.textContent = "Tunggu pemeriksaan foto selesai.";
        else {
          pesan.textContent = "";
          lanjut();
        }
      },
    },
    "Lanjut ke lokasi",
  );

  const bagian = el(
    "section",
    {},
    el("h2", { tabindex: "-1" }, "1 dari 3: Foto jalannya"),
    el(
      "div",
      { class: "kartu" },
      el("p", { class: "pl-tebal" }, "Tips memotret supaya mudah diperiksa:"),
      el(
        "ul",
        {},
        el("li", {}, "Potret dari jarak 1 sampai 3 meter, kamera mengarah ke permukaan jalan."),
        el("li", {}, "Pastikan kerusakan terlihat jelas dan memenuhi sebagian besar foto."),
        el("li", {}, "Hindari wajah orang dan pelat nomor kendaraan."),
      ),
    ),
    wadahFoto,
    bagianInput,
    pesan,
    el("div", { class: "pl-aksi" }, tombolLanjut),
  );
  gambar();
  return bagian;
}
