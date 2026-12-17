# Panduan operasional

Cara menjalankan, membackup, dan memulihkan JalanKu di server. Semua perintah dijalankan dari folder `app/`.

> **Status 17 Desember 2026:** belum ada server publik. Yang sudah diuji otomatis di CI adalah container produksi, data yang bertahan setelah restart, dan pemulihan backup ke volume kosong.

## Deploy pertama

Server butuh Docker, disk persisten, dan alamat HTTPS. Cookie masuk hanya dikirim lewat HTTPS di mode `prod`.

1. Salin `.env.example` menjadi `.env`, lalu isi `JALANKU_URL_DASAR` dengan alamat HTTPS publik dan isi SMTP. Tanpa SMTP, pengguna tidak bisa memverifikasi email.
2. Jalankan aplikasi dan backup harian:

   ```bash
   docker compose up -d --build
   ```

3. Siapkan batas kecamatan sekali saja. Datanya disimpan di volume:

   ```bash
   docker compose exec app python -m jalanku.modules.wilayah.data.setup_wilayah
   ```

4. Arahkan reverse proxy atau tunnel HTTPS ke `127.0.0.1:8000`, lalu isi `JALANKU_PROXY_TEPERCAYA` dengan IP proxy yang dilihat container.
5. Cek kesehatan dari luar server:

   ```bash
   curl --fail https://ALAMAT-PUBLIK/api/kesehatan
   ```

6. Daftar lewat aplikasi, verifikasi email, lalu jadikan akun itu Admin:

   ```bash
   docker compose exec app python -m jalanku peran EMAIL admin
   ```

## Backup

Layanan `backup` membuat arsip setiap 24 jam di `/data/backup` dan menyimpan 7 arsip terbaru. Isinya basis data dan semua foto. Arsip memuat email dan hash kata sandi, jadi simpan di tempat yang hanya bisa dibuka pengelola.

Arsip berada di volume yang sama dengan data aslinya. Salin secara berkala ke luar server:

```bash
docker compose cp app:/data/backup ./backup-luar
```

Backup manual:

```bash
docker compose exec app python -m jalanku backup --simpan 7
```

## Pemulihan

`pulihkan` hanya menulis ke folder data yang belum berisi basis data dan foto, jadi data yang ada tidak mungkin tertimpa.

1. Hentikan layanan di server lama bila masih hidup.
2. Di server baru, siapkan `.env` dan bangun image:

   ```bash
   docker compose build
   ```

3. Pulihkan arsip dari folder `backup-luar`:

   ```bash
   docker compose run --rm -v "$PWD/backup-luar:/arsip:ro" app python -m jalanku pulihkan /arsip/NAMA-ARSIP.zip
   ```

4. Jalankan `docker compose up -d`, ulangi langkah batas kecamatan, lalu buka peta dan satu laporan untuk memastikan fotonya tampil.

Setelah pemulihan, sesi masuk dari saat backup ikut kembali.

## Rilis baru

1. Buat backup manual.
2. Ambil tag rilis, lalu jalankan `docker compose up -d --build`. Migrasi basis data berjalan saat aplikasi mulai.
3. Cek `/api/kesehatan`.

Bila rilis bermasalah, kembali ke tag sebelumnya dan pulihkan backup dari langkah 1 ke volume baru.

## Gangguan umum

| Gejala | Yang dicek |
|---|---|
| `/api/kesehatan` tidak menjawab | `docker compose logs app` |
| Lokasi dijawab 503 | Batas kecamatan belum disiapkan (langkah 3 deploy) |
| Email verifikasi tidak sampai | Nilai `JALANKU_SMTP_*` di `.env` |
| Semua pengguna terkena batas percobaan | `JALANKU_PROXY_TEPERCAYA` belum berisi IP proxy |
| Semua laporan masuk ke antrean Admin | Model AI tidak aktif: `curl .../api/ai/info` |
