// Umpan #/umpan "Laporan warga" (CR #120 R8, replikasi JakLapor: Di Sekitarmu / Terbaru). Pemilik: M6.
// Kontrak: GET /api/laporan-warga, POST /api/laporan/{nomor}/dukung, PUT/DELETE /api/laporan/{nomor}/tanda.
// Kartu seperti JakLapor: kategori + waktu, foto, status, lokasi, potongan deskripsi, lalu aksi Dukung · Simpan.
// Komentar/diskusi JakLapor sengaja belum ada (ditunda di CR #120).

import { api } from "/shared/api.js";
import {
  angka,
  catatan,
  el,
  getar,
  ikon,
  keadaanKosong,
  kosongkan,
  lencanaSimulasi,
  lencanaStatus,
  lencanaTingkat,
  muatCssModul,
  teksLokasi,
  tungguDengan,
  umumkan,
  waktuRelatif,
} from "/shared/ui.js";

const STATUS_BISA_DUKUNG = new Set(["belum_dikerjakan", "sedang_dikerjakan", "tindak_lanjut"]);

function teksJarak(m) {
  if (m === null || m === undefined) return null;
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
}

function perluMasuk(pesan) {
  umumkan(pesan, { nada: "info" });
  location.hash = "#/masuk";
}

/** Tombol Dukung: jumlah ikut diperbarui dari jawaban server. */
function tombolDukung(k, sesi) {
  const jumlah = el("span", { class: "angka" }, angka(k.jumlah_dukungan));
  const tombol = el("button", { type: "button", class: "umpan-aksi-tombol" }, ikon("hand-heart"), "Dukung", jumlah);
  if (!STATUS_BISA_DUKUNG.has(k.status)) {
    tombol.disabled = true;
    tombol.title = "Laporan yang sudah selesai tidak bisa didukung";
    return tombol;
  }
  tombol.addEventListener("click", async () => {
    const p = sesi?.pengguna;
    if (!p) return perluMasuk("Masuk dulu untuk mendukung laporan.");
    tombol.disabled = true;
    try {
      const r = await api.post(`/api/laporan/${encodeURIComponent(k.nomor)}/dukung`);
      jumlah.textContent = angka(r.jumlah_dukungan);
      tombol.setAttribute("aria-pressed", "true");
      getar(12);
      umumkan(r.baru ? "Dukungan tercatat" : "Anda sudah mendukung laporan ini");
    } catch (galat) {
      umumkan(galat.message, { nada: "galat" });
    } finally {
      tombol.disabled = false;
    }
  });
  return tombol;
}

/** Tombol Simpan (JakLapor "Simpan"; daftar di Aktivitas → Ditandai). */
function tombolSimpan(k, sesi) {
  const teks = el("span", {}, k.ditandai ? "Disimpan" : "Simpan");
  const tombol = el("button", { type: "button", class: "umpan-aksi-tombol", "aria-pressed": String(k.ditandai) }, ikon("bookmark"), teks);
  tombol.addEventListener("click", async () => {
    if (!sesi?.pengguna) return perluMasuk("Masuk dulu untuk menyimpan laporan.");
    const simpan = tombol.getAttribute("aria-pressed") !== "true";
    tombol.disabled = true;
    try {
      const url = `/api/laporan/${encodeURIComponent(k.nomor)}/tanda`;
      await (simpan ? api.put(url) : api.hapus(url));
      tombol.setAttribute("aria-pressed", String(simpan));
      teks.textContent = simpan ? "Disimpan" : "Simpan";
      umumkan(simpan ? "Disimpan ke Aktivitas" : "Dihapus dari simpanan");
    } catch (galat) {
      umumkan(galat.message, { nada: "galat" });
    } finally {
      tombol.disabled = false;
    }
  });
  return tombol;
}

function kartu(k, sesi) {
  const href = `#/laporan/${encodeURIComponent(k.nomor)}`;
  const lokasi = [k.alamat || teksLokasi(k), teksJarak(k.jarak_m)].filter(Boolean).join(" · ");
  return el(
    "li",
    {},
    el(
      "article",
      { class: "kartu umpan-kartu", "aria-labelledby": `umpan-${k.nomor}` },
      el(
        "a",
        { class: "umpan-tautan", href },
        el(
          "span",
          { class: "umpan-kepala" },
          el("span", { class: "umpan-kategori", id: `umpan-${k.nomor}` }, ikon("triangle-alert"), "Jalan rusak"),
          el("span", { class: "redup" }, waktuRelatif(k.dibuat_pada)),
        ),
        el(
          "span",
          { class: "umpan-foto" },
          k.foto_url ? el("img", { src: k.foto_url, alt: "", loading: "lazy", decoding: "async" }) : null,
          k.simulasi ? lencanaSimulasi() : null,
        ),
        el("span", { class: "deret-lencana" }, lencanaStatus(k.status), k.status !== "selesai" ? lencanaTingkat(k.tingkat) : null),
        el("span", { class: "umpan-lokasi" }, ikon("map-pin", { kelas: "kecil" }), lokasi || "Lokasi tidak diketahui"),
        k.keterangan ? el("span", { class: "umpan-teks" }, k.keterangan) : null,
        el("span", { class: "sr-only" }, `Nomor ${k.nomor}`),
      ),
      el("div", { class: "umpan-aksi" }, tombolDukung(k, sesi), tombolSimpan(k, sesi)),
    ),
  );
}

function posisiSekarang() {
  return new Promise((selesai, gagal) => {
    if (!navigator.geolocation) return gagal(new Error("GPS tidak tersedia di perangkat ini."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => selesai({ lat: coords.latitude, lon: coords.longitude }),
      () => gagal(new Error("Izin lokasi ditolak atau GPS mati.")),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
    );
  });
}

export async function halamanUmpan(wadah, _param, sesi) {
  await muatCssModul("/modules/peta/umpan.css");
  let urut = "sekitar";
  let posisi = null;
  let mulai = 0;
  let nomorMuat = 0;
  const daftar = el("ul", { class: "umpan-daftar" });
  const bawah = el("div", { class: "umpan-bawah" });
  const isi = el("div", { "aria-live": "polite" });

  const segmen = el(
    "div",
    { class: "segmen umpan-segmen", role: "group", "aria-label": "Urutkan laporan" },
    [
      ["sekitar", "Di sekitar Anda"],
      ["terbaru", "Terbaru"],
    ].map(([nilai, label]) =>
      el(
        "button",
        {
          type: "button",
          "aria-pressed": String(nilai === urut),
          "data-urut": nilai,
          onclick: () => {
            if (urut === nilai) return;
            urut = nilai;
            for (const b of segmen.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.urut === urut));
            muatAwal();
          },
        },
        label,
      ),
    ),
  );

  wadah.append(
    el(
      "div",
      { class: "umpan" },
      el(
        "header",
        { class: "kepala-halaman" },
        el("h1", {}, "Laporan warga"),
        el("p", { class: "redup" }, "Laporan publik yang sudah diteruskan ke Sudin."),
      ),
      segmen,
      isi,
    ),
  );

  async function muatHalaman() {
    const q = new URLSearchParams({ urut, mulai: String(mulai) });
    if (urut === "sekitar") {
      q.set("lat", posisi.lat);
      q.set("lon", posisi.lon);
    }
    return api.get(`/api/laporan-warga?${q}`);
  }

  function gambarBawah(berikutnya) {
    kosongkan(bawah);
    if (berikutnya === null) return;
    const lagi = el("button", { type: "button", class: "lembut penuh" }, "Muat lebih banyak");
    lagi.addEventListener("click", async () => {
      lagi.disabled = true;
      mulai = berikutnya;
      try {
        const j = await muatHalaman();
        daftar.append(...j.item.map((k) => kartu(k, sesi)));
        gambarBawah(j.berikutnya);
      } catch (galat) {
        lagi.disabled = false;
        umumkan(`Gagal memuat: ${galat.message}`, { nada: "galat" });
      }
    });
    bawah.append(lagi);
  }

  async function muatAwal() {
    const ke = ++nomorMuat;
    mulai = 0;
    kosongkan(isi);
    kosongkan(daftar);
    try {
      if (urut === "sekitar" && !posisi) posisi = await tungguDengan(isi, posisiSekarang());
      const j = await tungguDengan(isi, muatHalaman());
      if (ke !== nomorMuat) return;
      kosongkan(isi);
      if (!j.item.length) {
        isi.append(
          keadaanKosong({
            ikon: "map-pin",
            judul: urut === "sekitar" ? "Belum ada laporan di sekitar Anda" : "Belum ada laporan",
            teks: urut === "sekitar" ? "Dalam radius 5 km dari lokasi Anda." : "Laporan warga yang sudah diteruskan tampil di sini.",
            aksi: el("a", { href: "#/lapor", class: "tombol utama" }, ikon("camera"), "Lapor"),
          }),
        );
        return;
      }
      daftar.append(...j.item.map((k) => kartu(k, sesi)));
      isi.append(daftar, bawah);
      gambarBawah(j.berikutnya);
    } catch (galat) {
      if (ke !== nomorMuat) return;
      kosongkan(isi);
      if (urut === "sekitar" && !posisi) {
        isi.append(
          keadaanKosong({
            ikon: "locate-fixed",
            judul: "Lokasi belum tersedia",
            teks: galat.message,
            aksi: el(
              "button",
              { type: "button", class: "tombol utama", onclick: () => segmen.querySelector('[data-urut="terbaru"]').click() },
              "Lihat yang terbaru",
            ),
          }),
        );
        return;
      }
      isi.append(
        catatan("galat", el("p", {}, `Laporan gagal dimuat: ${galat.message}`)),
        el("button", { type: "button", class: "lembut", onclick: muatAwal }, ikon("refresh-cw"), "Coba lagi"),
      );
    }
  }

  await muatAwal();
}
