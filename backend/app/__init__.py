# =====================================================================
# APLIKASI FLASK FILEMATE — application factory
#   create_app() merakit server, dijalankan oleh backend/wsgi.py:
#     1. config (config.py) + database SQLite (db.py)
#     2. blueprint API: simulation/, leaderboard/, admin/
#     3. ProxyFix, security headers, error JSON, halaman statis (opsional)
# =====================================================================
import os
from datetime import timedelta

from flask import Flask, redirect, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

from .admin import auth
from .common.kiriman import KirimanError
from .common.responses import gagal
from .config import Config


def create_app(config_override=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    # Cookie admin kedaluwarsa setelah 30 menit tidak aktif (dicek juga di server)
    app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(seconds=auth.SESI_IDLE_DETIK)
    if config_override:
        app.config.update(config_override)

    from . import db
    db.init_db(app)

    from .admin.routes import bp as admin_bp
    from .leaderboard.routes import bp as leaderboard_bp
    from .simulation.routes import bp as simulation_bp

    # Feedback disimpan lewat /api/session/<sid>/feedback (simulation) & dikelola di admin
    for bp in (simulation_bp, leaderboard_bp, admin_bp):
        app.register_blueprint(bp)

    _pasang_proxy_fix(app)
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
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if resp.mimetype in ("application/json", "text/csv"):
            resp.headers["Cache-Control"] = "no-store"
        return resp


def _pasang_error_handler(app):
    # Hanya rute /api/* yang dijawab dalam JSON; halaman lain memakai default Flask.
    def _json_atau_default(e, pesan, status):
        if request.path.startswith("/api/"):
            return gagal(pesan, status)
        return e

    # Simpan skor / feedback ditolak karena melewati batas per IP (common/kiriman.py)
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
        app.logger.exception("Error server")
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
