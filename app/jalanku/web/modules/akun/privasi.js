// Kebijakan privasi (NFR-PRI-03). Pemilik: M2. Isi mengikuti perilaku kode saat ini; perbarui bila berubah:
// akun_pengguna (modules/akun), bersihkan_foto (modules/laporan/_foto.py), hapus_akun + pelanggan AkunDihapus,
// alamat Nominatim (modules/wilayah/_alamat.py), jenis laporan Publik/Privat (CR #120 R3, R5, R6), Simpan (R9),
// dan penilaian pelapor (R11).
import { el } from "/shared/ui.js";

function bagian(judul, ...isi) {
  return el("section", { class: "kartu lega privasi" }, el("h2", {}, judul), ...isi);
}

function daftar(...butir) {
  return el("ul", {}, ...butir.map((b) => el("li", {}, b)));
}

export function halamanPrivasi() {
  return [
    el(
      "header",
      { class: "kepala-halaman" },
      el("h1", {}, "Kebijakan privasi"),
    ),
    bagian(
      "Data yang kami simpan",
      daftar(
        "Akun: nama tampilan, email, peran, waktu daftar, dan waktu Anda menyetujui kebijakan ini. Kata sandi hanya disimpan sebagai hash (argon2id), sehingga tidak bisa dibaca siapa pun.",
        "Sesi masuk: cookie yang berlaku 30 hari. Server hanya menyimpan hash dari token sesi.",
        "Laporan: foto, deskripsi, lokasi (koordinat, sumber lokasi, akurasi GPS, alamat jalan, dan detail alamat yang Anda tulis), kecamatan dan kota, jenis laporan (Publik atau Privat), waktu Anda menyetujui pernyataan laporan, status, serta riwayat penanganannya.",
        "Dukungan yang Anda berikan pada laporan lain, laporan yang Anda simpan (hanya terlihat oleh Anda), dan pengaturan kabar Anda.",
        "Penilaian Anda setelah laporan selesai (bintang dan komentar). Penilaian tampil di halaman detail laporan tanpa nama atau email.",
        "Percobaan masuk yang gagal dicatat per alamat IP dalam bentuk hash selama 15 menit untuk mencegah tebak kata sandi.",
      ),
      el("p", {}, "Email dipakai untuk mengirim tautan verifikasi akun."),
    ),
    bagian(
      "Foto laporan",
      daftar(
        "Sebelum disimpan, foto diubah menjadi JPEG baru dan seluruh metadata EXIF dibuang, termasuk lokasi kamera dan model HP.",
        "AI memeriksa foto untuk menilai apakah ada kerusakan jalan dan seberapa parah. Admin dapat memeriksa ulang hasilnya.",
        "Setelah laporan Publik diverifikasi, foto tampil untuk publik di beranda, pratinjau peta, dan halaman detail laporan, dan tautannya disertakan dalam paket yang diteruskan ke Sudin. Laporan yang ditolak tidak tampil untuk publik.",
        "Laporan Privat hanya terlihat oleh Anda, Admin, dan petugas Sudin yang menanganinya. Laporan Privat tidak tampil di peta dan tidak bisa didukung warga lain, tetapi tetap dihitung di statistik ringkasan.",
        "Foto laporan dapat dipakai untuk melatih ulang model AI JalanKu supaya pemeriksaan foto berikutnya lebih akurat.",
      ),
      el("p", {}, "Nama dan email pelapor tidak pernah ditampilkan di halaman publik, API publik, atau paket yang diteruskan ke Sudin."),
    ),
    bagian(
      "Layanan pihak lain",
      daftar(
        "Untuk menampilkan alamat jalan, koordinat titik laporan dikirim ke layanan Nominatim milik OpenStreetMap Foundation. Nama, email, dan foto Anda tidak ikut dikirim.",
        "Gambar peta diambil dari OpenStreetMap lewat server JalanKu, sehingga alamat IP Anda tidak terlihat oleh OpenStreetMap.",
      ),
    ),
    bagian(
      "Menghapus akun",
      el("p", {}, "Buka halaman ", el("a", { href: "#/masuk" }, "Akun"), ', pilih "Hapus akun", lalu konfirmasi.'),
      daftar(
        "Nama, email, dan kata sandi Anda dihapus, dan semua sesi masuk diakhiri.",
        "Dukungan, laporan yang Anda simpan, dan kabar milik akun Anda ikut dihapus.",
        "Penilaian yang sudah Anda berikan tetap tampil tanpa identitas.",
        "Laporan yang sudah Anda buat tetap ada (laporan Privat tetap hanya terlihat oleh Admin dan petugas), tetapi tidak lagi terhubung ke identitas apa pun.",
        "Akun petugas dan Admin tidak bisa dihapus sendiri. Hubungi Admin.",
      ),
    ),
  ];
}
