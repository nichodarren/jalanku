-- CR #120 R9 (replikasi JakLapor "Simpan" + Aktivitas "Ditandai"): laporan yang ditandai pengguna.
-- Hanya pemilik tanda yang melihatnya. Ikut terhapus bersama laporan (CASCADE) dan bersama akun
-- (pelanggan AkunDihapus di layanan.py).
CREATE TABLE laporan_tanda (
  laporan_id  INTEGER NOT NULL REFERENCES laporan(id) ON DELETE CASCADE,
  pengguna_id INTEGER NOT NULL,
  waktu       TEXT NOT NULL,
  PRIMARY KEY (laporan_id, pengguna_id)
);

CREATE INDEX laporan_tanda_pengguna ON laporan_tanda (pengguna_id, waktu);
