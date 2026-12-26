"""Endpoint reputasi link tanpa membuka alamat yang dikirim pengguna."""
import threading
import unicodedata

from flask import Blueprint, request

from ..common.kiriman import cek_batas_kiriman
from ..common.responses import gagal, sukses
from ..log_kejadian import catat_aman
from .daftar_phishing import cek_dilaporkan
from .umur_domain import cari_umur_domain

bp = Blueprint("cek_link", __name__, url_prefix="/api/cek")
_slot_umur_domain = threading.BoundedSemaphore(2)
_NAMA_DAFTAR = "Daftar phishing (URLhaus dan OpenPhish)"
_NAMA_UMUR = "Umur domain (RDAP)"


def _input_valid(body):
    if not isinstance(body, dict) or set(body) != {"host", "path"}:
        return False

    host = body["host"]
    path = body["path"]
    if not isinstance(host, str) or not isinstance(path, str):
        return False
    if not host or len(host) > 253 or len(path) > 2048:
        return False
    if any(c in host for c in "/@?#") or any(c.isspace() for c in host):
        return False
    if any(unicodedata.category(c) == "Cc" for c in host):
        return False
    return not any(c in path for c in "?#")


def _hasil_umur(host):
    if not _slot_umur_domain.acquire(blocking=False):
        return None, "Pencarian umur domain sedang sibuk"

    try:
        hasil = cari_umur_domain(host)
    finally:
        _slot_umur_domain.release()

    umur_hari = hasil.get("umurHari")
    tanggal = hasil.get("terdaftar")
    if (
        not isinstance(umur_hari, int)
        or isinstance(umur_hari, bool)
        or umur_hari < 0
    ):
        return None, "Tanggal pendaftaran tidak dapat dipastikan dari RDAP."

    if isinstance(tanggal, str) and tanggal:
        keterangan = f"Tanggal pendaftaran: {tanggal}"
        hasil_teks = f"Terdaftar {tanggal}; umur {umur_hari} hari."
    else:
        keterangan = f"Umur domain {umur_hari} hari; tanggal pendaftaran tidak tersedia."
        hasil_teks = keterangan

    return {
        "umurHari": umur_hari,
        "hasil": hasil_teks,
        "status": "bahaya" if umur_hari < 30 else "aman",
    }, keterangan


@bp.post("/reputasi-link")
def reputasi_link():
    cek_batas_kiriman("reputasi_link", batas=10, jendela=60)
    body = request.get_json(silent=True)
    if not _input_valid(body):
        return gagal('Request harus berisi teks "host" dan "path" yang valid saja.', 400)

    host = body["host"]
    path = body["path"]
    dilaporkan = cek_dilaporkan(host, path)
    hasil_umur, umur_ket = _hasil_umur(host)
    sumber = [{
        "nama": _NAMA_DAFTAR,
        "hasil": (
            "Tercatat di daftar phishing."
            if dilaporkan is True
            else "Belum tercatat."
            if dilaporkan is False
            else "Daftar belum tersedia."
        ),
        "status": "bahaya" if dilaporkan is True else "belum",
    }]
    sumber.append({
        "nama": _NAMA_UMUR,
        "hasil": (
            hasil_umur["hasil"]
            if hasil_umur is not None
            else umur_ket
        ),
        "status": hasil_umur["status"] if hasil_umur is not None else "belum",
    })

    if dilaporkan is True:
        catat_aman("cek", "peringatan", "Cek link: tercatat")
    elif dilaporkan is None:
        catat_aman("cek", "peringatan", "Cek link: layanan tidak tersedia")
    else:
        catat_aman("cek", "info", "Cek link: belum tercatat")

    if dilaporkan is None and hasil_umur is None:
        return gagal("Layanan reputasi belum tersedia.", 503)

    return sukses({
        "dilaporkan": dilaporkan is True,
        "umurHari": hasil_umur["umurHari"] if hasil_umur is not None else None,
        "umurKet": umur_ket,
        "sumber": sumber,
    })
