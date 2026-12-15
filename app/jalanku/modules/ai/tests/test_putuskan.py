"""Decision table BR-07 per laporan dengan hasil foto SIMULASI."""

import pytest

from jalanku.modules import ai
from jalanku.modules.ai import layanan


def foto(kelas, keputusan):
    return ai.HasilFoto(kelas, None, None, keputusan, "SIMULASI")


RUSAK = foto(ai.KELAS_RUSAK, ai.FOTO_TERIMA)
KURANG = foto(ai.KELAS_KURANG_BAIK, ai.FOTO_TERIMA)
BAIK = foto(ai.KELAS_BAIK, ai.FOTO_TOLAK)
RAGU = foto(ai.KELAS_RUSAK, ai.FOTO_ADMIN)


@pytest.mark.parametrize(
    ("aktif", "hasil", "keputusan", "tingkat"),
    [
        (False, [RUSAK], ai.KEPUTUSAN_TIDAK_AKTIF, None),
        (True, [KURANG, RUSAK, BAIK], ai.KEPUTUSAN_TERVERIFIKASI, ai.KELAS_RUSAK),
        (True, [RAGU, KURANG], ai.KEPUTUSAN_TERVERIFIKASI, ai.KELAS_KURANG_BAIK),
        (True, [BAIK, BAIK], ai.KEPUTUSAN_DITOLAK, None),
        (True, [BAIK, RAGU], ai.KEPUTUSAN_PERLU_ADMIN, None),
        (True, [RAGU], ai.KEPUTUSAN_PERLU_ADMIN, None),
        (True, [], ai.KEPUTUSAN_PERLU_ADMIN, None),
    ],
)
def test_putuskan_laporan(monkeypatch, aktif, hasil, keputusan, tingkat):
    monkeypatch.setattr(layanan, "model_aktif", lambda: aktif)
    putusan = ai.putuskan(hasil)
    assert (putusan.keputusan, putusan.tingkat) == (keputusan, tingkat)
    assert putusan.hasil_foto == hasil
