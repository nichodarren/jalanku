# Modul `pelaporan` (PEL)

| | |
|---|---|
| **Pemilik** | M3 (lihat CODEOWNERS) |
| **Tanggung jawab** | Alur warga: kirim laporan (orkestrasi wilayah → duplikat → ai → laporan), pratinjau lokasi, dukung, laporan saya. |
| **Requirement** | FR-PEL-01..07, BR-02, NFR-USA-01, NFR-PERF-03, NFR-SAF-01 |
| **Story** | US-03 (8), US-04 (5), US-09 (3), US-10 (2), US-11 (3), SPIKE-01 (2) |
| **Boleh bergantung pada** | core, akun, laporan, wilayah, ai |
| **Tabel milik modul** | — (dukungan disimpan modul laporan) |
| **Kejadian** | — |
| **Frontend** | `app/jalanku/web/modules/pelaporan/` |

## Antarmuka publik

Hanya nama di `__all__` pada [`__init__.py`](__init__.py). Tanda tangan terkunci di `app/kontrak/modul.json`; endpoint di `app/kontrak/openapi.json` (lihat juga `/api/docs` saat server jalan). Mengubah yang sudah ada = change request (issue template *Change request*); menambah sesuatu yang opsional cukup PR biasa + `python -m jalanku kontrak --tulis`.

## Pekerjaan

- [x] US-03: `POST /api/laporan` (1–3 foto, maks 10 MB, rate limit 10/jam, 409 bila ada duplikat dan `abaikan_duplikat=false`)
- [x] US-04: frontend membaca GPS EXIF di perangkat (port `exif.js` dari jalanku-v0), GPS perangkat, pin manual; kompres ≤ 1 MB
- [x] US-09/US-10: `POST /api/lokasi` (wilayah + duplikat 25 m), `POST /api/laporan/{nomor}/dukung`
- [x] US-11: `GET /api/saya/laporan`
- [x] NFR-SAF-01: peringatan keselamatan sebelum laporan pertama

## Alur lapor setara JakLapor (CR #120 R2–R6, Des 2026)

- `#/lapor` kini 4 langkah: **Foto → Lokasi → Detail → Tinjau**. Kategori JakLapor selalu "Jalan" di JalanKu, jadi tampil di Tinjau tanpa langkah sendiri.
- **Lokasi:** sakelar "Sama dengan lokasi foto" / "Atur lokasi sendiri" (radio asli), alamat jalan dari `POST /api/lokasi` (`alamat`, Nominatim lewat `wilayah.alamat_dari_koordinat`, tanpa menunggu jeda), dan **detail alamat/patokan** opsional ≤ 100 karakter.
- **Detail:** deskripsi **wajib 20–2000 karakter** (`MIN_KETERANGAN`; maks. dari `laporan.MAKS_KETERANGAN`), panduan yang bisa disembunyikan, dan keping frasa (ketuk = tambahkan ke teks).
- **Tinjau:** ringkasan dengan tombol Ubah, jenis laporan **Publik (bawaan) / Privat**, dan **pernyataan** "Laporan yang saya buat benar dan dapat dipertanggungjawabkan." Kirim terkunci (`aria-disabled`) sampai dicentang.
- `POST /api/laporan` menerima `detail_alamat`, `visibilitas` (publik | privat), dan `pernyataan` (wajib `true`, disimpan sebagai `pernyataan_pada`). Alamat diambil server saat kirim (menunggu jeda 1 detik), bukan dari klien.
- Laporan **Privat** tidak ditawarkan sebagai duplikat (nomornya tidak boleh diketahui warga lain) dan `POST /api/laporan/{nomor}/dukung` untuk Privat milik orang lain → 404.
- Test: `tests/test_isian_jaki.py` (API), `tests/test_lapor_web.py` (statis), `tests/sistem/test_alur_web.py::test_lapor_sampai_terkirim` (browser). Isian wajib untuk test lain: `ISIAN_LAPOR` di `app/conftest.py`.

## Catatan perilaku

- Rate limit lapor (10/jam) dihitung sebelum validasi dan cek duplikat. Pelapor yang mendapat 409 lalu mengirim ulang dengan `abaikan_duplikat=true` memakai 2 jatah (sengaja, anti-spam).
- `POST /api/lokasi` terbuka tanpa login, dibatasi 120/menit per IP (di balik reverse proxy, IP asli mengikuti `JALANKU_PROXY_TEPERCAYA`).
- Mendukung laporan Ditolak milik orang lain dijawab 404, sama seperti nomor yang tidak ada (BR-06); laporan Selesai atau Digabung dijawab 409.
- Peringatan keselamatan dicatat per akun di `localStorage` perangkat (kontrak tidak punya endpoint untuk menyimpannya), jadi tampil lagi di perangkat lain.
- Tombol "Minta peninjauan" memanggil `POST /api/laporan/{nomor}/banding` milik modul moderasi (US-13); selama endpoint itu stub, pesan 501 tampil apa adanya.

## Cek manual halaman (belum ada test browser)

Lebar 360 px: `#/lapor` (foto dari GPS, tanpa GPS dengan izin diberikan dan ditolak, geser pin, titik Tangerang, tawaran dukung, kirim) dan `#/saya`. Uji kamera, galeri, dan GPS EXIF di HP sungguhan (SPIKE-01).

## Test

Test modul ini dan test penerimaan US-03, US-04, US-09, dan US-11 memakai batas kecamatan asli (`tests/data_wilayah.py`). Test US-04 juga menjalankan `exif.js` dengan Node (dilewati bila Node tidak terpasang; wajib ada di CI). Sekali per laptop, dari `app/`: `python -m jalanku.modules.wilayah.data.setup_wilayah`.

## Cara kerja di modul ini

```bash
cd app
python -m pytest jalanku/modules/pelaporan     # test modul ini saja
python -m pytest tests/arsitektur        # batas modul & kontrak
python -m jalanku contoh-data            # data SIMULASI di DB lokal
python -m jalanku jalan --reload         # http://localhost:8000, dokumentasi API di /api/docs
```

Aturan: jangan mengimpor isi dalam modul lain (`from jalanku.modules.X.layanan import ...` ❌), jangan query tabel modul lain, dan file migrasi yang sudah di-merge tidak boleh diedit.
