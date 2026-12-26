# Application factory Flask.
import logging
import os
import re
import traceback
from datetime import timedelta

from flask import Flask, current_app, has_request_context, redirect, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

from .admin import auth
from .common.kiriman import KirimanError
from .common.responses import gagal
from .config import Config, ROOT_DIR
from .log_kejadian import catat_aman

_KUNCI_KREDENSIAL = re.compile(
    r"secret|password|passwd|token|api.?key|credential|authorization",
    re.IGNORECASE,
)
_KUNCI_NAMA_PEMAIN = {
    "name",
    "nama",
    "namapemain",
    "nickname",
    "displayname",
    "player",
    "playername",
    "username",
}


def _nilai_rahasia(data, di_dalam_kunci_rahasia=False):
    """Ambil nilai rahasia dari objek JSON tanpa pernah memasukkannya ke log."""
    if isinstance(data, dict):
        for nama, nilai in data.items():
            normal = re.sub(r"[^a-z0-9]", "", str(nama).lower())
            sensitif = (
                di_dalam_kunci_rahasia
                or bool(_KUNCI_KREDENSIAL.search(str(nama)))
                or normal in _KUNCI_NAMA_PEMAIN
                or "cookie" in normal
            )
            yield from _nilai_rahasia(nilai, sensitif)
    elif isinstance(data, (list, tuple)):
        for nilai in data:
            yield from _nilai_rahasia(nilai, di_dalam_kunci_rahasia)
    elif di_dalam_kunci_rahasia and isinstance(data, str) and data:
        yield data


def _rahasia_request(app=None):
    rahasia = set()
    sumber_konfigurasi = (app.config,) if app is not None else ()
    for sumber in (*sumber_konfigurasi, os.environ):
        for nama, nilai in sumber.items():
            if _KUNCI_KREDENSIAL.search(str(nama)) and isinstance(nilai, str) and nilai:
                rahasia.add(nilai)

    if has_request_context():
        cookie = request.headers.get("Cookie")
        if cookie:
            rahasia.add(cookie)
        rahasia.update(nilai for nilai in request.cookies.values() if nilai)
        for nama, nilai in request.headers.items():
            if nama.lower() == "cookie" or _KUNCI_KREDENSIAL.search(nama):
                if nilai:
                    rahasia.add(nilai)
        rahasia.update(_nilai_rahasia(request.get_json(silent=True)))
        rahasia.update(_nilai_rahasia(request.args.to_dict()))

    return sorted(rahasia, key=len, reverse=True)


class _FilterLogSensitif(logging.Filter):
    def filter(self, record):
        app = current_app._get_current_object() if has_request_context() else None
        rahasia = _rahasia_request(app)
        pesan = record.getMessage()
        for nilai in rahasia:
            if len(nilai) >= 3:
                pesan = pesan.replace(nilai, "[REDACTED]")
        record.msg = pesan
        record.args = ()

        if record.exc_info:
            record.exc_text = _format_traceback_aman(record.exc_info, rahasia)
            record.exc_info = None
        return True


def _format_traceback_aman(exc_info, rahasia):
    """Render semua frame dan rantai exception, tetapi buang nilai sensitif."""
    exception = traceback.TracebackException(*exc_info, capture_locals=False)

    def format_exception(item):
        hasil = []
        if item.__cause__ is not None:
            hasil.append(format_exception(item.__cause__))
            hasil.append("\nThe above exception was the direct cause of the following exception:\n")
        elif item.__context__ is not None and not item.__suppress_context__:
            hasil.append(format_exception(item.__context__))
            hasil.append("\nDuring handling of the above exception, another exception occurred:\n")

        hasil.append("Traceback (most recent call last):\n")
        for frame in item.stack:
            hasil.append(
                f'  File "{frame.filename}", line {frame.lineno}, in {frame.name}\n'
            )
            if frame.line:
                source_line = frame.line
                for nilai in rahasia:
                    if len(nilai) >= 3:
                        source_line = source_line.replace(nilai, "[REDACTED]")
                hasil.append(f"    {source_line.strip()}\n")
        for line in item.format_exception_only():
            for nilai in rahasia:
                line = line.replace(nilai, "[REDACTED]")
            hasil.append(line)
        return "".join(hasil)

    return format_exception(exception)


def create_app(config_override=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    # Sesi admin kedaluwarsa setelah 30 menit tidak aktif.
    app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(seconds=auth.SESI_IDLE_DETIK)
    if config_override:
        app.config.update(config_override)

    from . import db
    db.init_db(app)

    from .admin.routes import bp as admin_bp
    from .cek_link.routes import bp as cek_link_bp
    from .leaderboard.routes import bp as leaderboard_bp
    from .pindai.routes import bp as pindai_bp
    from .simulation.routes import bp as simulation_bp
    from .virustotal.routes import bp as virustotal_bp
    from .virustotal.routes import cek_bp as filemate_check_bp

    # Blueprint dipisah menurut fitur dan didaftarkan melalui application factory.
    for bp in (
        simulation_bp,
        leaderboard_bp,
        admin_bp,
        cek_link_bp,
        virustotal_bp,
        filemate_check_bp,
        pindai_bp,
    ):
        app.register_blueprint(bp)

    _pasang_proxy_fix(app)
    _pasang_rute_admin(app)
    _pasang_security_headers(app)
    _pasang_error_handler(app)
    if app.config["SERVE_STATIC"]:
        _pasang_rute_statis(app)

    return app


def _pasang_proxy_fix(app):
    """IP asli pengunjung di balik Nginx/Cloudflare (SECURITY.md K-05).

    Tanpa ini, request.remote_addr selalu berisi IP proxy (mis. 172.18.0.3), sehingga
    semua pengunjung dianggap SATU orang oleh pembatas login admin & batas kiriman.
    ProxyFix membaca header X-Forwarded-For DARI KANAN sebanyak PROXY_COUNT. Bagian
    kiri header bisa dipalsukan pengunjung, jadi tidak pernah dibaca.
    PROXY_COUNT kosong / 0 = mati (wajib saat dijalankan langsung di laptop).
    """
    n = app.config.get("PROXY_COUNT", 0)
    if n > 0:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=n)


def _pasang_security_headers(app):
    @app.after_request
    def tambah_header(resp):
        admin_path = app.config.get("ADMIN_PATH", "")
        halaman_admin = bool(admin_path) and (
            request.path == f"/{admin_path}" or request.path.startswith(f"/{admin_path}/")
        )
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = (
            "no-referrer" if halaman_admin else "strict-origin-when-cross-origin"
        )
        resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if halaman_admin:
            resp.headers["Cache-Control"] = "no-store"
            resp.headers["X-Robots-Tag"] = "noindex, nofollow"
        elif resp.mimetype in ("application/json", "text/csv"):
            resp.headers["Cache-Control"] = "no-store"
        return resp


def _pasang_rute_admin(app):
    """Sajikan hanya halaman admin dan dua asetnya pada path rahasia yang valid."""
    admin_path = app.config.get("ADMIN_PATH", "")
    if admin_path == "":
        return
    if not isinstance(admin_path, str) or re.fullmatch(r"[A-Za-z0-9_-]{12,64}", admin_path) is None:
        app.logger.warning("ADMIN_PATH tidak valid; halaman admin dinonaktifkan.")
        app.config["ADMIN_PATH"] = ""
        return

    folder_admin = os.path.join(ROOT_DIR, "admin")

    def halaman_admin():
        return send_from_directory(folder_admin, "index.html")

    def arahkan_ke_halaman_admin():
        return redirect(f"/{admin_path}/", code=308)

    app.add_url_rule(f"/{admin_path}/", endpoint="halaman_admin", view_func=halaman_admin, methods=["GET"])
    app.add_url_rule(
        f"/{admin_path}",
        endpoint="arahkan_ke_halaman_admin",
        view_func=arahkan_ke_halaman_admin,
        methods=["GET"],
    )
    for nama_file in ("admin.js", "admin.css"):
        app.add_url_rule(
            f"/{admin_path}/{nama_file}",
            endpoint=f"aset_admin_{nama_file.replace('.', '_')}",
            view_func=lambda nama_file=nama_file: send_from_directory(folder_admin, nama_file),
            methods=["GET"],
        )


def _pasang_error_handler(app):
    if not any(isinstance(f, _FilterLogSensitif) for f in app.logger.filters):
        app.logger.addFilter(_FilterLogSensitif())

    # Hanya rute API yang memakai respons JSON.
    def _json_atau_default(e, pesan, status):
        if request.path.startswith("/api/"):
            return gagal(pesan, status)
        return e

    # Tangani batas kiriman per IP.
    @app.errorhandler(KirimanError)
    def kiriman_ditolak(e):
        return gagal(e, e.status)

    @app.errorhandler(404)
    def tidak_ditemukan(e):
        return _json_atau_default(e, "Endpoint tidak ditemukan.", 404)

    @app.errorhandler(405)
    def metode_salah(e):
        return _json_atau_default(e, "Metode HTTP tidak diizinkan.", 405)

    @app.errorhandler(413)
    def terlalu_besar(e):
        return _json_atau_default(e, "Ukuran request terlalu besar.", 413)

    @app.errorhandler(500)
    def error_server(e):
        exception = getattr(e, "original_exception", None)
        if exception is not None:
            app.logger.error(
                "Error server",
                exc_info=(type(exception), exception, exception.__traceback__),
            )
        else:
            app.logger.error("Error server tanpa exception asal.")
        if request.path.startswith("/api/"):
            aturan = getattr(request.url_rule, "rule", None)
            if not isinstance(aturan, str) or not aturan.startswith("/api/"):
                aturan = "/api/<unknown>"
            ringkas = f"{request.method} {aturan}"
        else:
            ringkas = f"{request.method} halaman"
        catat_aman("error", "error", ringkas)
        return _json_atau_default(e, "Terjadi kesalahan di server.", 500)


def _pasang_rute_statis(app):
    """Mode pengembangan: Flask menyajikan halaman (di produksi diganti Nginx).

    Hanya page/, tampilan/, dan image/ yang disajikan. Folder data/ TIDAK PERNAH.
    """
    @app.get("/")
    def beranda():
        return redirect("/page/dashboard.html")

    def _buat_rute(prefix, folder):
        def sajikan(filename):
            return send_from_directory(folder, filename)
        sajikan.__name__ = f"statis_{prefix}"
        app.add_url_rule(f"/{prefix}/<path:filename>", view_func=sajikan, methods=["GET"])

    for prefix, folder in app.config["STATIC_DIRS"].items():
        if os.path.isdir(folder):
            _buat_rute(prefix, folder)
