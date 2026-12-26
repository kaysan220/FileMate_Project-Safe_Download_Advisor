# Batasi kiriman leaderboard dan feedback per IP.
import threading
import time

from flask import current_app, request

MAKS_PANJANG_PESAN = 300   # sama dengan maxlength textarea di result.js
BAWAAN_BATAS_PER_IP = 5
BAWAAN_JENDELA_DETIK = 10 * 60

_MAKS_KUNCI = 5000         # cegah dict tumbuh tanpa batas

_riwayat = {}              # (jenis, ip) -> [timestamp monotonic, ...]
_jendela_por_kunci = {}    # (jenis, ip) -> jendela detik yang berlaku untuk timestamp
_kunci = threading.Lock()

_PESAN_BATAS = {
    "skor": "Terlalu banyak kiriman skor. Coba lagi nanti.",
    "feedback": "Terlalu banyak kiriman masukan. Coba lagi nanti.",
    "virustotal": "Terlalu banyak permintaan lookup VirusTotal. Coba lagi nanti.",
    "pindai": "Terlalu banyak permintaan pindai. Coba lagi nanti.",
}


class KirimanError(Exception):
    """Kiriman ditolak. Pesannya aman ditampilkan (status 4xx)."""

    def __init__(self, pesan, status=400):
        super().__init__(pesan)
        self.status = status


def cek_batas_kiriman(jenis, batas=None, jendela=None):
    """Mencatat 1 kiriman dari IP ini; melempar KirimanError(429) jika melewati batas.

    Disimpan di memori proses: hilang saat restart, cukup untuk 1 worker.
    Batas dan jendela opsional memungkinkan endpoint memakai kebijakan khusus.
    """
    cfg = current_app.config
    batas = batas if batas is not None else cfg.get("SUBMIT_BATAS_PER_IP", BAWAAN_BATAS_PER_IP)
    jendela = jendela if jendela is not None else cfg.get("SUBMIT_JENDELA_DETIK", BAWAAN_JENDELA_DETIK)
    sekarang = time.monotonic()
    kunci = (jenis, request.remote_addr or "?")  # IP asli jika ProxyFix aktif (lihat __init__.py)

    with _kunci:
        jejak = [t for t in _riwayat.get(kunci, []) if sekarang - t < jendela]
        boleh = len(jejak) < batas
        if boleh:
            jejak.append(sekarang)
        _riwayat[kunci] = jejak
        _jendela_por_kunci[kunci] = jendela
        if len(_riwayat) > _MAKS_KUNCI:
            for k in list(_riwayat):
                jendela_kunci = _jendela_por_kunci.get(k, jendela)
                _riwayat[k] = [
                    t for t in _riwayat[k] if sekarang - t < jendela_kunci
                ]
                if not _riwayat[k]:
                    del _riwayat[k]
                    _jendela_por_kunci.pop(k, None)

    if not boleh:
        raise KirimanError(_PESAN_BATAS.get(jenis, "Terlalu banyak kiriman. Coba lagi nanti."), 429)


def reset_batas_kiriman():
    """Mengosongkan catatan kiriman (dipakai tes)."""
    with _kunci:
        _riwayat.clear()
        _jendela_por_kunci.clear()
