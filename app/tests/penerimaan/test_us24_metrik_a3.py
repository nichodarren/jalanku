"""US-24 Metrik hipotesis A3 (pemilik M5). Skenario penerimaan lewat API (issue #90)."""

from __future__ import annotations

from conftest import TITIK, foto_bytes
from jalanku.core import koneksi
from jalanku.modules import laporan as L


def _laporan_milik(klien) -> L.Laporan:
    """Laporan SIMULASI terverifikasi milik pengguna ``klien`` (None = tanpa pelapor)."""
    pid = klien.get("/api/akun/saya").json()["id"] if klien is not None else None
    lat, lon = TITIK["monas"]
    return L.buat_laporan(
        L.LaporanBaru(
            pelapor_id=pid,
            lat=lat,
            lon=lon,
            sumber_lokasi="gps",
            kota="Jakarta Pusat",
            kecamatan="Gambir",
            instansi_id="SUDIN_JP",
            foto=[foto_bytes()],
            keputusan_ai="terverifikasi",
            tingkat=L.TINGKAT_RUSAK,
            simulasi=False,  # laporan warga; simulasi=True khusus contoh-data
        )
    )


def _kejadian() -> list[dict]:
    kon = koneksi()
    try:
        return [dict(b) for b in kon.execute("SELECT * FROM statistik_kejadian ORDER BY id")]
    finally:
        kon.close()


def _buka(klien, nomor: str, jenis: str = "buka_status"):
    return klien.post("/api/statistik/kejadian", json={"jenis": jenis, "nomor": nomor})


def test_us24_buka_status_tercatat_tanpa_identitas(klien):
    """Given halaman detail laporan dibuka / When frontend mengirim POST /api/statistik/kejadian
    {jenis: "buka_status", nomor} / Then server menjawab 204 dan menyimpan jenis, laporan_id,
    oleh_pelapor, waktu, tanpa id pengguna."""
    lap = _laporan_milik(None)

    r = _buka(klien, lap.nomor)

    assert r.status_code == 204
    [baris] = _kejadian()
    assert set(baris) == {"id", "jenis", "laporan_id", "oleh_pelapor", "waktu"}
    assert (baris["jenis"], baris["laporan_id"], baris["oleh_pelapor"]) == ("buka_status", lap.id, 0)


def test_us24_pembuka_pelapornya_sendiri(buat_klien, klien):
    """Given saya masuk sebagai pelapor laporan itu / When saya membuka halaman statusnya / Then
    kejadian tercatat dengan oleh_pelapor = 1; pembuka lain atau tanpa login = 0."""
    pemilik = buat_klien("pelapor", email="pemilik.us24@uji.test")
    lain = buat_klien("pelapor", email="lain.us24@uji.test")
    lap = _laporan_milik(pemilik)

    for k in (pemilik, lain, klien):
        assert _buka(k, lap.nomor).status_code == 204

    assert [b["oleh_pelapor"] for b in _kejadian()] == [1, 0, 0]


def test_us24_laporan_dibuat_ikut_terhitung(klien):
    """Given laporan baru dibuat / When metrik dihitung / Then laporan itu masuk penyebut metrik
    (n_laporan). Penyebut diambil dari laporan.cari_laporan, jadi tidak perlu baris laporan_dibuat."""
    sebelum = klien.get("/api/statistik").json()["metrik_a3"]["n_laporan"]

    _laporan_milik(None)

    assert klien.get("/api/statistik").json()["metrik_a3"]["n_laporan"] == sebelum + 1


def test_us24_masukan_tidak_valid_ditolak_tanpa_menyimpan(klien):
    """Given jenis selain buka_status atau nomor tidak dikenal / When dikirim ke endpoint / Then
    ditolak tanpa menyimpan apa pun."""
    lap = _laporan_milik(None)

    assert _buka(klien, lap.nomor, jenis="klik_peta").status_code == 400
    assert _buka(klien, "JK-99999").status_code == 404
    assert _kejadian() == []


def test_us24_dua_metrik_fr_stat_02_terhitung(buat_klien, klien):
    """Given ada kejadian dalam periode / When metrik dihitung / Then tersedia (1) persen laporan yang
    halaman statusnya dibuka lagi oleh pelapornya dan (2) rata-rata dukungan per laporan."""
    warga = [buat_klien("pelapor", email=f"warga{i}.us24@uji.test") for i in range(5)]
    laporan = [_laporan_milik(k) for k in warga]
    _buka(warga[0], laporan[0].nomor)
    assert warga[1].post(f"/api/laporan/{laporan[0].nomor}/dukung").status_code in (200, 201)

    metrik = klien.get("/api/statistik").json()["metrik_a3"]

    assert metrik == {"n_laporan": 5, "persen_dibuka_pelapor": 20.0, "rata_dukungan": 0.2}
