"""Endpoint pindai mendalam untuk bagian file yang dipilih pengguna."""
import io
import threading
from time import monotonic

from flask import Blueprint, current_app, request

from ..common.kiriman import cek_batas_kiriman
from ..common.responses import gagal, sukses
from ..log_kejadian import catat_aman
from . import clamav

bp = Blueprint("pindai", __name__, url_prefix="/api/cek")

_BATAS_ISI = 20 * 1024 * 1024
_BATAS_REQUEST = 21 * 1024 * 1024
_MAKS_BAGIAN = 50
_slot_pindai = threading.BoundedSemaphore(2)


def _aliran_memori(total_content_length, content_type, filename, content_length):
    return io.BytesIO()


def _catat_hasil(ringkas, level):
    catat_aman("cek", level, f"Pindai file: {ringkas}")


@bp.post("/pindai")
def pindai_file():
    request.max_content_length = _BATAS_REQUEST
    request._get_file_stream = _aliran_memori

    if not current_app.config.get("CLAMAV_HOST"):
        _catat_hasil("layanan tidak tersedia", "peringatan")
        return gagal("Layanan pindai belum tersedia.", 503)

    cek_batas_kiriman("pindai", batas=5, jendela=60)
    if not _slot_pindai.acquire(blocking=False):
        _catat_hasil("layanan tidak tersedia", "peringatan")
        return gagal("Pemindai sedang sibuk", 503)

    try:
        if request.mimetype != "multipart/form-data":
            return gagal('Request harus berupa multipart/form-data dengan field "bagian".', 400)

        berkas_bagian = request.files.getlist("bagian")
        if request.form or set(request.files.keys()) != {"bagian"}:
            return gagal('Request harus berisi hanya field file "bagian".', 400)
        if not 1 <= len(berkas_bagian) <= _MAKS_BAGIAN:
            return gagal("Jumlah bagian harus antara 1 dan 50.", 400)

        isi_bagian = []
        total = 0
        for berkas in berkas_bagian:
            isi = berkas.stream.read(_BATAS_ISI - total + 1)
            if not isi:
                return gagal("Setiap bagian harus berisi data.", 400)
            total += len(isi)
            if total > _BATAS_ISI:
                return gagal("Total ukuran bagian melebihi 20 MB.", 413)
            isi_bagian.append(isi)

        temuan = []
        jumlah_gagal = 0
        tenggat = monotonic() + current_app.config["CLAMAV_TIMEOUT_DETIK"]
        for indeks, isi in enumerate(isi_bagian):
            sisa_detik = tenggat - monotonic()
            if sisa_detik <= 0:
                jumlah_gagal += len(isi_bagian) - indeks
                break
            try:
                nama_deteksi = clamav.pindai_data(
                    isi,
                    current_app.config["CLAMAV_HOST"],
                    current_app.config["CLAMAV_PORT"],
                    sisa_detik,
                )
            except clamav.ClamAVError:
                jumlah_gagal += 1
            else:
                if nama_deteksi:
                    temuan.append(nama_deteksi)

        if not temuan and jumlah_gagal:
            _catat_hasil("layanan tidak tersedia", "peringatan")
            return gagal("Layanan pindai belum tersedia.", 503)

        terdeteksi = bool(temuan)
        if terdeteksi:
            daftar_temuan = ", ".join(dict.fromkeys(temuan))
            hasil = f"Terdeteksi: {daftar_temuan}."
            if jumlah_gagal:
                hasil += " Sebagian bagian lain tidak dapat dipindai."
        else:
            hasil = "Tidak terdeteksi."

        _catat_hasil(
            "terdeteksi" if terdeteksi else "tidak terdeteksi",
            "peringatan" if terdeteksi else "info",
        )
        return sukses({
            "terdeteksi": terdeteksi,
            "dihapus": True,
            "hasil": [{
                "nama": "ClamAV",
                "hasil": hasil,
                "status": "bahaya" if terdeteksi else "belum",
            }],
        })
    finally:
        _slot_pindai.release()
