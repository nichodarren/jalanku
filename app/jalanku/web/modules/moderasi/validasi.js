// Validasi tindak lanjut (CR #120, replikasi JakLapor: Tindak Lanjut → Validasi → Selesai). Pemilik: M5.
// Kontrak: GET /api/admin/tindak-lanjut, POST /api/admin/laporan/{nomor}/validasi {keputusan, alasan}.
// Di JAKI validasi dilakukan Biro Pemerintahan; di JalanKu oleh Admin. Admin membandingkan foto sebelum/sesudah,
// membaca komentar petugas dan catatan AI (US-31), lalu menerima (→ Selesai) atau mengembalikan dengan alasan.

import { api } from "/shared/api.js";
import { LABEL_TINGKAT } from "/shared/konstanta.js";
import {
  bukaLembar,
  catatan,
  el,
  formatWaktu,
  ikon,
  keadaanKosong,
  kosongkan,
  tandaiSibuk,
  tungguDengan,
  umumkan,
} from "/shared/ui.js";

const MIN_ALASAN = 5; // sama dengan laporan.MIN_ALASAN

function fotoMini(foto, judul) {
  return el(
    "button",
    {
      type: "button",
      class: "foto-validasi",
      "aria-label": `Perbesar ${judul.toLowerCase()}`,
      onclick: () => bukaLembar({ judul, isi: [el("img", { class: "foto-penuh", src: foto.url, alt: judul })] }),
    },
    el("img", { src: foto.url, alt: "", loading: "lazy", decoding: "async" }),
    el("span", {}, judul),
  );
}

function kirim(nomor, keputusan, alasan = "") {
  return api.post(`/api/admin/laporan/${encodeURIComponent(nomor)}/validasi`, { keputusan, alasan });
}

function bukaKembalikan(item, setelahBerhasil) {
  const id = `alasan-kembali-${item.nomor}`;
  const pesan = el("div", { role: "alert" });
  const alasan = el("textarea", { id, rows: "3", maxlength: "200", required: true, minlength: String(MIN_ALASAN) });
  const tombol = el("button", { type: "submit", class: "bahaya utama besar penuh" }, ikon("rotate-ccw"), "Kembalikan ke petugas");
  const form = el(
    "form",
    { class: "tumpuk" },
    el(
      "div",
      { class: "isian" },
      el("label", { for: id }, "Alasan pengembalian"),
      alasan,
      el("p", { class: "bantuan" }, `Wajib, ${MIN_ALASAN}–200 karakter. Dibaca petugas dan pelapor.`),
    ),
    pesan,
    tombol,
  );
  const lembar = bukaLembar({ judul: `Kembalikan ${item.nomor}`, isi: [form] });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    kosongkan(pesan);
    if (alasan.value.trim().length < MIN_ALASAN) {
      pesan.append(catatan("galat", el("p", {}, `Tulis alasan minimal ${MIN_ALASAN} karakter.`)));
      alasan.focus();
      return;
    }
    const pulihkan = tandaiSibuk(tombol, "Mengirim…");
    try {
      await kirim(item.nomor, "kembalikan", alasan.value);
      lembar.tutup();
      umumkan(`${item.nomor} dikembalikan ke petugas.`);
      setelahBerhasil();
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
}

function kartuTindakLanjut(item, muatUlang) {
  const pesan = el("div", { role: "alert" });
  const terima = el("button", { type: "button", class: "utama" }, ikon("check"), "Terima, tandai selesai");
  terima.addEventListener("click", async () => {
    kosongkan(pesan);
    const pulihkan = tandaiSibuk(terima, "Memproses…");
    try {
      await kirim(item.nomor, "terima");
      umumkan(`${item.nomor} divalidasi dan dinyatakan selesai.`, { nada: "sukses" });
      muatUlang({ fokus: true });
    } catch (galat) {
      pulihkan();
      pesan.append(catatan("galat", el("p", {}, galat.message)));
    }
  });
  return el(
    "article",
    { class: "kartu kartu-mod kartu-validasi", "aria-labelledby": `tl-${item.nomor}` },
    el(
      "div",
      { class: "kartu-mod-kepala" },
      el("h2", { id: `tl-${item.nomor}` }, el("a", { href: `#/laporan/${encodeURIComponent(item.nomor)}`, class: "nomor" }, item.nomor)),
    ),
    el(
      "p",
      { class: "redup" },
      [item.kecamatan ? `Kec. ${item.kecamatan}` : null, item.kota, LABEL_TINGKAT[item.tingkat]].filter(Boolean).join(" · "),
    ),
    el("p", { class: "redup" }, `${item.instansi_nama} · ${formatWaktu(item.tindak_lanjut_pada)}`),
    el(
      "div",
      { class: "foto-banding-validasi" },
      item.foto_sebelum[0] ? fotoMini(item.foto_sebelum[0], "Sebelum") : null,
      item.foto_sesudah[0] ? fotoMini(item.foto_sesudah[0], "Sesudah") : null,
    ),
    item.catatan_petugas ? el("blockquote", { class: "komentar-petugas" }, el("p", {}, item.catatan_petugas)) : null,
    item.perlu_ditinjau
      ? catatan("peringatan", el("p", {}, "AI JalanKu belum yakin jalan sudah baik. Periksa foto sesudah dengan teliti."))
      : null,
    el(
      "div",
      { class: "baris-aksi" },
      terima,
      el("button", { type: "button", class: "bahaya", onclick: () => bukaKembalikan(item, () => muatUlang({ fokus: true })) }, ikon("rotate-ccw"), "Kembalikan"),
    ),
    pesan,
  );
}

/** Isi daftar validasi; mengembalikan jumlah item (untuk lencana segmen). */
export async function muatTindakLanjut(daftar, { fokus = false } = {}) {
  let item;
  try {
    item = await tungguDengan(daftar, api.get("/api/admin/tindak-lanjut"), { jumlah: 2 });
  } catch (galat) {
    kosongkan(daftar);
    daftar.append(catatan("galat", el("p", {}, `Daftar tindak lanjut gagal dimuat: ${galat.message}`)));
    return 0;
  }
  kosongkan(daftar);
  const muatUlang = (opsi) => muatTindakLanjut(daftar, opsi);
  if (item.length) {
    for (const satu of item) daftar.append(kartuTindakLanjut(satu, muatUlang));
  } else {
    daftar.append(keadaanKosong({ ikon: "circle-check", judul: "Tidak ada tindak lanjut", teks: "Semua tindak lanjut sudah divalidasi." }));
  }
  if (fokus && !document.querySelector("dialog[open]")) {
    const sasaran = daftar.querySelector(".kartu-mod h2") || daftar.querySelector(".kosong h2");
    if (sasaran) {
      sasaran.setAttribute("tabindex", "-1");
      sasaran.focus();
    }
  }
  return item.length;
}
