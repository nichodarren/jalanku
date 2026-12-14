// Frontend modul ai. Pemilik: M4. Kontrak data: app/kontrak/openapi.json (/api/docs)
// STUB: halaman penanda. Ganti isi tampil() tanpa mengubah `jalur` (jalur dipakai modul lain sebagai tautan).
import { belumDibuat } from "/shared/ui.js";

export const rute = [
  {
    jalur: "#/admin/ai",
    judul: "Kinerja AI",
    menu: false, // US-22 ditunda untuk v1.0.0 (CR #104).
    peran: ["admin"],
    tampil(wadah, param) {
      wadah.append(belumDibuat("Kinerja AI", "US-22", "M4", "Data: GET /api/admin/ai/metrik."));
    },
  },
];
