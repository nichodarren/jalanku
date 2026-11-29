// Langkah 2 halaman #/lapor: pin dari foto, GPS HP, atau manual; wilayah dan tawaran dukung
// (US-04, US-08, US-09, US-10). Pemilik: M3. Kontrak: POST /api/lokasi, POST /api/laporan/{nomor}/dukung.

import { api } from "/shared/api.js";
import { buatPeta } from "/shared/peta-dasar.js";
import { el, kosongkan } from "/shared/ui.js";
import { labelStatus } from "./bantu.js";

const ZOOM_TITIK = 18;

/**
 * `keadaan` = { foto, pin, lokasi, abaikanDuplikat, pinDipastikan }, dipakai bersama halaman induk.
 * Mengembalikan { bagian, buka(), periksaUlang(pesan), tutup() }.
 */
export function langkahLokasi(keadaan, { kembali, lanjut, sudahDukung }) {
  const kanvas = el("div", { class: "peta pl-peta", role: "region", "aria-label": "Peta lokasi kerusakan. Ketuk untuk menaruh pin." });
  const sumber = el("p", { class: "redup", role: "status" });
  const hasil = el("div", { "aria-live": "polite" });
  const tombolLanjut = el("button", { type: "button", disabled: true, onclick: () => lanjut() }, "Lanjut");
  let peta = null;
  let penanda = null;
  let lingkaran = null;
  let jeda = null;
  let nomorPeriksa = 0; // jawaban lama diabaikan bila pin sudah pindah
  let nomorGps = 0; // GPS yang datang terlambat tidak boleh menimpa pin pilihan pengguna
  let ditutup = false;

  function bolehLanjut() {
    const l = keadaan.lokasi;
    return Boolean(
      l &&
        l.di_dalam &&
        (!l.duplikat.length || keadaan.abaikanDuplikat) &&
        (!l.perlu_konfirmasi_pin || keadaan.pinDipastikan),
    );
  }

  function perbaruiTombol() {
    tombolLanjut.disabled = !bolehLanjut();
  }

  function taruhPin(lat, lon, asal, akurasi = null) {
    if (ditutup) return;
    nomorGps++;
    keadaan.pin = { lat, lon, sumber: asal, akurasi };
    keadaan.pinDipastikan = false;
    keadaan.abaikanDuplikat = false;
    if (asal !== "gps" && lingkaran) {
      lingkaran.remove();
      lingkaran = null;
    }
    if (!penanda) {
      penanda = window.L.marker([lat, lon], { draggable: true, title: "Lokasi kerusakan", alt: "Pin lokasi kerusakan" }).addTo(peta);
      penanda.on("dragend", () => {
        const p = penanda.getLatLng();
        taruhPin(p.lat, p.lng, "manual");
      });
    } else {
      penanda.setLatLng([lat, lon]);
    }
    sumber.textContent = {
      exif: "Lokasi diambil dari foto. Pastikan sudah tepat.",
      gps: "Lokasi diambil dari GPS HP-mu. Pastikan sudah tepat.",
      manual: "Lokasi dari pin yang kamu taruh.",
    }[asal];
    periksa();
  }

  function periksa() {
    clearTimeout(jeda);
    keadaan.lokasi = null;
    const ke = ++nomorPeriksa;
    perbaruiTombol();
    kosongkan(hasil);
    hasil.append(el("p", { class: "redup" }, "Mengecek wilayah..."));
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
          el("p", { class: "galat", role: "alert" }, `Lokasi belum bisa dicek: ${galat.message}`),
          el("button", { type: "button", class: "pl-sekunder", onclick: periksa }, "Coba lagi"),
        );
      }
    }, 300);
  }

  function kartuDuplikat(d) {
    const pesan = el("p", { class: "galat", role: "alert" });
    const tombol = el("button", { type: "button", "aria-label": `Dukung laporan ${d.nomor}` }, "Dukung laporan ini");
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
    const judul =
      d.status === "menunggu_verifikasi"
        ? d.nomor
        : el("a", { href: `#/laporan/${encodeURIComponent(d.nomor)}`, target: "_blank", rel: "noopener" }, d.nomor);
    return el(
      "li",
      { class: "kartu" },
      el("p", { class: "pl-tebal" }, judul, `: ${labelStatus(d.status, d.tingkat)}`),
      el("p", { class: "redup" }, `${Math.round(d.jarak_m)} m dari pinmu, ${d.jumlah_dukungan} dukungan`),
      tombol,
      pesan,
    );
  }

  function gambarHasil() {
    const l = keadaan.lokasi;
    kosongkan(hasil);
    if (!l.di_dalam) {
      hasil.append(
        el(
          "div",
          { class: "kartu pl-tolak" },
          el("p", { class: "pl-tebal" }, "Lokasi ini di luar wilayah layanan JalanKu (DKI Jakarta daratan)."),
          el("p", {}, "Laporan tidak bisa dikirim dari titik ini. Geser pin bila posisinya keliru."),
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
        { class: "kartu" },
        el("p", { class: "pl-tebal" }, `Kec. ${l.kecamatan}, ${l.kota}`),
        el("p", { class: "redup" }, `Laporan diteruskan ke ${l.instansi.nama_pendek}.`),
      ),
    );
    if (l.perlu_konfirmasi_pin) {
      const centang = el("input", { id: "pl-pasti", type: "checkbox", checked: keadaan.pinDipastikan });
      centang.addEventListener("change", () => {
        keadaan.pinDipastikan = centang.checked;
        perbaruiTombol();
      });
      hasil.append(
        el(
          "div",
          { class: "kartu pl-awas" },
          el("p", {}, `Akurasi GPS rendah (sekitar ${Math.round(keadaan.pin.akurasi)} m). Pastikan pin tepat di titik kerusakan.`),
          el("label", { class: "pl-centang", for: "pl-pasti" }, centang, "Posisi pin sudah saya pastikan"),
        ),
      );
    }
    if (l.duplikat.length && !keadaan.abaikanDuplikat) {
      hasil.append(
        el(
          "div",
          { class: "pl-awas kartu" },
          el("h3", {}, "Kerusakan ini mungkin sudah dilaporkan"),
          el("ul", { class: "pl-daftar" }, l.duplikat.map(kartuDuplikat)),
          el(
            "button",
            {
              type: "button",
              class: "pl-sekunder",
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
      sumber.textContent =
        "Lokasi HP tidak bisa dipakai (izin ditolak atau GPS mati). Ketuk peta di titik kerusakan untuk menaruh pin, " +
        "atau geser peta lalu tekan Taruh pin di tengah peta.";
    };
    if (!navigator.geolocation) {
      gagal();
      return;
    }
    sumber.textContent = "Mencari lokasimu...";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (ke !== nomorGps || ditutup) return;
        if (lingkaran) lingkaran.remove();
        lingkaran = window.L.circle([coords.latitude, coords.longitude], {
          radius: coords.accuracy,
          className: "pl-akurasi",
          interactive: false,
        }).addTo(peta);
        peta.setView([coords.latitude, coords.longitude], ZOOM_TITIK);
        taruhPin(coords.latitude, coords.longitude, "gps", coords.accuracy);
      },
      gagal,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }

  function hapusPin() {
    clearTimeout(jeda);
    nomorPeriksa++;
    penanda?.remove();
    penanda = null;
    keadaan.pin = null;
    keadaan.lokasi = null;
    kosongkan(hasil);
    perbaruiTombol();
  }

  /** Dipanggil setiap langkah ini ditampilkan (peta butuh wadah yang terlihat). */
  function buka() {
    if (ditutup) return;
    if (!peta) {
      peta = buatPeta(kanvas);
      peta.on("click", (e) => taruhPin(e.latlng.lat, e.latlng.lng, "manual"));
    }
    peta.invalidateSize();
    const dariFoto = keadaan.foto.find((f) => f.gps)?.gps;
    const pin = keadaan.pin;
    if (pin?.sumber === "manual") return; // pilihan pengguna selalu menang
    if (dariFoto) {
      if (pin?.sumber === "exif" && pin.lat === dariFoto.lat && pin.lon === dariFoto.lon) return;
      peta.setView([dariFoto.lat, dariFoto.lon], ZOOM_TITIK);
      taruhPin(dariFoto.lat, dariFoto.lon, "exif");
      return;
    }
    if (pin?.sumber === "gps") return;
    if (pin) hapusPin(); // foto sumber koordinat sudah dihapus
    pakaiGps();
  }

  const bagian = el(
    "section",
    { hidden: true },
    el("h2", { tabindex: "-1" }, "2 dari 3: Di mana lokasinya?"),
    el("p", { class: "redup" }, "Ketuk peta atau geser pin supaya tepat di titik kerusakan."),
    kanvas,
    el(
      "div",
      { class: "pl-aksi" },
      el("button", { type: "button", class: "pl-sekunder", onclick: pakaiGps }, "Pakai lokasi HP saya"),
      el(
        "button",
        {
          type: "button",
          class: "pl-sekunder",
          onclick: () => {
            const tengah = peta.getCenter();
            taruhPin(tengah.lat, tengah.lng, "manual");
          },
        },
        "Taruh pin di tengah peta",
      ),
    ),
    sumber,
    hasil,
    el(
      "div",
      { class: "pl-aksi" },
      tombolLanjut,
      el("button", { type: "button", class: "pl-sekunder", onclick: () => kembali() }, "Kembali ke foto"),
    ),
  );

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
