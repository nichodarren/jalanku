"""Endpoint modul laporan: detail publik (FR-LAP-05) dan berkas foto (BR-06)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from jalanku.core import TidakDitemukan, jalur_berkas
from jalanku.modules.akun import Pengguna, pengguna_opsional, wajib_masuk

from . import layanan
from .skema import (
    BukaUlangMasukan,
    DetailLaporanKeluaran,
    EntriJejakKeluaran,
    EntriTimelineKeluaran,
    FotoKeluaran,
    JejakKeluaran,
    LaporanRingkasKeluaran,
    PenilaianKeluaran,
    PenilaianMasukan,
    StatusKeluaran,
    TandaKeluaran,
)

router = APIRouter(tags=["laporan"])


def _penilaian(laporan_id: int) -> PenilaianKeluaran | None:
    p = layanan.ambil_penilaian(laporan_id)
    return PenilaianKeluaran(bintang=p.bintang, komentar=p.komentar, waktu=p.waktu) if p else None


@router.get("/api/laporan/{nomor}", response_model=DetailLaporanKeluaran, summary="FR-LAP-05 detail + timeline")
def detail(nomor: str, penonton: Pengguna | None = Depends(pengguna_opsional)):
    lap = layanan.ambil_untuk_penonton(nomor, penonton)
    return DetailLaporanKeluaran(
        nomor=lap.nomor,
        status=lap.status,
        tingkat=lap.tingkat,
        lat=lap.lat,
        lon=lap.lon,
        kota=lap.kota,
        kecamatan=lap.kecamatan,
        instansi_id=lap.instansi_id,
        keterangan=lap.keterangan,
        diperiksa_oleh=lap.diperiksa_oleh,
        jumlah_dukungan=layanan.jumlah_dukungan(lap.id),
        simulasi=lap.simulasi,
        dibuat_pada=lap.dibuat_pada,
        diverifikasi_pada=lap.diverifikasi_pada,
        mulai_dikerjakan_pada=lap.mulai_dikerjakan_pada,
        selesai_pada=lap.selesai_pada,
        tindak_lanjut_pada=lap.tindak_lanjut_pada,
        estimasi_selesai=lap.estimasi_selesai,
        alamat=lap.alamat,
        detail_alamat=lap.detail_alamat,
        visibilitas=lap.visibilitas,
        penilaian=_penilaian(lap.id),
        foto=[
            FotoKeluaran(
                id=f.id,
                jenis=f.jenis,
                url=f"/api/foto/{f.id}",
                hasil_ai=f.hasil_ai if layanan.boleh_lihat_hasil_ai(lap, f, penonton) else None,
            )
            for f in layanan.daftar_foto(lap.id)
        ],
        timeline=[EntriTimelineKeluaran(**e.__dict__) for e in layanan.timeline(lap.id)],
    )


@router.get(
    "/api/laporan/{nomor}/jejak",
    response_model=JejakKeluaran,
    summary="US-32 jejak audit anti-ubah (rantai hash timeline)",
)
def jejak(nomor: str, penonton: Pengguna | None = Depends(pengguna_opsional)):
    lap = layanan.ambil_untuk_penonton(nomor, penonton)  # BR-06: sama dengan detail (404 bila tidak boleh)
    utuh, entri = layanan.periksa_jejak(lap)
    return JejakKeluaran(nomor=lap.nomor, utuh=utuh, entri=[EntriJejakKeluaran(**e) for e in entri])


@router.get("/api/foto/{foto_id}", response_class=FileResponse, summary="Berkas foto (tanpa EXIF) sesuai visibilitas")
def foto(foto_id: int, penonton: Pengguna | None = Depends(pengguna_opsional)):
    f = layanan.ambil_foto(foto_id)
    lap = layanan.laporan_dari_foto(f)
    if not layanan.boleh_dilihat(lap, penonton):
        raise TidakDitemukan("Foto tidak ditemukan.")
    # Laporan publik tidak pernah kembali privat (BR-03; jenis Publik/Privat tidak bisa diubah setelah dikirim),
    # jadi fotonya aman di-cache bersama. Foto laporan yang tidak terbuka untuk umum tidak boleh tersimpan
    # di cache browser/proxy mana pun.
    cache = "public, max-age=86400" if layanan.terbuka_untuk_umum(lap) else "private, no-store"
    return FileResponse(jalur_berkas(f.berkas), media_type="image/jpeg", headers={"Cache-Control": cache})


# --- Simpan / Ditandai (CR #120 R9) ------------------------------------------------------------


@router.put("/api/laporan/{nomor}/tanda", response_model=TandaKeluaran, summary="CR #120 R9 simpan (tandai) laporan")
def tandai(nomor: str, pengguna: Pengguna = Depends(wajib_masuk)):
    lap = layanan.ambil_untuk_penonton(nomor, pengguna)  # 404 bila tidak boleh dilihat
    layanan.tandai(lap.id, pengguna.id)
    return TandaKeluaran(nomor=lap.nomor, ditandai=True)


@router.delete("/api/laporan/{nomor}/tanda", response_model=TandaKeluaran, summary="CR #120 R9 hapus tanda")
def hapus_tanda(nomor: str, pengguna: Pengguna = Depends(wajib_masuk)):
    lap = layanan.ambil_laporan(nomor)  # 404 bila tidak ada; tanda milik sendiri selalu boleh dihapus
    layanan.hapus_tanda(lap.id, pengguna.id)
    return TandaKeluaran(nomor=lap.nomor, ditandai=False)


@router.get(
    "/api/saya/ditandai", response_model=list[LaporanRingkasKeluaran], summary="CR #120 R9 laporan yang ditandai"
)
def ditandai(pengguna: Pengguna = Depends(wajib_masuk)):
    daftar = [lap for lap in layanan.ditandai_oleh(pengguna.id) if layanan.boleh_dilihat(lap, pengguna)]
    dukungan = layanan.jumlah_dukungan_massal([lap.id for lap in daftar])
    hasil = []
    for lap in daftar:
        foto = next((f for f in layanan.daftar_foto(lap.id) if f.jenis == "bukti"), None)
        hasil.append(
            LaporanRingkasKeluaran(
                nomor=lap.nomor,
                status=lap.status,
                tingkat=lap.tingkat,
                kota=lap.kota,
                kecamatan=lap.kecamatan,
                alamat=lap.alamat,
                dibuat_pada=lap.dibuat_pada,
                foto_url=f"/api/foto/{foto.id}" if foto else None,
                jumlah_dukungan=dukungan.get(lap.id, 0),
                visibilitas=lap.visibilitas,
                simulasi=lap.simulasi,
            )
        )
    return hasil


# --- Penilaian warga & "Belum beres" (CR #120 R11) -----------------------------------------------


@router.post(
    "/api/laporan/{nomor}/penilaian", response_model=PenilaianKeluaran, summary="CR #120 R11 penilaian pelapor"
)
def nilai(nomor: str, masukan: PenilaianMasukan, pengguna: Pengguna = Depends(wajib_masuk)):
    p = layanan.nilai_laporan(nomor, pengguna, masukan.bintang, masukan.komentar)
    return PenilaianKeluaran(bintang=p.bintang, komentar=p.komentar, waktu=p.waktu)


@router.post(
    "/api/laporan/{nomor}/buka-ulang", response_model=StatusKeluaran, summary="CR #120 R11 Belum beres (buka ulang)"
)
def buka_ulang(nomor: str, masukan: BukaUlangMasukan, pengguna: Pengguna = Depends(wajib_masuk)):
    lap = layanan.buka_ulang(nomor, pengguna, masukan.alasan)
    return StatusKeluaran(nomor=lap.nomor, status=lap.status)
