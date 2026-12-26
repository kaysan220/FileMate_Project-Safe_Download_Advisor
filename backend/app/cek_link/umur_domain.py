"""Pencarian umur domain melalui RDAP resmi dari daftar bootstrap IANA."""
import copy
import ipaddress
import json
import re
import threading
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

_IANA_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json"
_IANA_HOST = "data.iana.org"
_TIMEOUT_DETIK = 3
_MAKS_UKURAN_RESPONS = 1024 * 1024  # 1 MB
_MAKS_REDIRECT = 3
_CACHE_TTL_DETIK = 24 * 60 * 60  # 1 hari
_CACHE_MAKS_ENTRI = 1000
_POLA_LABEL = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")

# Akhiran domain dua bagian yang umum agar domain utama diambil dengan benar.
_AKHIRAN_DUA_BAGIAN = frozenset({
    "co.id", "ac.id", "go.id", "or.id", "sch.id", "web.id", "my.id",
    "biz.id", "net.id", "mil.id", "desa.id", "ponpes.id",
    "co.uk", "org.uk", "ac.uk", "gov.uk",
    "com.au", "net.au", "org.au", "edu.au", "gov.au",
    "co.jp", "ne.jp", "or.jp", "go.jp",
    "com.sg", "edu.sg", "gov.sg",
    "com.my", "org.my", "gov.my",
    "com.br", "co.in", "co.nz", "co.kr",
})

# Domain hosting bersama: umur domain induknya tidak mencerminkan umur situs.
_HOSTING_BERSAMA = frozenset({
    "github.io",
    "web.app",
    "firebaseapp.com",
    "blogspot.com",
    "vercel.app",
    "netlify.app",
    "pages.dev",
    "herokuapp.com",
    "wordpress.com",
    "wixsite.com",
    "glitch.me",
    "replit.app",
    "azurewebsites.net",
    "appspot.com",
    "trycloudflare.com",
    "ngrok-free.app",
})

# Akhiran internal atau cadangan yang tidak boleh dikirim ke jaringan.
_TLD_DITOLAK = frozenset({
    "localhost", "local", "internal", "lan", "home", "arpa",
    "localdomain", "corp", "intranet", "test", "invalid", "example",
})

_CACHE_HASIL = {}
_CACHE_HASIL_LOCK = threading.Lock()
_CACHE_BOOTSTRAP = {"kedaluwarsa": 0.0, "peta_tld": None, "host_diizinkan": frozenset()}
_CACHE_BOOTSTRAP_LOCK = threading.Lock()


class _RedirectIanaHandler(HTTPRedirectHandler):
    """Hanya izinkan redirect HTTPS ke host yang ada di daftar IANA."""

    def __init__(self, host_diizinkan):
        super().__init__()
        self._host_diizinkan = frozenset(h.lower() for h in host_diizinkan)
        self._jumlah_redirect = 0

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if self._jumlah_redirect >= _MAKS_REDIRECT:
            return None
        parsed = urlparse(newurl)
        host_tujuan = (parsed.hostname or "").lower()
        if parsed.scheme != "https" or host_tujuan not in self._host_diizinkan:
            return None
        self._jumlah_redirect += 1
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _belum_bisa_dibuktikan():
    return {
        "umurHari": None,
        "terdaftar": None,
        "status": "belum_bisa_dibuktikan",
    }


def _sekarang_utc():
    return datetime.now(timezone.utc)


def _apakah_ip(teks):
    kandidat = teks.strip("[]")
    try:
        ipaddress.ip_address(kandidat)
        return True
    except ValueError:
        return False


def _normalisasi_host(host):
    """Validasi dan normalisasi host; kembalikan None jika tidak valid atau dilarang."""
    if not isinstance(host, str):
        return None
    bersih = host.strip().rstrip(".").lower()
    if not bersih or len(bersih) > 253:
        return None
    if any(ord(c) <= 0x20 or ord(c) >= 0x7F for c in bersih):
        # Coba ubah domain internasional (IDN) ke punycode ASCII.
        try:
            bersih = bersih.encode("idna").decode("ascii").lower()
        except UnicodeError:
            return None
    if len(bersih) > 253 or any(c in bersih for c in ("/", "\\", ":", "@", "?", "#")):
        return None
    if _apakah_ip(bersih):
        return None

    label = bersih.split(".")
    if len(label) < 2:
        return None
    if any(not _POLA_LABEL.match(bagian) for bagian in label):
        return None
    if label[-1] in _TLD_DITOLAK:
        return None
    return bersih


def _ekstrak_domain_utama(host_bersih):
    """Ambil domain utama (registrable domain); kembalikan None jika hosting bersama."""
    label = host_bersih.split(".")
    dua_terakhir = ".".join(label[-2:])

    if dua_terakhir in _HOSTING_BERSAMA:
        return None
    if len(label) >= 3 and ".".join(label[-3:]) in _HOSTING_BERSAMA:
        return None

    if dua_terakhir in _AKHIRAN_DUA_BAGIAN:
        if len(label) < 3:
            return None
        return ".".join(label[-3:])
    return dua_terakhir


def _bersihkan_cache_kedaluwarsa(sekarang):
    for kunci, (kedaluwarsa, _) in list(_CACHE_HASIL.items()):
        if kedaluwarsa <= sekarang:
            del _CACHE_HASIL[kunci]


def _ambil_cache(domain):
    sekarang = time.monotonic()
    with _CACHE_HASIL_LOCK:
        _bersihkan_cache_kedaluwarsa(sekarang)
        entri = _CACHE_HASIL.get(domain)
        return copy.deepcopy(entri[1]) if entri else None


def _simpan_cache(domain, hasil):
    sekarang = time.monotonic()
    with _CACHE_HASIL_LOCK:
        _bersihkan_cache_kedaluwarsa(sekarang)
        if domain not in _CACHE_HASIL and len(_CACHE_HASIL) >= _CACHE_MAKS_ENTRI:
            tertua = min(_CACHE_HASIL, key=lambda k: _CACHE_HASIL[k][0])
            del _CACHE_HASIL[tertua]
        _CACHE_HASIL[domain] = (sekarang + _CACHE_TTL_DETIK, copy.deepcopy(hasil))


def reset_cache():
    """Kosongkan cache hasil dan cache bootstrap IANA (dipakai tes)."""
    with _CACHE_HASIL_LOCK:
        _CACHE_HASIL.clear()
    with _CACHE_BOOTSTRAP_LOCK:
        _CACHE_BOOTSTRAP["kedaluwarsa"] = 0.0
        _CACHE_BOOTSTRAP["peta_tld"] = None
        _CACHE_BOOTSTRAP["host_diizinkan"] = frozenset()


def _buka_url(request, timeout, host_diizinkan):
    opener = build_opener(_RedirectIanaHandler(host_diizinkan))
    return opener.open(request, timeout=timeout)


def _unduh_json(url, host_diizinkan):
    """Unduh JSON hanya lewat HTTPS dengan batas ukuran dan host yang diizinkan."""
    parsed = urlparse(url)
    host_tujuan = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host_tujuan not in host_diizinkan:
        return None

    request = Request(
        url,
        headers={"Accept": "application/rdap+json, application/json"},
        method="GET",
    )
    try:
        with _buka_url(request, timeout=_TIMEOUT_DETIK, host_diizinkan=host_diizinkan) as resp:
            status = resp.getcode()
            if status < 200 or status >= 300:
                return None
            payload = resp.read(_MAKS_UKURAN_RESPONS + 1)
    except (HTTPError, URLError, TimeoutError, OSError):
        return None

    if len(payload) > _MAKS_UKURAN_RESPONS:
        return None
    try:
        dokumen = json.loads(payload)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    return dokumen if isinstance(dokumen, dict) else None


def _parse_bootstrap_iana(dokumen):
    """Ubah format dns.json IANA menjadi peta TLD -> daftar URL HTTPS dan set host."""
    layanan = dokumen.get("services")
    if not isinstance(layanan, list):
        return None, frozenset()

    peta_tld = {}
    host_diizinkan = set()
    for entri in layanan:
        if not isinstance(entri, list) or len(entri) < 2:
            continue
        daftar_tld, daftar_url = entri[0], entri[1]
        if not isinstance(daftar_tld, list) or not isinstance(daftar_url, list):
            continue

        url_https = []
        for mentah in daftar_url:
            if not isinstance(mentah, str):
                continue
            parsed = urlparse(mentah.strip())
            if parsed.scheme == "https" and parsed.hostname:
                url_https.append(mentah.strip().rstrip("/"))
                host_diizinkan.add(parsed.hostname.lower())

        if not url_https:
            continue
        for tld in daftar_tld:
            if isinstance(tld, str) and tld.strip():
                peta_tld[tld.strip().lower()] = url_https

    if not peta_tld:
        return None, frozenset()
    return peta_tld, frozenset(host_diizinkan)


def _ambil_bootstrap_iana():
    """Ambil daftar server RDAP dari IANA, simpan di memori maksimal 1 hari."""
    sekarang = time.monotonic()
    with _CACHE_BOOTSTRAP_LOCK:
        if (
            _CACHE_BOOTSTRAP["peta_tld"] is not None
            and _CACHE_BOOTSTRAP["kedaluwarsa"] > sekarang
        ):
            return _CACHE_BOOTSTRAP["peta_tld"], _CACHE_BOOTSTRAP["host_diizinkan"]

    dokumen = _unduh_json(_IANA_BOOTSTRAP_URL, frozenset({_IANA_HOST}))
    if dokumen is None:
        return None, frozenset()
    peta_tld, host_diizinkan = _parse_bootstrap_iana(dokumen)
    if peta_tld is None:
        return None, frozenset()

    with _CACHE_BOOTSTRAP_LOCK:
        _CACHE_BOOTSTRAP["peta_tld"] = peta_tld
        _CACHE_BOOTSTRAP["host_diizinkan"] = host_diizinkan
        _CACHE_BOOTSTRAP["kedaluwarsa"] = time.monotonic() + _CACHE_TTL_DETIK
    return peta_tld, host_diizinkan


def _parse_tanggal_pendaftaran(dokumen):
    """Ambil tanggal event 'registration' dari dokumen RDAP dan hitung umurnya."""
    events = dokumen.get("events")
    if not isinstance(events, list):
        return None

    tanggal_teks = None
    for ev in events:
        if not isinstance(ev, dict):
            continue
        aksi = ev.get("eventAction")
        if isinstance(aksi, str) and aksi.strip().lower() == "registration":
            kandidat = ev.get("eventDate")
            if isinstance(kandidat, str) and kandidat.strip():
                tanggal_teks = kandidat.strip()
                break

    if not tanggal_teks:
        return None

    # Normalisasi akhiran 'Z' menjadi '+00:00' untuk fromisoformat.
    if tanggal_teks.endswith(("Z", "z")):
        tanggal_teks = tanggal_teks[:-1] + "+00:00"

    try:
        dt_daftar = datetime.fromisoformat(tanggal_teks)
    except ValueError:
        return None

    if dt_daftar.tzinfo is None:
        dt_daftar = dt_daftar.replace(tzinfo=timezone.utc)
    else:
        dt_daftar = dt_daftar.astimezone(timezone.utc)

    sekarang = _sekarang_utc()
    if dt_daftar > sekarang:
        return None

    umur_hari = (sekarang - dt_daftar).days
    return {
        "umurHari": umur_hari,
        "terdaftar": dt_daftar.strftime("%Y-%m-%d"),
        "status": "ok",
    }


def cari_umur_domain(host):
    """Cari umur domain lewat server RDAP resmi IANA tanpa membuka host pengguna."""
    try:
        host_bersih = _normalisasi_host(host)
        if host_bersih is None:
            return _belum_bisa_dibuktikan()

        domain = _ekstrak_domain_utama(host_bersih)
        if domain is None:
            return _belum_bisa_dibuktikan()

        tersimpan = _ambil_cache(domain)
        if tersimpan is not None:
            return tersimpan

        peta_tld, host_diizinkan = _ambil_bootstrap_iana()
        if not peta_tld:
            return _belum_bisa_dibuktikan()

        tld = domain.rsplit(".", 1)[-1]
        daftar_server = peta_tld.get(tld)
        if not daftar_server:
            return _belum_bisa_dibuktikan()

        for base_url in daftar_server:
            url_rdap = f"{base_url}/domain/{quote(domain, safe='')}"
            dokumen = _unduh_json(url_rdap, host_diizinkan)
            if dokumen is None:
                continue
            hasil = _parse_tanggal_pendaftaran(dokumen)
            if hasil is not None:
                _simpan_cache(domain, hasil)
                return hasil

        return _belum_bisa_dibuktikan()
    except Exception:
        return _belum_bisa_dibuktikan()