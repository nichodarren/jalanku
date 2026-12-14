# Modul `akun` (AKN)

| | |
|---|---|
| **Pemilik** | M2 (lihat CODEOWNERS) |
| **Tanggung jawab** | Pengguna, peran, sesi (cookie httpOnly), daftar + verifikasi email + masuk dengan password (argon2id), hapus akun. |
| **Requirement** | FR-AKN-01..04, NFR-SEC-04, NFR-PRI-03 |
| **Story** | US-01 (8), US-02 (3) |
| **Boleh bergantung pada** | core |
| **Tabel milik modul** | akun_pengguna, akun_sesi, akun_token, akun_gagal_masuk |
| **Kejadian** | Menerbitkan `AkunDihapus`. |
| **Frontend** | `app/jalanku/web/modules/akun/` |

## Antarmuka publik

Hanya nama di `__all__` pada [`__init__.py`](__init__.py). Tanda tangan terkunci di `app/kontrak/modul.json`; endpoint di `app/kontrak/openapi.json` (lihat juga `/api/docs` saat server jalan). Mengubah yang sudah ada = change request (issue template *Change request*); menambah sesuatu yang opsional cukup PR biasa + `python -m jalanku kontrak --tulis`.

## Mencoba alur akun (US-01)

Di halaman Akun (`#/masuk`), daftar dengan nama tampilan, email, password, dan persetujuan privasi.
Buka tautan email dan tekan **Verifikasi akun** untuk membuka sesi terverifikasi. Akun yang sudah masuk
tetapi belum terverifikasi bisa meminta email baru. Semua tautan akun itu habis setelah verifikasi pertama.
Tautan berlaku 24 jam. Pengiriman yang gagal dapat dicoba kembali lewat **Kirim ulang tautan verifikasi**.

Atur `JALANKU_URL_DASAR` agar tautan mengarah ke alamat aplikasi. Untuk SMTP gunakan `JALANKU_SMTP_HOST`,
`JALANKU_SMTP_PORT`, `JALANKU_EMAIL_PENGIRIM`, dan kredensial SMTP dari konfigurasi server.
Di mode dev tanpa SMTP, tautan tampil di log lokal. Gunakan alamat SIMULASI seperti `warga@uji.test`.
Test API mengganti pengirim email dengan pengirim tiruan.

Port dari `jalanku-v0@65db419` karya Yosua: `app/jalanku/auth.py`, `app/jalanku/mailer.py`,
`app/jalanku/web/js/views/akun.js`, `app/tests/unit/test_auth.py`, dan `app/tests/integration/test_api_akun.py`.
UI akun mengenali perpindahan dari `#/lapor` ke `#/masuk` untuk kembali sesudah login.
Pengalihan awal dari form laporan dikoordinasikan dengan M3, perintah CLI peran dengan M1,
dan pengujian penerimaan lintas halaman dengan QA.

## Batasan keamanan yang diketahui

Dicatat dari review PR #79.

- **Celah waktu di `masuk` (sudah ditutup).** Untuk email yang tidak dikenal atau akun tanpa password,
  `POST /api/akun/masuk` tetap menjalankan argon2 sekali terhadap hash dummy acak (`_auth._HASH_DUMMY`), sehingga
  lama respons tidak lagi membedakan email terdaftar dari yang tidak. Tebakan yang cocok dengan hash dummy tetap
  ditolak. Test: `tests/test_auth.py`.
- **Enumerasi akun lewat `daftar` (dibiarkan demi UX).** `POST /api/akun/daftar` menjawab 409 "Email sudah
  terdaftar." untuk email yang sudah ada, jadi siapa pun bisa mengetahui apakah sebuah email punya akun JalanKu.
  Pesan itu dipertahankan supaya warga langsung tahu harus masuk, bukan menunggu email yang tidak datang
  (keputusan bersama tech lead). Endpoint `daftar` belum dibatasi per IP.
- **`ip_hash` tanpa garam.** Tabel `akun_gagal_masuk` menyimpan SHA-256 dari alamat IP tanpa garam. Ruang alamat
  IPv4 kecil, jadi hash ini bisa dibalik dengan mencoba semua alamat. Hash ini bukan anonimisasi; ia hanya
  menghindari menyimpan IP mentah. Baris yang lebih lama dari 15 menit dihapus saat ada percobaan masuk berikutnya.

## Pekerjaan

- [x] US-01: daftar dan verifikasi email, token sekali pakai disimpan sebagai hash.
- [x] US-01: masuk dengan password argon2id; rate limit 10 gagal per IP per 15 menit (NFR-SEC-03).
- [x] US-01: CLI `python -m jalanku peran EMAIL admin|petugas|pelapor [--instansi ID]` (FR-AKN-03), disambungkan M1 di `__main__.py`: instansi dicek lewat `wilayah.ambil_instansi`, lalu `ubah_peran`.
- [x] US-02: hapus akun → hapus identitas, akhiri semua sesi, terbitkan `AkunDihapus`
- [x] Frontend `web/modules/akun/`: form daftar/masuk/verifikasi; masuk cepat hanya muncul bila `/api/dev/masuk` ada.

## Hapus akun (US-02)

`DELETE /api/akun/saya` (tombol **Hapus akun saya** di `#/masuk`, dengan konfirmasi dua langkah) hanya untuk
pelapor. Dalam satu transaksi, baris `akun_pengguna` diganti tombstone: nama `Akun dihapus`, email
`dihapus-<id>@dihapus.invalid` (TLD cadangan RFC 2606, tidak pernah terkirim), `password_hash`, `instansi_id`, dan
`setuju_privasi_pada` dikosongkan, `dihapus_pada` diisi. Semua sesi dan token pengguna itu dihapus dan cookie
dibersihkan. Setelah commit, `AkunDihapus(pengguna_id)` diterbitkan: modul `laporan` memutus `pelapor_id` dan
menghapus dukungan, modul `notifikasi` menghapus kabar dan pengaturan. Email yang sama boleh didaftarkan ulang
dan mendapat id baru.

Baris tidak di-DELETE karena SQLite bisa memakai ulang id terbesar untuk pendaftar baru, padahal id lama masih
dirujuk `laporan_timeline` (dilindungi rantai hash) dan tabel modul lain.

Batasan yang disepakati:
- Tidak meminta ulang password: kontrak `DELETE` tanpa request body, dan akun masuk cepat dev tidak punya password.
  Perlindungan: sesi aktif, header CSRF, konfirmasi dua langkah di UI.
- Akun petugas dan Admin tidak bisa dihapus sendiri (403). Belum ada perintah CLI untuk menghapus akun staf.
- `terbitkan()` mencatat galat pelanggan ke log tanpa menggagalkan penghapusan. Bila pelanggan gagal, rujukan
  di modul lain tetap menunjuk ke tombstone yang tidak berisi identitas.

Test: `tests/test_hapus_akun.py` dan `app/tests/penerimaan/test_us02_hapus_akun.py`.

## Cara kerja di modul ini

```bash
cd app
python -m pytest jalanku/modules/akun     # test modul ini saja
python -m pytest tests/arsitektur        # batas modul & kontrak
python -m jalanku contoh-data            # data SIMULASI di DB lokal
python -m jalanku jalan --reload         # http://localhost:8000, dokumentasi API di /api/docs
```

Aturan: jangan mengimpor isi dalam modul lain (`from jalanku.modules.X.layanan import ...` ❌), jangan query tabel modul lain, dan file migrasi yang sudah di-merge tidak boleh diedit.
