# Rute admin; autentikasi dan pembatasan percobaan ditangani di auth.py.
import hmac
import json
import os
import platform
import shutil
import socket
import sqlite3
import stat
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Blueprint, Response, current_app, jsonify, request, session
from werkzeug.exceptions import MethodNotAllowed

from ..common.responses import ambil_json, gagal, sukses
from ..common.sanitize import ke_int
from ..config import DATA_DIR
from ..db import get_db
from ..feedback import repository as feedback_repo
from ..leaderboard import repository as skor_repo
from ..log_kejadian import (
    JENIS_VALID,
    catat_aman,
    daftar as log_daftar,
    jumlah_cek_30_hari,
    samarkan_ip,
)
from ..virustotal import service as virustotal_service
from . import auth as admin_auth
from . import export

bp = Blueprint("admin", __name__, url_prefix="/api/admin")

_SERVER_STARTED_MONOTONIC = time.monotonic()
_CLAMAV_STATUS_CACHE_TTL = 15
_CLAMAV_STATUS_CACHE = {}
_CLAMAV_STATUS_CACHE_LOCK = threading.Lock()


def reset_clamav_status_cache():
    """Kosongkan cache status ClamAV (dipakai tes)."""
    with _CLAMAV_STATUS_CACHE_LOCK:
        _CLAMAV_STATUS_CACHE.clear()


def _format_uptime(total_detik):
    hari, sisa = divmod(total_detik, 24 * 60 * 60)
    jam, sisa = divmod(sisa, 60 * 60)
    menit, detik = divmod(sisa, 60)
    if hari:
        return f"{hari} hari {jam} jam"
    if jam:
        return f"{jam} jam {menit} menit"
    if menit:
        return f"{menit} menit {detik} detik"
    return f"{detik} detik"


def _bagian_sistem(id_bagian, nama, status, nilai, keterangan):
    return {
        "id": id_bagian,
        "nama": nama,
        "status": status,
        "nilai": nilai,
        "keterangan": keterangan,
    }


def _jalankan_pemeriksaan(id_bagian, nama, pemeriksa):
    try:
        status, nilai, keterangan = pemeriksa()
    except Exception:
        current_app.logger.warning("Pemeriksaan sistem %s gagal.", id_bagian)
        status, nilai, keterangan = (
            "mati",
            "Tidak tersedia",
            "Pemeriksaan bagian ini gagal.",
        )
    return _bagian_sistem(id_bagian, nama, status, nilai, keterangan)


def _cek_aplikasi():
    uptime = max(0, int(time.monotonic() - _SERVER_STARTED_MONOTONIC))
    return (
        "aman",
        _format_uptime(uptime),
        f"Python {platform.python_version()}",
    )


def _baca_jawaban_clamav(koneksi, tenggat):
    jawaban = bytearray()
    while True:
        sisa = tenggat - time.monotonic()
        if sisa <= 0:
            raise socket.timeout("ClamAV timeout.")
        koneksi.settimeout(sisa)
        potongan = koneksi.recv(min(1024, 4097 - len(jawaban)))
        if not potongan:
            break
        jawaban.extend(potongan)
        akhir = jawaban.find(b"\0")
        if akhir >= 0:
            jawaban = jawaban[:akhir]
            break
        if len(jawaban) > 4096:
            raise ValueError("ClamAV response too large.")

    if not jawaban:
        raise ValueError("ClamAV response empty.")
    return bytes(jawaban).decode("ascii").strip()


def _perintah_clamav(host, port, perintah):
    tenggat = time.monotonic() + 2
    with socket.create_connection((host, port), timeout=2) as koneksi:
        sisa = tenggat - time.monotonic()
        if sisa <= 0:
            raise socket.timeout("ClamAV timeout.")
        koneksi.settimeout(sisa)
        koneksi.sendall(perintah)
        return _baca_jawaban_clamav(koneksi, tenggat)


def _tanggal_database_clamav(versi):
    tanggal_teks = versi.rsplit("/", 1)[-1].strip()
    for pola in ("%a %b %d %H:%M:%S %Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(tanggal_teks, pola)
        except ValueError:
            continue
    return None


def _probe_clamav(host, port):
    if _perintah_clamav(host, port, b"zPING\0") != "PONG":
        raise ValueError("ClamAV ping response invalid.")
    versi = _perintah_clamav(host, port, b"zVERSION\0")
    if not versi.startswith("ClamAV "):
        raise ValueError("ClamAV version response invalid.")

    tanggal_database = _tanggal_database_clamav(versi)
    if tanggal_database is None:
        return "aman", "Aktif", "Tanggal database tidak tersedia."
    tanggal_tampil = tanggal_database.date().isoformat()
    if datetime.now() - tanggal_database > timedelta(days=3):
        return (
            "waspada",
            "Aktif",
            f"Database terakhir diperbarui {tanggal_tampil}; lebih dari 3 hari.",
        )
    return "aman", "Aktif", f"Database terakhir diperbarui {tanggal_tampil}."


def _cek_clamav():
    host = current_app.config.get("CLAMAV_HOST")
    if not isinstance(host, str) or not host.strip():
        return "waspada", "Belum diatur", "ClamAV belum dikonfigurasi."

    host = host.strip()
    port = current_app.config["CLAMAV_PORT"]
    kunci_cache = (host, port)
    now = time.monotonic()
    with _CLAMAV_STATUS_CACHE_LOCK:
        cache = _CLAMAV_STATUS_CACHE.get(kunci_cache)
        if cache is not None and now - cache[0] < _CLAMAV_STATUS_CACHE_TTL:
            return cache[1]
        try:
            hasil = _probe_clamav(host, port)
        except (OSError, ValueError, OverflowError):
            hasil = ("mati", "Tidak terhubung", "ClamAV tidak merespons pemeriksaan.")
        _CLAMAV_STATUS_CACHE[kunci_cache] = (time.monotonic(), hasil)
        return hasil


def _cek_virustotal():
    api_key = current_app.config.get("VIRUSTOTAL_API_KEY")
    if not isinstance(api_key, str) or not api_key.strip():
        return "waspada", "Belum diatur", "Kunci VirusTotal belum dikonfigurasi."

    lookup, batas_harian = virustotal_service.global_lookup_usage()
    status = (
        "waspada"
        if batas_harian <= 0 or lookup * 100 >= batas_harian * 80
        else "aman"
    )
    return (
        status,
        f"{lookup} / {batas_harian} lookup",
        "Jumlah lookup 24 jam terakhir dan batas harian.",
    )


def _parse_waktu_feed(nilai):
    if not isinstance(nilai, str) or not nilai.strip():
        return None
    teks = nilai.strip()
    if teks.endswith(("Z", "z")):
        teks = teks[:-1] + "+00:00"
    try:
        waktu = datetime.fromisoformat(teks)
    except ValueError:
        return None
    if waktu.tzinfo is None:
        waktu = waktu.replace(tzinfo=timezone.utc)
    else:
        waktu = waktu.astimezone(timezone.utc)
    return waktu


def _cek_daftar_phishing():
    path_waktu = os.path.join(DATA_DIR, "feed", "terakhir.json")
    try:
        with open(path_waktu, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, UnicodeError, json.JSONDecodeError):
        data = {}
    if not isinstance(data, dict):
        data = {}

    sekarang = datetime.now(timezone.utc)
    waktu_sumber = {
        nama: _parse_waktu_feed(data.get(nama))
        for nama in ("urlhaus", "openphish")
    }
    baru = {
        nama: waktu is not None and timedelta(0) <= sekarang - waktu < timedelta(hours=24)
        for nama, waktu in waktu_sumber.items()
    }
    jumlah_waktu = sum(waktu is not None for waktu in waktu_sumber.values())

    if all(baru.values()):
        status = "aman"
        keterangan = "Kedua sumber diperbarui dalam 24 jam terakhir."
    elif jumlah_waktu:
        status = "waspada"
        keterangan = "Satu atau lebih sumber tidak tersedia atau pembaruannya lebih dari 24 jam."
    else:
        status = "mati"
        keterangan = "Belum ada waktu pembaruan yang dapat dibaca."

    nilai = " · ".join(
        f"{nama}: {waktu.strftime('%Y-%m-%d %H:%M UTC') if waktu else 'Tidak tersedia'}"
        for nama, waktu in (
            ("URLhaus", waktu_sumber["urlhaus"]),
            ("OpenPhish", waktu_sumber["openphish"]),
        )
    )
    return status, nilai, keterangan


def _cek_disk():
    path_database = os.path.abspath(current_app.config["DB_PATH"])
    penggunaan = shutil.disk_usage(os.path.dirname(path_database))
    persen_asli = penggunaan.used / penggunaan.total * 100
    persen = round(persen_asli, 1)
    sisa_gb = penggunaan.free / (1024 ** 3)
    status = "waspada" if persen_asli >= 85 else "aman"
    return status, f"{persen:.1f}% terpakai", f"Sisa {sisa_gb:.2f} GB."


def _cek_database():
    path_database = current_app.config["DB_PATH"]
    ukuran_mb = os.path.getsize(path_database) / (1024 ** 2)
    koneksi = sqlite3.connect(path_database, timeout=1)
    try:
        jumlah_skor = koneksi.execute("SELECT COUNT(*) FROM scores").fetchone()[0]
        jumlah_masukan = koneksi.execute("SELECT COUNT(*) FROM feedback").fetchone()[0]
        jumlah_log = koneksi.execute("SELECT COUNT(*) FROM log_kejadian").fetchone()[0]
    finally:
        koneksi.close()

    status = "aman"
    akses = "Hak baca tidak terbuka untuk pengguna lain."
    if sys.platform.startswith("linux"):
        mode = os.stat(path_database).st_mode
        if mode & (stat.S_IRGRP | stat.S_IROTH):
            status = "waspada"
            akses = "Hak baca terbuka untuk group atau pengguna lain."
    else:
        akses = "Pemeriksaan hak baca pengguna lain khusus Linux."

    return (
        status,
        f"{ukuran_mb:.2f} MB",
        f"{jumlah_skor} skor · {jumlah_masukan} masukan · {jumlah_log} log. {akses}",
    )


def _ip():
    return request.remote_addr or "?"


def _ringkas_login(pesan):
    ip = samarkan_ip(_ip())
    return f"{pesan} ({ip})" if ip else pesan


def _jawab(hasil, login_berhasil=False):
    body, kode = hasil
    if login_berhasil and kode == 200:
        admin_auth.mulai_sesi_admin(session)
        session.permanent = True
        body.setdefault("data", {})["csrf_token"] = session["csrf_token"]
        catat_aman("login", "info", _ringkas_login("Login admin berhasil"))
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
        if request.endpoint == "admin.login" and hasil[1] == 429:
            percobaan = hasil[0].get("failed_attempts", 0)
            catat_aman(
                "login",
                "peringatan",
                _ringkas_login(f"Login ditunda (percobaan ke-{percobaan})"),
            )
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
    hasil = admin_auth.rute_login(_ip(), ambil_json().get("password_hash"))
    body, kode = hasil
    if kode == 401:
        percobaan = body.get("failed_attempts", 0)
        catat_aman(
            "login",
            "peringatan",
            _ringkas_login(f"Password salah (percobaan ke-{percobaan})"),
        )
    elif kode == 429:
        percobaan = body.get("failed_attempts", 0)
        catat_aman(
            "login",
            "peringatan",
            _ringkas_login(f"Login ditunda (percobaan ke-{percobaan})"),
        )
    elif kode == 423:
        catat_aman("login", "peringatan", _ringkas_login("Login diblokir"))
    return _jawab(hasil, login_berhasil=True)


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
            "nama_file": file.get("realName") or file.get("shownName") or file["id"],
            "judul_kasus": skenario.get("title") or skenario.get("id") or file["id"],
        }
        for daftar in bank.values()
        for skenario in daftar
        for file in skenario.get("files", [])
    }


@bp.get("/summary")
@wajib_admin
def ringkasan_admin():
    ringkasan = skor_repo.ringkasan_admin(_info_jebakan())
    ringkasan["cek_reputasi_30_hari"] = jumlah_cek_30_hari()
    return sukses(ringkasan)


@bp.get("/system")
@wajib_admin
def status_sistem():
    bagian = (
        ("aplikasi", "Aplikasi", _cek_aplikasi),
        ("clamav", "ClamAV", _cek_clamav),
        ("virustotal", "VirusTotal", _cek_virustotal),
        ("daftar_phishing", "Daftar phishing", _cek_daftar_phishing),
        ("disk", "Disk", _cek_disk),
        ("database", "Database", _cek_database),
    )
    return sukses([
        _jalankan_pemeriksaan(id_bagian, nama, pemeriksa)
        for id_bagian, nama, pemeriksa in bagian
    ])


@bp.get("/logs")
@wajib_admin
def lihat_log():
    jenis = request.args.get("jenis", "")
    if jenis and jenis not in JENIS_VALID:
        return gagal("Jenis log tidak dikenal.", 400)
    cari = request.args.get("cari", "")
    if len(cari) > 100:
        return gagal("Pencarian log maksimal 100 karakter.", 400)
    halaman = ke_int(request.args.get("halaman"), default=1, minimum=1)
    per_halaman = ke_int(
        request.args.get("per_halaman"), default=8, minimum=1, maksimum=100
    )
    return sukses(log_daftar(jenis, cari, halaman, per_halaman))


@bp.delete("/scores/<int:id_skor>")
@wajib_admin
def hapus_skor(id_skor):
    row = get_db().execute(
        "SELECT kode_peserta FROM scores WHERE id = ?",
        (id_skor,),
    ).fetchone()
    if row is None:
        return gagal("Entri skor tidak ditemukan.", 404)
    if not skor_repo.hapus_skor(id_skor):
        return gagal("Entri skor tidak ditemukan.", 404)
    catat_aman("aksi", "info", "Skor dihapus", row["kode_peserta"])
    return sukses({"deleted": True, "id": id_skor})


@bp.get("/export/<jenis>")
@wajib_admin
def unduh_csv(jenis):
    if jenis not in export.JENIS_EKSPOR:
        return gagal("Jenis ekspor tidak dikenal.", 404)
    nama, isi = export.buat_csv(jenis)
    respons = Response(
        "﻿" + isi,  # BOM agar Excel membaca UTF-8 dengan benar
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nama}"'},
    )
    catat_aman("aksi", "info", f"CSV {jenis} diunduh")
    return respons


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
    catat_aman("aksi", "info", f"Data {jenis} dikosongkan ({jumlah} entri)")
    return sukses({"cleared": jenis, "deleted": jumlah})