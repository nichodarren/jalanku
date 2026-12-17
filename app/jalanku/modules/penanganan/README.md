# Modul `penanganan` (TGN)

| | |
|---|---|
| **Pemilik** | M6 (lihat CODEOWNERS) |
| **Tanggung jawab** | Dashboard petugas per wilayah instansi, ubah status ke Sedang Dikerjakan / Tindak lanjut (foto wajib), estimasi selesai, urutan prioritas. |
| **Requirement** | FR-TGN-01..03, BR-05, BR-08, NFR-SEC-01 |
| **Story** | US-18 (5), US-19 (5), US-20 (3) |
| **Boleh bergantung pada** | core, akun, laporan, wilayah, ai |
| **Tabel milik modul** | — |
| **Kejadian** | — |
| **Frontend** | `app/jalanku/web/modules/penanganan/` |

## Antarmuka publik

Hanya nama di `__all__` pada [`__init__.py`](__init__.py). Tanda tangan terkunci di `app/kontrak/modul.json`; endpoint di `app/kontrak/openapi.json` (lihat juga `/api/docs` saat server jalan). Mengubah yang sudah ada = change request (issue template *Change request*); menambah sesuatu yang opsional cukup PR biasa + `python -m jalanku kontrak --tulis`.

## Status stub (baseline 19 Nov 2026)

`GET /api/petugas/laporan` (termasuk `urut=prioritas`) dan `POST /api/petugas/laporan/{nomor}/status` sudah bekerja (wilayah dicek di server, foto wajib saat Selesai, foto Selesai diperiksa AI dan hasilnya ada di `verifikasi_foto`). Frontend `#/petugas`: ringkasan, filter status, pilihan urutan Terbaru/Prioritas dengan rumus bobot, peta titik wilayah, kartu laporan dengan skor prioritas, tombol Mulai dikerjakan, dan form Selesai + foto. Cari `TODO(` di folder ini.

## Tindak lanjut dan estimasi (CR #120, Des 2026)

Petugas tidak lagi menandai laporan Selesai sendiri. Aksi "Kirim tindak lanjut" (`POST /api/petugas/laporan/{nomor}/status` dengan `ke=tindak_lanjut`, foto wajib bila `wajib_foto_selesai`, komentar petugas opsional ≤ 200) memindahkan laporan ke `tindak_lanjut`; Admin yang memvalidasi (modul `moderasi`). Pemeriksaan AI foto perbaikan (US-31) kini berjalan di tahap ini. `POST /api/petugas/laporan/{nomor}/estimasi` (Form `tanggal` YYYY-MM-DD, hari ini s.d. +365 hari WIB, `catatan` opsional) mencatat estimasi selesai lewat `laporan.atur_estimasi`, hanya untuk laporan Belum/Sedang di wilayah petugas. Bagian di bawah yang menyebut "Selesai" oleh petugas adalah riwayat sebelum CR #120.

## Pekerjaan

- [x] US-18 (backend): laporan Belum/Sedang/Selesai di kota instansinya (`wilayah.boleh_menangani`, DINAS_BM semua), filter status; test di `tests/test_petugas_api.py`
- [x] US-18 (frontend): `#/petugas` ringkasan, filter status, peta + daftar kartu (penjaga statis di `tests/test_petugas_web.py`)
- [x] US-19 (backend): cek wilayah → 403 bila bukan wilayahnya (dicek sebelum foto); Selesai tanpa foto → 400 bila `pengaturan().wajib_foto_selesai`; foto maks 10 MB
- [x] US-19 (frontend): tombol Mulai dikerjakan, form Selesai + unggah foto, pesan galat server tampil di kartu
- [x] US-20: skor BR-05 sebagai fungsi murni `skor_prioritas` (TDD), `urut=prioritas`, skor dan bobot tampil di `#/petugas`; test di `tests/test_prioritas.py`

- [x] **US-31 bukti perbaikan diverifikasi AI (Should, pembeda utama):** saat Selesai, `ai.periksa_foto(foto)` → `laporan.ubah_status(..., hasil_ai_sesudah=...)`; `verifikasi_foto` di respons = hasil AI + `perlu_ditinjau`; foto yang tidak dinilai `baik`, AI ragu, model mati, atau galat AI → `perlu_ditinjau: true` (status tetap Selesai). Hasil AI foto sesudah tampil publik di `GET /api/laporan/{nomor}`; test di `tests/test_verifikasi_ai.py`
  - Tampilan di halaman detail laporan (`web/modules/laporan/`, milik M1) dan antrean tinjau Admin (milik M5) belum dibuat: koordinasi lewat issue #29.

## Cara kerja di modul ini

```bash
cd app
python -m pytest jalanku/modules/penanganan     # test modul ini saja
python -m pytest tests/arsitektur        # batas modul & kontrak
python -m jalanku contoh-data            # data SIMULASI di DB lokal
python -m jalanku jalan --reload         # http://localhost:8000, dokumentasi API di /api/docs
```

Aturan: jangan mengimpor isi dalam modul lain (`from jalanku.modules.X.layanan import ...` ❌), jangan query tabel modul lain, dan file migrasi yang sudah di-merge tidak boleh diedit.
