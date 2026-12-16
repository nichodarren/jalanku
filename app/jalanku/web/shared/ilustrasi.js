// Ilustrasi "Aspal & Marka" sebagai SVG inline berkelas. Pemilik: M1.
// Warna tidak ditulis di sini: kelas (.ia aspal, .it aspal terang, .ij jalan, .im marka, .ib marka bayang,
// .ik kertas, .ikb kertas bayang, .is selesai, .ga/.gm/.gt/.gp garis) mengambil token tema di gaya.css, jadi ilustrasi
// ikut mode gelap dan kontras tinggi. Aman CSP: string statis diurai DOMParser (tanpa innerHTML, tanpa atribut style).
// Bentuk berasal dari fondasi desain v2 (generator buat_grafis.py di folder fondasi, di luar repo).

const NS = "http://www.w3.org/2000/svg";

/** nama -> [lebar, tinggi, isi SVG]. Lubang jalan memakai warna tetap (selalu gelap di kedua tema). */
const SUMBER = {
  "menu-lapor": [
    64,
    64,
    `<rect class="ia" x="7" y="20" width="50" height="34" rx="10"/><rect class="ia" x="20" y="13" width="17" height="11" rx="3.5"/>
<rect class="it" x="7" y="20" width="50" height="6" rx="3"/><circle class="im" cx="32" cy="38" r="12.5"/>
<circle class="ia" cx="32" cy="38" r="7.2"/><circle class="ik" cx="29.2" cy="35.2" r="2.1"/><circle class="im" cx="48.5" cy="28.5" r="2.6"/>`,
  ],
  "menu-peta": [
    64,
    64,
    `<path class="ik" d="M8 18l16-6v38l-16 6z"/><path class="ikb" d="M24 12l16 6v38l-16-6z"/><path class="ik" d="M40 18l16-6v38l-16 6z"/>
<path class="ga" stroke-width="2.6" stroke-linejoin="round" d="M8 18l16-6 16 6 16-6v38l-16 6-16-6-16 6z"/>
<path class="gm" stroke-width="4" stroke-linecap="round" d="M11 47c9-2 12-10 21-11s13-8 21-12"/>
<path class="ia" d="M40 9c5.5 0 9.5 4 9.5 9.2 0 6.4-6 10.2-9.5 14.3-3.5-4.1-9.5-7.9-9.5-14.3C30.5 13 34.5 9 40 9z"/>
<circle class="im" cx="40" cy="18.4" r="3.6"/>`,
  ],
  "menu-perbaikan": [
    64,
    64,
    `<path class="ij" d="M14 56L27 12h10l13 44z"/><path class="im" d="M31 15h2v6h-2zM30.6 27h2.8v8h-2.8zM30 42h4v11h-4z"/>
<circle class="is" cx="47" cy="19" r="11.5"/>
<path class="gp" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M41.8 19.3l3.6 3.6 7-7.4"/>`,
  ],
  "menu-statistik": [
    64,
    64,
    `<rect class="it" x="11" y="33" width="11" height="21" rx="3.5"/><rect class="ia" x="26.5" y="23" width="11" height="31" rx="3.5"/>
<rect class="im" x="42" y="12" width="11" height="42" rx="3.5"/><rect class="ia" x="7" y="54" width="50" height="3.4" rx="1.7"/>`,
  ],
  "menu-laporan": [
    64,
    64,
    `<rect class="ia" x="13" y="11" width="38" height="46" rx="8"/><rect class="ik" x="18.5" y="18" width="27" height="33" rx="3.5"/>
<rect class="im" x="23" y="7" width="18" height="9" rx="3.5"/>
<path class="gt" stroke-width="2.6" stroke-linecap="round" d="M30 27h10M30 35h10M30 43h7"/>
<path class="gm2" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M22.5 27l1.8 1.8 3-3.2M22.5 35l1.8 1.8 3-3.2"/>`,
  ],
  "menu-kabar": [
    64,
    64,
    `<path class="ia" d="M32 9c-9.4 0-15 7.2-15 15.6v9.6l-4.6 7.2c-.9 1.4.1 3.2 1.8 3.2h35.6c1.7 0 2.7-1.8 1.8-3.2L47 34.2v-9.6C47 16.2 41.4 9 32 9z"/>
<path class="im" d="M25.5 49h13a6.5 6.5 0 0 1-13 0z"/><circle class="im" cx="47" cy="14" r="6.5"/>
<circle class="gl" stroke-width="2.5" cx="47" cy="14" r="6.5"/>`,
  ],
  // Keadaan kosong: ruas jalan yang belum punya laporan, dengan palang bergaris rambu
  kosong: [
    160,
    120,
    `<ellipse class="ikb" cx="80" cy="100" rx="70" ry="10"/><path class="ij" d="M18 98L52 40h56l34 58z"/>
<path class="im" d="M78 44h4v9h-4zM77.4 60h5.2v12h-5.2zM76.6 79h6.8v16h-6.8z"/>
<rect class="ia" x="104" y="56" width="5" height="40" rx="2"/><rect class="ia" x="139" y="56" width="5" height="40" rx="2"/>
<rect class="im" x="100" y="58" width="48" height="13" rx="3"/>
<path class="ia" d="M106 58h7l-9 13h-4v-3zM121 58h7l-9 13h-7zM136 58h7l-9 13h-7zM148 61v6l-4 4h-4z"/>`,
  ],
  // Laporan terkirim: lencana centang di ujung jalan bermarka, dengan serpih marka kuning
  sukses: [
    168,
    120,
    `<ellipse class="ikb" cx="84" cy="106" rx="66" ry="9"/><path class="ij" d="M30 104L62 56h44l32 48z"/>
<path class="im" d="M82 60h4v8h-4zM81.4 74h5.2v11h-5.2zM80.6 91h6.8v12h-6.8z"/>
<circle class="is" cx="84" cy="34" r="25"/>
<path class="gp" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="M72.5 34.5l7.5 7.5 15.5-16"/>
<rect class="im" x="38" y="22" width="15" height="5" rx="2.5" transform="rotate(-24 45.5 24.5)"/>
<rect class="im" x="116" y="18" width="13" height="5" rx="2.5" transform="rotate(28 122.5 20.5)"/>
<rect class="im" x="124" y="44" width="9" height="4.5" rx="2.2" transform="rotate(-12 128.5 46.2)"/>
<rect class="im" x="35" y="46" width="9" height="4.5" rx="2.2" transform="rotate(14 39.5 48.2)"/>`,
  ],
  // Langkah foto: bingkai kamera membidik lubang yang memutus marka ("jepret lubangnya")
  bidik: [
    220,
    132,
    `<path class="ij" d="M18 132L90 28h40l72 104z"/>
<path class="im" d="M108.6 34h2.8v9h-2.8zM108.1 52h3.8v13h-3.8zM107.3 76h5.4v17h-5.4zM106.2 106h7.6v26h-7.6z"/>
<path fill="#060607" stroke="#5b5f67" stroke-width="2.4" stroke-linejoin="round" d="M47 93c2-7 12-10 20-8 8-3 15-3 21 1 7 1 10 6 7 10-3 5-10 6-17 6-8 3-16 2-22 0-7 0-11-3-9-9z"/>
<path class="gp" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" d="M38 83V73h10M92 73h10v10M102 106v10H92M48 116H38v-10"/>`,
  ],
  // Keselamatan: rambu peringatan (belah ketupat kuning bertepi aspal)
  aman: [
    120,
    120,
    `<rect class="im" x="23" y="23" width="74" height="74" rx="12" transform="rotate(45 60 60)"/>
<rect class="ga" stroke-width="5" x="28.5" y="28.5" width="63" height="63" rx="8" transform="rotate(45 60 60)"/>
<rect class="ia" x="55.5" y="36" width="9" height="31" rx="4.5"/><circle class="ia" cx="60" cy="79" r="5.5"/>`,
  ],
};

const pengurai = new DOMParser();

/** SVG ilustrasi siap pakai (dekoratif: aria-hidden). `kelas` menambah kelas CSS di samping "ilus". */
export function ilustrasi(nama, { kelas = "" } = {}) {
  const sumber = SUMBER[nama];
  if (!sumber) throw new Error(`Ilustrasi tidak dikenal: ${nama}`);
  const [lebar, tinggi, isi] = sumber;
  const dok = pengurai.parseFromString(`<svg xmlns="${NS}" viewBox="0 0 ${lebar} ${tinggi}">${isi}</svg>`, "image/svg+xml");
  const svg = document.importNode(dok.documentElement, true);
  svg.setAttribute("class", `ilus ${kelas}`.trim());
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  return svg;
}

export const DAFTAR_ILUSTRASI = Object.keys(SUMBER);
