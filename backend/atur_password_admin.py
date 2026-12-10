# =====================================================================
# ATUR PASSWORD ADMIN — SATU-SATUNYA cara membuat / mengganti / me-reset
# password maintainer. Dijalankan langsung di server oleh tim backend.
# (Web hanya bisa login; tidak ada menu ganti / lupa password di UI.)
#
#   python backend/atur_password_admin.py              # atur / ganti / lupa password
#   python backend/atur_password_admin.py --buka-kunci # hanya buka blokir login
#
# - Password diketik tersembunyi (tidak tampil di layar) + konfirmasi ulang.
# - Yang disimpan HANYA hash-nya, ke baris ADMIN_PASSWORD_HASH di file .env:
#   PBKDF2-SHA256 + salt acak dari SHA-256(password) — SHA-256 itu sama dengan
#   yang dikirim tampilan/js/admin.js. Password asli tidak pernah ditulis.
#   Fungsi hash & jumlah iterasinya diambil langsung dari backend/app/admin/auth.py,
#   jadi format yang ditulis skrip ini selalu sama dengan yang dicek server.
# - Semua penundaan & blokir login (data/admin_lock.json) ikut dihapus.
# - Jika SECRET_KEY belum ada di .env, sekalian dibuatkan kunci acak agar
#   login admin tidak hilang setiap server restart.
# - Server harus di-restart setelah password diganti. Jika ada beberapa server,
#   salin .env yang sama ke semuanya.
# File .env ada di .gitignore: JANGAN di-commit / dikirim lewat chat.
# =====================================================================
import getpass
import hashlib
import os
import secrets
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Hanya mengimpor fungsi; aplikasi Flask tidak dibuat / dijalankan.
from app.admin.auth import LOCK_PATH, buat_hash_password, reset_kunci_login  # noqa: E402,F401
from app.config import DATA_DIR, ENV_PATH  # noqa: E402

MIN_PANJANG = 8

# Sisa fitur lama yang sudah tidak dipakai -> dirapikan sekalian.
KUNCI_ENV_LAMA = ("ADMIN_RECOVERY_HASH",)
FILE_LAMA = (os.path.join(DATA_DIR, "admin_password.json"),)


def _baca_baris(path):
    if not os.path.isfile(path):
        return []
    with open(path, "r", encoding="utf-8-sig") as f:
        return f.read().splitlines()


def _nama_kunci(baris):
    b = baris.strip()
    return None if b.startswith("#") or "=" not in b else b.split("=", 1)[0].strip()


def _set_kunci(baris, kunci, nilai, timpa=True):
    """Mengganti baris KUNCI=... jika ada (bila timpa=True), atau menambahkannya."""
    for i, b in enumerate(baris):
        if _nama_kunci(b) == kunci:
            if timpa:
                baris[i] = f"{kunci}={nilai}"
            return False
    baris.append(f"{kunci}={nilai}")
    return True


def _tulis_atomik(path, baris):
    sementara = path + ".tmp"
    with open(sementara, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(baris) + "\n")
    os.replace(sementara, path)
    try:
        os.chmod(path, 0o600)  # Linux: hanya pemilik yang bisa baca
    except OSError:
        pass


def buka_kunci():
    reset_kunci_login()
    print("Semua penundaan & blokir login admin sudah dihapus (berlaku langsung, tanpa restart).")


def atur_password():
    print("=== Atur password admin FileMate ===")
    print("Dipakai untuk membuat password pertama, mengganti, atau lupa password.")
    print(f"Minimal {MIN_PANJANG} karakter. Ketikan tidak akan tampil di layar.\n")
    pw = getpass.getpass("Password admin baru : ")
    if len(pw) < MIN_PANJANG:
        print(f"Gagal: password minimal {MIN_PANJANG} karakter.")
        return 1
    if pw != getpass.getpass("Konfirmasi ulang    : "):
        print("Gagal: konfirmasi tidak sama.")
        return 1

    # SHA-256 dulu (sama dengan yang dikirim admin.js), lalu PBKDF2 + salt acak.
    client_hash = hashlib.sha256(pw.encode("utf-8")).hexdigest()
    baris = [b for b in _baca_baris(ENV_PATH) if _nama_kunci(b) not in KUNCI_ENV_LAMA]
    _set_kunci(baris, "ADMIN_PASSWORD_HASH", buat_hash_password(client_hash))
    kunci_baru = _set_kunci(baris, "SECRET_KEY", secrets.token_hex(32), timpa=False)
    _tulis_atomik(ENV_PATH, baris)
    for path in FILE_LAMA:
        try:
            os.remove(path)
        except OSError:
            pass

    print(f"\nBerhasil. Hash password admin disimpan di {ENV_PATH}")
    if kunci_baru:
        print("SECRET_KEY acak juga ditambahkan (login admin bertahan setelah restart).")
    buka_kunci()
    print("\nLangkah berikutnya:")
    print("  1. Restart server Python agar password baru berlaku.")
    print("  2. Jika ada beberapa server, salin .env ini ke semuanya (jangan lewat git / chat).")
    return 0


def main(argv):
    if argv[1:] == ["--buka-kunci"]:
        buka_kunci()
        return 0
    if argv[1:]:
        print("Pemakaian: python backend/atur_password_admin.py [--buka-kunci]")
        return 1
    return atur_password()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
