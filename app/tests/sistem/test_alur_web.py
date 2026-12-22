"""Alur utama di browser sungguhan dengan CSP aktif (tanpa bypass).

Mencakup: peta lewat keyboard, lembar filter (Esc dan tombol Back), alur lapor sampai terkirim, lokasi di
luar Jakarta (US-08), dukung dari halaman detail (US-10), antrean Admin (US-12/US-14), dan keadaan tanpa
koneksi. Data = contoh-data SIMULASI di folder sementara (fixture ``server``).
"""

from __future__ import annotations

import json
import re
import urllib.request

import pytest

pytestmark = pytest.mark.sistem

GPS_MONAS = {"latitude": -6.1754, "longitude": 106.8272, "accuracy": 15}
GPS_TANGERANG = {"latitude": -6.1783, "longitude": 106.6319, "accuracy": 15}


def _laporan_aktif(server: str) -> str:
    with urllib.request.urlopen(f"{server}/api/peta?mode=aktif") as r:  # noqa: S310 - localhost
        return next(t["nomor"] for t in json.load(r) if t["status"] == "belum_dikerjakan")


def _mulai_lapor(h, foto) -> None:
    p = h.page
    if p.locator(".pl-awas button").count():
        p.locator(".pl-awas button").click()
    p.locator('input[type="file"][multiple]').set_input_files(str(foto))
    p.wait_for_function(
        "() => !document.querySelector('.pl-foto.kosong') && !document.body.innerText.includes('Memeriksa foto')",
        timeout=30000,
    )
    p.get_by_role("button", name="Lanjut ke lokasi").click()


def test_peta_bisa_dipakai_dengan_keyboard(buka):
    h = buka("tamu", "#/peta")
    p = h.page
    p.wait_for_timeout(1200)
    p.locator(".leaflet-marker-icon:has(.bubble)").first.focus()
    p.keyboard.press("Enter")
    p.wait_for_timeout(500)
    assert p.locator('.panel-peta[data-tampilan="pratinjau"]').count() == 1
    assert p.evaluate("document.activeElement?.id") == "panel-judul"
    p.keyboard.press("Escape")
    p.wait_for_timeout(400)
    assert p.locator('.panel-peta[data-tampilan="pratinjau"]').count() == 0
    assert p.evaluate("document.activeElement?.classList.contains('leaflet-marker-icon')")
    # Petunjuk tombol keyboard: tampil saat penanda difokus lewat keyboard, dibacakan lewat aria-describedby.
    assert p.locator(".petunjuk-keyboard").is_visible()
    assert p.locator("#peta-utama").get_attribute("aria-describedby") == "petunjuk-peta"
    # Interaksi tetikus/sentuh tidak memunculkannya.
    p.mouse.click(30, 700)
    p.wait_for_timeout(300)
    assert not p.locator(".petunjuk-keyboard").is_visible()
    assert not h.galat, h.galat


def test_lembar_filter_esc_dan_tombol_kembali(buka):
    h = buka("tamu", "#/peta")
    p = h.page
    p.wait_for_timeout(800)
    tombol = p.get_by_role("button", name="Filter laporan")
    tombol.click()
    p.wait_for_timeout(400)
    assert p.locator("dialog.lembar[open]").count() == 1
    p.keyboard.press("Escape")
    p.wait_for_timeout(400)
    assert p.locator("dialog.lembar[open]").count() == 0
    assert "Filter" in (p.evaluate("document.activeElement?.getAttribute('aria-label')") or "")
    tombol.click()
    p.wait_for_timeout(400)
    p.go_back()
    p.wait_for_timeout(500)
    assert p.locator("dialog.lembar[open]").count() == 0
    assert p.url.endswith("#/peta")
    assert not h.galat, h.galat


def test_lapor_sampai_terkirim(buka, foto_simulasi):
    h = buka("pelapor", "#/lapor", geolocation=GPS_MONAS, permissions=["geolocation"])
    p = h.page
    p.wait_for_timeout(600)
    assert not p.locator("#bar-tab").is_visible(), "bar tab disembunyikan selama alur"
    if p.locator(".pl-awas button").count():
        p.locator(".pl-awas button").click()
    p.get_by_role("button", name="Lanjut ke lokasi").click(force=True)
    assert "minimal 1 foto" in p.locator(".alur-langkah:not([hidden]) .galat").inner_text()
    _mulai_lapor(h, foto_simulasi)
    p.wait_for_function("() => document.body.innerText.includes('Diteruskan ke')", timeout=15000)
    assert "Langkah 2 dari 4" in p.locator(".alur-kemajuan-teks").inner_text()
    assert p.get_by_role("radio", name="Atur lokasi sendiri").is_checked(), "foto tanpa GPS: lokasi diatur sendiri"
    p.locator("#pl-detail-alamat").fill("Depan halte (SIMULASI)")
    if p.get_by_role("button", name="Bukan, ini kerusakan lain").count():
        p.get_by_role("button", name="Bukan, ini kerusakan lain").click()
    p.locator(".alur-langkah:not([hidden]) .alur-aksi .utama").click()

    # Langkah 3: deskripsi wajib ≥ 20 karakter (CR #120 R4).
    assert "Langkah 3 dari 4" in p.locator(".alur-kemajuan-teks").inner_text()
    p.locator("#pl-ket").fill("Lubang")
    p.locator(".alur-langkah:not([hidden]) .alur-aksi .utama").click(force=True)  # aria-disabled: tetap bisa difokus
    assert "Langkah 3 dari 4" in p.locator(".alur-kemajuan-teks").inner_text(), "kurang dari 20 karakter tertahan"
    p.get_by_role("button", name="Tergenang saat hujan").click()
    p.locator("#pl-ket").fill("SIMULASI uji sistem: lubang dalam di lajur kiri")
    p.locator(".alur-langkah:not([hidden]) .alur-aksi .utama").click()

    # Langkah 4: tinjau, jenis laporan bawaan Publik, pernyataan wajib (R5, R6).
    assert "Langkah 4 dari 4" in p.locator(".alur-kemajuan-teks").inner_text()
    tinjau = p.locator(".alur-langkah:not([hidden])")
    assert "Jalan rusak" in tinjau.inner_text() and "Patokan: Depan halte (SIMULASI)" in tinjau.inner_text()
    assert p.get_by_role("radio", name=re.compile("^Publik")).is_checked()
    kirim = p.get_by_role("button", name="Kirim laporan")
    assert kirim.get_attribute("aria-disabled") == "true"
    kirim.click(force=True)
    assert "Centang pernyataan" in tinjau.inner_text()
    assert p.locator(".alur-selesai:not([hidden])").count() == 0
    p.get_by_label("Laporan yang saya buat benar dan dapat dipertanggungjawabkan.").check()
    assert kirim.get_attribute("aria-disabled") == "false"
    kirim.click()
    p.wait_for_selector(".alur-selesai:not([hidden])", timeout=30000)
    assert re.fullmatch(r"JK-\d{5}", p.locator(".pl-nomor .nomor").inner_text().strip())
    assert not h.galat, h.galat


def test_lokasi_luar_jakarta_diarahkan_ke_kanal_lain(buka, foto_simulasi):
    """US-08: titik Kota Tangerang menampilkan alasan + tautan SP4N-LAPOR! (tab baru), tombol Lanjut terkunci."""
    h = buka("pelapor2", "#/lapor", geolocation=GPS_TANGERANG, permissions=["geolocation"])
    p = h.page
    p.wait_for_timeout(600)
    _mulai_lapor(h, foto_simulasi)
    p.wait_for_function("() => document.body.innerText.includes('di luar wilayah layanan JalanKu')", timeout=15000)
    langkah = p.locator(".alur-langkah:not([hidden])")
    tautan = langkah.locator("a[target=_blank]")
    assert tautan.count() == 1
    assert "lapor.go.id" in tautan.get_attribute("href")
    assert tautan.get_attribute("rel") == "noopener noreferrer"
    assert langkah.locator(".alur-aksi .utama").get_attribute("aria-disabled") == "true"
    assert not h.galat, h.galat


def test_dukung_dari_halaman_detail(server, buka):
    """US-10: warga mendukung langsung dari detail; tamu diajak masuk; Admin tidak melihat tombolnya."""
    nomor = _laporan_aktif(server)
    tamu = buka("tamu", f"#/laporan/{nomor}")
    tamu.page.wait_for_timeout(800)
    assert tamu.page.get_by_role("link", name="Masuk untuk mendukung").count() == 1
    admin = buka("admin", f"#/laporan/{nomor}")
    admin.page.wait_for_timeout(800)
    assert admin.page.get_by_role("button", name="Dukung laporan ini").count() == 0
    pemilik = buka("pemilik", f"#/laporan/{nomor}")
    pemilik.page.wait_for_timeout(800)
    assert pemilik.page.get_by_role("button", name="Dukung laporan ini").count() == 0, (
        "tidak ditawari mendukung laporan sendiri"
    )

    warga = buka("pelapor2", f"#/laporan/{nomor}")
    p = warga.page
    p.wait_for_timeout(800)
    jumlah = p.locator(".detail-fakta dd strong").first  # strip angka: nilai dukungan
    sebelum = int(re.sub(r"\D", "", jumlah.inner_text()))
    p.get_by_role("button", name="Dukung laporan ini").click()
    p.wait_for_selector(".dukung-tercatat", timeout=8000)
    assert "Dukungan Anda tercatat" in p.locator(".dukung-tercatat").inner_text()
    assert int(re.sub(r"\D", "", jumlah.inner_text())) == sebelum + 1
    p.reload(wait_until="networkidle")
    p.wait_for_timeout(800)
    p.get_by_role("button", name="Dukung laporan ini").click()
    p.wait_for_selector(".dukung-tercatat", timeout=8000)
    assert "sudah mendukung" in p.locator(".dukung-tercatat").inner_text()
    assert not warga.galat, warga.galat


def test_antrean_admin_keputusan_memindahkan_fokus(buka):
    h = buka("admin", "#/admin")
    p = h.page
    p.wait_for_timeout(1000)
    kartu = p.locator(".kartu-mod")
    awal = kartu.count()
    assert awal >= 2, "contoh-data menyediakan laporan di antrean"
    pertama = kartu.first
    nomor = pertama.locator("h2 a").inner_text().strip()
    # Batal tolak: fokus kembali ke tombol pembuka.
    pertama.get_by_role("button", name="Tolak laporan").click()
    p.wait_for_timeout(450)
    assert p.locator("dialog.lembar[open] h2").inner_text().strip() == f"Tolak laporan {nomor}"
    p.keyboard.press("Escape")
    p.wait_for_timeout(450)
    assert p.evaluate("document.activeElement?.innerText?.trim()") == "Tolak laporan"
    # Verifikasi -> lembar paket penerusan -> tutup -> fokus ke laporan berikutnya.
    pertama.get_by_role("button", name="Verifikasi: Rusak").click()
    p.wait_for_selector("dialog.lembar[open]", timeout=8000)
    p.wait_for_timeout(450)
    assert p.locator("dialog.lembar[open] h2").inner_text().strip() == f"Paket penerusan {nomor}"
    p.locator("dialog.lembar[open]").get_by_role("button", name="Tutup").click()
    p.wait_for_timeout(600)
    assert kartu.count() == awal - 1
    assert p.evaluate("document.activeElement?.tagName") == "H2"
    assert not h.galat, h.galat


def test_tanpa_koneksi_banner_dan_pesan_berbahasa_indonesia(buka):
    h = buka("tamu", "#/statistik")
    p = h.page
    p.wait_for_timeout(900)
    p.context.set_offline(True)
    p.wait_for_timeout(400)
    banner = p.locator("#banner-koneksi")
    assert banner.is_visible()
    assert re.search(r"terakhir dimuat pukul \d{2}\.\d{2} WIB", banner.inner_text())
    # Memuat ulang data saat offline: pesan Indonesia dengan langkah berikutnya, bukan "Failed to fetch".
    p.get_by_role("button", name="7 hari").click()
    p.wait_for_timeout(800)
    teks = p.locator("main").inner_text()
    assert "Tidak ada koneksi internet" in teks
    assert "Failed to fetch" not in teks
    p.context.set_offline(False)
    p.wait_for_timeout(600)
    assert p.locator("#banner-koneksi").count() == 0
    assert not h.galat, h.galat


@pytest.mark.parametrize("lebar", [320, 360, 390])
def test_lembar_tindak_lanjut_tidak_melebar_keluar_layar(buka, foto_simulasi, lebar):
    """Lebar bawaan input berkas tidak boleh mendorong form petugas keluar layar HP."""
    h = buka("petugas", "#/petugas", lebar=lebar)
    p = h.page
    p.get_by_role("button", name="Kirim tindak lanjut").first.click()
    lembar = p.locator("dialog.lembar[open]")
    lembar.locator('input[type="file"]').set_input_files(str(foto_simulasi))
    p.wait_for_timeout(400)
    assert lembar.locator(".lembar-isi").evaluate("(e) => e.scrollWidth - e.clientWidth") <= 0
    kanan = lembar.locator("textarea, button[type=submit]").evaluate_all(
        "(semua) => Math.max(...semua.map((e) => e.getBoundingClientRect().right))"
    )
    assert kanan <= lebar
    assert not h.galat, h.galat
