// Label & penanda tampilan untuk istilah resmi proyek (README.id.md, bagian Istilah). Pemilik: M1.
// Nilai kunci = nilai di API/DB. Ubah label boleh lewat PR biasa; ubah kunci = change request.
// Glosarium dikunci: satu istilah untuk satu konsep, ditulis sentence case, sama di semua halaman.

export const LABEL_STATUS = {
  menunggu_verifikasi: "Menunggu verifikasi",
  belum_dikerjakan: "Belum dikerjakan",
  sedang_dikerjakan: "Sedang dikerjakan",
  tindak_lanjut: "Tindak lanjut", // CR #120 (JakLapor): bukti petugas menunggu validasi Admin
  selesai: "Selesai",
  ditolak: "Ditolak",
  digabung: "Digabung",
};

export const LABEL_TINGKAT = { kurang_baik: "Kurang baik", rusak: "Rusak" };

export const LABEL_PELAKU = {
  ai: "AI JalanKu",
  admin: "Admin JalanKu",
  petugas: "Petugas",
  pelapor: "Pelapor",
  sistem: "Sistem",
};

// Satu model konseptual: nada warna + ikon untuk status dan tingkat sama di peta, daftar, detail,
// kabar, layar Admin, dan layar petugas. Warna hanya menguatkan; label teks selalu ikut tampil.
// Glyph polos (tanpa lingkaran) karena lencana menaruhnya di keping bulat berwarna.
// Nada: netral (menunggu/berhenti), dikerjakan (biru), selesai (hijau), rusak (merah), kurang-baik (oranye).
export const TAMPILAN_STATUS = {
  menunggu_verifikasi: { nada: "netral", ikon: "hourglass" },
  belum_dikerjakan: { nada: "netral", ikon: "clock" },
  sedang_dikerjakan: { nada: "dikerjakan", ikon: "wrench" },
  tindak_lanjut: { nada: "dikerjakan", ikon: "send" },
  selesai: { nada: "selesai", ikon: "check" },
  ditolak: { nada: "netral", ikon: "x" },
  digabung: { nada: "netral", ikon: "merge" },
};

export const TAMPILAN_TINGKAT = {
  rusak: { nada: "rusak", ikon: "seru" },
  kurang_baik: { nada: "kurang-baik", ikon: "minus" },
};

// Awalan catatan riwayat untuk estimasi penyelesaian (sama dengan laporan.AWALAN_ESTIMASI di backend).
export const AWALAN_ESTIMASI = "Estimasi selesai: ";

export const PUSAT_JAKARTA = [-6.2, 106.8456];
