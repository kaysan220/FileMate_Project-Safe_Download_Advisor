"""Penyimpanan log audit anonim yang terpisah dari transaksi request."""
import ipaddress
import logging
import re
import sqlite3
import threading
import time
from datetime import datetime, timedelta

from flask import current_app

from ..common.waktu import FORMAT_SIMPAN, cap_waktu

JENIS_VALID = ("sesi", "keputusan", "cek", "error", "login", "aksi")
LEVEL_VALID = ("info", "peringatan", "error")
_MAKS_BARIS = 20_000
_BATAS_USIA_HARI = 30
_INTERVAL_BERSIHKAN_DETIK = 60 * 60
_POLA_PESERTA = re.compile(r"^peserta-\d{3}$")
_kunci_pembersihan = threading.Lock()
_pembersihan_terakhir = None
_log_server = logging.getLogger("filemate.log_kejadian")


def _batas_waktu(created_at):
    waktu = datetime.strptime(created_at, FORMAT_SIMPAN)
    return (waktu - timedelta(days=_BATAS_USIA_HARI)).strftime(FORMAT_SIMPAN)


def _koneksi():
    conn = sqlite3.connect(current_app.config["DB_PATH"], timeout=0.1)
    conn.row_factory = sqlite3.Row
    return conn


def _batasi_jumlah(conn):
    jumlah = conn.execute("SELECT COUNT(*) FROM log_kejadian").fetchone()[0]
    lebih = jumlah - _MAKS_BARIS
    if lebih > 0:
        conn.execute(
            "DELETE FROM log_kejadian WHERE id IN ("
            "SELECT id FROM log_kejadian ORDER BY created_at ASC, id ASC LIMIT ?"
            ")",
            (lebih,),
        )


def catat(jenis, level, ringkas, peserta=None):
    """Simpan satu kejadian memakai koneksi dan transaksi SQLite sendiri."""
    if jenis not in JENIS_VALID:
        raise ValueError("Jenis log kejadian tidak dikenal.")
    if level not in LEVEL_VALID:
        raise ValueError("Level log kejadian tidak dikenal.")
    if peserta is not None and (
        not isinstance(peserta, str) or not _POLA_PESERTA.fullmatch(peserta)
    ):
        peserta = None

    created_at = cap_waktu()
    ringkas = str(ringkas)[:1000]
    global _pembersihan_terakhir

    with _kunci_pembersihan:
        sekarang_monotonik = time.monotonic()
        bersihkan_usia = (
            _pembersihan_terakhir is None
            or sekarang_monotonik - _pembersihan_terakhir >= _INTERVAL_BERSIHKAN_DETIK
        )
        conn = _koneksi()
        try:
            with conn:
                conn.execute(
                    "INSERT INTO log_kejadian (created_at, jenis, level, ringkas, peserta) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (created_at, jenis, level, ringkas, peserta),
                )
                if bersihkan_usia:
                    conn.execute(
                        "DELETE FROM log_kejadian WHERE created_at < ?",
                        (_batas_waktu(created_at),),
                    )
                _batasi_jumlah(conn)
            if bersihkan_usia:
                _pembersihan_terakhir = sekarang_monotonik
        finally:
            conn.close()


def catat_aman(jenis, level, ringkas, peserta=None):
    """Pencatatan best-effort: kegagalannya tidak mengubah hasil request pengguna."""
    try:
        catat(jenis, level, ringkas, peserta)
    except Exception:
        try:
            current_app.logger.warning("Pencatatan log kejadian gagal.")
        except RuntimeError:
            _log_server.warning("Pencatatan log kejadian gagal.")


def daftar(jenis="", cari="", halaman=1, per_halaman=8):
    """Ambil satu halaman terbaru; karakter LIKE dari pencarian diperlakukan literal."""
    halaman = max(1, int(halaman))
    per_halaman = max(1, min(100, int(per_halaman)))
    cari = str(cari or "")[:100]

    syarat = []
    parameter = []
    if jenis:
        syarat.append("jenis = ?")
        parameter.append(jenis)
    if cari:
        pola = "%" + cari.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        syarat.append("(ringkas LIKE ? ESCAPE ? OR COALESCE(peserta, '') LIKE ? ESCAPE ?)")
        parameter.extend((pola, "\\", pola, "\\"))
    where = " WHERE " + " AND ".join(syarat) if syarat else ""

    conn = _koneksi()
    try:
        total = conn.execute(
            "SELECT COUNT(*) FROM log_kejadian" + where, parameter
        ).fetchone()[0]
        jumlah_halaman = (total + per_halaman - 1) // per_halaman
        halaman = min(halaman, max(1, jumlah_halaman))
        rows = conn.execute(
            "SELECT id, created_at, jenis, level, ringkas, peserta FROM log_kejadian"
            + where
            + " ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
            (*parameter, per_halaman, (halaman - 1) * per_halaman),
        ).fetchall()
        return {
            "items": [dict(row) for row in rows],
            "total": total,
            "halaman": halaman,
            "jumlah_halaman": jumlah_halaman,
        }
    finally:
        conn.close()


def semua():
    """Ambil seluruh log terbaru untuk ekspor CSV."""
    conn = _koneksi()
    try:
        rows = conn.execute(
            "SELECT id, created_at, jenis, level, ringkas, peserta FROM log_kejadian "
            "ORDER BY created_at DESC, id DESC"
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def jumlah_cek_30_hari():
    batas = _batas_waktu(cap_waktu())
    conn = _koneksi()
    try:
        return conn.execute(
            "SELECT COUNT(*) FROM log_kejadian "
            "WHERE jenis = ? AND created_at >= ? "
            "AND ringkas NOT LIKE ? AND ringkas NOT LIKE ?",
            ("cek", batas, "Pindai file:%", "Cek link:%"),
        ).fetchone()[0]
    finally:
        conn.close()


def samarkan_ip(ip):
    """Pertahankan maksimal dua bagian awal; jangan pernah menyimpan alamat lengkap."""
    try:
        alamat = ipaddress.ip_address(str(ip).split("%", 1)[0])
    except ValueError:
        return None
    if alamat.version == 4:
        return ".".join(str(alamat).split(".")[:2] + ["x", "x"])
    bagian = [format(int(kelompok, 16), "x") for kelompok in alamat.exploded.split(":")[:2]]
    return ":".join(bagian + ["x"] * 6)
