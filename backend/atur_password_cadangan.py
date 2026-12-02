# =====================================================================
# ATUR PASSWORD CADANGAN ADMIN (dijalankan manual oleh tim backend)
#
#   python backend/atur_password_cadangan.py
#
# - Password diketik tersembunyi (tidak tampil di layar) + konfirmasi ulang.
# - Yang disimpan HANYA hash-nya, ke baris ADMIN_RECOVERY_HASH di file .env:
#   PBKDF2-SHA256 + salt acak dari SHA-256(password) — SHA-256 itu sama dengan
#   yang dikirim tampilan/js/admin.js. Password asli tidak pernah ditulis.
#   Fungsi hash & jumlah iterasinya diambil langsung dari backend/app/admin/auth.py,
#   jadi format yang ditulis skrip ini selalu sama dengan yang dicek server.
# - Jika SECRET_KEY belum ada di .env, sekalian dibuatkan kunci acak agar
#   login admin tidak hilang setiap server restart.
# - Server harus di-restart setelah menjalankan skrip ini.
# File .env ada di .gitignore: JANGAN di-commit / dikirim lewat chat.
# =====================================================================
import getpass
import hashlib
import os
import secrets
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Hanya mengimpor fungsi; aplikasi Flask tidak dibuat / dijalankan.
from app.admin.auth import buat_recovery_hash  # noqa: E402,F401  (dipakai juga oleh tes)
from app.config import ENV_PATH  # noqa: E402  (file .env di root proyek)

MIN_PANJANG = 12


def _baca_baris(path):
    if not os.path.isfile(path):
        return []
    with open(path, "r", encoding="utf-8-sig") as f:
        return f.read().splitlines()


def _set_kunci(baris, kunci, nilai, timpa=True):
    """Mengganti baris KUNCI=... jika ada (bila timpa=True), atau menambahkannya."""
    for i, b in enumerate(baris):
        if b.strip().split("=", 1)[0].strip() == kunci and not b.strip().startswith("#"):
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


def main():
    print("=== Atur password cadangan admin FileMate ===")
    print(f"Minimal {MIN_PANJANG} karakter. Ketikan tidak akan tampil di layar.\n")
    pw = getpass.getpass("Password cadangan baru : ")
    if len(pw) < MIN_PANJANG:
        print(f"Gagal: password cadangan minimal {MIN_PANJANG} karakter.")
        return 1
    if pw != getpass.getpass("Konfirmasi ulang      : "):
        print("Gagal: konfirmasi tidak sama.")
        return 1

    # SHA-256 dulu (sama dengan yang dikirim admin.js), lalu PBKDF2 + salt acak.
    client_hash = hashlib.sha256(pw.encode("utf-8")).hexdigest()
    baris = _baca_baris(ENV_PATH)
    _set_kunci(baris, "ADMIN_RECOVERY_HASH", buat_recovery_hash(client_hash))
    kunci_baru = _set_kunci(baris, "SECRET_KEY", secrets.token_hex(32), timpa=False)
    _tulis_atomik(ENV_PATH, baris)

    print(f"\nBerhasil. Hash password cadangan disimpan di {ENV_PATH}")
    if kunci_baru:
        print("SECRET_KEY acak juga ditambahkan (login admin bertahan setelah restart).")
    print("Restart server Python agar perubahan berlaku.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
