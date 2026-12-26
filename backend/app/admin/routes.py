# Rute admin; autentikasi dan pembatasan percobaan ditangani di auth.py.
import hmac
import json
from functools import wraps

from flask import Blueprint, Response, current_app, jsonify, request, session
from werkzeug.exceptions import MethodNotAllowed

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
        body.setdefault("data", {})["csrf_token"] = session["csrf_token"]
    resp = jsonify(body)
    resp.status_code = kode
    if body.get("retry_after"):
        resp.headers["Retry-After"] = str(body["retry_after"])
    return resp


@bp.before_app_request
def tutup_saat_ditunda():
    """Terapkan rate limit, autentikasi, lalu CSRF untuk request tulis admin."""
    if not request.path.startswith("/api/admin/"):
        return None

    hasil = admin_auth.cek_akses_api(_ip())
    if hasil is not None:
        session.pop("is_admin", None)
        session.pop("csrf_token", None)
        return _jawab(hasil)

    if request.endpoint is None and not isinstance(request.routing_exception, MethodNotAllowed):
        return None
    if request.method not in ("POST", "PUT", "PATCH", "DELETE"):
        return None
    if request.endpoint == "admin.login":
        return None
    if request.endpoint == "admin.logout" and not admin_auth.cek_sesi_admin(session):
        return None
    if not admin_auth.cek_sesi_admin(session):
        return gagal("Sesi admin berakhir atau belum login. Silakan login lagi.", 401)

    token_sesi = session.get("csrf_token")
    token_request = request.headers.get("X-CSRF-Token")
    if (
        not isinstance(token_sesi, str)
        or not token_sesi
        or not token_request
        or not hmac.compare_digest(token_sesi, token_request)
    ):
        return gagal("Token CSRF tidak ada atau tidak valid. Muat ulang halaman admin dan coba lagi.", 403)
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
    hasil = admin_auth.rute_status(_ip())
    if admin_auth.cek_sesi_admin(session):
        token = session.get("csrf_token")
        if isinstance(token, str) and token:
            body, _ = hasil
            body["data"]["csrf_token"] = token
        else:
            session.clear()
    return _jawab(hasil)


@bp.post("/login")
def login():
    return _jawab(admin_auth.rute_login(_ip(), ambil_json().get("password_hash")), login_berhasil=True)


@bp.post("/logout")
def logout():
    session.clear()
    return sukses({"logged_in": False})


@bp.get("/feedback")
@wajib_admin
def lihat_feedback():
    limit = ke_int(request.args.get("limit"), default=100, minimum=1, maksimum=1000)
    return sukses([feedback_repo.ke_dict(r) for r in feedback_repo.semua_feedback(limit)])


@bp.get("/scores")
@wajib_admin
def lihat_skor():
    limit = ke_int(request.args.get("limit"), default=100, minimum=1, maksimum=999)
    return sukses(skor_repo.skor_admin(limit))


def _info_jebakan():
    with open(current_app.config["SKENARIO_PATH"], "r", encoding="utf-8") as f:
        bank = json.load(f)
    return {
        file["id"]: {
            "nama_file": file.get("shownName") or file.get("realName") or file["id"],
            "judul_kasus": skenario.get("title") or skenario.get("id") or file["id"],
        }
        for daftar in bank.values()
        for skenario in daftar
        for file in skenario.get("files", [])
    }


@bp.get("/summary")
@wajib_admin
def ringkasan_admin():
    return sukses(skor_repo.ringkasan_admin(_info_jebakan()))


@bp.delete("/scores/<int:id_skor>")
@wajib_admin
def hapus_skor(id_skor):
    if not skor_repo.hapus_skor(id_skor):
        return gagal("Entri skor tidak ditemukan.", 404)
    return sukses({"deleted": True, "id": id_skor})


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
        skor_repo.reset_jumlah_peserta()   # leaderboard kosong -> nomor peserta berikutnya peserta-001
    elif jenis == "feedback":
        jumlah = feedback_repo.hapus_semua_feedback()
    else:
        return gagal("Jenis data harus 'scores' atau 'feedback'.", 404)
    return sukses({"cleared": jenis, "deleted": jumlah})