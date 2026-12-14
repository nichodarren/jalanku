// Membaca koordinat GPS dari EXIF foto JPEG di perangkat, SEBELUM foto dikompres (US-04). Pemilik: M3.
// Kompresi lewat canvas membuang semua EXIF, jadi metadata kamera tidak ikut terkirim; yang dikirim
// hanya titik yang tampil sebagai pin di peta.
// Diport dari jalanku-v0 app/jalanku/web/js/exif.js (karya Yosua).

function rasional(view, off, le) {
  const a = view.getUint32(off, le);
  const b = view.getUint32(off + 4, le);
  return b ? a / b : 0;
}

export async function bacaGpsExif(file) {
  try {
    if (!file || !/jpe?g$/i.test(file.type || file.name)) return null;
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (p + 4 < v.byteLength) {
      const marker = v.getUint16(p);
      const len = v.getUint16(p + 2);
      if (marker === 0xffe1 && v.getUint32(p + 4) === 0x45786966) {
        return parseTiff(v, p + 10); // segmen "Exif"
      }
      if ((marker & 0xff00) !== 0xff00 || len < 2) return null;
      p += 2 + len;
    }
  } catch {
    /* berkas rusak atau tidak lazim: anggap tidak ada GPS */
  }
  return null;
}

function parseTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  if (v.getUint16(t + 2, le) !== 42) return null;
  const ifd0 = t + v.getUint32(t + 4, le);
  let gpsOff = null;
  const n0 = v.getUint16(ifd0, le);
  for (let i = 0; i < n0; i++) {
    const e = ifd0 + 2 + i * 12;
    if (v.getUint16(e, le) === 0x8825) gpsOff = t + v.getUint32(e + 8, le);
  }
  if (gpsOff === null) return null;
  const tag = {};
  const n = v.getUint16(gpsOff, le);
  for (let i = 0; i < n; i++) {
    const e = gpsOff + 2 + i * 12;
    const id = v.getUint16(e, le);
    const tipe = v.getUint16(e + 2, le);
    if ((id === 1 || id === 3) && tipe === 2) tag[id] = String.fromCharCode(v.getUint8(e + 8));
    if ((id === 2 || id === 4) && tipe === 5) {
      const o = t + v.getUint32(e + 8, le);
      tag[id] = rasional(v, o, le) + rasional(v, o + 8, le) / 60 + rasional(v, o + 16, le) / 3600;
    }
  }
  if (tag[2] === undefined || tag[4] === undefined) return null;
  const lat = tag[2] * (tag[1] === "S" ? -1 : 1);
  const lon = tag[4] * (tag[3] === "W" ? -1 : 1);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
  return { lat, lon };
}
