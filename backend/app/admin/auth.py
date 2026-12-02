# =====================================================================
# AUTENTIKASI PASSWORD MAINTAINER (ADMIN) — TUGAS KAYSAN
#
# Prinsip: password admin diatur SEKALI di server, dipakai selamanya.
#   - Web (frontend) HANYA bisa login. Tidak ada form buat / ganti /
#     lupa password di UI, jadi orang tanpa akses server tidak bisa
#     mengubah password sama sekali.
#   - Password diatur, diganti, atau di-reset (lupa password) HANYA lewat
#     skrip di server:  python backend/atur_password_admin.py
#     Skrip menulis hash-nya ke .env (ADMIN_PASSWORD_HASH), lalu server
#     di-restart. Untuk banyak server: salin .env yang sama ke semuanya.
#
# Alur login:
#   1. Frontend mengirim SHA-256(password), bukan password asli.
#   2. .env hanya berisi PBKDF2-SHA256(hash itu) + salt acak:
#        ADMIN_PASSWORD_HASH=pbkdf2_sha256$<iterasi>$<salt>$<hash>
#   3. Hash input diproses dengan salt yang sama lalu dibandingkan memakai
#      hmac.compare_digest (constant-time).
#   Jika ADMIN_PASSWORD_HASH kosong, login ditolak (HTTP 503).
#
# Pembatasan percobaan (detail di bagian "PENUNDAAN LOGIN" di bawah):
#   - Per IP  : salah ke-5/15/25 -> tunda 30 dtk / 5 mnt / 1 jam;
#               ke-35 -> IP itu DIBLOKIR sampai tim backend menjalankan
#               skrip di server (admin di IP lain tetap bisa login).
#   - Global  : rem darurat bila serangan datang dari banyak IP. Hanya
#               PENUNDAAN SEMENTARA (tidak pernah permanen), supaya penyerang
#               tidak bisa membuat admin terkunci selamanya.
#   - Hitungan kembali 0 setelah 24 jam tanpa salah (kecuali IP yang diblokir).
#   - Semua status disimpan di data/admin_lock.json (bertahan saat restart).
#   - Sesi admin berakhir setelah 30 menit tidak aktif (maks. 8 jam).
#
# IP diambil dari request.remote_addr. Di balik Nginx/Cloudflare, nilai itu
# hanya benar jika ProxyFix dipasang (PROXY_COUNT di .env, lihat
# _pasang_proxy_fix() di backend/app/__init__.py).
#
# Pembagian kerja: file ini = LOGIKA (murni Python, tanpa Flask, mudah diuji);
# admin/routes.py = RUTE HTTP yang memanggil fungsi rute_*() di bawah.
# =====================================================================
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time

from ..config import DATA_DIR  # config.py sekaligus memuat file .env

log = logging.getLogger("filemate.admin")

LOCK_PATH = os.environ.get("ADMIN_LOCK_PATH") or os.path.join(DATA_DIR, "admin_lock.json")

PBKDF2_ITERASI = 200_000
_POLA_SHA256 = re.compile(r"^[0-9a-f]{64}$")

PERINTAH_SKRIP = "python backend/atur_password_admin.py"

# ---------------------------------------------------------------------
# PENUNDAAN LOGIN (password admin salah)
# ---------------------------------------------------------------------
# Lapis per IP — hanya IP penyerang yang tertunda, admin di IP lain aman.
TAHAP_TUNDA_IP = {5: 30, 15: 5 * 60, 25: 60 * 60}
BATAS_BLOKIR_IP = 35            # IP ini diblokir sampai skrip dijalankan di server

# Lapis global — rem darurat jika serangan datang dari BANYAK IP sekaligus.
# Setiap kelipatan 50 salah: ke-50 -> tunda 5 menit, ke-100, 150, 200, ... -> 1 jam.
# Tidak pernah permanen: setelah penundaan habis, login dibuka lagi otomatis.
GLOBAL_SETIAP = 50
GLOBAL_TUNDA_PERTAMA = 5 * 60
GLOBAL_TUNDA_BERIKUTNYA = 60 * 60

# Hitungan kembali 0 jika tidak ada password salah selama 24 jam
# (tidak berlaku untuk IP yang sudah diblokir).
LUPA_SETELAH_DETIK = 24 * 60 * 60
MAKS_IP_TERCATAT = 1000         # batas ukuran file lock

# ---------------------------------------------------------------------
# SESI ADMIN (cookie Flask)
# ---------------------------------------------------------------------
SESI_IDLE_DETIK = 30 * 60       # keluar otomatis jika 30 menit tidak aktif
SESI_MAKS_DETIK = 8 * 60 * 60   # maksimal 8 jam sejak login

_kunci = threading.Lock()


# ---------------------------------------------------------------------
# Utilitas file
# ---------------------------------------------------------------------
def hash_valid(nilai):
    """Hash dari frontend wajib berupa 64 karakter hex (SHA-256)."""
    return isinstance(nilai, str) and bool(_POLA_SHA256.match(nilai.lower()))


def _tulis_json_atomik(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sementara = path + ".tmp"
    with open(sementara, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(sementara, path)
    try:
        os.chmod(path, 0o600)  # Linux: hanya pemilik yang bisa baca
    except OSError:
        pass


# ---------------------------------------------------------------------
# Penyimpanan status penundaan (data/admin_lock.json)
#   {"global": {gagal, terkunci_sampai, terakhir},
#    "ip": {"<ip>": {gagal, terkunci_sampai, terakhir}}}
# ---------------------------------------------------------------------
def _entri(d):
    try:
        return {
            "gagal": max(0, int(d.get("gagal", 0))),
            "terkunci_sampai": float(d.get("terkunci_sampai", 0)),
            "terakhir": float(d.get("terakhir", 0)),
        }
    except (TypeError, ValueError, AttributeError):
        return {"gagal": 0, "terkunci_sampai": 0.0, "terakhir": 0.0}


def _baca_lock():
    try:
        with open(LOCK_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError
    except (OSError, ValueError):
        data = {}
    if "gagal" in data and "global" not in data:  # format lama (sebelum per IP)
        data = {"global": data}
    ip = data.get("ip") if isinstance(data.get("ip"), dict) else {}
    # Kolom lama "cadangan_ip" / "cadangan_global" (fitur password cadangan) diabaikan.
    return {
        "global": _entri(data.get("global") or {}),
        "ip": {str(k): _entri(v) for k, v in ip.items()},
    }


def _kedaluwarsa(e, sekarang, batas_blokir=None):
    """Hitungan dilupakan setelah 24 jam tanpa salah (kecuali IP yang diblokir)."""
    if batas_blokir is not None and e["gagal"] >= batas_blokir:
        return False
    return e["terkunci_sampai"] <= sekarang and sekarang - e["terakhir"] >= LUPA_SETELAH_DETIK


def _batasi_ip(data):
    """Batas ukuran file: buang IP yang paling lama tidak aktif (yang diblokir dipertahankan)."""
    if len(data["ip"]) <= MAKS_IP_TERCATAT:
        return
    urut = sorted(
        data["ip"].items(),
        key=lambda kv: (kv[1]["gagal"] >= BATAS_BLOKIR_IP, kv[1]["terakhir"]),
        reverse=True,
    )
    data["ip"] = dict(urut[:MAKS_IP_TERCATAT])


def _rapikan(data, sekarang):
    if data["global"]["gagal"] and _kedaluwarsa(data["global"], sekarang):
        data["global"] = _entri({})
    data["ip"] = {
        ip: e for ip, e in data["ip"].items()
        if e["gagal"] and not _kedaluwarsa(e, sekarang, BATAS_BLOKIR_IP)
    }
    _batasi_ip(data)
    return data


def _sisa(e, sekarang):
    return max(0, int(round(e["terkunci_sampai"] - sekarang + 0.499)))


def status_kunci(ip):
    """Status penundaan untuk IP ini (gabungan lapis per IP & global).

    {gagal, sisa_detik, diblokir, lingkup} — sisa_detik > 0 berarti ditunda,
    diblokir = True berarti IP ini hanya bisa dibuka lewat skrip di server.
    lingkup = "ip" / "global" / None (lapis mana yang sedang menahan).
    """
    sekarang = time.time()
    data = _rapikan(_baca_lock(), sekarang)
    e_ip = data["ip"].get(ip, _entri({}))
    sisa_ip, sisa_g = _sisa(e_ip, sekarang), _sisa(data["global"], sekarang)
    diblokir = e_ip["gagal"] >= BATAS_BLOKIR_IP
    lingkup = None
    if diblokir or sisa_ip > 0:
        lingkup = "ip"
    elif sisa_g > 0:
        lingkup = "global"
    return {
        "gagal": e_ip["gagal"],
        "sisa_detik": 0 if diblokir else max(sisa_ip, sisa_g),
        "diblokir": diblokir,
        "lingkup": lingkup,
    }


def _tunda_global(gagal):
    if gagal % GLOBAL_SETIAP:
        return None
    return GLOBAL_TUNDA_PERTAMA if gagal == GLOBAL_SETIAP else GLOBAL_TUNDA_BERIKUTNYA


def catat_gagal_login(ip):
    """Menambah hitungan salah (per IP & global) & memasang penundaan bila mencapai tahap."""
    sekarang = time.time()
    with _kunci:
        data = _rapikan(_baca_lock(), sekarang)
        e_ip = data["ip"].setdefault(ip, _entri({}))
        g = data["global"]
        for e in (e_ip, g):
            e["gagal"] += 1
            e["terakhir"] = sekarang
        for e, durasi in ((e_ip, TAHAP_TUNDA_IP.get(e_ip["gagal"])), (g, _tunda_global(g["gagal"]))):
            if durasi:
                e["terkunci_sampai"] = sekarang + durasi
        _batasi_ip(data)
        _tulis_json_atomik(LOCK_PATH, data)
        log.warning("Login admin gagal: ip=%s salah_ip=%d salah_global=%d",
                    ip, e_ip["gagal"], g["gagal"])
        if e_ip["gagal"] == BATAS_BLOKIR_IP:
            log.warning("IP diblokir dari login admin: ip=%s (buka lewat: %s --buka-kunci)",
                        ip, PERINTAH_SKRIP)
    return status_kunci(ip)


def bersihkan_ip(ip):
    """Login berhasil -> hitungan salah IP ini dihapus (hitungan global tetap)."""
    with _kunci:
        data = _baca_lock()
        if data["ip"].pop(ip, None) is not None:
            _tulis_json_atomik(LOCK_PATH, data)


def reset_kunci_login():
    """Dipanggil skrip server -> semua penundaan, hitungan & blokir IP dihapus."""
    with _kunci:
        try:
            os.remove(LOCK_PATH)
        except OSError:
            pass


# ---------------------------------------------------------------------
# Hash password admin (dari .env)
# ---------------------------------------------------------------------
def _pbkdf2(client_hash, salt_hex, iterasi):
    return hashlib.pbkdf2_hmac(
        "sha256", client_hash.lower().encode(), bytes.fromhex(salt_hex), iterasi
    ).hex()


def buat_hash_password(client_hash, iterasi=PBKDF2_ITERASI):
    """Nilai ADMIN_PASSWORD_HASH di .env: pbkdf2_sha256$<iterasi>$<salt>$<hash>.

    client_hash = SHA-256(password) — sama dengan yang dikirim admin.js.
    Dipakai oleh backend/atur_password_admin.py.
    """
    salt = secrets.token_hex(16)
    return f"pbkdf2_sha256${iterasi}${salt}${_pbkdf2(client_hash, salt, iterasi)}"


def urai_hash_password(nilai):
    """(iterasi, salt, hash) dari nilai ADMIN_PASSWORD_HASH, atau None jika kosong / tidak valid."""
    bagian = (nilai or "").strip().split("$")
    if len(bagian) != 4 or bagian[0] != "pbkdf2_sha256":
        return None
    try:
        iterasi = int(bagian[1])
        bytes.fromhex(bagian[2])
    except ValueError:
        return None
    if iterasi < 1 or not bagian[2] or not _POLA_SHA256.match(bagian[3].lower()):
        return None
    return (iterasi, bagian[2], bagian[3].lower())


def _hash_tersimpan():
    return urai_hash_password(os.environ.get("ADMIN_PASSWORD_HASH"))


def sudah_ada_password():
    return _hash_tersimpan() is not None


def cek_password(client_hash):
    tersimpan = _hash_tersimpan()
    if tersimpan is None or not hash_valid(client_hash):
        return False
    iterasi, salt, hash_simpan = tersimpan
    return hmac.compare_digest(_pbkdf2(client_hash, salt, iterasi), hash_simpan)


# ---------------------------------------------------------------------
# Sesi admin. Parameter `sesi` = objek mirip dict (flask.session), jadi
# fungsi di bawah tidak bergantung pada Flask dan mudah diuji.
# ---------------------------------------------------------------------
def mulai_sesi_admin(sesi):
    sekarang = int(time.time())
    sesi.clear()
    sesi["is_admin"] = True
    sesi["admin_mulai"] = sekarang
    sesi["admin_aktif"] = sekarang


def cek_sesi_admin(sesi):
    """True jika sesi admin masih berlaku (sekaligus memperbarui waktu aktif).

    Sesi berakhir jika 30 menit tidak aktif atau sudah 8 jam sejak login.
    """
    if not sesi.get("is_admin"):
        return False
    sekarang = int(time.time())
    try:
        mulai = int(sesi.get("admin_mulai", 0))
        aktif = int(sesi.get("admin_aktif", 0))
    except (TypeError, ValueError):
        mulai = aktif = 0
    if sekarang - aktif > SESI_IDLE_DETIK or sekarang - mulai > SESI_MAKS_DETIK:
        sesi.clear()
        return False
    sesi["admin_aktif"] = sekarang
    return True


# ---------------------------------------------------------------------
# Logika tiap rute admin (dipanggil admin/routes.py)
# Setiap fungsi mengembalikan (body_dict, http_status).
# ---------------------------------------------------------------------
_PESAN_DIBLOKIR = (
    "Akses dari perangkat/jaringan ini diblokir karena terlalu banyak password salah. "
    "Hubungi tim backend untuk membukanya."
)
_PESAN_BELUM_DIATUR = "Password admin belum diatur di server. Hubungi tim backend."


def _info_kunci(st):
    return {
        "retry_after": st["sisa_detik"],
        "blocked": st["diblokir"],
        "failed_attempts": st["gagal"],
        "lock_scope": st["lingkup"],
    }


def _format_durasi(detik):
    if detik >= 3600:
        return f"{(detik + 3599) // 3600} jam"
    if detik >= 60:
        return f"{(detik + 59) // 60} menit"
    return f"{detik} detik"


def cek_akses_api(ip):
    """Dipanggil sebelum SETIAP request /api/admin/*. None = boleh lanjut."""
    st = status_kunci(ip)
    if st["sisa_detik"] > 0:
        return {
            "status": "error",
            "message": f"Terlalu banyak password salah. Akses ditunda {_format_durasi(st['sisa_detik'])}.",
            **_info_kunci(st),
        }, 429
    return None


def rute_status(ip):
    st = status_kunci(ip)
    return {"status": "ok", "data": {"has_password": sudah_ada_password(), **_info_kunci(st)}}, 200


def rute_login(ip, password_hash):
    if not sudah_ada_password():
        return {"status": "error", "message": _PESAN_BELUM_DIATUR}, 503
    st = status_kunci(ip)
    if st["diblokir"]:
        return {"status": "error", "message": _PESAN_DIBLOKIR, **_info_kunci(st)}, 423
    if not cek_password(password_hash):
        st = catat_gagal_login(ip)
        if st["diblokir"]:
            pesan, kode = _PESAN_DIBLOKIR, 423
        elif st["sisa_detik"] > 0:
            pesan, kode = f"Password salah. Akses ditunda {_format_durasi(st['sisa_detik'])}.", 429
        else:
            pesan, kode = "Password salah.", 401
        return {"status": "error", "message": pesan, **_info_kunci(st)}, kode
    bersihkan_ip(ip)
    log.info("Login admin berhasil: ip=%s", ip)
    return {"status": "ok", "data": {"logged_in": True}}, 200
