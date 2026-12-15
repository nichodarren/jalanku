// Frontend modul pelaporan. Pemilik: M3. Kontrak data: app/kontrak/openapi.json (/api/docs)
// `jalur` dipakai modul lain sebagai tautan: jangan diubah.
// "Lapor" adalah aksi (tombol di Peta, Laporan Saya, dan bar atas layar lebar), bukan tab bar.
import { halamanLapor } from "./lapor.js";
import { halamanSaya } from "./saya.js";

export const rute = [
  {
    jalur: "#/lapor",
    judul: "Laporkan jalan rusak",
    menu: false,
    peran: null,
    tampil: halamanLapor,
  },
  {
    jalur: "#/saya",
    judul: "Laporan Saya",
    menu: true,
    peran: ["pelapor", "petugas", "admin"],
    tampil: halamanSaya,
  },
];
