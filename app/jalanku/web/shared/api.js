// Klien API bersama. Pemilik: M1.
// - Request yang mengubah data otomatis membawa header CSRF X-JalanKu: 1 (lihat core/keamanan.py).
// - Galat dari server ({"detail": "..."}) dilempar sebagai Error dengan pesan Bahasa Indonesia.
// - Koneksi putus (fetch gagal) juga dilempar sebagai GalatApi berbahasa Indonesia (kode 0), bukan
//   "Failed to fetch" bawaan browser.
// - Waktu respons GET terakhir yang berhasil dicatat untuk banner tanpa koneksi ("terakhir dimuat …").

export class GalatApi extends Error {
  constructor(pesan, kode) {
    super(pesan);
    this.kode = kode;
  }
}

export const PESAN_TANPA_KONEKSI = "Tidak ada koneksi internet. Periksa sinyal, lalu coba lagi.";

let dataTerakhir = null;

/** Waktu (Date) respons GET terakhir yang berhasil, atau null bila belum ada. */
export function waktuDataTerakhir() {
  return dataTerakhir;
}

async function kirim(metode, jalur, isi) {
  const opsi = { method: metode, credentials: "same-origin", headers: {} };
  if (metode !== "GET") opsi.headers["X-JalanKu"] = "1";
  if (isi instanceof FormData) {
    opsi.body = isi;
  } else if (isi !== undefined) {
    opsi.headers["Content-Type"] = "application/json";
    opsi.body = JSON.stringify(isi);
  }
  let respons;
  try {
    respons = await fetch(jalur, opsi);
  } catch {
    throw new GalatApi(PESAN_TANPA_KONEKSI, 0);
  }
  if (respons.status === 204) return null;
  const data = await respons.json().catch(() => null);
  if (!respons.ok) {
    const pesan = typeof data?.detail === "string" ? data.detail : "Permintaan tidak bisa diproses.";
    throw new GalatApi(pesan, respons.status);
  }
  if (metode === "GET") dataTerakhir = new Date();
  return data;
}

export const api = {
  get: (jalur) => kirim("GET", jalur),
  post: (jalur, isi) => kirim("POST", jalur, isi),
  put: (jalur, isi) => kirim("PUT", jalur, isi),
  patch: (jalur, isi) => kirim("PATCH", jalur, isi),
  hapus: (jalur) => kirim("DELETE", jalur),
  hapus: (jalur) => kirim("DELETE", jalur),
};
