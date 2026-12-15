# Modul `ai` (AI)

| | |
|---|---|
| **Pemilik** | M4 (lihat CODEOWNERS) |
| **Tanggung jawab** | Memeriksa foto (kelas, confidence, kemiripan), keputusan BR-07, info & metrik model, ekspor data latih. |
| **Requirement** | FR-AI-01..03, BR-07, NFR-FUN-02/03, NFR-PERF-01, NFR-REL-02, NFR-ETH-01 |
| **Story** | US-05 (5), US-06 (8), US-22 (5), SPIKE-02 (3) |
| **Boleh bergantung pada** | core, akun, laporan (untuk metrik & ekspor) |
| **Tabel milik modul** | — (membaca laporan lewat antarmuka publik) |
| **Kejadian** | — |
| **Frontend** | `app/jalanku/web/modules/ai/ (halaman Kinerja AI untuk Admin)` |

## Antarmuka publik

Hanya nama di `__all__` pada [`__init__.py`](__init__.py). Tanda tangan terkunci di `app/kontrak/modul.json`; endpoint di `app/kontrak/openapi.json` (lihat juga `/api/docs` saat server jalan). Mengubah yang sudah ada = change request (issue template *Change request*); menambah sesuatu yang opsional cukup PR biasa + `python -m jalanku kontrak --tulis`.

## Status pratinjau foto

`POST /api/ai/periksa` menganalisis satu foto dengan EfficientNet-B0 ONNX dan kepala klasifikasi. Model dimuat sekali per proses. Jika model gagal dimuat atau `JALANKU_AI_AKTIF=0`, foto diarahkan ke Admin. Versi dan ambang efektif tersedia di `GET /api/ai/info`. Endpoint metrik dan ekspor masih stub.

## Pekerjaan

- [x] US-05 pratinjau: model dan inferensi dari MVP Yosua (`jalanku-v0@0c726e1`, `app/jalanku/ai.py` dan `app/jalanku/model/`).
- [x] US-06 (per laporan): `putuskan` menggabungkan keputusan foto sesuai BR-07. Decision table diuji dengan hasil foto SIMULASI. Saat model nonaktif, laporan mendapat keputusan `tidak_aktif`.
- [x] CLI `python -m jalanku uji-ai FOLDER --csv HASIL.csv`: evaluasi folder `baik|kurang_baik|rusak|bukan_jalan`, ringkasan keputusan dan waktu per foto. Memerlukan model aktif (US-05).
- [ ] SPIKE-02: ≥ 100 foto Jakarta asli → simpan hasil nyata (CSV `uji-ai`) untuk laporan testing
- [ ] US-22: metrik & ekspor; notebook ML pindah ke `app/ml/` (milik M4)

## Cara kerja di modul ini

```bash
cd app
python -m pytest jalanku/modules/ai     # test modul ini saja
python -m pytest tests/arsitektur        # batas modul & kontrak
python -m jalanku contoh-data            # data SIMULASI di DB lokal
python -m jalanku jalan --reload         # http://localhost:8000, dokumentasi API di /api/docs
```

Aturan: jangan mengimpor isi dalam modul lain (`from jalanku.modules.X.layanan import ...` ❌), jangan query tabel modul lain, dan file migrasi yang sudah di-merge tidak boleh diedit.
