// Langkah 2 halaman #/lapor: pin dari foto, GPS HP, atau manual; wilayah dan tawaran dukung
// (US-04, US-08, US-09, US-10). Pemilik: M3. Kontrak: POST /api/lokasi, POST /api/laporan/{nomor}/dukung.
// Pola pin tetap di tengah (seperti aplikasi transportasi daring yang akrab bagi warga Jakarta): peta
// digeser di bawah pin; ketuk peta memindahkan titik itu ke tengah (alternatif satu ketukan untuk seretan,
// WCAG 2.5.7); keyboard menggeser peta dengan tombol panah. Lokasi selalu ditulis ulang sebagai teks.
// CR #120 R3 (replikasi JakLapor): sakelar "Sama dengan lokasi foto" / "Atur lokasi sendiri", alamat jalan dari
// server (Nominatim/OSM), dan detail alamat/patokan maks. 100 karakter.

import { api } from "/shared/api.js";
import { buatPeta, kurangiGerak } from "/shared/peta-dasar.js";
import { catatan, el, ikon, kosongkan, lencanaStatus, lencanaTingkat } from "/shared/ui.js";

const ZOOM_TITIK = 18;
export const MAKS_DETAIL_ALAMAT = 100;

/**
 * `keadaan` = { foto, pin, lokasi, abaikanDuplikat, pinDipastikan }, dipakai bersama halaman induk.
 * Mengembalikan { bagian, buka(), periksaUlang(), tutup() }.
 */
export function langkahLokasi(keadaan, { kembali, lanjut, sudahDukung }) {
  const kanvas = el("div", {
    class: "pl-peta-kanvas",
    role: "region",
    "aria-label": "Peta lokasi kerusakan. Pin ada di tengah peta: geser peta dengan jari atau tombol panah, atau ketuk titik kerusakan.",
  });
  const pin = el("div", { class: "pin-tengah", "aria-hidden": "true" }, el("span", { class: "pin-kepala" }), el("span", { class: "pin-bayang" }));
  const tombolGps = el("button", { type: "button", class: "pl-gps kaca" }, ikon("locate-fixed"), "Lokasi sekarang");
  const sumber = el("p", { class: "pl-sumber", role: "status" }, "Geser peta sampai pin tepat di titik kerusakan.");
  const hasil = el("div", { class: "tumpuk", "aria-live": "polite" });
  const alasan = el("p", { class: "redup pl-alasan", id: "pl-alasan-lokasi" });
  const tombolLanjut = el("button", { type: "button", class: "utama besar penuh", "aria-describedby": "pl-alasan-lokasi" }, "Lanjut");

  // Sakelar sumber lokasi seperti JakLapor. Radio asli di dalam .segmen (gaya label:has(input:checked)).
  const radioFoto = el("input", { type: "radio", name: "pl-mode-lokasi", value: "foto" });
  const radioSendiri = el("input", { type: "radio", name: "pl-mode-lokasi", value: "sendiri" });
  const catatanTanpaGps = el("p", { class: "bantuan", hidden: true }, "Foto tidak menyimpan lokasi. Atur lokasinya di peta.");
  const sakelar = el(
    "div",
    { class: "segmen pl-mode-lokasi", role: "radiogroup", "aria-label": "Sumber lokasi" },
    el("label", {}, radioFoto, "Sama dengan lokasi foto"),
    el("label", {}, radioSendiri, "Atur lokasi sendiri"),
  );

  const detailAlamat = el("input", {
    id: "pl-detail-alamat",
    type: "text",
    maxlength: MAKS_DETAIL_ALAMAT,
    autocomplete: "off",
    placeholder: "Contoh: depan halte, lajur kiri",
    "aria-describedby": "pl-detail-hitung",
  });
  const hitungDetail = el("p", { class: "bantuan pl-hitung", id: "pl-detail-hitung" }, `0/${MAKS_DETAIL_ALAMAT} karakter`);
  detailAlamat.addEventListener("input", () => {
    keadaan.detailAlamat = detailAlamat.value;
    hitungDetail.textContent = `${detailAlamat.value.length}/${MAKS_DETAIL_ALAMAT} karakter`;
  });
  const isianDetail = el(
    "div",
    { class: "isian", hidden: true },
    el("label", { for: "pl-detail-alamat" }, "Detail alamat atau patokan ", el("span", { class: "redup" }, "(opsional)")),
    detailAlamat,
    hitungDetail,
  );
  let peta = null;
  let lingkaran = null;
  let jeda = null;
  let gerakKode = false; // peta sedang digeser oleh kode (foto/GPS), bukan pengguna
  let interaksi = false; // pengguna sudah menyentuh/menggeser peta
  let nomorPeriksa = 0; // jawaban lama diabaikan bila pin sudah pindah
  let nomorGps = 0; // GPS yang datang terlambat tidak boleh menimpa pin pilihan pengguna
  let ditutup = false;

  function alasanBelumBisa() {
    const l = keadaan.lokasi;
    if (!keadaan.pin) return "Tentukan lokasi dulu: geser peta atau ketuk Lokasi sekarang.";
    if (!l) return "Tunggu, wilayah sedang dicek.";
    if (!l.di_dalam) return "Lokasi ini di luar wilayah layanan JalanKu.";
    if (l.duplikat.length && !keadaan.abaikanDuplikat) return "Pilih dulu: dukung laporan yang sudah ada, atau kirim laporan baru.";
    if (l.perlu_konfirmasi_pin && !keadaan.pinDipastikan) return "Pastikan posisi pin sudah tepat.";
    return "";
  }

  function perbaruiTombol() {
    const teks = alasanBelumBisa();
    tombolLanjut.setAttribute("aria-disabled", String(Boolean(teks)));
    alasan.textContent = teks;
  }

  tombolLanjut.addEventListener("click", () => {
    if (alasanBelumBisa()) {
      alasan.classList.add("tegas");
      setTimeout(() => alasan.classList.remove("tegas"), 600);
      return;
    }
    lanjut();
  });

  function aturMode(mode) {
    keadaan.modeLokasi = mode;
    radioFoto.checked = mode === "foto";
    radioSendiri.checked = mode === "sendiri";
  }

  function lokasiFoto() {
    return keadaan.foto.find((f) => f.gps)?.gps ?? null;
  }

  radioFoto.addEventListener("change", () => {
    const gps = lokasiFoto();
    if (!gps) return;
    aturMode("foto");
    aturPandang(gps.lat, gps.lon, "exif");
  });
  radioSendiri.addEventListener("change", () => {
    aturMode("sendiri");
    if (!keadaan.pin) pakaiGps();
    else sumber.textContent = "Geser peta sampai pin tepat di titik kerusakan.";
  });

  function taruhPin(lat, lon, asal, akurasi = null) {
    if (ditutup) return;
    if (asal === "manual") aturMode("sendiri");
    nomorGps++;
    keadaan.pin = { lat, lon, sumber: asal, akurasi };
    keadaan.pinDipastikan = false;
    keadaan.abaikanDuplikat = false;
    if (asal !== "gps" && lingkaran) {
      lingkaran.remove();
      lingkaran = null;
    }
    sumber.textContent = {
      exif: "Lokasi dari data foto. Geser bila belum tepat.",
      gps: `Lokasi dari GPS${akurasi ? ` (±${Math.round(akurasi)} m)` : ""}. Geser bila belum tepat.`,
      manual: "Lokasi dipilih di peta.",
    }[asal];
    periksa();
  }

  /** Pindahkan peta ke titik dari foto/GPS lalu taruh pin di sana (bukan dianggap geseran pengguna). */
  function aturPandang(lat, lon, asal, akurasi = null) {
    gerakKode = true;
    peta.setView([lat, lon], ZOOM_TITIK, { animate: false });
    gerakKode = false;
    taruhPin(lat, lon, asal, akurasi);
  }

  function periksa() {
    clearTimeout(jeda);
    keadaan.lokasi = null;
    const ke = ++nomorPeriksa;
    perbaruiTombol();
    isianDetail.hidden = true;
    kosongkan(hasil);
    hasil.append(el("p", { class: "pl-memeriksa" }, el("span", { class: "pemutar", "aria-hidden": "true" }), "Mengecek wilayah…"));
    jeda = setTimeout(async () => {
      const { lat, lon, akurasi } = keadaan.pin;
      try {
        const jawaban = await api.post("/api/lokasi", { lat, lon, akurasi_gps: akurasi });
        if (ke !== nomorPeriksa || ditutup) return;
        keadaan.lokasi = jawaban;
        gambarHasil();
      } catch (galat) {
        if (ke !== nomorPeriksa || ditutup) return;
        kosongkan(hasil);
        hasil.append(
          catatan("galat", el("p", {}, `Lokasi belum bisa dicek: ${galat.message}`)),
          el("button", { type: "button", class: "lembut", onclick: periksa }, ikon("refresh-cw"), "Coba lagi"),
        );
      }
    }, 350);
  }

  function kartuDuplikat(d, i) {
    const pesan = el("p", { class: "galat", role: "alert" });
    const idJudul = `pl-duplikat-${i}`;
    // Nama aksesibel diawali teks yang terlihat (WCAG 2.5.3); nomornya lewat aria-describedby.
    const tombol = el("button", { type: "button", class: "utama", "aria-describedby": idJudul }, ikon("hand-heart"), "Dukung laporan ini");
    tombol.addEventListener("click", async () => {
      tombol.disabled = true;
      pesan.textContent = "";
      try {
        sudahDukung(await api.post(`/api/laporan/${encodeURIComponent(d.nomor)}/dukung`));
      } catch (galat) {
        pesan.textContent = galat.message;
        tombol.disabled = false;
      }
    });
    // Laporan yang masih menunggu verifikasi belum publik (BR-06): tanpa tautan detail.
    const nomor =
      d.status === "menunggu_verifikasi"
        ? el("span", { class: "nomor" }, d.nomor)
        : el("a", { href: `#/laporan/${encodeURIComponent(d.nomor)}`, target: "_blank", rel: "noopener", class: "nomor" }, d.nomor);
    return el(
      "li",
      { class: "pl-duplikat" },
      el("p", { class: "baris-judul", id: idJudul }, nomor, el("span", { class: "redup" }, ` · ${Math.round(d.jarak_m)} m dari pin`)),
      el("div", { class: "deret-lencana" }, lencanaTingkat(d.tingkat), lencanaStatus(d.status)),
      el("p", { class: "redup" }, d.jumlah_dukungan ? `${d.jumlah_dukungan} warga sudah mendukung` : "Belum ada dukungan"),
      tombol,
      pesan,
    );
  }

  function gambarHasil() {
    const l = keadaan.lokasi;
    kosongkan(hasil);
    isianDetail.hidden = !l.di_dalam;
    if (!l.di_dalam) {
      hasil.append(
        catatan(
          "galat",
          el("p", { class: "tebal" }, "Lokasi ini di luar wilayah layanan JalanKu"),
          el("p", {}, "JalanKu melayani DKI Jakarta daratan. Geser pin bila posisinya keliru."),
          l.kanal_luar
            ? el(
                "p",
                {},
                "Untuk lokasi ini, laporkan lewat ",
                el("a", { href: l.kanal_luar.url, target: "_blank", rel: "noopener noreferrer" }, l.kanal_luar.nama),
                ".",
              )
            : null,
        ),
      );
      perbaruiTombol();
      return;
    }
    hasil.append(
      el(
        "div",
        { class: "grup pl-wilayah" },
        el(
          "div",
          { class: "baris" },
          el("span", { class: "petak-ikon" }, ikon("map-pin")),
          el(
            "span",
            { class: "baris-isi" },
            el("span", { class: "baris-judul" }, l.alamat || `Kec. ${l.kecamatan}, ${l.kota}`),
            el("span", { class: "baris-ket" }, `${l.alamat ? `Kec. ${l.kecamatan}, ${l.kota} · ` : ""}Diteruskan ke ${l.instansi.nama_pendek}`),
          ),
        ),
      ),
      l.alamat ? el("p", { class: "bantuan pl-atribusi" }, "Alamat dari © kontributor OpenStreetMap") : null,
    );
    if (l.perlu_konfirmasi_pin) {
      const centang = el("input", { id: "pl-pasti", type: "checkbox", checked: keadaan.pinDipastikan });
      centang.addEventListener("change", () => {
        keadaan.pinDipastikan = centang.checked;
        perbaruiTombol();
      });
      hasil.append(
        catatan(
          "peringatan",
          el("p", {}, `GPS kurang akurat (±${Math.round(keadaan.pin.akurasi)} m). Geser peta sampai pin tepat.`),
          el("label", { class: "centang", for: "pl-pasti" }, centang, "Posisi pin sudah saya pastikan"),
        ),
      );
    }
    if (l.duplikat.length && !keadaan.abaikanDuplikat) {
      hasil.append(
        el(
          "section",
          { class: "kartu pl-duplikat-kartu", "aria-labelledby": "pl-judul-duplikat" },
          el("h3", { id: "pl-judul-duplikat" }, "Sudah ada laporan di dekat sini"),
          el("p", { class: "redup" }, "Kerusakannya sama? Dukung saja."),
          el("ul", { class: "tumpuk" }, l.duplikat.map(kartuDuplikat)),
          el(
            "button",
            {
              type: "button",
              class: "polos penuh",
              onclick: () => {
                keadaan.abaikanDuplikat = true;
                gambarHasil();
                tombolLanjut.focus();
              },
            },
            "Bukan, ini kerusakan lain",
          ),
        ),
      );
    }
    perbaruiTombol();
  }

  function pakaiGps() {
    const ke = ++nomorGps;
    const gagal = () => {
      if (ke !== nomorGps || ditutup) return;
      tombolGps.removeAttribute("aria-busy");
      sumber.textContent = "GPS tidak tersedia. Geser peta sampai pin tepat di titik kerusakan.";
    };
    if (!navigator.geolocation) {
      gagal();
      return;
    }
    tombolGps.setAttribute("aria-busy", "true");
    sumber.textContent = "Mencari lokasi Anda…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (ke !== nomorGps || ditutup) return;
        tombolGps.removeAttribute("aria-busy");
        if (lingkaran) lingkaran.remove();
        lingkaran = window.L.circle([coords.latitude, coords.longitude], {
          radius: coords.accuracy,
          className: "pl-akurasi",
          interactive: false,
        }).addTo(peta);
        aturPandang(coords.latitude, coords.longitude, "gps", coords.accuracy);
      },
      gagal,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }
  tombolGps.addEventListener("click", pakaiGps);

  function hapusPin() {
    clearTimeout(jeda);
    nomorPeriksa++;
    keadaan.pin = null;
    keadaan.lokasi = null;
    kosongkan(hasil);
    perbaruiTombol();
  }

  function siapkanPeta() {
    peta = buatPeta(kanvas, { kontrol: "topright" });
    // Setiap sentuhan/geseran/tombol pengguna berarti lokasi dipilih manual.
    for (const jenis of ["pointerdown", "wheel", "keydown"]) kanvas.addEventListener(jenis, () => (interaksi = true), { passive: true });
    peta.on("movestart", () => pin.classList.add("angkat"));
    peta.on("moveend", () => {
      pin.classList.remove("angkat");
      if (gerakKode || !interaksi) return;
      const c = peta.getCenter();
      if (keadaan.pin && Math.abs(keadaan.pin.lat - c.lat) < 1e-7 && Math.abs(keadaan.pin.lon - c.lng) < 1e-7) return;
      taruhPin(c.lat, c.lng, "manual");
    });
    peta.on("click", (e) => peta.panTo(e.latlng, { animate: !kurangiGerak() }));
  }

  /** Dipanggil setiap langkah ini ditampilkan (peta butuh wadah yang terlihat). */
  function buka() {
    if (ditutup) return;
    if (!peta) siapkanPeta();
    peta.invalidateSize();
    const dariFoto = lokasiFoto();
    radioFoto.disabled = !dariFoto;
    catatanTanpaGps.hidden = Boolean(dariFoto);
    const pinKini = keadaan.pin;
    // Pilihan pengguna selalu menang: pin yang digeser, atau "Atur lokasi sendiri" yang dipilih.
    if (pinKini && (pinKini.sumber === "manual" || keadaan.modeLokasi === "sendiri")) {
      aturMode("sendiri");
      return;
    }
    if (dariFoto) {
      aturMode("foto");
      if (pinKini?.sumber === "exif" && pinKini.lat === dariFoto.lat && pinKini.lon === dariFoto.lon) return;
      aturPandang(dariFoto.lat, dariFoto.lon, "exif");
      return;
    }
    aturMode("sendiri");
    if (pinKini?.sumber === "gps") return;
    if (pinKini) hapusPin(); // foto sumber koordinat sudah dihapus
    pakaiGps();
  }

  const bagian = el(
    "section",
    { class: "alur-langkah", hidden: true, "aria-labelledby": "pl-judul-lokasi" },
    el("h2", { id: "pl-judul-lokasi", tabindex: "-1" }, "Di mana lokasinya?"),
    sakelar,
    catatanTanpaGps,
    el("div", { class: "pl-peta" }, kanvas, pin, tombolGps),
    sumber,
    hasil,
    isianDetail,
    el(
      "div",
      { class: "alur-aksi" },
      alasan,
      tombolLanjut,
      el("button", { type: "button", class: "polos penuh", onclick: () => kembali() }, "Kembali ke foto"),
    ),
  );
  perbaruiTombol();

  return {
    bagian,
    buka,
    periksaUlang() {
      keadaan.abaikanDuplikat = false;
      if (keadaan.pin) periksa();
    },
    tutup() {
      ditutup = true;
      clearTimeout(jeda);
      if (peta) {
        peta.stop();
        peta.remove();
        peta = null;
      }
    },
  };
}
