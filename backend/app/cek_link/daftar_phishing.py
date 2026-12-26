"""Pencocokan link lokal terhadap daftar phishing (URLhaus dan OpenPhish)."""
import csv
import os
import threading
from urllib.parse import urlsplit

from ..config import DATA_DIR

FEED_DIR = os.path.join(DATA_DIR, "feed")
FILE_URLHAUS = "urlhaus.csv"
FILE_OPENPHISH = "openphish.txt"
FILE_WAKTU = "terakhir.json"

# Situs besar tempat banyak pengguna menaruh file: harus cocok host DAN path.
_SITUS_HOSTING_BESAR = frozenset({
    "github.com",
    "www.github.com",
    "raw.githubusercontent.com",
    "gist.github.com",
    "drive.google.com",
    "docs.google.com",
    "sites.google.com",
    "dropbox.com",
    "www.dropbox.com",
    "cdn.discordapp.com",
    "media.discordapp.net",
    "onedrive.live.com",
    "1drv.ms",
    "mega.nz",
    "mediafire.com",
    "www.mediafire.com",
    "gitlab.com",
    "bitbucket.org",
    "firebasestorage.googleapis.com",
})

_CACHE_LOCK = threading.Lock()
_CACHE = {
    "sidik_file": None,
    "ada_daftar": False,
    "host_biasa": frozenset(),
    "host_dan_path": frozenset(),
}


def _normalisasi_host(host):
    if not isinstance(host, str):
        return ""
    return host.strip().rstrip(".").lower()


def _normalisasi_path(path):
    if not isinstance(path, str):
        return "/"
    bersih = path.strip()
    # Buang query string atau fragment jika ikut terbawa.
    for pemisah in ("?", "#"):
        if pemisah in bersih:
            bersih = bersih.split(pemisah, 1)[0]
    if not bersih:
        return "/"
    if not bersih.startswith("/"):
        bersih = "/" + bersih
    if len(bersih) > 1:
        bersih = bersih.rstrip("/")
    return bersih or "/"


def _ekstrak_url_dari_teks(url_teks):
    """Ambil pasangan (host, path) dari satu URL http/https; None jika tidak valid."""
    if not isinstance(url_teks, str):
        return None
    teks = url_teks.strip()
    if not teks or not teks.lower().startswith(("http://", "https://")):
        return None
    try:
        parsed = urlsplit(teks)
    except ValueError:
        return None
    host = _normalisasi_host(parsed.hostname or "")
    if not host:
        return None
    path = _normalisasi_path(parsed.path)
    return host, path


def _tambah_entri(url_teks, host_biasa, host_dan_path):
    hasil = _ekstrak_url_dari_teks(url_teks)
    if hasil is None:
        return
    host, path = hasil
    if host in _SITUS_HOSTING_BESAR:
        host_dan_path.add((host, path))
    else:
        host_biasa.add(host)


def _muat_openphish(jalur, host_biasa, host_dan_path):
    try:
        with open(jalur, "r", encoding="utf-8", errors="ignore") as f:
            for baris in f:
                baris = baris.strip()
                if not baris or baris.startswith("#"):
                    continue
                _tambah_entri(baris, host_biasa, host_dan_path)
        return True
    except OSError:
        return False


def _muat_urlhaus_csv(jalur, host_biasa, host_dan_path):
    try:
        with open(jalur, "r", encoding="utf-8", errors="ignore", newline="") as f:
            baris_data = (
                baris for baris in f if baris.strip() and not baris.lstrip().startswith("#")
            )
            pembaca = csv.reader(baris_data)
            for kolom in pembaca:
                if not kolom:
                    continue
                # Format resmi URLhaus recent.csv meletakkan URL di kolom indeks 2.
                if len(kolom) >= 3 and kolom[2].strip().lower().startswith(("http://", "https://")):
                    _tambah_entri(kolom[2], host_biasa, host_dan_path)
                    continue
                for nilai in kolom:
                    if nilai.strip().lower().startswith(("http://", "https://")):
                        _tambah_entri(nilai, host_biasa, host_dan_path)
                        break
        return True
    except (OSError, csv.Error):
        return False


def _sidik_file_feed(feed_dir):
    """Hitung sidik (nama, mtime_ns, ukuran) untuk mendeteksi perubahan file feed."""
    daftar = []
    for nama in (FILE_URLHAUS, FILE_OPENPHISH):
        jalur = os.path.join(feed_dir, nama)
        try:
            st = os.stat(jalur)
            daftar.append((nama, st.st_mtime_ns, st.st_size))
        except OSError:
            daftar.append((nama, None, None))
    return (feed_dir, tuple(daftar))


def _pastikan_termuat():
    """Muat atau muat ulang daftar lokal bila file berubah; aman untuk multi-thread."""
    feed_dir = FEED_DIR
    sidik = _sidik_file_feed(feed_dir)
    with _CACHE_LOCK:
        if _CACHE["sidik_file"] == sidik:
            return _CACHE["ada_daftar"], _CACHE["host_biasa"], _CACHE["host_dan_path"]

    host_biasa = set()
    host_dan_path = set()
    ada_daftar = False

    jalur_urlhaus = os.path.join(feed_dir, FILE_URLHAUS)
    if os.path.isfile(jalur_urlhaus):
        if _muat_urlhaus_csv(jalur_urlhaus, host_biasa, host_dan_path):
            ada_daftar = True

    jalur_openphish = os.path.join(feed_dir, FILE_OPENPHISH)
    if os.path.isfile(jalur_openphish):
        if _muat_openphish(jalur_openphish, host_biasa, host_dan_path):
            ada_daftar = True

    beku_biasa = frozenset(host_biasa)
    beku_host_path = frozenset(host_dan_path)

    with _CACHE_LOCK:
        _CACHE["sidik_file"] = sidik
        _CACHE["ada_daftar"] = ada_daftar
        _CACHE["host_biasa"] = beku_biasa
        _CACHE["host_dan_path"] = beku_host_path
        return ada_daftar, beku_biasa, beku_host_path


def reset_cache():
    """Kosongkan cache memori daftar phishing (dipakai tes)."""
    with _CACHE_LOCK:
        _CACHE["sidik_file"] = None
        _CACHE["ada_daftar"] = False
        _CACHE["host_biasa"] = frozenset()
        _CACHE["host_dan_path"] = frozenset()


def cek_dilaporkan(host, path="/"):
    """Cocokkan host (dan path untuk situs hosting besar) ke daftar phishing lokal.

    Mengembalikan:
    - True  : tercatat di daftar phishing lokal.
    - False : daftar tersedia, tetapi tidak cocok.
    - None  : belum ada daftar phishing lokal di data/feed/.
    """
    ada_daftar, host_biasa, host_dan_path = _pastikan_termuat()
    if not ada_daftar:
        return None

    host_bersih = _normalisasi_host(host)
    if not host_bersih:
        return False

    if host_bersih in _SITUS_HOSTING_BESAR:
        path_bersih = _normalisasi_path(path)
        return (host_bersih, path_bersih) in host_dan_path

    return host_bersih in host_biasa
