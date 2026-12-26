"""Endpoint publik untuk lookup SHA-256 ke VirusTotal."""
import re

from flask import Blueprint, current_app

from ..common.kiriman import cek_batas_kiriman
from ..common.responses import ambil_json, gagal, sukses
from ..log_kejadian import catat_aman
from . import service

bp = Blueprint("virustotal", __name__, url_prefix="/api/virustotal")
cek_bp = Blueprint("filemate_check_reputation", __name__, url_prefix="/api/cek")
_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
AMBANG_DETEKSI_VIRUSTOTAL = 5


@bp.post("/lookup")
def lookup_hash():
    cek_batas_kiriman(
        "virustotal",
        batas=current_app.config["VIRUSTOTAL_LOOKUP_BATAS_PER_IP"],
        jendela=current_app.config["VIRUSTOTAL_LOOKUP_JENDELA_DETIK"],
    )
    body = ambil_json()
    if set(body) != {"sha256"}:
        return gagal('Request harus berisi satu field "sha256".', 400)

    value = body.get("sha256")
    if not isinstance(value, str) or not _SHA256_RE.fullmatch(value):
        return gagal("SHA-256 harus berupa tepat 64 karakter heksadesimal.", 400)

    return sukses(service.lookup_hash(value.lower()))


@cek_bp.post("/reputasi-file")
def reputasi_file():
    cek_batas_kiriman(
        "virustotal",
        batas=current_app.config["VIRUSTOTAL_LOOKUP_BATAS_PER_IP"],
        jendela=current_app.config["VIRUSTOTAL_LOOKUP_JENDELA_DETIK"],
    )
    body = ambil_json()
    if set(body) != {"sha256"}:
        return gagal('Request harus berisi satu field "sha256".', 400)

    value = body.get("sha256")
    if not isinstance(value, str) or not _SHA256_RE.fullmatch(value):
        return gagal("SHA-256 harus berupa tepat 64 karakter heksadesimal.", 400)

    hasil_lookup = service.lookup_hash(value.lower())
    if hasil_lookup["status"] == "unavailable":
        catat_aman("cek", "peringatan", "layanan tidak tersedia")
        return gagal("Layanan reputasi belum tersedia.", 503)

    if hasil_lookup["status"] == "not_found":
        catat_aman("cek", "info", "tidak ditemukan")
        return sukses({
            "terdeteksi": False,
            "dikenalResmi": False,
            "sumber": [{
                "nama": "VirusTotal",
                "hasil": "Hash belum ditemukan di VirusTotal.",
                "status": "belum",
            }],
        })

    counts = hasil_lookup["counts"]
    malicious = counts["malicious"]
    terdeteksi = malicious >= AMBANG_DETEKSI_VIRUSTOTAL
    catat_aman(
        "cek",
        "peringatan" if terdeteksi else "info",
        "terdeteksi" if terdeteksi else "belum terdeteksi",
    )
    keterangan = f"{malicious} mesin menandai malware."
    if terdeteksi:
        keterangan += f" Ambang {AMBANG_DETEKSI_VIRUSTOTAL} deteksi terpenuhi."
    else:
        keterangan += f" Belum memenuhi ambang {AMBANG_DETEKSI_VIRUSTOTAL} deteksi."

    return sukses({
        "terdeteksi": terdeteksi,
        "dikenalResmi": False,
        "sumber": [{
            "nama": "VirusTotal",
            "hasil": keterangan,
            "status": "bahaya" if terdeteksi else "belum",
        }],
    })
