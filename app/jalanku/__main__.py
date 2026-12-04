"""Perintah baris: ``python -m jalanku <perintah>``. Jalankan dari folder ``app/``.

jalan          jalankan server (http://localhost:8000)
migrasi        terapkan migrasi basis data
kontrak        cek kontrak cocok dengan snapshot (--tulis memperbarui, --tabel cetak daftar endpoint)
contoh-data    isi DB lokal dengan laporan BERLABEL SIMULASI
peran          ubah peran akun yang sudah terdaftar: peran EMAIL petugas --instansi SUDIN_JP | admin | pelapor
backup         (M4, TS-03) backup DB + foto
uji-ai         (M4, US-05/SPIKE-02) evaluasi model pada folder foto berlabel
"""

from __future__ import annotations

import argparse
import sys


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="python -m jalanku", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = p.add_subparsers(dest="perintah", required=True)
    j = sub.add_parser("jalan")
    j.add_argument("--host", default="127.0.0.1")
    j.add_argument("--port", type=int, default=8000)
    j.add_argument("--reload", action="store_true")
    sub.add_parser("migrasi")
    k = sub.add_parser("kontrak")
    k.add_argument("--tulis", action="store_true")
    k.add_argument("--tabel", action="store_true")
    c = sub.add_parser("contoh-data")
    c.add_argument("--jumlah", type=int, default=30)
    r = sub.add_parser("peran")
    r.add_argument("email")
    r.add_argument("peran", choices=["pelapor", "petugas", "admin"])
    r.add_argument("--instansi")
    sub.add_parser("backup")
    u = sub.add_parser("uji-ai")
    u.add_argument("folder")
    u.add_argument("--csv", help="Simpan detail evaluasi dan waktu per foto ke CSV.")
    a = p.parse_args(argv)

    if a.perintah == "jalan":
        import os

        import uvicorn

        # IP klien asli di balik reverse proxy (dipakai rate limit): percayai X-Forwarded-For hanya dari
        # proxy di JALANKU_PROXY_TEPERCAYA (bawaan 127.0.0.1), supaya header palsu dari internet diabaikan.
        uvicorn.run(
            "jalanku.main:buat_app",
            factory=True,
            host=a.host,
            port=a.port,
            reload=a.reload,
            proxy_headers=True,
            forwarded_allow_ips=os.environ.get("JALANKU_PROXY_TEPERCAYA", "127.0.0.1"),
        )
        return 0
    if a.perintah == "migrasi":
        from jalanku.core import jalankan_migrasi

        baru = jalankan_migrasi()
        print("Migrasi baru:", ", ".join(baru) if baru else "tidak ada")
        return 0
    if a.perintah == "kontrak":
        from jalanku import kontrak

        if a.tabel:
            print(kontrak.tabel_endpoint(kontrak.openapi_terkini()))
            return 0
        if a.tulis:
            kontrak.tulis()
            print("Snapshot kontrak ditulis ke app/kontrak/. Commit bersama perubahan kodenya.")
            return 0
        beda = kontrak.bandingkan()
        if beda:
            print("Kontrak BERBEDA dengan snapshot:\n  " + "\n  ".join(beda))
            return 1
        print("Kontrak cocok dengan snapshot.")
        return 0
    if a.perintah == "contoh-data":
        from jalanku.contoh import DataBelumSiap, buat_contoh_data
        from jalanku.core import jalankan_migrasi

        jalankan_migrasi()
        try:
            nomor = buat_contoh_data(a.jumlah)
        except DataBelumSiap as galat:
            print(f"Data contoh belum dibuat: {galat}", file=sys.stderr)
            print("Setelah itu jalankan lagi: python -m jalanku contoh-data", file=sys.stderr)
            return 1
        print(f"{len(nomor)} laporan SIMULASI dibuat ({nomor[0] if nomor else '-'} dst.).")
        return 0
    if a.perintah == "peran":
        return _ubah_peran(a.email, a.peran, a.instansi)
    if a.perintah == "uji-ai":
        from jalanku.modules.ai._evaluasi import jalankan

        return jalankan(a.folder, a.csv)
    pemilik = {"backup": "TS-03, M4"}[a.perintah]
    print(f"Perintah '{a.perintah}' belum dibuat ({pemilik}).", file=sys.stderr)
    return 2


def _ubah_peran(email: str, peran: str, instansi_id: str | None) -> int:
    """Kesepakatan #14 / CR #51: akun tidak boleh bergantung pada wilayah, jadi instansi dicek di sini."""
    from jalanku.core import GalatDomain, jalankan_migrasi
    from jalanku.modules import akun, wilayah

    jalankan_migrasi()
    if instansi_id is not None:
        try:
            wilayah.ambil_instansi(instansi_id)
        except GalatDomain as galat:
            pesan = f"Peran tidak diubah: {galat.pesan} ({instansi_id}). Lihat daftar id di /api/instansi."
            print(pesan, file=sys.stderr)
            return 1
    try:
        pengguna = akun.ubah_peran(email, peran, instansi_id)
    except GalatDomain as galat:
        print(f"Peran tidak diubah: {galat.pesan}", file=sys.stderr)
        return 1
    instansi = f", instansi {pengguna.instansi_id}" if pengguna.instansi_id else ""
    print(f"{pengguna.email}: peran {pengguna.peran}{instansi}. Berlaku langsung, tanpa perlu masuk ulang.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
