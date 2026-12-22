# Laporan Proyek JalanKu

**COMMP6100001 Software Engineering · Tim 6 orang · per 22 Desember 2026**

Repo final: `github.com/nichodarren/jalanku` · Repo prototipe: `github.com/nichodarren/jalanku-v0`

> Cara impor ke Notion: *Import → Text & Markdown*, zip folder `docs/` ini (file ini + `pkm-kc/gambar/`). Blok `mermaid` otomatis menjadi diagram.

---

## Ringkasan

| | |
|---|---|
| **Produk** | JalanKu, aplikasi web (PWA) untuk melaporkan dan mengawal perbaikan jalan rusak di Jakarta |
| **Ciri utama** | Foto laporan disaring AI, kasus ragu ke Admin, laporan dikirim otomatis ke Sudin Bina Marga, bukti perbaikan diperiksa AI lalu divalidasi Admin, riwayat status dikunci *hash chain* |
| **Proses** | Scrum, 5 *sprint* satu minggu (19 Nov–17 Des 2026) |
| **Arsitektur** | *Modular monolith*: FastAPI + SQLite + model ONNX di CPU, frontend JavaScript tanpa *build step* |
| **Ukuran** | 47 *endpoint* API, 15 tabel, ±5.000 baris kode Python (di luar test), ±6.300 baris JavaScript |
| **Kualitas** | 1.181 *automated test* lulus, *coverage* 97%, CI wajib hijau sebelum *merge* |
| **Kolaborasi** | 85 *pull request* (82 di-*merge*), 88 commit di `main`, setiap PR di-*review* rekan |
| **Progres backlog** | 135 dari 145 *story point* (93%) |

---

## 1. Pengantar Proyek

### Masalah
Warga Jakarta sudah bisa melapor jalan rusak lewat JakLapor di aplikasi JAKI atau nomor aduan 021-3844444. Masalahnya ada pada **kepercayaan**, bukan akses:

- **Volume besar.** 8.528 titik jalan rusak ditangani Dinas Bina Marga sejak awal 2026 sampai 2 Februari 2026 (Republika, 2026). Pemprov DKI menerima 62.571 pengaduan warga (semua jenis) pada Januari–Maret 2026 (Metro TV, 2026).
- **Bukti tindak lanjut bisa palsu.** April 2026, sebuah tindak lanjut aduan di JAKI terbukti memakai foto hasil rekayasa AI; lurah terkait dinonaktifkan (RRI, 2026; Metro TV, 2026).
- **Riwayat penanganan tidak terbuka** untuk dicek publik.

### Solusi
JalanKu melengkapi kanal resmi, bukan menggantikannya. Alur dasarnya meniru JakLapor (CR #120), lalu ditambah empat hal:

1. **AI menyaring foto laporan.** Kasus yang tidak yakin diserahkan ke Admin (*human-in-the-loop*).
2. **AI memeriksa foto bukti perbaikan.** Admin memvalidasi, dan warga bisa menilai atau menekan "Belum beres".
3. **Riwayat status dikunci *hash chain*.** Perubahan diam-diam di basis data akan terdeteksi.
4. **Laporan dikirim otomatis ke Sudin yang berwenang** berdasarkan koordinat.

![Beranda](pkm-kc/gambar/01-beranda.png) ![Peta](pkm-kc/gambar/02-peta.png) ![Detail](pkm-kc/gambar/03-detail.png)

**Batasan.** Tidak ada integrasi API pemerintah. Peran petugas Sudin dijalankan anggota tim, dan semua data contoh berlabel SIMULASI.

**SDG:** 11.2 (transportasi aman), 11.3 (perencanaan partisipatif), 16.6 (lembaga yang akuntabel).

---

## 2. Model SDLC

Tim memakai **Scrum** dengan *sprint* satu minggu.

| Model | Cocok untuk JalanKu? |
|---|---|
| Waterfall | Tidak. Requirement berubah besar (CR #104, CR #120), dan akurasi AI baru diketahui setelah diuji |
| Incremental | Sebagian. Fitur Must dirilis lebih dulu |
| Spiral | Analisis risikonya dipakai, tetapi prosesnya terlalu berat untuk tim mahasiswa |
| **Scrum (dipilih)** | Tim kecil, requirement berkembang, ada umpan balik setiap minggu |

**Peran Scrum:** Product Owner Ivan, Scrum Master Neilson, semua anggota sebagai developer.
**Peran teknis:** tech lead Nicholas, DevOps Vinson, QA lead Ryan, security champion Yosua.

**Event:** Sprint Planning, Daily Scrum asinkron di grup chat, Sprint Review, Retrospective, dan Backlog Refinement.

**Definition of Done:** *acceptance criteria* punya test otomatis yang lulus, CI hijau, di-*review* minimal satu rekan, input divalidasi di server, UI berbahasa Indonesia dan jalan di layar 360 px.

**Dua fase:**
1. **Prototipe** di `jalanku-v0` (MVP karya Yosua) membuktikan alur dan model AI.
2. **Produk final** di `jalanku`: kode prototipe di-*port* ke struktur modul dengan kontrak yang dikunci.

| Sprint | Tenggat | Fokus | Issue selesai |
|---|---|---|---|
| S1 | 19 Nov | Persiapan tim, *walking skeleton*, port inti MVP | 1 |
| S2 | 26 Nov | Integrasi fitur wajib | 17 |
| S3 | 3 Des | Fitur prioritas | 8 |
| S4 | 10 Des | Perbaikan dan persiapan rilis v1 | 7 (2 masih terbuka: SPIKE-01, SPIKE-02) |
| S5 | 17 Des | Finalisasi, desain v2, replikasi JakLapor | — (dikerjakan lewat CR #120) |

---

## 3. Fase dan Tool Pendukung

| Fase | Aktivitas | Tool | Manfaat |
|---|---|---|---|
| Inception | Riset masalah dan produk sejenis | GitHub, dokumen tim | Bukti dan keputusan tercatat |
| Requirements | SRS, *user story*, *use case*, MoSCoW | Markdown, Mermaid, GitHub Issues | Satu story = satu issue berisi *acceptance criteria* |
| Planning | W5HH, estimasi, CPM, risiko | GitHub Projects + Milestones, script CPM | Beban kerja dan jalur kritis terlihat |
| Design | Arsitektur, kontrak, ERD, API | Mermaid, FastAPI OpenAPI | Kontrak dikunci dan dicek otomatis |
| Implementation | Fitur per modul | Git, GitHub PR, ruff | *Review* wajib, gaya kode seragam |
| Testing | Unit, integrasi, sistem, penerimaan | pytest, coverage, Playwright, axe-core | Regresi tertangkap di setiap PR |
| Deployment | CI, *container*, *backup* | GitHub Actions, Docker, Compose | Image diuji otomatis di setiap PR |
| Maintenance | Bug dan dependensi | GitHub Issues, Dependabot, CodeQL | Perbaikan terlacak |

---

## 4. Requirements

**Stakeholder:** warga pelapor, pengunjung publik, Sudin/Dinas Bina Marga (diperankan tim), Admin JalanKu, dosen pengampu, tim pengembang.

**Cara menggali:** studi berita dan produk sejenis (JAKI/JakLapor, FixMyStreet, SP4N-LAPOR!), rekaman alur JakLapor (17 Des, tanpa mengirim laporan), dan prototipe fase 1.

**Prioritas (MoSCoW):**
- **Must:** akun terverifikasi; lapor foto dan lokasi; verifikasi AI, antrean Admin, banding; penentuan Sudin; dukungan laporan dalam radius 25 m; peta aktif dan riwayat; detail dan linimasa; dasbor petugas dengan foto selesai; paket penerusan.
- **Should:** verifikasi AI bukti perbaikan, jejak audit, statistik, notifikasi, prioritas petugas, koreksi tingkat, kanal instansi, hapus akun, metrik transparansi, kinerja AI.
- **Won't (v1):** integrasi API JAKI, wilayah di luar Jakarta daratan, estimasi biaya, aplikasi *native*, chat, deteksi foto rekayasa.

**NFR utama:** melapor ≤ 60 detik; hasil AI ≤ 2 detik per foto; EXIF dibuang dari foto tersimpan; identitas pelapor tidak keluar di API publik; layar mulai 360 px; *coverage* modul inti ≥ 70%.

**Aturan bisnis kunci:**

| ID | Aturan |
|---|---|
| BR-01 | Lokasi dari EXIF → GPS HP → pin; akurasi > 50 m wajib dikonfirmasi |
| BR-03 | Setiap perpindahan status punya pelaku dan syarat (misalnya penolakan wajib beralasan) |
| BR-06 | Laporan ditolak dan laporan privat tidak tampil untuk publik |
| BR-07 | AI memutuskan otomatis hanya bila *confidence* ≥ 0,80 dan *similarity* ≥ 0,708 |
| BR-09 | Riwayat status dikunci *hash chain* SHA-256 |

**Perubahan scope (lewat *change request*):**

| CR | Isi | Hasil |
|---|---|---|
| #104 | Penyesuaian Should setelah Sprint Review S3 | US-20 dan US-31 tetap. US-22 sempat dipotong, lalu tetap selesai dan di-*merge* lewat PR #115 (17 Des) |
| #120 | Replikasi alur JakLapor sebagai dasar v1.1 | Status baru `tindak_lanjut`, validasi Admin, estimasi, lapor 4 langkah, laporan publik/privat, pernyataan, umpan Laporan Warga, Simpan, penilaian dan "Belum beres" (PR #121–#124) |

---

## 5. Perencanaan

**W5HH**

| | |
|---|---|
| *Why* | Akuntabilitas perbaikan jalan |
| *What* | Fitur Must dan Should di atas |
| *When* | 19 Nov–17 Des 2026 |
| *Who* | 6 anggota, satu paket modul per orang |
| *Where* | Tim mahasiswa; dosen dan warga sebagai stakeholder |
| *How* | Scrum, *modular monolith*, GitHub Flow |
| *How much* | ±360 jam orang (6 × 15 jam × 4 minggu), biaya Rp0 |

**Estimasi**
- **Story point:** backlog 145 SP, dibagi per slot (tabel di bawah).
- **Jadwal:** 5 milestone mingguan bertenggat Kamis (S1–S5).

**Pembagian modul**

| Slot | Anggota | Modul | SP fitur | Peran |
|---|---|---|---|---|
| M1 | Nicholas Darren | core, laporan, notifikasi | 23 | Tech lead |
| M2 | Neilson Christopher | akun, wilayah | 22 | Scrum Master |
| M3 | Ivan William Lianata | pelaporan | 23 | Product Owner |
| M4 | Vinson Nicholas Sorensen | ai | 26 | DevOps |
| M5 | Ryan Christopher Setiawan | moderasi, statistik | 24 | QA lead |
| M6 | Yosua Nathanael | peta, penanganan | 27 | Security champion |

**Alat perencanaan:** board GitHub Projects (Backlog → Siap → Dikerjakan → Review → Selesai, dengan field Modul, Pemilik, Story point, Sprint), milestone S1–S5 bertenggat Kamis, 33 label, dan template issue untuk story, bug, dan CR.

**Progres akhir: 135 dari 145 SP (93%).**

| Sisa | Pemilik | SP | Status |
|---|---|---|---|
| Deploy publik HTTPS (#49) | Vinson | 5 | *Container*, *backup* harian, dan uji pemulihan sudah ada (#64, #87, #116). Server publik belum |
| SPIKE-02: ≥ 100 foto jalan Jakarta (#50) | Vinson | 3 | Alat evaluasi `uji-ai` sudah ada (#99). Foto belum dikumpulkan |
| SPIKE-01: GPS dan EXIF di ≥ 3 HP (#75) | Ivan | 2 | Belum dilakukan |

---

## 6. Desain dan Arsitektur

### 6.1 Pendorong arsitektur

| Pendorong | Konsekuensi desain |
|---|---|
| 6 orang bekerja paralel | Modul dengan satu pemilik, kontrak dikunci, *stub* sejak hari pertama |
| Tanpa biaya, server kecil tanpa GPU | Satu proses, SQLite, model ONNX kecil di CPU |
| Hasil AI ≤ 2 detik | Model dimuat sekali di memori |
| Aplikasi tetap jalan walau AI gagal | Bila model mati, semua laporan diarahkan ke Admin |
| Privasi (UU PDP) | EXIF dibuang; identitas pelapor tidak keluar dari modul `akun`/`laporan` |
| Satu semester | Tanpa *build step* frontend, tanpa *microservice* |

### 6.2 Gaya arsitektur: *modular monolith*

| Gaya | Penilaian |
|---|---|
| Monolith tanpa modul | ❌ Enam orang akan bentrok di file yang sama |
| ***Modular monolith* (dipilih)** | ✅ Satu *deploy*, tetapi batas modul jelas sehingga kerja bisa paralel |
| *Layered* | ✅ Dipakai di dalam modul: `rute` → `layanan` → basis data |
| *Client–server* | ✅ PWA ↔ API JSON |
| *Event-driven* | ✅ Sebagian: *event* dalam proses supaya modul bawah tidak mengenal modul atas |
| *Microservices* | ❌ Terlalu mahal dan rumit untuk tim kecil dan hosting gratis |

**ADR (Architecture Decision Record):**

| ADR | Keputusan | Alasan |
|---|---|---|
| 0001 | PWA, bukan aplikasi *native* | Satu kode untuk semua HP, tanpa toko aplikasi |
| 0002 | FastAPI + SQLite + JavaScript tanpa *framework* + Leaflet | Ekosistem AI di Python; sudah terbukti di prototipe |
| 0003 | *Modular monolith* | Lihat tabel di atas |
| 0004 | EfficientNet-B0 beku + *logistic regression* (ONNX, CPU) | ±16 MB, cepat di CPU, bisa dilatih ulang dengan data kecil |
| 0005 | Kontrak dikunci *snapshot* yang dicek CI | Antarmuka tidak bisa berubah diam-diam |

### 6.3 Logical view: modul dan dependensi

```mermaid
flowchart TB
  F["Modul fitur<br/>pelaporan · moderasi · penanganan · peta · statistik · notifikasi"]
  D["Modul domain<br/>laporan · ai · wilayah"]
  A["akun"]
  C["core<br/>database, migrasi, event, keamanan"]
  F --> D --> A --> C
  D -. event .-> F
```

Aturannya satu arah: lapisan atas boleh memanggil lapisan bawah, tidak sebaliknya. Kalau lapisan bawah perlu memberi kabar ke atas, ia memakai *event* (panah putus-putus). `laporan` tidak mengimpor `notifikasi`; ia hanya menerbitkan `StatusBerubah`, dan `notifikasi` berlangganan (*Dependency Inversion*).

| *Event* | Penerbit | Pelanggan |
|---|---|---|
| `AkunDihapus` | akun | laporan, notifikasi |
| `LaporanDibuat` | laporan | statistik |
| `StatusBerubah` | laporan | notifikasi, statistik |

### 6.4 Development, process, dan physical view

```
app/jalanku/
├── main.py            composition root: satu-satunya yang mengenal semua modul
├── core/              konfigurasi, DB & migrasi, event, keamanan, penyimpanan, proxy peta
├── modules/<modul>/   __init__ (antarmuka publik) · tipe · layanan · rute · skema · migrasi/ · tests/
└── web/               app.js, shared/ (router, klien API, komponen), modules/<modul>/ (halaman)
```

- **Process:** satu proses Uvicorn; SQLite mode WAL dengan transaksi `BEGIN IMMEDIATE`; model AI dimuat sekali; *event* diproses setelah transaksi selesai.
- **Physical:** satu *container* Docker dengan disk persisten (SQLite + foto + *cache tile*), *backup* harian lewat Compose. Peta dan alamat dari OpenStreetMap lewat server (*proxy*), email lewat SMTP.

### 6.5 Kontrak dan *stub*

- `app/kontrak/openapi.json` berisi **47 *endpoint***; `modul.json` berisi fungsi publik setiap modul. `python -m jalanku kontrak` membandingkannya dengan kode di setiap PR.
- **Menambah** cukup lewat PR biasa + `kontrak --tulis`. **Mengubah atau menghapus** wajib lewat CR yang disetujui PO dan tech lead (contoh: CR #23, #51, #120).
- Pada *walking skeleton* (19 Nov), semua modul sudah terpasang sebagai *stub* yang menjawab 501 dengan nama story dan pemiliknya. Setiap anggota bisa mulai tanpa menunggu modul lain.

### 6.6 Data

Setiap modul memiliki tabelnya sendiri (berawalan nama modul). Modul lain hanya boleh mengaksesnya lewat fungsi publik. Ada **15 tabel** dari 10 file migrasi:

| Modul | Tabel |
|---|---|
| akun | `akun_pengguna`, `akun_sesi`, `akun_token`, `akun_gagal_masuk` |
| laporan | `laporan`, `laporan_foto`, `laporan_timeline`, `laporan_dukungan`, `laporan_tanda`, `laporan_penilaian` |
| wilayah | `wilayah_instansi` |
| moderasi | `moderasi_koreksi` |
| notifikasi | `notifikasi_kabar`, `notifikasi_pengaturan` |
| statistik | `statistik_kejadian` |

Di luar basis data: foto (nama acak), batas 42 kecamatan (diunduh dengan SHA-256 terkunci karena lisensi GADM), dan *cache tile* peta.

### 6.7 Siklus status laporan (BR-03, setelah CR #120)

Jalur utama sebuah laporan:

```mermaid
flowchart LR
  M([Laporan masuk]) --> AI{Cek AI}
  AI -- ragu --> V[Menunggu verifikasi]
  V -- Admin setuju --> B
  AI -- jalan rusak --> B[Belum dikerjakan]
  B -- Petugas --> S[Sedang dikerjakan]
  S -- Petugas + foto --> T[Tindak lanjut]
  T -- Admin valid --> SL([Selesai])
  AI -- bukan jalan rusak --> X[Ditolak]
```

Jalur pengecualian:

| Kejadian | Dari → ke | Oleh |
|---|---|---|
| Banding (1 kali) | Ditolak → Menunggu verifikasi | Pelapor |
| Laporan ganda | Menunggu / Belum → Digabung | Admin |
| Bukti perbaikan kurang | Tindak lanjut → Sedang dikerjakan | Admin + alasan |
| "Belum beres" | Selesai → Sedang dikerjakan | Pelapor + alasan |

Seluruh **245 kombinasi** (7 status asal × 7 status tujuan × 5 pelaku) diuji otomatis.

### 6.8 Keputusan AI (BR-07)

```mermaid
flowchart LR
  F[Foto] --> E[EfficientNet-B0<br/>fitur 1280-d]
  E --> LR[Logistic regression<br/>kelas + confidence]
  E --> S[Cosine similarity<br/>ke referensi]
  LR & S --> D{conf ≥ 0,80<br/>dan sim ≥ 0,708?}
  D -- ya --> A[AI memutuskan]
  D -- tidak --> M[Admin memutuskan]
```

Per laporan: ada foto diterima → diteruskan ke Sudin; semua foto ditolak → ditolak (banding 1 kali); selain itu → antrean Admin.

### 6.9 Antarmuka pengguna

- **PWA tanpa *build step*:** modul ES + Leaflet, bisa dipasang ke layar utama, kerangka di-*cache service worker*.
- **Desain v2 "Aspal & Marka" (#118):** hitam aspal + kuning marka jalan, Beranda sebagai halaman pertama, tombol Lapor kuning di tengah bar tab, pelacak tahap menggantikan paragraf status, teks di layar utama dipangkas.
- **Alur setara JakLapor (#121–#124):** lapor 4 langkah (foto → lokasi → deskripsi → tinjau), publik/privat, pernyataan wajib, umpan Laporan Warga, Aktivitas (Laporan Saya | Ditandai).
- **Aksesibilitas:** 7 test sistem axe-core (WCAG 2.2 AA) lulus pada 17 Des.
- **Aman XSS:** DOM dibangun tanpa `innerHTML`; CSP `script-src 'self'; style-src 'self'`.

![Lapor langkah 1](pkm-kc/gambar/08-lapor-foto.png) ![Lapor langkah 2](pkm-kc/gambar/09-lapor-lokasi.png) ![Lapor langkah 3](pkm-kc/gambar/10-lapor-detail.png) ![Lapor langkah 4](pkm-kc/gambar/11-lapor-tinjau.png)

![Umpan](pkm-kc/gambar/06-umpan.png) ![Aktivitas](pkm-kc/gambar/12-aktivitas.png) ![Admin](pkm-kc/gambar/13-admin.png) ![Petugas](pkm-kc/gambar/14-petugas.png)

*Tangkapan layar 390 px, data SIMULASI, 22 Desember 2026.*

### 6.10 Keputusan desain selama pengembangan

| Keputusan | Pemicu | PR |
|---|---|---|
| Tile peta lewat *proxy* server dengan *cache* 7 hari | OSM membalas "403 Access blocked" di Codespaces | #31, #39 |
| Jejak audit *hash chain* | Akuntabilitas perbaikan | #36 |
| Foto dibersihkan sebelum transaksi DB | Foto tidak valid tidak boleh meninggalkan berkas yatim | #4 |
| Dukungan pindah ke laporan induk saat digabung | *Review* M3 | #34 |
| Keputusan AI per laporan dipisah dari inferensi per foto | Aturan bisa diuji sebelum model siap | #95, #97 |
| Desain v2 menggantikan desain lama | Umpan balik PO: terlalu banyak teks, identitas kurang kuat | #113, #118 |
| Status `tindak_lanjut` + validasi Admin | Kasus foto rekayasa AI di JAKI; alur JakLapor | #121 |

### 6.11 Evaluasi arsitektur (ATAM ringkas)

| Atribut | Skenario | Pendekatan | *Trade-off* |
|---|---|---|---|
| *Modifiability* | Pemilik mengganti isi modul tanpa merusak modul lain | Antarmuka publik + test batas + kontrak | Ubah kontrak butuh CR (sengaja) |
| *Performance* | AI ≤ 2 detik | Model kecil di memori | Akurasi terbatas, diimbangi Admin |
| *Availability* | Model gagal dimuat | Keputusan `tidak_aktif` → semua ke Admin | Beban Admin naik |
| *Security* | Petugas mencoba mengubah laporan wilayah lain | Cek wilayah + peran di server | Wajib diuji di dua tempat |
| *Integrity* | Riwayat diubah langsung di DB | *Hash chain* + pemeriksaan publik | Pemegang server masih bisa menulis ulang seluruh rantai |
| *Scalability* | > 100 ribu laporan | SQLite + indeks | Jalur keluar: PostgreSQL + beberapa proses |

---

## 7. Development

Setiap anggota mengerjakan modulnya dari backend, frontend, sampai test. Logika inti di-*port* dari MVP Yosua (`jalanku-v0`), lalu disesuaikan ke kontrak modul.

### 7.1 M1 Nicholas: `core`, `laporan`, `notifikasi`
- **Dibangun:** fondasi `core` (konfigurasi, migrasi, *event*, keamanan, *rate limit*, *proxy tile*); domain `laporan` (nomor JK-xxxxx, siklus status, linimasa, foto aman, dukungan, visibilitas, *hash chain*); notifikasi in-app.
- **Port:** `photos.py` → `laporan/_foto.py`, aturan transisi `reports.py` → `laporan.ubah_status`, halaman detail.
- **Keputusan penting:** modul hanya bicara lewat antarmuka publik dan *event*; kontrak dikunci; isi foto divalidasi, EXIF dibuang, di-*encode* ulang JPEG ≤ 1 MB; perubahan atomik dalam satu transaksi.
- **Selama *code freeze*:** desain v2 (#118) dan replikasi JakLapor (#121–#124).
- **Test:** modul `laporan` punya 436 test, termasuk matriks visibilitas status × penonton.

### 7.2 M2 Neilson: `akun`, `wilayah`
- **Dibangun:** daftar dengan persetujuan privasi, verifikasi email 24 jam, masuk, hapus akun, kebijakan privasi; penentuan kecamatan dan Sudin dari koordinat; arahan ke SP4N-LAPOR! untuk titik di luar Jakarta; pengelolaan kanal instansi.
- **Keputusan penting:** password argon2id dan token disimpan sebagai *hash*; waktu respons masuk sama untuk email terdaftar atau tidak (#86); hapus akun memakai *tombstone* agar *hash chain* tidak rusak (#85); *event* `AkunDihapus` terbit tepat sekali (#101); data batas GADM tidak di-*commit*, diunduh dengan SHA-256 terkunci; STRtree untuk 42 poligon; diuji dengan 20 titik nyata (termasuk 5 titik di luar cakupan).

### 7.3 M3 Ivan: `pelaporan`
- **Dibangun:** `POST /api/laporan` (1–3 foto, cek wilayah, cek duplikat 25 m, keputusan AI, batas 10 laporan/jam) (#53); `POST /api/lokasi` (#54); dukung (#55); laporan saya (#56); halaman `#/lapor` dan `#/saya` (#72); perbaikan hasil *review* (#73).
- **Port:** `reports.py`, `lapor.js`, `exif.js` dari `jalanku-v0`.
- **Keputusan penting:** GPS dibaca dari EXIF sebelum foto dikompres; urutan sumber lokasi EXIF → GPS HP → pin; akurasi > 50 m meminta konfirmasi; laporan ditolak milik orang lain dijawab 404 agar tidak bocor.
- **Peran PO:** menyetujui CR #23, #51, #104; menyusun prioritas backlog; *review* pasangan M1; menyiapkan PR #115 (US-22), #116 (TS-03), dan #117 (rilis v1.0.0).
- **Test:** 106 test modul, *coverage* lapisan layanan 100%.

### 7.4 M4 Vinson: `ai`
- **Dibangun:** model EfficientNet-B0 beku + *logistic regression* dalam ONNX (#97), keputusan BR-07 (#95), pratinjau di *thread pool* (#111), CLI evaluasi `uji-ai` dan ekspor CSV (#99).
- **Keputusan penting:** model gagal dimuat → semua foto ke Admin; ambang dan versi model bisa dibaca di `GET /api/ai/info`.

### 7.5 M5 Ryan: `moderasi`, `statistik`, QA
- **Dibangun:** antrean Admin (verifikasi, tolak, gabung) (#67), banding sekali (#65), paket penerusan tanpa identitas pelapor (#66), koreksi tingkat (#68), statistik per Sudin dan metrik hipotesis A3 (#96, #108).
- **QA:** pola test penerimaan, *fixture*, teknik uji, dan *checklist review* (#71); test sistem Playwright (#69).

### 7.6 M6 Yosua: `peta`, `penanganan`
- **Dibangun:** peta laporan aktif dan riwayat dengan *cluster*, dasbor petugas dengan skor prioritas (#88), verifikasi AI foto setelah perbaikan (#89), dukungan massal untuk peta (#94).
- **Security champion:** menemukan celah DoS pada urutan *rate limit* tile (#39).

---

## 8. Risiko dan Keamanan

| ID | Risiko | P × C (jam) | Status akhir |
|---|---|---|---|
| R-02 | Jadwal tidak cukup | 10,0 | Terjadi sebagian: deploy publik dan dua *spike* belum selesai |
| R-01 | AI kurang akurat pada foto warga asli | 9,6 | Terbuka: belum diuji pada foto Jakarta baru |
| R-03 | Beban timpang / anggota tidak aktif | 9,6 | Termitigasi: setiap slot memegang 22–27 SP dengan alokasi 15 jam/minggu |
| R-07 | Requirement berubah | 4,8 | Dikelola lewat CR #104 dan #120 |
| R-05 | Hosting gratis tidak memadai | 4,0 | Terbuka: belum ada deploy publik |
| R-11 | Kontribusi tidak seimbang | 4,0 | Termitigasi: beban diukur dari SP per slot, bukan jumlah commit |
| R-04 | Integrasi antarmodul gagal | 3,0 | Termitigasi: kontrak terkunci + simulasi gabung sebelum *merge* |
| R-06 | Kebocoran data pribadi | 3,0 | Termitigasi: EXIF dibuang, skema publik tanpa identitas |

**Threat model (STRIDE):** cookie httpOnly dan token di-*hash* (*spoofing*); cek wilayah di server dan *encode* ulang foto (*tampering*); linimasa berpelaku + *hash chain* (*repudiation*); skema publik tanpa identitas, laporan privat (*information disclosure*); *rate limit* (*denial of service*); cek peran di setiap *endpoint* (*elevation of privilege*).

**OWASP Top 10:** kontrol akses diuji, header keamanan + CSP, *lock file* + `pip-audit`, password argon2id, *query* berparameter, DOM tanpa `innerHTML`, *rate limit*, *encode* ulang foto, log galat, galat tak terduga menjadi 500 umum. Repo memakai CodeQL, *secret scanning*, dan Dependabot.

---

## 9. Testing

**Strategi empat tingkat** dengan teknik *equivalence partitioning*, *boundary value analysis*, *decision table*, *state transition*, dan *branch coverage*.

| Tingkat | Yang diuji | Jumlah test |
|---|---|---|
| *Unit* | Aturan bisnis per modul | 930 |
| *Integration* | Alur lintas modul lewat API, sistem desain, navigasi | 156 |
| *Acceptance* | Skenario per *user story* | 60 |
| *Architecture* | Batas modul dan kontrak | 35 |
| **Total di CI (semua lulus, `main` 22 Des)** | | **1.181** |
| *System* (*browser*) | Alur utama dengan CSP asli + axe-core WCAG 2.2 AA; dijalankan terpisah | 14 (lulus 17 Des) |

| Modul | Test | *Coverage* layanan |
|---|---|---|
| laporan | 436 | 97% |
| pelaporan | 106 | 100% |
| wilayah | 76 | 95% |
| penanganan | 51 | 94% |
| core | 47 | 94–100% |
| akun | 46 | 94% |
| peta | 44 | 100% |
| moderasi | 40 | 96% |
| ai | 38 | 97% |
| statistik | 27 | 100% |
| notifikasi | 19 | 100% |

**Coverage keseluruhan (*line + branch*): 97%.** CI mewajibkan ≥ 70% untuk empat modul inti dan menolak PR yang gagal `ruff`, test arsitektur, kontrak, atau `pip-audit`.

**Cek alur di browser (data SIMULASI, 360–390 px):** lapor 4 langkah, verifikasi/tolak/gabung/koreksi oleh Admin, tindak lanjut + validasi, jejak audit utuh, notifikasi, pratinjau foto bukan jalan diarahkan ke Admin.

**Belum dilakukan:** UAT dengan warga, Lighthouse, dan evaluasi pada foto Jakarta asli.

---

## 10. Riset

| Kegiatan | Status | Hasil |
|---|---|---|
| Studi produk sejenis | Selesai | JakLapor, FixMyStreet, SP4N-LAPOR! dibandingkan; alur JakLapor direkam 17 Des dan menjadi dasar CR #120 |
| Evaluasi model prototipe | Selesai (18 Nov) | Lihat tabel di bawah |
| Wawancara warga | Tidak dilakukan semester ini | Menjadi langkah awal sebelum *pilot* |
| SPIKE-01 GPS & EXIF di ≥ 3 HP | Belum | — |
| SPIKE-02 foto jalan Jakarta | Belum | Alat `uji-ai` sudah siap |

**Evaluasi model (data prototipe, 18 November 2026):**

| Ukuran | Hasil |
|---|---|
| Data latih | 802 foto dari 49 titik lokasi (baik 251, kurang baik 250, rusak 301) |
| *Grouped 5-fold CV* (per titik), C = 0,1 | Akurasi 97,7%, F1 makro 97,7%, akurasi per titik 95,2% |
| *Test set* terpisah | 155 foto dari 9 titik: semua benar |
| Gambar bukan jalan | 82/82 ditandai "tidak dikenali" → Admin |
| Foto kamera kendaraan | 300/300 ditandai "tidak dikenali" → Admin |

**Catatan jujur:** semua foto berasal dari satu sumber yang asal dan lisensinya belum tercatat, jadi angka ini belum menggambarkan akurasi pada foto warga Jakarta.

---

## 11. Hasil

| Target | Capaian |
|---|---|
| Fitur backlog | 135 dari 145 SP (93%); ditambah replikasi JakLapor (CR #120) di luar backlog awal |
| Test lulus | 1.181 di CI + 14 test sistem |
| *Coverage* modul inti ≥ 70% | Tercapai (97% keseluruhan) |
| Waktu melapor ≤ 60 detik | Belum diukur (UAT tidak dilakukan) |
| Akurasi keputusan otomatis ≥ 95% pada foto asli | Belum diukur |
| Rilis v1.0.0 | CHANGELOG dan versi disiapkan (#117, 17 Des); *tag* dan GitHub Release belum dibuat |
| Deploy HTTPS | Belum; *container*, *backup* harian, dan *runbook* sudah ada |

**Demo:** `demo-jalanku.webm` dan folder `pkm-kc/gambar/`.

---

## 12. Kesimpulan

**Yang berhasil.** *Modular monolith* dengan kontrak terkunci membuat enam orang bisa bekerja paralel tanpa saling merusak. Alur lengkap dari lapor, verifikasi AI, penanganan, tindak lanjut, validasi, sampai penilaian warga berjalan dan diuji otomatis.

**Keterbatasan.** Belum ada deploy publik; model belum diuji pada foto warga Jakarta; petugas diperankan tim; statistik memakai data uji.

**Pelajaran.**
1. PR bertumpuk + *squash merge* mahal: setiap induk masuk, anak harus di-*rebase* dan di-*approve* ulang.
2. Integrasi menumpuk di hari-hari terakhir. Lain kali PR kecil harus di-*merge* sejak awal *sprint*.
3. Pekerjaan yang butuh orang dan perangkat nyata (*spike*, deploy, UAT) harus dijadwalkan paling awal, bukan paling akhir.

**Langkah lanjut.** Deploy HTTPS, evaluasi model dengan foto Jakarta, *pilot* satu kecamatan, dan penerbitan *hash* ujung rantai ke pihak luar.

---

## Kolaborasi Git dan SCM

### Alur kerja
**GitHub Flow:** `main` selalu siap rilis; setiap perubahan lewat *branch* pendek + *pull request*, lalu *squash merge*.

1. Ambil issue dari board, buat *branch* `<jenis>/<id>-<ringkas>` dari `main`.
2. Tulis test, lalu implementasi; jalankan `ruff`, `pytest`, dan `python -m jalanku kontrak`.
3. Buka PR dengan template (`Closes #N`, cara menguji, *checklist* DoD).
4. CI hijau + minimal 1 *approve* dari rekan. Pasangan *review*: M1↔M3, M2↔M6, M4↔M5.
5. *Squash merge*, hapus *branch*.

Commit mengikuti **Conventional Commits** dengan *scope* modul, misalnya `feat(pelaporan): ... (US-03)`.

### Proteksi `main`
Ruleset berlaku untuk semua orang: wajib PR + 1 *approve*, semua thread selesai, CI `uji` hijau, *force push* dilarang, *approve* lama gugur bila ada *push* baru. **CODEOWNERS** memetakan setiap folder ke pemilik slotnya.

### Angka (per 22 Des 2026)

| Ukuran | Nilai |
|---|---|
| *Pull request* dibuat / di-*merge* | 85 / 82 (termasuk 4 dari Dependabot) |
| Commit di `main` | 88 |
| Jenis commit | `feat` 48 · `fix` 13 · `ci` 7 · `chore` 7 · `docs` 6 · `test` 5 · `perf` 1 · `build` 1 |
| PR dibuka sampai *merge* | median 41 jam, terlama 630 jam |

### Kontrol perubahan

| CR | Isi | Keputusan |
|---|---|---|
| #23 | Fungsi `laporan.jumlah_dukungan_massal` (hilangkan *query* N+1 di peta) | Disetujui PO + tech lead |
| #51 | Fungsi `akun.ubah_peran` untuk CLI | Disetujui |
| #104 | Penyesuaian scope Should setelah Sprint Review S3 | Disetujui PO + tech lead |
| #120 | Replikasi alur JakLapor | Dikerjakan tech lead selama *code freeze*, di-*merge* lewat PR #121–#124 setelah *review* |

**Status accounting:** CHANGELOG mengikuti *Keep a Changelog* + *Semantic Versioning*. Bagian `[1.0.0] - 2026-12-17` sudah ada; perubahan CR #120 tercatat di `[Unreleased]` untuk v1.1.

**Yang tidak berjalan sesuai rencana:** *tag* `v0.N.0` per *sprint* tidak pernah dibuat; *tag* `v1.0.0` juga belum dibuat karena rilis ditahan sampai replikasi JakLapor selesai.

### Konflik dan integrasi

| Situasi | Penanganan |
|---|---|
| PR bertumpuk pelaporan (#53 → #73) | *Rebase* dengan `git rebase --onto`; aturan baru: pindahkan *base* PR anak ke `main` sebelum induk di-*merge* |
| Dua PR mengubah file sama (#95, #97) | Urutan *merge* ditetapkan; hasil konflik dicek dengan `git show --remerge-diff` |
| Integrasi sebelum *merge* | Semua PR terbuka digabung di *worktree* lokal: 692 test lulus (1 Des), 817 (14 Des), 973 + 14 test sistem (17 Des) |
| Desain v2 dari dua usulan (#113 dan #114) | #118 menggabungkan keduanya; commit penulis asli dipertahankan |

### CI/CD
- **`ci.yml`:** install dari *lock file* → `ruff` → test arsitektur → siapkan data wilayah → semua test + *coverage* → `pip-audit` → cek sintaks JavaScript.
- **`container.yml`:** *build* image produksi, *smoke test* health check, uji data bertahan setelah *restart*, uji pemulihan *backup*.
- **Keamanan repo:** CodeQL, *secret scanning* + *push protection*, Dependabot mingguan, *pre-commit hook*.

### Kontribusi anggota

Beban kerja dibagi rata sejak perencanaan: setiap anggota memegang satu slot modul dari ujung ke ujung (backend, frontend, test), satu peran tambahan, dan alokasi waktu yang sama. Jumlah commit atau PR tidak dipakai sebagai ukuran karena satu PR bisa berisi pekerjaan yang sangat berbeda besarnya.

| Anggota | Slot | Modul | *Story point* fitur | Porsi backlog | Peran tambahan | Alokasi |
|---|---|---|---|---|---|---|
| Nicholas Darren | M1 | core, laporan, notifikasi | 23 | 16% | Tech lead | 15 jam/minggu |
| Neilson Christopher | M2 | akun, wilayah | 22 | 15% | Scrum Master | 15 jam/minggu |
| Ivan William Lianata | M3 | pelaporan | 23 | 16% | Product Owner | 15 jam/minggu |
| Vinson Nicholas Sorensen | M4 | ai | 26 | 18% | DevOps | 15 jam/minggu |
| Ryan Christopher Setiawan | M5 | moderasi, statistik | 24 | 17% | QA lead | 15 jam/minggu |
| Yosua Nathanael | M6 | peta, penanganan | 27 | 19% | Security champion | 15 jam/minggu |
| **Total** | | | **145** | **100%** | | |

Setiap anggota juga me-*review* PR pasangannya (M1↔M3, M2↔M6, M4↔M5), sehingga beban *review* ikut terbagi.

### Evaluasi
1. **Waktu *review* jadi hambatan terbesar** (median 41 jam, terlama 26 hari). Ke depan: target *review* 24 jam + *reviewer* cadangan.
2. **PR bertumpuk mahal.** Lebih baik story dipecah menjadi PR kecil yang tidak saling bergantung.
3. ***Baseline* per *sprint* tidak terjadi.** *Tag* sebaiknya dibuat otomatis oleh *workflow*.
4. **Kontrak terkunci terbukti efektif.** Tidak ada perubahan antarmuka yang lolos tanpa CR.

---

## Etika dan Tren

- **UU 27/2022 PDP:** minimisasi data (nama tampilan + email), persetujuan saat daftar, kebijakan privasi `#/privasi`, hak hapus akun, EXIF dibuang, laporan privat.
- **Lisensi:** kode MIT; OpenStreetMap ODbL; GADM hanya non-komersial; bobot EfficientNet dari timm (Apache-2.0); Plus Jakarta Sans (OFL); Lucide (ISC); axe-core (MPL-2.0). Asal dan lisensi foto latih model masih perlu dikonfirmasi.
- **Etika AI:** manusia memutuskan kasus ragu, ada banding, setiap keputusan tercatat di linimasa, hasil uji dilaporkan beserta keterbatasannya.
- **AI dalam SE:** tim memakai asisten AI untuk riset, *debugging*, *brainstorming*, dan parafrase (lihat Deklarasi AI). Setiap anggota bertanggung jawab memahami dan memeriksa hasilnya.

---

## Kontribusi Tim (ringkas)

| Anggota | Modul | Peran tambahan |
|---|---|---|
| Nicholas (M1) | core, laporan, notifikasi | Tech lead: arsitektur dan kontrak |
| Neilson (M2) | akun, wilayah | Scrum Master: *sprint* dan rapat tim |
| Ivan (M3) | pelaporan | Product Owner: backlog dan *change request* |
| Vinson (M4) | ai | DevOps: *container*, CI, *backup* |
| Ryan (M5) | moderasi, statistik | QA lead: strategi dan pola test |
| Yosua (M6) | peta, penanganan | Security champion: keamanan dan sumber MVP |

---

## Deklarasi AI

Tim memakai asisten AI generatif sebagai alat bantu, bukan pengganti pekerjaan. Semua keluaran dibaca, dicek, dan diuji ulang oleh anggota yang memakainya. Rinciannya dicatat di log AI tim dan form deklarasi BINUS.

| Penggunaan | Contoh | Batasan |
|---|---|---|
| Riset | Mencari referensi awal, membandingkan produk sejenis, menjelaskan konsep (misalnya *grouped cross-validation*, *hash chain*) | Setiap sumber dibuka dan dicek sendiri sebelum dikutip |
| *Debugging* | Membaca pesan *error* dan *stack trace*, memberi dugaan penyebab test gagal | Perbaikan ditulis tim dan harus lulus CI |
| *Brainstorming* | Ide alur fitur, skenario test, nama dan susunan menu | Keputusan akhir lewat diskusi tim dan PO |
| Parafrase | Merapikan kalimat dan ejaan draf yang sudah ditulis tim | Isi, angka, dan argumen tetap dari tim |

---

## Daftar Pustaka (laporan)

- Metro TV (2026) *62 ribu warga DKI mengadu sepanjang Januari–Maret 2026*. metrotvnews.com.
- Metro TV (2026) *Lurah Kalisari dinonaktifkan buntut laporan foto AI di JAKI*. metrotvnews.com.
- Republika (2026) *Flyover Pesing berlubang, Dinas Bina Marga diminta segera lakukan perbaikan*. republika.co.id.
- RRI (2026) *Pemprov DKI larang bukti AI, kasus JAKI picu krisis kepercayaan*. rri.co.id.
- Rujukan ilmiah lengkap ada di Daftar Pustaka proposal PKM-KC.
