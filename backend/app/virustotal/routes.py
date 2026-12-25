"""Endpoint publik untuk lookup SHA-256 ke VirusTotal."""
import re

from flask import Blueprint, current_app

from ..common.kiriman import cek_batas_kiriman
from ..common.responses import ambil_json, gagal, sukses
from . import service

bp = Blueprint("virustotal", __name__, url_prefix="/api/virustotal")
_SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")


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
