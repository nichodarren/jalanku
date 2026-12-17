# Modul `laporan` (LAP)

| | |
|---|---|
| **Pemilik** | M1 (lihat CODEOWNERS) |
| **Tanggung jawab** | Domain inti: laporan, nomor JK-xxxxx, siklus status BR-03, timeline, foto aman, dukungan, visibilitas BR-06, detail publik. |
| **Requirement** | FR-LAP-01..05, BR-03, BR-06, BR-09, NFR-PRI-01/02, NFR-SEC-02 |
| **Story** | TS-02 (8), US-17 (5), US-32 (2) |
| **Boleh bergantung pada** | core, akun |
| **Tabel milik modul** | laporan, laporan_foto, laporan_timeline, laporan_dukungan |
| **Kejadian** | Menerbitkan `LaporanDibuat`, `StatusBerubah`. Mendengarkan `AkunDihapus`. |
| **Frontend** | `app/jalanku/web/modules/laporan/` |

## Antarmuka publik

Hanya nama di `__all__` pada [`__init__.py`](__init__.py). Tanda tangan terkunci di `app/kontrak/modul.json`; endpoint di `app/kontrak/openapi.json` (lihat juga `/api/docs` saat server jalan). Mengubah yang sudah ada = change request (issue template *Change request*); menambah sesuatu yang opsional cukup PR biasa + `python -m jalanku kontrak --tulis`.

## Dukungan

- `tambah_dukungan` (1 per akun per laporan), `jumlah_dukungan`, `pendukung`.
- `jumlah_dukungan_massal(laporan_ids) -> dict[int, int]`: hitung banyak laporan sekaligus dengan `GROUP BY` (CR #23, untuk `GET /api/peta`). Id tanpa dukungan → 0.
- **Saat digabung** (`ubah_status(..., STATUS_DIGABUNG, induk_nomor=...)`): pendukung laporan anak dan pelapornya otomatis menjadi pendukung induk, di dalam transaksi yang sama (port `reports.py` `gabung` jalanku-v0). Dukungan lama induk tidak ditimpa, dan pelapor induk tidak pernah tercatat mendukung laporannya sendiri. Pemanggil (moderasi) tidak perlu melakukan apa-apa.

## Jejak audit (US-32)

Setiap baris timeline menyimpan `hash = sha256(hash_sebelumnya + JSON[dari, ke, pelaku, catatan, waktu])`. Entri pertama memakai string kosong sebagai hash sebelumnya. Mengubah, menghapus, atau menyisipkan satu baris membuat semua hash sesudahnya tidak cocok.

- `periksa_jejak(laporan) -> (utuh, entri)`: hitung ulang rantai dari awal, lalu cek juga bahwa ujung rantai sama dengan status laporan saat ini. Dengan begitu status yang diubah langsung di DB tanpa lewat `ubah_status` ikut ketahuan.
- `GET /api/laporan/{nomor}/jejak`: entri (status, pelaku, waktu, hash; tanpa catatan dan id pengguna) + `utuh`, dengan aturan visibilitas yang sama dengan detail (BR-06, 404 untuk yang tidak boleh melihat).
- Halaman detail menampilkan lencana "Riwayat terverifikasi" bila `utuh` bernilai benar.

## Metrik A3 dari halaman detail (US-24, milik M5)

Setelah detail berhasil dimuat, halaman mengirim `POST /api/statistik/kejadian` `{jenis: "buka_status", nomor}` tanpa identitas apa pun; modul `statistik` sendiri yang menentukan dari sesi apakah pembukanya pelapor laporan itu. Panggilan tidak ditunggu dan galatnya ditelan, jadi halaman tetap tampil walau endpoint itu gagal atau masih 501.

## Dukung dari halaman detail (US-10, Des 2026)

Laporan aktif yang publik (Belum dikerjakan, Sedang dikerjakan) menampilkan tombol "Dukung laporan ini" untuk warga yang sudah masuk dan terverifikasi. Tombol memanggil `POST /api/laporan/{nomor}/dukung` milik modul `pelaporan`, lalu jumlah dukungan diperbarui dari respons server. Tamu diajak masuk, akun yang belum terverifikasi diberi tahu dulu, Admin dan petugas tidak melihat tombolnya, dan pemilik laporan tidak ditawari mendukung laporannya sendiri (dicek lewat `GET /api/saya/laporan`; server tetap menolak dukungan untuk laporan sendiri).

## Tindak lanjut, validasi, estimasi, buka ulang (CR #120, Des 2026)

Replikasi alur JakLapor (JAKI). Status baru `tindak_lanjut` (aktif dan publik). Transisi: petugas `belum_dikerjakan`/`sedang_dikerjakan` → `tindak_lanjut` (syarat foto BR-08 pindah ke sini); Admin `tindak_lanjut` → `selesai` (validasi) atau → `sedang_dikerjakan` (dikembalikan, alasan ≥ 5); pelapor `selesai` → `sedang_dikerjakan` (buka ulang, alasan ≥ 5; UI menyusul bersama penilaian warga). `atur_estimasi(nomor, tanggal, pengguna_id, catatan)` menyimpan `estimasi_selesai` dan menambah entri riwayat dengan `dari_status = ke_status` dan catatan berawalan `AWALAN_ESTIMASI`; detail laporan menampilkannya sebagai "Estimasi selesai …". Migrasi `002_replikasi_jaki.sql` membangun ulang tabel `laporan` dengan penanda `-- fk: off` (lihat `core/db.py`) supaya foto, riwayat, dan dukungan tidak ikut terhapus; kolom untuk PR replikasi berikutnya (alamat, detail alamat, visibilitas, pernyataan) sudah ikut dibuat.

## Jenis laporan Publik/Privat dan isian JakLapor (CR #120 R3–R6, Des 2026)

`LaporanBaru` menerima `alamat`, `detail_alamat` (≤ `MAKS_DETAIL_ALAMAT` = 100), `visibilitas` (`VISIBILITAS_PUBLIK` bawaan / `VISIBILITAS_PRIVAT`), dan `setuju_pernyataan` (disimpan sebagai `pernyataan_pada`). `MAKS_KETERANGAN` = 2000 (dulu 280); minimal 20 karakter diatur alur warga di `pelaporan`. `terbuka_untuk_umum(laporan)` = status publik **dan** jenis Publik: dipakai peta dan header cache foto. `boleh_dilihat` untuk laporan Privat: hanya pelapor, Admin, dan petugas instansi tujuannya. `cari_laporan(visibilitas=...)` untuk daftar publik. INSERT di `buat_laporan` kini mengikuti `_KOLOM` (satu sumber daftar kolom). Detail `GET /api/laporan/{nomor}` memuat `alamat`, `detail_alamat`, `visibilitas`. Test: `tests/test_isian_replikasi.py`.

## Simpan / Ditandai (CR #120 R9, Des 2026)

Tabel `laporan_tanda` (migrasi `003_tanda.sql`): `tandai`, `hapus_tanda`, `ditandai_oleh`, `tanda_massal`. Endpoint `PUT`/`DELETE /api/laporan/{nomor}/tanda` (wajib masuk; hanya laporan yang boleh dilihat, selain itu 404) dan `GET /api/saya/ditandai` (tanda terbaru dulu, disaring ulang dengan `boleh_dilihat`). Tanda ikut terhapus bersama laporan (CASCADE) dan bersama akun (`AkunDihapus`). Frontend: tombol Simpan di umpan, segmen "Ditandai" di halaman Aktivitas (`#/saya`). Test: `tests/test_tanda.py`.

## Penilaian warga, Belum beres, dan detail setara JakLapor (CR #120 R10–R11, Des 2026)

- **Penilaian:** tabel `laporan_penilaian` (migrasi `004_penilaian.sql`, satu per laporan, tanpa kolom pengguna). `nilai_laporan(nomor, pengguna, bintang, komentar)` dan `POST /api/laporan/{nomor}/penilaian` `{bintang 1-5, komentar ≤ 500}`: hanya pelapor (403), hanya status Selesai (409), sekali (409). Detail memuat `penilaian` tanpa identitas.
- **Belum beres:** `buka_ulang(nomor, pengguna, alasan)` dan `POST /api/laporan/{nomor}/buka-ulang`: pelapor membuka ulang Selesai → Sedang Dikerjakan (alasan ≥ 5, lewat `ubah_status` sehingga riwayat, rantai hash, dan kabar ikut); ditolak bila sudah dinilai. Bentuk penilaian ini sementara (keputusan user) dan disesuaikan bila bentuk asli JAKI terlihat.
- **Halaman detail:** riwayat terbaru di atas (3 entri + "Lihat semua"), nama Sudin untuk entri petugas, label "Komentar petugas", foto tindak lanjut di entrinya, salin nomor, tombol Simpan, bagian "Nilai perbaikannya" + "Belum beres?" untuk pemilik laporan Selesai, dan "Penilaian pelapor" untuk semua.
- Test: `tests/test_penilaian.py`, `tests/test_detail_web.py`.

## Status (24 Nov 2026)

Semua story modul ini selesai dan sudah di `main`: TS-02 (#4, #5, #6), dukungan saat digabung + CR #23 (#34), US-17 (#35), US-32 (#36). Tidak ada lagi `TODO(` atau endpoint 501 di modul ini.

## Pekerjaan

- [x] TS-02: foto aman di `_foto.py` → validasi isi (Pillow), buang EXIF, encode ulang JPEG ≤ 1 MB (NFR-PRI-02, NFR-SEC-02)
- [x] TS-02: syarat transisi di domain (`_cek_syarat`: tingkat wajib, alasan ≥ 5 karakter, induk aktif, banding sekali & hanya untuk penolakan AI, foto sesudah wajib) + keterangan ≤ 280 karakter ditolak bila lebih
- [x] TS-02: visibilitas BR-06 (`boleh_dilihat`, `boleh_lihat_hasil_ai`) + test matriks status × penonton; petugas tidak punya hak lihat tambahan (daftar tugas per wilayah = modul `penanganan`); header cache foto publik/privat
- [x] Dukungan pindah ke induk saat digabung + `jumlah_dukungan_massal` (CR #23)
- [x] US-17: halaman detail `#/laporan/:nomor` (foto sebelum/sesudah, timeline berlabel pelaku, instansi + channel resmi, peta kecil, penanda SIMULASI, 404 ramah)
- [x] US-32: jejak audit rantai hash + `GET /api/laporan/{nomor}/jejak` + lencana di halaman detail

## Cara kerja di modul ini

```bash
cd app
python -m pytest jalanku/modules/laporan     # test modul ini saja
python -m pytest tests/arsitektur        # batas modul & kontrak
python -m jalanku contoh-data            # data SIMULASI di DB lokal
python -m jalanku jalan --reload         # http://localhost:8000, dokumentasi API di /api/docs
```

Aturan: jangan mengimpor isi dalam modul lain (`from jalanku.modules.X.layanan import ...` ❌), jangan query tabel modul lain, dan file migrasi yang sudah di-merge tidak boleh diedit.
