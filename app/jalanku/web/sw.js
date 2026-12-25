// Service worker: cache kerangka aplikasi (bukan data API). Pemilik: M1.
// Naikkan VERSI setiap kali daftar berkas inti berubah.
// Strategi: jaringan dulu supaya kode terbaru selalu dipakai saat online; salinan terakhir setiap berkas
// statis disimpan, jadi tampilan tetap terbuka saat sinyal hilang (data API tidak di-cache).
const VERSI = "jalanku-v2.0.1";
const INTI = [
  "/",
  "/index.html",
  "/app.js",
  "/manifest.webmanifest",
  "/shared/gaya.css",
  "/vendor/jakarta/pjs-400.woff2",
  "/vendor/jakarta/pjs-500.woff2",
  "/vendor/jakarta/pjs-600.woff2",
  "/vendor/jakarta/pjs-700.woff2",
  "/vendor/jakarta/pjs-800.woff2",
  "/shared/api.js",
  "/shared/ui.js",
  "/shared/konstanta.js",
  "/shared/peta-dasar.js",
  "/vendor/lucide/ikon.svg",
  "/vendor/leaflet/leaflet.js",
  "/vendor/leaflet/leaflet.css",
  "/vendor/markercluster/leaflet.markercluster.js",
  "/vendor/markercluster/MarkerCluster.css",
  "/shared/ilustrasi.js",
  "/ikon/ikon.svg",
  "/ikon/favicon.svg",
  "/ikon/ilustrasi/beranda-terang.svg",
  "/ikon/ilustrasi/beranda-gelap.svg",
];

self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSI).then((c) => c.addAll(INTI))));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== VERSI).map((n) => caches.delete(n))))),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(e.request)
      .then((respons) => {
        if (respons.ok) {
          const salinan = respons.clone();
          caches.open(VERSI).then((c) => c.put(e.request, salinan));
        }
        return respons;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
