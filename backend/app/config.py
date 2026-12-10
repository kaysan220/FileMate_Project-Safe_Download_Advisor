# =====================================================================
# KONFIGURASI — membaca .env & menentukan lokasi file
#   Semua pengaturan server ada di file ini. Nilai yang rahasia atau
#   berbeda di tiap komputer diisi lewat file .env di root proyek
#   (contoh lengkap: .env.example).
# =====================================================================
import os
import secrets

from .common.kiriman import BAWAAN_BATAS_PER_IP, BAWAAN_JENDELA_DETIK

# backend/app/config.py -> naik 3 tingkat = root proyek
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
    # --- Rahasia (WAJIB diisi di .env saat deploy) ---
    # Kosong -> kunci acak dibuat tiap server start (admin perlu login ulang setelah restart).
    SECRET_KEY = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
<<<<<<< HEAD
    # Password admin TIDAK di .env: dibuat lewat menu Satgas (Ctrl+Shift+L) dan disimpan
    # sebagai hash di data/admin_password.json (lihat admin/auth.py).
=======
    # Password admin: hash-nya di .env (ADMIN_PASSWORD_HASH), diatur HANYA lewat
    # `python backend/atur_password_admin.py` di server (lihat admin/auth.py).
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

    # --- Cookie sesi admin ---
    SESSION_COOKIE_HTTPONLY = True        # cookie tidak bisa dibaca JavaScript
    SESSION_COOKIE_SAMESITE = "Strict"    # cegah request dari situs lain (CSRF)
    SESSION_COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
    MAX_CONTENT_LENGTH = 16 * 1024        # body request maksimal 16 KB

    # --- Lokasi data ---
    SKENARIO_PATH = os.path.join(DATA_DIR, "skenario.json")
    DB_PATH = os.environ.get("DB_PATH") or os.path.join(DATA_DIR, "filemate.db")

    # --- Frontend ---
    # Pengembangan: Flask ikut menyajikan halaman. Produksi: Nginx -> SERVE_STATIC=0
    SERVE_STATIC = (os.environ.get("SERVE_STATIC") or "1") == "1"   # kosong = bawaan 1
    STATIC_DIRS = {
        "page": os.path.join(ROOT_DIR, "page"),
        "tampilan": os.path.join(ROOT_DIR, "tampilan"),
        "image": os.path.join(ROOT_DIR, "image"),
    }

    # --- Sesi simulasi (disimpan di memori, simulation/service.py) ---
    SESSION_TTL_DETIK = 60 * 60           # sesi kedaluwarsa setelah 1 jam
    MAKS_SESI_AKTIF = 500                 # batas sesi di memori (anti-DoS sederhana)

    # --- Batas simpan skor & feedback per IP (common/kiriman.py) ---
    SUBMIT_BATAS_PER_IP = angka_env("SUBMIT_BATAS_PER_IP", BAWAAN_BATAS_PER_IP)
    SUBMIT_JENDELA_DETIK = angka_env("SUBMIT_JENDELA_DETIK", BAWAAN_JENDELA_DETIK)

    # --- Reverse proxy tepercaya di depan Flask (ProxyFix, lihat __init__.py) ---
    # KOSONG / 0 saat dijalankan langsung di laptop. Di server: docs/NGINX_KEAMANAN_ADMIN.md
    PROXY_COUNT = min(MAKS_PROXY, angka_env("PROXY_COUNT", 0))
