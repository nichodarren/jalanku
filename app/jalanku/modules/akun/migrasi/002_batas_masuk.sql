-- Percobaan gagal berlaku lintas worker dan berakhir setelah 15 menit.
CREATE TABLE akun_gagal_masuk (
  ip_hash TEXT NOT NULL,
  waktu TEXT NOT NULL
);
CREATE INDEX akun_gagal_per_ip ON akun_gagal_masuk(ip_hash, waktu);
CREATE INDEX akun_gagal_kedaluwarsa ON akun_gagal_masuk(waktu);
