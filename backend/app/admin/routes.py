# =====================================================================
# RUTE MAINTAINER (ADMIN)
<<<<<<< HEAD
#   GET  /api/admin/status           -> {has_password, retry_after, require_recovery}
#   POST /api/admin/setup            {password_hash}           (hanya jika belum ada password)
#   POST /api/admin/login            {password_hash}
#   POST /api/admin/recovery         {recovery_hash}           (cek password cadangan)
#   POST /api/admin/reset            {recovery_hash, new_password_hash}
#   POST /api/admin/logout
=======
#   GET  /api/admin/status           -> {has_password, retry_after, blocked}
#   POST /api/admin/login            {password_hash}
#   POST /api/admin/logout
#   (Tidak ada rute buat / ganti / lupa password: semuanya hanya lewat
#    `python backend/atur_password_admin.py` di server.)
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
#   GET  /api/admin/feedback?limit=
#   GET  /api/admin/export/<scores|feedback>   -> unduh CSV
#   POST /api/admin/clear/<scores|feedback>    -> kosongkan leaderboard (sekaligus reset nomor peserta
#                                                 ke peserta-001) / feedback
#   (feedback, export & clear WAJIB login: cookie sesi is_admin)
# KEAMANAN (logikanya di admin/auth.py, file ini hanya rute HTTP):
<<<<<<< HEAD
#   - Frontend mengirim SHA-256(password); server menyimpan PBKDF2 dari hash itu
#   - Perbandingan constant-time (hmac.compare_digest)
#   - Per IP: password salah ke-5/15/25 -> tunda 30 dtk / 5 mnt / 1 jam;
#     ke-35 -> IP itu wajib password cadangan. Ada juga batas global &
#     hitungan yang kedaluwarsa setelah 24 jam tanpa salah.
=======
#   - Frontend mengirim SHA-256(password); .env hanya berisi PBKDF2 dari hash itu
#   - Perbandingan constant-time (hmac.compare_digest)
#   - Per IP: password salah ke-5/15/25 -> tunda 30 dtk / 5 mnt / 1 jam;
#     ke-35 -> IP itu diblokir sampai skrip dijalankan di server. Ada juga
#     penundaan global sementara & hitungan yang kedaluwarsa setelah 24 jam.
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
#     Selama ditunda, SEMUA endpoint /api/admin/* menjawab 429.
#   - Sesi admin berakhir setelah 30 menit tidak aktif (maks. 8 jam).
#   - IP asli di balik proxy: ProxyFix (PROXY_COUNT di .env, lihat __init__.py).
# =====================================================================
from functools import wraps

from flask import Blueprint, Response, jsonify, request, session

from ..common.responses import ambil_json, gagal, sukses
from ..common.sanitize import ke_int
from ..feedback import repository as feedback_repo
from ..leaderboard import repository as skor_repo
from . import auth as admin_auth
from . import export

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


def _ip():
    return request.remote_addr or "?"


def _jawab(hasil, login_berhasil=False):
    body, kode = hasil
    if login_berhasil and kode == 200:
        admin_auth.mulai_sesi_admin(session)
        session.permanent = True
    resp = jsonify(body)
    resp.status_code = kode
    if body.get("retry_after"):
        resp.headers["Retry-After"] = str(body["retry_after"])
    return resp


@bp.before_request
def tutup_saat_ditunda():
    """Selama penundaan aktif, semua endpoint admin ditolak."""
    hasil = admin_auth.cek_akses_api(_ip())
    if hasil is not None:
        session.pop("is_admin", None)
        return _jawab(hasil)
    return None


def wajib_admin(fn):
    @wraps(fn)
    def pembungkus(*args, **kwargs):
        if not admin_auth.cek_sesi_admin(session):
            return gagal("Sesi admin berakhir atau belum login. Silakan login lagi.", 401)
        return fn(*args, **kwargs)
    return pembungkus


@bp.get("/status")
def status():
    return _jawab(admin_auth.rute_status(_ip()))


<<<<<<< HEAD
@bp.post("/setup")
def setup():
    return _jawab(admin_auth.rute_setup(ambil_json().get("password_hash")), login_berhasil=True)


=======
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
@bp.post("/login")
def login():
    return _jawab(admin_auth.rute_login(_ip(), ambil_json().get("password_hash")), login_berhasil=True)


<<<<<<< HEAD
@bp.post("/recovery")
def cek_cadangan():
    return _jawab(admin_auth.rute_recovery(_ip(), ambil_json().get("recovery_hash")))


@bp.post("/reset")
def reset_password():
    body = ambil_json()
    return _jawab(
        admin_auth.rute_reset(_ip(), body.get("recovery_hash"), body.get("new_password_hash")),
        login_berhasil=True,
    )


=======
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
@bp.post("/logout")
def logout():
    session.clear()
    return sukses({"logged_in": False})


@bp.get("/feedback")
@wajib_admin
def lihat_feedback():
    limit = ke_int(request.args.get("limit"), default=100, minimum=1, maksimum=1000)
    return sukses([feedback_repo.ke_dict(r) for r in feedback_repo.semua_feedback(limit)])


@bp.get("/export/<jenis>")
@wajib_admin
def unduh_csv(jenis):
    if jenis not in export.JENIS_EKSPOR:
        return gagal("Jenis ekspor harus 'scores' atau 'feedback'.", 404)
    nama, isi = export.buat_csv(jenis)
    return Response(
        "﻿" + isi,  # BOM agar Excel membaca UTF-8 dengan benar
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nama}"'},
    )


@bp.post("/clear/<jenis>")
@wajib_admin
def kosongkan_data(jenis):
    """Reset data dari menu Satgas: 'scores' (leaderboard + jumlah peserta) atau 'feedback'."""
    if jenis == "scores":
        jumlah = skor_repo.hapus_semua_skor()
<<<<<<< HEAD
        skor_repo.reset_jumlah_peserta()   # leaderboard kosong -> nomor peserta mulai lagi dari peserta-001
=======
        skor_repo.reset_jumlah_peserta()   # leaderboard kosong -> nomor peserta berikutnya peserta-001
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
    elif jenis == "feedback":
        jumlah = feedback_repo.hapus_semua_feedback()
    else:
        return gagal("Jenis data harus 'scores' atau 'feedback'.", 404)
    return sukses({"cleared": jenis, "deleted": jumlah})