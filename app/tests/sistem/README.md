# Test sistem (alur browser)

Pemilik: QA lead (M5). Test desain dan aksesibilitas ditambahkan M1 bersama desain ulang UI (Des 2026). Memakai Playwright (Python, `pytest-playwright` sudah ada di `requirements.lock` / extra `dev`) terhadap server sungguhan, ditandai `@pytest.mark.sistem`.

Test sistem **tidak** ikut `python -m pytest` biasa maupun CI (`addopts` memuat `-m 'not sistem'`), karena butuh browser. Jalankan terpisah dari folder `app/`:

```bash
python -m playwright install chromium   # sekali per laptop (±150 MB); boleh dilewati bila Chrome sudah terpasang
python -m pytest -m sistem               # semua test sistem (beberapa menit)
python -m pytest -m sistem --headed      # lihat browsernya (untuk debug/demo)
```

- **Server** dijalankan otomatis (`python -m jalanku jalan`) dengan folder data sementara: migrasi + `contoh-data` SIMULASI baru, jadi database di laptop tidak tersentuh. Data wilayah lokal wajib sudah disiapkan (`setup_wilayah`); bila belum, test di-skip.
- **Browser**: Chromium bawaan Playwright, atau Chrome yang terpasang bila Chromium belum diunduh. Bila keduanya tidak ada, test sistem di-skip dengan pesan yang jelas.

| Berkas | Isi |
|---|---|
| `test_aksesibilitas.py` | axe-core (tag WCAG 2.0–2.2 A/AA) di 16 halaman inti untuk tamu, warga, Admin, dan petugas; terang/gelap; 390 dan 1280 px; lembar filter dan lembar tolak; reflow 320 px tanpa gulir menyamping |
| `test_alur_web.py` | Dengan CSP asli: peta lewat keyboard (+ petunjuk tombol), lembar filter (Esc, Back), alur lapor sampai terkirim, lokasi luar Jakarta (US-08), dukung dari detail (US-10), antrean Admin (fokus setelah keputusan), tanpa koneksi |

Nol pelanggaran axe **bukan** klaim kepatuhan WCAG, karena axe hanya menangkap sebagian masalah. Sebelum rilis tetap perlu cek manual: keyboard saja, pembaca layar (TalkBack + Chrome, VoiceOver + Safari), zoom teks 200%, dan pengaturan OS (Reduce Motion, Increase Contrast).

`vendor/axe-core/` berisi axe-core 4.14.1 (Mozilla Public License 2.0, berkas tidak diubah; lisensi ada di folder yang sama).

Alur minimal (Sprint 3): masuk → lapor dengan foto → laporan tampil di peta → admin verifikasi → petugas selesai dengan foto → pindah ke riwayat. Lapor dan verifikasi Admin sudah tercakup di `test_alur_web.py`; langkah petugas dan riwayat ditambahkan berikutnya.
