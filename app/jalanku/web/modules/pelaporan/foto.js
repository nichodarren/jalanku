// Kompres foto di perangkat sebelum diunggah (NFR-PERF-03: maks 1 MB). Pemilik: M3.
// Canvas tidak membawa EXIF, jadi metadata kamera (termasuk lokasi asli) tidak ikut terkirim;
// server juga membuangnya lagi. Diport dari jalanku-v0 app/jalanku/web/js/views/lapor.js (karya Yosua).

const MAKS_BYTE_ASLI = 10 * 1024 * 1024;
const MAKS_BYTE_KIRIM = 1024 * 1024;
const SISI_MAKS = 1600;

export async function kompresFoto(file) {
  if (file.size > MAKS_BYTE_ASLI) throw new Error("Ukuran satu foto maksimal 10 MB.");
  let gambar;
  try {
    gambar = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Berkas bukan gambar yang bisa dibaca. Gunakan foto JPEG, PNG, atau WebP.");
  }
  let skala = Math.min(1, SISI_MAKS / Math.max(gambar.width, gambar.height));
  for (let percobaan = 0; percobaan < 6; percobaan++) {
    const kanvas = document.createElement("canvas");
    kanvas.width = Math.max(1, Math.round(gambar.width * skala));
    kanvas.height = Math.max(1, Math.round(gambar.height * skala));
    const konteks = kanvas.getContext("2d");
    konteks.fillStyle = "#fff"; // PNG/WebP transparan tidak menjadi hitam saat disimpan sebagai JPEG
    konteks.fillRect(0, 0, kanvas.width, kanvas.height);
    konteks.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
    for (const mutu of [0.85, 0.75, 0.65]) {
      const blob = await new Promise((selesai) => kanvas.toBlob(selesai, "image/jpeg", mutu));
      if (blob && blob.size <= MAKS_BYTE_KIRIM) {
        gambar.close();
        return blob;
      }
    }
    skala *= 0.8;
  }
  gambar.close();
  throw new Error("Foto tidak bisa dikecilkan di bawah 1 MB.");
}
