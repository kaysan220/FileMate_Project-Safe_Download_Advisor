# =====================================================================
# PEMBATAS KIRIMAN PER IP — dipakai app.py DAN backend/
#
# Skor & masukan hanya bisa disimpan lewat sesi simulasi:
#     POST /api/session/<sid>/save      {username}  (result.js)
#     POST /api/session/<sid>/feedback  {message}   (result.js)
# Skor dihitung server, jadi tidak bisa dipalsukan. Pembatas ini mencegah
# bot memainkan sesi berulang-ulang untuk membanjiri leaderboard / feedback:
# maksimal SUBMIT_BATAS_PER_IP kiriman per SUBMIT_JENDELA_DETIK
# (bawaan 5 per 10 menit, bisa diatur di .env).
#
# Endpoint lama /api/submit-score & /api/submit-feedback (menerima skor dari
# browser) sudah DIHAPUS (SECURITY.md K-03).
# Kedua server memakai modul ini, sehingga aturan & pesan error-nya selalu sama.
# =====================================================================
import os
import threading
import time

from flask import current_app, request

MAKS_PANJANG_PESAN = 300   # sama dengan maxlength textarea di result.js
BAWAAN_BATAS_PER_IP = 5
BAWAAN_JENDELA_DETIK = 10 * 60

_MAKS_KUNCI = 5000         # cegah dict tumbuh tanpa batas

_riwayat = {}              # (jenis, ip) -> [timestamp monotonic, ...]
_kunci = threading.Lock()


class KirimanError(Exception):
    """Kiriman ditolak. Pesannya aman ditampilkan (status 4xx)."""

    def __init__(self, pesan, status=400):
        super().__init__(pesan)
        self.status = status


def angka_env(nama, bawaan):
    """Membaca angka bulat positif dari environment/.env; tidak valid -> nilai bawaan."""
    try:
        nilai = int(str(os.environ.get(nama) or "").strip())
    except ValueError:
        return bawaan
    return nilai if nilai > 0 else bawaan


def konfigurasi_env():
    """Pengaturan batas kiriman untuk app.config (dipakai app.py & backend/app/config.py)."""
    return {
        "SUBMIT_BATAS_PER_IP": angka_env("SUBMIT_BATAS_PER_IP", BAWAAN_BATAS_PER_IP),
        "SUBMIT_JENDELA_DETIK": angka_env("SUBMIT_JENDELA_DETIK", BAWAAN_JENDELA_DETIK),
    }


# ---------------------------------------------------------------------
# Pembatas jumlah kiriman per IP (anti-spam leaderboard / feedback)
# Disimpan di memori: hilang saat restart, cukup untuk 1 worker.
# ---------------------------------------------------------------------
_PESAN_BATAS = {
    "skor": "Terlalu banyak kiriman skor. Coba lagi nanti.",
    "feedback": "Terlalu banyak kiriman masukan. Coba lagi nanti.",
}


def cek_batas_kiriman(jenis):
    """Mencatat 1 kiriman dari IP ini; melempar KirimanError(429) jika melewati batas."""
    cfg = current_app.config
    batas = cfg.get("SUBMIT_BATAS_PER_IP", BAWAAN_BATAS_PER_IP)
    jendela = cfg.get("SUBMIT_JENDELA_DETIK", BAWAAN_JENDELA_DETIK)
    sekarang = time.monotonic()
    kunci = (jenis, request.remote_addr or "?")  # IP asli jika ProxyFix aktif (core/proxy.py)

    with _kunci:
        jejak = [t for t in _riwayat.get(kunci, []) if sekarang - t < jendela]
        boleh = len(jejak) < batas
        if boleh:
            jejak.append(sekarang)
        _riwayat[kunci] = jejak
        if len(_riwayat) > _MAKS_KUNCI:
            for k in list(_riwayat):
                _riwayat[k] = [t for t in _riwayat[k] if sekarang - t < jendela]
                if not _riwayat[k]:
                    del _riwayat[k]

    if not boleh:
        raise KirimanError(_PESAN_BATAS.get(jenis, "Terlalu banyak kiriman. Coba lagi nanti."), 429)


def reset_batas_kiriman():
    """Mengosongkan catatan kiriman (dipakai tes)."""
    with _kunci:
        _riwayat.clear()
