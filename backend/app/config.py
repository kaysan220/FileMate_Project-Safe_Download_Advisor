import os
import secrets

from .common.kiriman import BAWAAN_BATAS_PER_IP, BAWAAN_JENDELA_DETIK

# Tentukan root proyek.
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_PATH = os.path.join(ROOT_DIR, ".env")
DATA_DIR = os.path.join(ROOT_DIR, "data")
DUMMY_DIR = os.path.join(DATA_DIR, "dummy_files")  # dipakai simulation/linux_utils.py
MAKS_PROXY = 5


def muat_env(path=ENV_PATH):
    """Parser .env sederhana (KEY=VALUE) tanpa library tambahan.

    Variabel yang sudah ada di environment sistem TIDAK ditimpa.
    utf-8-sig: tetap terbaca walau .env disimpan Notepad dengan BOM.
    """
    if not os.path.isfile(path):
        return
    with open(path, "r", encoding="utf-8-sig") as f:
        for baris in f:
            baris = baris.strip()
            if not baris or baris.startswith("#") or "=" not in baris:
                continue
            kunci, nilai = baris.split("=", 1)
            os.environ.setdefault(kunci.strip(), nilai.strip().strip('"').strip("'"))


def angka_env(nama, bawaan):
    """Angka bulat positif dari environment; kosong / tidak valid / <= 0 -> nilai bawaan."""
    try:
        nilai = int(str(os.environ.get(nama) or "").strip())
    except ValueError:
        return bawaan
    return nilai if nilai > 0 else bawaan


muat_env()


class Config:
    # Rahasia server.
    # Kunci sementara dibuat saat SECRET_KEY kosong.
    SECRET_KEY = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
    # Atur hash password melalui backend/atur_password_admin.py.
    ADMIN_PATH = os.environ.get("ADMIN_PATH", "")

    # Cookie sesi admin.
    SESSION_COOKIE_HTTPONLY = True        # cookie tidak bisa dibaca JavaScript
    SESSION_COOKIE_SAMESITE = "Strict"    # cegah request dari situs lain (CSRF)
    SESSION_COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
    MAX_CONTENT_LENGTH = 16 * 1024        # body request maksimal 16 KB

    # Lokasi data.
    SKENARIO_PATH = os.path.join(DATA_DIR, "skenario.json")
    TEKS_UMUM_PATH = os.path.join(DATA_DIR, "teks_umum.json")
    DB_PATH = os.environ.get("DB_PATH") or os.path.join(DATA_DIR, "filemate.db")

    # Frontend.
    SERVE_STATIC = (os.environ.get("SERVE_STATIC") or "1") == "1"   # kosong = bawaan 1
    STATIC_DIRS = {
        "page": os.path.join(ROOT_DIR, "page"),
        "tampilan": os.path.join(ROOT_DIR, "tampilan"),
        "image": os.path.join(ROOT_DIR, "image"),
    }

    # Sesi simulasi.
    SESSION_TTL_DETIK = 60 * 60           # sesi kedaluwarsa setelah 1 jam
    MAKS_SESI_AKTIF = 500                 # batas sesi di memori (anti-DoS sederhana)

    # Batas kiriman per IP.
    SUBMIT_BATAS_PER_IP = angka_env("SUBMIT_BATAS_PER_IP", BAWAAN_BATAS_PER_IP)
    SUBMIT_JENDELA_DETIK = angka_env("SUBMIT_JENDELA_DETIK", BAWAAN_JENDELA_DETIK)

    # Jumlah proxy tepercaya.
    PROXY_COUNT = min(MAKS_PROXY, angka_env("PROXY_COUNT", 0))

    # VirusTotal hanya menerima hash dari endpoint backend; API key tidak dikirim ke browser.
    VIRUSTOTAL_API_KEY = os.environ.get("VIRUSTOTAL_API_KEY") or ""
    VIRUSTOTAL_REQUEST_TIMEOUT_DETIK = angka_env("VIRUSTOTAL_REQUEST_TIMEOUT_DETIK", 5)
    VIRUSTOTAL_CACHE_TTL_DETIK = angka_env("VIRUSTOTAL_CACHE_TTL_DETIK", 15 * 60)
    VIRUSTOTAL_CACHE_MAKS_ENTRI = angka_env("VIRUSTOTAL_CACHE_MAKS_ENTRI", 1000)
    VIRUSTOTAL_LOOKUP_BATAS_PER_IP = angka_env("VIRUSTOTAL_LOOKUP_BATAS_PER_IP", 4)
    VIRUSTOTAL_LOOKUP_JENDELA_DETIK = angka_env("VIRUSTOTAL_LOOKUP_JENDELA_DETIK", 60)
    VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT = angka_env(
        "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT", 4
    )
    VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI = angka_env(
        "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI", 100
    )

    # ClamAV clamd; host kosong menonaktifkan pindai mendalam.
    CLAMAV_HOST = (os.environ.get("CLAMAV_HOST") or "").strip()
    CLAMAV_PORT = angka_env("CLAMAV_PORT", 3310)
    CLAMAV_TIMEOUT_DETIK = angka_env("CLAMAV_TIMEOUT_DETIK", 60)
