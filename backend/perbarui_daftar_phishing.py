"""Skrip pembaruan daftar phishing lokal (URLhaus dan OpenPhish) ke data/feed/."""
import csv
import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

# Impor config sekaligus memuat .env.
from app.config import DATA_DIR  # noqa: E402

FEED_DIR = os.path.join(DATA_DIR, "feed")
URL_URLHAUS_TEMPLATE = "https://urlhaus-api.abuse.ch/v2/files/exports/{}/recent.csv"
URL_OPENPHISH = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt"
FILE_URLHAUS = "urlhaus.csv"
FILE_OPENPHISH = "openphish.txt"
FILE_WAKTU = "terakhir.json"

TIMEOUT_DETIK = 15
MAKS_UKURAN_UNDUHAN = 100 * 1024 * 1024  # 100 MB


class _TanpaRedirectHandler(HTTPRedirectHandler):
    """Jangan ikuti redirect agar Auth-Key di URL tidak bocor ke host lain."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _waktu_utc_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _buka_url(request, timeout):
    opener = build_opener(_TanpaRedirectHandler())
    return opener.open(request, timeout=timeout)


def _unduh_bytes(url):
    """Unduh isi URL dengan batas timeout dan ukuran; gagal -> (None, alasan_aman)."""
    request = Request(
        url,
        headers={"User-Agent": "FileMate-FeedUpdater/1.0"},
        method="GET",
    )
    try:
        with _buka_url(request, timeout=TIMEOUT_DETIK) as resp:
            status = resp.getcode()
            if status < 200 or status >= 300:
                return None, f"status HTTP {status}"
            data = resp.read(MAKS_UKURAN_UNDUHAN + 1)
    except HTTPError as err:
        kode = err.code
        if err.fp is not None:
            err.close()
        return None, f"status HTTP {kode}"
    except (URLError, TimeoutError, OSError):
        # Jangan sertakan pesan exception agar URL (yang berisi Auth-Key) tidak bocor.
        return None, "kesalahan jaringan atau waktu habis"

    if not data:
        return None, "isi unduhan kosong"
    if len(data) > MAKS_UKURAN_UNDUHAN:
        return None, "ukuran unduhan melebihi batas"
    return data, None


def _url_valid(teks):
    if not isinstance(teks, str):
        return False
    bersih = teks.strip()
    if not bersih.lower().startswith(("http://", "https://")):
        return False
    try:
        parsed = urlsplit(bersih)
    except ValueError:
        return False
    return bool(parsed.hostname)


def _berisi_url_valid_openphish(data_bytes):
    teks = data_bytes.decode("utf-8", errors="ignore")
    for baris in teks.splitlines():
        baris = baris.strip()
        if not baris or baris.startswith("#"):
            continue
        if _url_valid(baris):
            return True
    return False


def _berisi_url_valid_urlhaus(data_bytes):
    teks = data_bytes.decode("utf-8", errors="ignore")
    baris_data = (
        baris for baris in teks.splitlines()
        if baris.strip() and not baris.lstrip().startswith("#")
    )
    try:
        for kolom in csv.reader(baris_data):
            if len(kolom) >= 3 and _url_valid(kolom[2]):
                return True
            if any(_url_valid(nilai) for nilai in kolom):
                return True
    except csv.Error:
        return False
    return False


def _tulis_atomik(jalur_tujuan, data_bytes):
    """Tulis ke file sementara di folder yang sama lalu ganti dengan os.replace."""
    folder = os.path.dirname(jalur_tujuan)
    os.makedirs(folder, exist_ok=True)
    fd, jalur_sementara = tempfile.mkstemp(prefix=".tmp_", dir=folder)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data_bytes)
        os.chmod(jalur_sementara, 0o640)
        os.replace(jalur_sementara, jalur_tujuan)
    except Exception:
        try:
            os.unlink(jalur_sementara)
        except OSError:
            pass
        raise


def _simpan_waktu_pembaruan(feed_dir, sumber, waktu_iso):
    jalur = os.path.join(feed_dir, FILE_WAKTU)
    catatan = {}
    if os.path.isfile(jalur):
        try:
            with open(jalur, "r", encoding="utf-8") as f:
                lama = json.load(f)
                if isinstance(lama, dict):
                    catatan = lama
        except (OSError, json.JSONDecodeError):
            catatan = {}
    catatan[sumber] = waktu_iso
    konten = (json.dumps(catatan, indent=2, sort_keys=True) + "\n").encode("utf-8")
    _tulis_atomik(jalur, konten)


def _ambil_auth_key_urlhaus():
    kunci = (os.environ.get("URLHAUS_AUTH_KEY") or "").strip()
    if not kunci:
        return ""
    if any(ord(c) <= 0x20 or ord(c) >= 0x7F or c in "/?#" for c in kunci):
        return ""
    return kunci


def _perbarui_satu_sumber(feed_dir, nama_sumber, url, nama_file, pemeriksa_valid):
    data, alasan = _unduh_bytes(url)
    if data is None:
        print(f"Gagal memperbarui {nama_sumber}: {alasan}.", file=sys.stderr)
        return False

    if not pemeriksa_valid(data):
        print(
            f"Gagal memperbarui {nama_sumber}: tidak ditemukan URL yang valid.",
            file=sys.stderr,
        )
        return False

    jalur_tujuan = os.path.join(feed_dir, nama_file)
    try:
        _tulis_atomik(jalur_tujuan, data)
        _simpan_waktu_pembaruan(feed_dir, nama_sumber, _waktu_utc_iso())
    except OSError:
        print(
            f"Gagal menyimpan file untuk {nama_sumber}.",
            file=sys.stderr,
        )
        return False

    print(f"Berhasil memperbarui {nama_sumber}.")
    return True


def perbarui_semua(feed_dir=None):
    """Perbarui daftar URLhaus (bila Auth-Key diisi) dan OpenPhish.

    Mengembalikan 0 jika semua sumber yang dijalankan berhasil, atau 1 bila ada yang gagal.
    """
    tujuan_dir = feed_dir or FEED_DIR
    os.makedirs(tujuan_dir, exist_ok=True)
    ada_gagal = False

    auth_key = _ambil_auth_key_urlhaus()
    if auth_key:
        url_urlhaus = URL_URLHAUS_TEMPLATE.format(auth_key)
        if not _perbarui_satu_sumber(
            tujuan_dir, "urlhaus", url_urlhaus, FILE_URLHAUS, _berisi_url_valid_urlhaus
        ):
            ada_gagal = True
    else:
        print("URLHAUS_AUTH_KEY kosong; sumber URLhaus dilewati.")

    if not _perbarui_satu_sumber(
        tujuan_dir, "openphish", URL_OPENPHISH, FILE_OPENPHISH, _berisi_url_valid_openphish
    ):
        ada_gagal = True

    return 1 if ada_gagal else 0


if __name__ == "__main__":
    sys.exit(perbarui_semua())