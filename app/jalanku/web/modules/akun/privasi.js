// Kebijakan privasi (NFR-PRI-03). Pemilik: M2. Isi mengikuti perilaku kode saat ini; perbarui bila berubah:
// akun_pengguna (modules/akun), bersihkan_foto (modules/laporan/_foto.py), hapus_akun + pelanggan AkunDihapus.
import { el } from "/shared/ui.js";

function bagian(judul, ...isi) {
  return el("section", { class: "kartu privasi" }, el("h2", {}, judul), ...isi);
}

function daftar(...butir) {
  return el("ul", {}, ...butir.map((b) => el("li", {}, b)));
}

export function halamanPrivasi() {
  return [
    el(
      "section",
      { class: "kartu" },
      el("h1", {}, "Kebijakan privasi"),
      el("p", {}, "Halaman ini menjelaskan data apa yang disimpan JalanKu, untuk apa foto laporan dipakai, dan cara menghapus akun."),
    ),
    bagian(
      "Data yang kami simpan",
      daftar(
        "Akun: nama tampilan, email, peran, waktu daftar, dan waktu kamu menyetujui kebijakan ini. Password hanya disimpan sebagai hash (argon2id), sehingga tidak bisa dibaca siapa pun.",
        "Sesi masuk: cookie yang berlaku 30 hari. Server hanya menyimpan hash dari token sesi.",
        "Laporan: foto, keterangan, lokasi (koordinat, sumber lokasi, dan akurasi GPS), kecamatan dan kota, status, serta riwayat penanganannya.",
        "Dukungan yang kamu berikan pada laporan lain dan pengaturan notifikasi kamu.",
        "Percobaan masuk yang gagal dicatat per alamat IP dalam bentuk hash selama 15 menit untuk mencegah tebak password.",
      ),
      el("p", {}, "Email dipakai untuk mengirim tautan verifikasi akun."),
    ),
    bagian(
      "Foto laporan",
      daftar(
        "Sebelum disimpan, foto diubah menjadi JPEG baru dan seluruh metadata EXIF dibuang, termasuk lokasi kamera dan model HP.",
        "AI memeriksa foto untuk menilai apakah ada kerusakan jalan dan seberapa parah. Admin dapat memeriksa ulang hasilnya.",
        "Setelah laporan diverifikasi, foto tampil untuk publik di peta dan halaman detail laporan, dan disertakan dalam paket yang diteruskan ke Sudin. Laporan yang ditolak tidak tampil untuk publik.",
        "Foto laporan dapat dipakai untuk melatih ulang model AI JalanKu supaya pemeriksaan foto berikutnya lebih akurat.",
      ),
      el("p", {}, "Nama dan email pelapor tidak pernah ditampilkan di halaman publik, API publik, atau paket yang diteruskan ke Sudin."),
    ),
    bagian(
      "Menghapus akun",
      el(
        "p",
        {},
        "Buka halaman ",
        el("a", { href: "#/masuk" }, "Akun"),
        ", pilih \"Hapus akun saya\", lalu konfirmasi.",
      ),
      daftar(
        "Nama, email, dan password kamu dihapus, dan semua sesi masuk diakhiri.",
        "Dukungan dan notifikasi milik akun kamu ikut dihapus.",
        "Laporan yang sudah kamu buat tetap ada untuk publik, tetapi tidak lagi terhubung ke identitas apa pun.",
        "Akun petugas dan Admin tidak bisa dihapus sendiri. Hubungi Admin.",
      ),
    ),
  ];
}
