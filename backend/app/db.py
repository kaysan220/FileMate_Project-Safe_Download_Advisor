# Database SQLite aplikasi.
import os
import sqlite3

from flask import current_app, g

SKEMA = """
CREATE TABLE IF NOT EXISTS scores (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_peserta     TEXT,                -- nomor peserta dipesan saat mulai (peserta-001), tampil di leaderboard
    nama_anonim      TEXT    NOT NULL,    -- nama pseudo (A****M), nama asli TIDAK disimpan
    skor             INTEGER NOT NULL CHECK (skor BETWEEN 0 AND 100),
    waktu            TEXT    NOT NULL,
    kategori_risiko  TEXT    NOT NULL CHECK (kategori_risiko IN ('RENDAH','SEDANG','TINGGI')),
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    aturan_terlewat  TEXT,
    jebakan_dibuka   TEXT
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

CREATE TABLE IF NOT EXISTS log_kejadian (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at       TEXT    NOT NULL,
    jenis            TEXT    NOT NULL CHECK (jenis IN ('sesi','keputusan','cek','error','login','aksi')),
    level            TEXT    NOT NULL CHECK (level IN ('info','peringatan','error')),
    ringkas          TEXT    NOT NULL,
    peserta          TEXT
);

CREATE INDEX IF NOT EXISTS idx_scores_skor ON scores (skor DESC, waktu ASC);
CREATE INDEX IF NOT EXISTS idx_log_kejadian_created_at ON log_kejadian (created_at);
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
    """Tambahkan kolom baru pada database lama tanpa mengubah data yang sudah ada."""
    kolom = {r[1] for r in conn.execute("PRAGMA table_info(scores)")}
    tambahan = {
        "kode_peserta": "TEXT",
        "aturan_terlewat": "TEXT",
        "jebakan_dibuka": "TEXT",
    }
    if any(nama not in kolom for nama in tambahan):
        for nama, tipe in tambahan.items():
            if nama not in kolom:
                conn.execute(f"ALTER TABLE scores ADD COLUMN {nama} {tipe}")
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
