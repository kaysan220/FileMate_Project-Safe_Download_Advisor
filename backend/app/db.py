# =====================================================================
# DATABASE SQLITE — data/filemate.db (lokasi bisa diganti lewat DB_PATH)
#   Tabel scores (papan peringkat), feedback (masukan responden) &
#   pengaturan (penghitung nomor peserta: peserta-001 ... peserta-999).
#   - init_db(app) : membuat tabel bila belum ada (dipanggil sekali dari create_app)
#   - get_db()     : satu koneksi per request (disimpan di flask.g, ditutup otomatis)
#   Query ke tiap tabel ada di leaderboard/repository.py & feedback/repository.py.
# =====================================================================
import os
import sqlite3

from flask import current_app, g

SKEMA = """
CREATE TABLE IF NOT EXISTS scores (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
<<<<<<< HEAD
    kode_peserta     TEXT,                -- nomor urut mulai simulasi (peserta-001), tampil di leaderboard
=======
    kode_peserta     TEXT,                -- nomor peserta dipesan saat mulai (peserta-001), tampil di leaderboard
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
    nama_anonim      TEXT    NOT NULL,    -- nama pseudo (A****M), nama asli TIDAK disimpan
    skor             INTEGER NOT NULL CHECK (skor BETWEEN 0 AND 100),
    waktu            TEXT    NOT NULL,
    kategori_risiko  TEXT    NOT NULL CHECK (kategori_risiko IN ('RENDAH','SEDANG','TINGGI')),
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS feedback (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    inisial_anonim   TEXT    NOT NULL,
    skor             INTEGER NOT NULL,
    pesan            TEXT    NOT NULL,
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS pengaturan (
    kunci            TEXT    PRIMARY KEY,
    nilai            INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scores_skor ON scores (skor DESC, waktu ASC);
"""


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DB_PATH"])
        g.db.row_factory = sqlite3.Row
    return g.db


def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def _migrasi(conn):
    """Database lama (sebelum ada nomor peserta) -> tambahkan kolom kode_peserta."""
    kolom = {r[1] for r in conn.execute("PRAGMA table_info(scores)")}
    if "kode_peserta" not in kolom:
        conn.execute("ALTER TABLE scores ADD COLUMN kode_peserta TEXT")
        conn.commit()


def init_db(app):
    """Membuat file database & tabel bila belum ada. Data lama tidak disentuh."""
    path = app.config["DB_PATH"]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    conn = sqlite3.connect(path)
    try:
        conn.executescript(SKEMA)
        _migrasi(conn)
    finally:
        conn.close()
    app.teardown_appcontext(close_db)
