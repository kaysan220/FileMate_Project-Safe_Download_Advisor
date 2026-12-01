# =====================================================================
# REPOSITORY FEEDBACK — semua query SQL tabel `feedback`
# =====================================================================
from ..common.waktu import cap_waktu
from ..db import get_db


def simpan_feedback(inisial, skor, pesan):
    db = get_db()
    cur = db.execute(
        "INSERT INTO feedback (inisial_anonim, skor, pesan, created_at) VALUES (?, ?, ?, ?)",
        (inisial, int(skor), pesan, cap_waktu()),
    )
    db.commit()
    return f"P{cur.lastrowid:02d}"


def semua_feedback(limit=None):
    sql = "SELECT id, inisial_anonim, skor, pesan, created_at FROM feedback ORDER BY id DESC"
    params = ()
    if limit:
        sql += " LIMIT ?"
        params = (int(limit),)
    return get_db().execute(sql, params).fetchall()


def hapus_semua_feedback():
    """Mengosongkan tabel feedback (menu Satgas). Nomor responden mulai lagi dari P01."""
    db = get_db()
    jumlah = db.execute("DELETE FROM feedback").rowcount
    db.execute("DELETE FROM sqlite_sequence WHERE name = 'feedback'")
    db.commit()
    return jumlah


def ke_dict(row):
    return {
        "kode_responden": f"P{row['id']:02d}",
        "inisial_anonim": row["inisial_anonim"],
        "skor": row["skor"],
        "waktu_input": row["created_at"],
        "pesan": row["pesan"],
    }
