"""Perintah baris: ``python -m jalanku <perintah>``. Jalankan dari folder ``app/``.

jalan          jalankan server (http://localhost:8000)
migrasi        terapkan migrasi basis data
kontrak        cek kontrak cocok dengan snapshot (--tulis memperbarui, --tabel cetak daftar endpoint)
contoh-data    isi DB lokal dengan laporan BERLABEL SIMULASI
peran          ubah peran akun yang sudah terdaftar: peran EMAIL petugas --instansi SUDIN_JP | admin | pelapor
backup         (M4, TS-03) backup DB + foto (--simpan N: hanya simpan N arsip terbaru)
pulihkan       (M4, TS-03) pulihkan arsip backup ke JALANKU_DATA yang belum berisi basis data
uji-ai         (M4, US-05/SPIKE-02) evaluasi model pada folder foto berlabel
"""

from __future__ import annotations

import argparse
import sys


def _backup(simpan: int | None = None) -> int:
    import sqlite3
    from contextlib import closing
    from datetime import UTC, datetime
    from pathlib import Path
    from tempfile import TemporaryDirectory
    from uuid import uuid4
    from zipfile import ZIP_DEFLATED, ZipFile

    from jalanku.core import pengaturan

    cfg = pengaturan()
    if not cfg.jalur_db.is_file():
        print("Basis data sumber tidak ditemukan.", file=sys.stderr)
        return 1

    folder = cfg.folder_data / "backup"
    waktu = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    tujuan = folder / f"jalanku-{waktu}-{uuid4().hex}.zip"
    try:
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        with TemporaryDirectory(dir=folder) as sementara:
            snapshot = Path(sementara) / "jalanku.db"
            uri = cfg.jalur_db.resolve().as_uri() + "?mode=ro"
            with closing(sqlite3.connect(uri, uri=True)) as sumber, closing(sqlite3.connect(snapshot)) as salinan:
                sumber.backup(salinan)

            arsip = Path(sementara) / tujuan.name
            with ZipFile(arsip, "w", compression=ZIP_DEFLATED) as zip_backup:
                zip_backup.write(snapshot, "jalanku.db")
                for foto in sorted(cfg.folder_berkas.iterdir()) if cfg.folder_berkas.is_dir() else ():
                    if foto.is_file() and not foto.is_symlink():
                        zip_backup.write(foto, f"berkas/{foto.name}")
            arsip.replace(tujuan)
        if simpan is not None:
            # Nama arsip diawali waktu UTC, jadi urutan nama = urutan waktu.
            for lama in sorted(folder.glob("jalanku-*.zip"), reverse=True)[simpan:]:
                lama.unlink()
    except (OSError, sqlite3.Error) as galat:
        print(f"Backup gagal: {galat}", file=sys.stderr)
        return 1

    print(f"Backup tersimpan: {tujuan}")
    return 0


def _pulihkan(arsip: str) -> int:
    """Pulihkan arsip dari perintah ``backup``. Data yang sudah ada tidak pernah ditimpa."""
    import re
    import sqlite3
    from contextlib import closing
    from pathlib import Path
    from tempfile import TemporaryDirectory
    from zipfile import BadZipFile, ZipFile

    from jalanku.core import pengaturan

    cfg = pengaturan()
    if cfg.jalur_db.exists() or (cfg.folder_berkas.is_dir() and any(cfg.folder_berkas.iterdir())):
        print(f"{cfg.folder_data} sudah berisi data. Pulihkan ke folder data yang kosong.", file=sys.stderr)
        return 1
    try:
        cfg.folder_data.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=cfg.folder_data) as sementara, ZipFile(arsip) as zip_backup:
            nama = zip_backup.namelist()
            asing = [
                n for n in nama if n != "jalanku.db" and not re.fullmatch(r"berkas/[0-9a-f]{32}\.(jpg|png|webp)", n)
            ]
            if "jalanku.db" not in nama or asing:
                print("Arsip ini bukan backup JalanKu.", file=sys.stderr)
                return 1
            zip_backup.extractall(sementara)
            snapshot = Path(sementara) / "jalanku.db"
            # SQLite menganggap berkas kosong atau 1 byte sebagai basis data baru yang sah, jadi cek header dulu.
            utuh = snapshot.read_bytes()[:16] == b"SQLite format 3\0"
            if utuh:
                with closing(sqlite3.connect(snapshot)) as kon:
                    utuh = kon.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            if not utuh:
                print("Basis data di arsip rusak.", file=sys.stderr)
                return 1
            cfg.folder_berkas.mkdir(exist_ok=True)
            foto = [n for n in nama if n != "jalanku.db"]
            for n in foto:
                (Path(sementara) / n).replace(cfg.folder_data / n)
            snapshot.replace(cfg.jalur_db)  # terakhir: basis data ada = pemulihan lengkap
    except (OSError, BadZipFile, sqlite3.Error) as galat:
        print(f"Pemulihan gagal: {galat}", file=sys.stderr)
        return 1
    print(f"Dipulihkan ke {cfg.folder_data}: basis data dan {len(foto)} foto.")
    return 0


def _bilangan_positif(nilai: str) -> int:
    n = int(nilai)
    if n < 1:
        raise argparse.ArgumentTypeError("harus 1 atau lebih")
    return n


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
    b = sub.add_parser("backup", description="Jeda penulisan laporan sebelum membackup basis data dan foto.")
    b.add_argument("--simpan", type=_bilangan_positif, metavar="N", help="Hapus arsip selain N yang terbaru.")
    pu = sub.add_parser("pulihkan", description="Hentikan server dulu. JALANKU_DATA harus belum berisi data.")
    pu.add_argument("arsip")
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
    if a.perintah == "backup":
        return _backup(a.simpan)
    if a.perintah == "pulihkan":
        return _pulihkan(a.arsip)
    if a.perintah == "peran":
        return _ubah_peran(a.email, a.peran, a.instansi)
    if a.perintah == "uji-ai":
        from jalanku.modules.ai._evaluasi import jalankan

        return jalankan(a.folder, a.csv)
    p.error(f"Perintah tidak dikenal: {a.perintah}")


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
