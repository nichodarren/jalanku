-- CR #120 R11 (replikasi JakLapor): penilaian pelapor setelah laporan Selesai. Satu per laporan.
-- Tanpa kolom pengguna: penilaian selalu milik pelapor laporan itu dan tampil tanpa identitas.
-- Bila laporan dibuka ulang ("Belum beres"), belum ada penilaian (buka ulang ditolak setelah dinilai).
CREATE TABLE laporan_penilaian (
  laporan_id INTEGER PRIMARY KEY REFERENCES laporan(id) ON DELETE CASCADE,
  bintang    INTEGER NOT NULL CHECK (bintang BETWEEN 1 AND 5),
  komentar   TEXT NOT NULL DEFAULT '' CHECK (length(komentar) <= 500),
  waktu      TEXT NOT NULL
);
