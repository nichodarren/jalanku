-- fk: off
-- CR #120 (replikasi JakLapor/JAKI): status baru 'tindak_lanjut', keterangan sampai 2000 karakter, dan kolom baru
-- (estimasi, alamat, detail alamat, visibilitas, waktu pernyataan). SQLite tidak bisa mengubah CHECK lewat ALTER, jadi
-- tabel dibangun ulang (prosedur 12 langkah SQLite). Penanda baris pertama membuat runner mematikan foreign key selama
-- migrasi ini; tanpa itu DROP TABLE laporan menghapus berantai foto, riwayat, dan dukungan (ON DELETE CASCADE).

CREATE TABLE laporan_baru (
  id                     INTEGER PRIMARY KEY,
  nomor                  TEXT NOT NULL UNIQUE,
  pelapor_id             INTEGER,
  lat                    REAL NOT NULL,
  lon                    REAL NOT NULL,
  akurasi_gps            REAL,
  sumber_lokasi          TEXT NOT NULL CHECK (sumber_lokasi IN ('exif', 'gps', 'manual')),
  kota                   TEXT,
  kecamatan              TEXT,
  instansi_id            TEXT NOT NULL,
  status                 TEXT NOT NULL CHECK (status IN ('menunggu_verifikasi', 'belum_dikerjakan',
                           'sedang_dikerjakan', 'tindak_lanjut', 'selesai', 'ditolak', 'digabung')),
  tingkat                TEXT CHECK (tingkat IS NULL OR tingkat IN ('kurang_baik', 'rusak')),
  keterangan             TEXT NOT NULL DEFAULT '' CHECK (length(keterangan) <= 2000),
  diperiksa_oleh         TEXT CHECK (diperiksa_oleh IS NULL OR diperiksa_oleh IN ('ai', 'admin')),
  keputusan_ai           TEXT CHECK (keputusan_ai IS NULL OR keputusan_ai IN
                           ('terverifikasi', 'ditolak', 'perlu_admin', 'tidak_aktif')),
  versi_model            TEXT,
  label_akhir            TEXT CHECK (label_akhir IS NULL OR label_akhir IN ('baik', 'kurang_baik', 'rusak', 'bukan_jalan')),
  induk_id               INTEGER REFERENCES laporan(id),
  banding_pada           TEXT,
  simulasi               INTEGER NOT NULL DEFAULT 0,
  dibuat_pada            TEXT NOT NULL,
  diverifikasi_pada      TEXT,
  mulai_dikerjakan_pada  TEXT,
  selesai_pada           TEXT,
  diubah_pada            TEXT NOT NULL,
  -- baru (CR #120)
  tindak_lanjut_pada     TEXT,                                    -- petugas mengirim tindak lanjut (menunggu validasi)
  estimasi_selesai       TEXT,                                    -- tanggal target dari petugas (YYYY-MM-DD)
  alamat                 TEXT,                                    -- alamat jalan dari koordinat (Nominatim/OSM)
  detail_alamat          TEXT NOT NULL DEFAULT '' CHECK (length(detail_alamat) <= 100),  -- patokan dari pelapor
  visibilitas            TEXT NOT NULL DEFAULT 'publik' CHECK (visibilitas IN ('publik', 'privat')),
  pernyataan_pada        TEXT                                     -- waktu pelapor mencentang pernyataan kebenaran
);

INSERT INTO laporan_baru (
  id, nomor, pelapor_id, lat, lon, akurasi_gps, sumber_lokasi, kota, kecamatan, instansi_id, status, tingkat,
  keterangan, diperiksa_oleh, keputusan_ai, versi_model, label_akhir, induk_id, banding_pada, simulasi, dibuat_pada,
  diverifikasi_pada, mulai_dikerjakan_pada, selesai_pada, diubah_pada
)
SELECT
  id, nomor, pelapor_id, lat, lon, akurasi_gps, sumber_lokasi, kota, kecamatan, instansi_id, status, tingkat,
  keterangan, diperiksa_oleh, keputusan_ai, versi_model, label_akhir, induk_id, banding_pada, simulasi, dibuat_pada,
  diverifikasi_pada, mulai_dikerjakan_pada, selesai_pada, diubah_pada
FROM laporan;

DROP TABLE laporan;
ALTER TABLE laporan_baru RENAME TO laporan;

CREATE INDEX laporan_status ON laporan (status);
CREATE INDEX laporan_instansi ON laporan (instansi_id, status);
CREATE INDEX laporan_pelapor ON laporan (pelapor_id);
