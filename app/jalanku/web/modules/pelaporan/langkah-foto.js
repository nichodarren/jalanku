// Langkah 1 halaman #/lapor: pilih 1–3 foto, baca GPS, kompres, pratinjau AI (US-03, US-04). Pemilik: M3.
// Kontrak: POST /api/ai/periksa (foto tidak disimpan server).
// Dua tombol eksplisit ("Ambil foto" membuka kamera belakang, "Pilih dari galeri"); hasil AI ditampilkan
// sebagai saran per foto, bukan vonis; tombol Lanjut menjelaskan alasannya bila belum bisa dipakai.

import { api } from "/shared/api.js";
import { LABEL_TINGKAT } from "/shared/konstanta.js";
import { catatan, el, ikon, kosongkan } from "/shared/ui.js";
import { bacaGpsExif } from "./exif.js";
import { kompresFoto } from "./foto.js";

const MAKS_FOTO = 3;
const JENIS_FOTO = "image/jpeg,image/png,image/webp";

/** Lencana hasil AI per foto: warna + ikon + label. */
function lencanaHasil(foto) {
  if (foto.memproses) {
    return el("span", { class: "lencana" }, el("span", { class: "pemutar kecil", "aria-hidden": "true" }), "Memeriksa foto…");
  }
  if (foto.galatPeriksa) return el("span", { class: "lencana" }, ikon("circle-alert"), "Belum diperiksa AI");
  const { keputusan, kelas } = foto.ai;
  if (keputusan === "terima") {
    const rusak = kelas === "rusak";
    return el("span", { class: "lencana", "data-nada": rusak ? "rusak" : "kurang-baik" }, ikon(rusak ? "triangle-alert" : "circle-minus"), `AI: ${LABEL_TINGKAT[kelas] || kelas}`);
  }
  if (keputusan === "tolak") return el("span", { class: "lencana" }, ikon("circle-check"), "AI: jalan tampak baik");
  return el("span", { class: "lencana" }, ikon("hourglass"), "Akan ditinjau Admin");
}

function teksHasil(foto) {
  if (foto.memproses) return "AI sedang menilai kondisi jalan di foto ini.";
  if (foto.galatPeriksa) return `${foto.galatPeriksa} Laporan tetap bisa dikirim; Admin akan memeriksanya.`;
  return foto.ai.alasan;
}

/** `daftar` dipakai bersama dengan halaman induk; `lanjut()` dipanggil bila foto sudah siap. */
export function langkahFoto(daftar, lanjut) {
  const pesan = el("p", { class: "galat", role: "alert" });
  const wadahFoto = el("ul", { class: "pl-daftar-foto", "aria-label": "Foto yang dipilih" });
  const perkiraan = el("div", { "aria-live": "polite" });
  const inputKamera = el("input", { type: "file", accept: JENIS_FOTO, capture: "environment", class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
  const inputGaleri = el("input", { type: "file", accept: JENIS_FOTO, multiple: true, class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
  const tombolKamera = el("button", { type: "button", class: "utama besar", onclick: () => inputKamera.click() }, ikon("camera"), "Ambil foto");
  const tombolGaleri = el("button", { type: "button", class: "lembut besar", onclick: () => inputGaleri.click() }, ikon("images"), "Pilih dari galeri");
  const sisa = el("p", { class: "redup pl-sisa" });
  const pilihan = el("div", { class: "pl-pilih-foto" }, tombolKamera, tombolGaleri, inputKamera, inputGaleri);
  const tips = el(
    "details",
    { class: "kartu pl-tips", open: true },
    el("summary", {}, ikon("circle-help"), "Tips memotret supaya mudah diperiksa"),
    el(
      "ul",
      {},
      el("li", {}, "Potret dari jarak 1–3 meter, kamera mengarah ke permukaan jalan."),
      el("li", {}, "Pastikan kerusakan terlihat jelas dan memenuhi sebagian besar foto."),
      el("li", {}, "Hindari wajah orang dan pelat nomor kendaraan."),
    ),
  );

  function gambar() {
    kosongkan(wadahFoto);
    daftar.forEach((foto, i) => {
      const gambarFoto = foto.url
        ? el("img", { class: "pl-foto", src: foto.url, alt: `Foto ${i + 1}` })
        : el("div", { class: "pl-foto kosong", "aria-hidden": "true" }, el("span", { class: "pemutar" }));
      wadahFoto.append(
        el(
          "li",
          { class: "pl-foto-baris" },
          gambarFoto,
          el("div", { class: "pl-isi" }, el("p", { class: "tebal" }, `Foto ${i + 1}`), lencanaHasil(foto), el("p", { class: "redup" }, teksHasil(foto))),
          el(
            "button",
            {
              type: "button",
              class: "tombol-bulat pl-hapus",
              "aria-label": `Hapus foto ${i + 1}`,
              onclick: () => {
                if (foto.url) URL.revokeObjectURL(foto.url);
                daftar.splice(daftar.indexOf(foto), 1);
                gambar();
                (daftar.length ? wadahFoto.querySelector(".pl-hapus") : tombolKamera)?.focus();
              },
            },
            ikon("trash-2"),
          ),
        ),
      );
    });
    const penuh = daftar.length >= MAKS_FOTO;
    pilihan.hidden = penuh;
    sisa.textContent = daftar.length
      ? penuh
        ? `Sudah ${MAKS_FOTO} foto, jumlah maksimal per laporan.`
        : `Bisa tambah ${MAKS_FOTO - daftar.length} foto lagi.`
      : "Ambil 1–3 foto jalan yang rusak.";
    tips.open = !daftar.length;
    kosongkan(perkiraan);
    if (daftar.length && daftar.every((f) => !f.memproses)) {
      const keputusan = daftar.map((f) => f.ai?.keputusan);
      perkiraan.append(
        keputusan.includes("terima")
          ? catatan("sukses", el("p", {}, "AI mendeteksi kerusakan. Laporan kemungkinan langsung terverifikasi."))
          : keputusan.every((k) => k === "tolak")
            ? catatan("peringatan", el("p", {}, "AI menilai jalan di foto masih baik. Bila menurut Anda rusak, tetap kirim; Anda bisa meminta peninjauan Admin sekali."))
            : catatan("info", el("p", {}, "Admin JalanKu akan memeriksa foto ini dulu sebelum laporan diteruskan.")),
      );
    }
    perbaruiTombol();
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

  function terima(input) {
    const berkas = [...input.files];
    input.value = "";
    pesan.textContent = "";
    const muat = MAKS_FOTO - daftar.length;
    if (berkas.length > muat) pesan.textContent = `Maksimal ${MAKS_FOTO} foto per laporan; ${berkas.length - muat} foto tidak ditambahkan.`;
    for (const satu of berkas.slice(0, muat)) {
      const foto = { memproses: true, blob: null, url: null, gps: null, ai: null, galatPeriksa: null };
      daftar.push(foto);
      proses(foto, satu);
    }
    gambar();
  }
  inputKamera.addEventListener("change", () => terima(inputKamera));
  inputGaleri.addEventListener("change", () => terima(inputGaleri));

  const tombolLanjut = el("button", { type: "button", class: "utama besar penuh" }, "Lanjut ke lokasi");
  const alasan = el("p", { class: "redup pl-alasan", id: "pl-alasan-foto" });

  function perbaruiTombol() {
    const kurang = !daftar.length ? "Tambahkan minimal 1 foto jalan." : daftar.some((f) => f.memproses) ? "Tunggu pemeriksaan foto selesai." : "";
    tombolLanjut.setAttribute("aria-disabled", String(Boolean(kurang)));
    tombolLanjut.setAttribute("aria-describedby", "pl-alasan-foto");
    alasan.textContent = kurang;
  }

  tombolLanjut.addEventListener("click", () => {
    if (tombolLanjut.getAttribute("aria-disabled") === "true") {
      pesan.textContent = alasan.textContent;
      return;
    }
    pesan.textContent = "";
    lanjut();
  });

  const bagian = el(
    "section",
    { class: "alur-langkah", "aria-labelledby": "pl-judul-foto" },
    el("h2", { id: "pl-judul-foto", tabindex: "-1" }, "Foto jalan yang rusak"),
    el("p", { class: "alur-sub" }, "AI memeriksa setiap foto sebelum Anda mengirim. Foto tidak disimpan sampai laporan dikirim."),
    wadahFoto,
    perkiraan,
    pilihan,
    sisa,
    pesan,
    tips,
    el("div", { class: "alur-aksi" }, alasan, tombolLanjut),
  );
  gambar();
  return bagian;
}
