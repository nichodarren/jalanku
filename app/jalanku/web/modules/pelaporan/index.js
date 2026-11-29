// Frontend modul pelaporan. Pemilik: M3. Kontrak data: app/kontrak/openapi.json (/api/docs)
// `jalur` dipakai modul lain sebagai tautan: jangan diubah.
import { halamanLapor } from "./lapor.js";
import { halamanSaya } from "./saya.js";

export const rute = [
  {
    jalur: "#/lapor",
    judul: "Laporkan",
    menu: true,
    peran: null,
    tampil: halamanLapor,
  },
  {
    jalur: "#/saya",
    judul: "Laporan saya",
    menu: true,
    peran: ["pelapor", "petugas", "admin"],
    tampil: halamanSaya,
  },
];
