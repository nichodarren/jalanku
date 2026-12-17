// Frontend modul pelaporan. Pemilik: M3. Kontrak data: app/kontrak/openapi.json (/api/docs)
// `jalur` dipakai modul lain sebagai tautan: jangan diubah.
// "Lapor" adalah aksi (tombol di tengah bar tab dan bar atas layar lebar), bukan tab bar. Seperti JakLapor
// (CR #120 R7), tombol itu membuka pintu masuk #/laporan-warga; alurnya sendiri tetap di #/lapor.
import { halamanLapor } from "./lapor.js";
import { halamanSaya } from "./saya.js";
import { halamanWarga } from "./warga.js";

export const rute = [
  {
    jalur: "#/lapor",
    judul: "Laporkan jalan rusak",
    menu: false,
    peran: null,
    tampil: halamanLapor,
  },
  {
    jalur: "#/laporan-warga",
    judul: "Laporan Warga",
    menu: false,
    peran: null,
    tampil: halamanWarga,
  },
  {
    jalur: "#/saya",
    judul: "Aktivitas",
    menu: true,
    peran: ["pelapor", "petugas", "admin"],
    tampil: halamanSaya,
  },
];
