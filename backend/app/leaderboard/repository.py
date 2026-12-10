# =====================================================================
<<<<<<< HEAD
# REPOSITORY SKOR — semua query SQL tabel `scores` & penghitung peserta
=======
# REPOSITORY SKOR — semua query SQL tabel `scores` & nomor peserta
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
# Selalu memakai parameter (?) -> aman dari SQL Injection.
# =====================================================================
from ..common.waktu import cap_waktu
from ..db import get_db
from ..scoring.calculator import KATEGORI_VALID, kategori_risiko

MAKS_PESERTA = 999
LIMIT_LEADERBOARD = 15
<<<<<<< HEAD
_KUNCI_PESERTA = "jumlah_peserta"
=======
_KUNCI_PESERTA = "jumlah_peserta"   # penghitung versi lama; kini hanya dibersihkan saat reset
PESAN_PESERTA_PENUH = f"Peserta sudah maksimal {MAKS_PESERTA}, harap reset jumlah peserta."
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587


class PesertaPenuhError(Exception):
    """Nomor peserta sudah mencapai MAKS_PESERTA; admin harus reset jumlah peserta."""


def format_kode_peserta(nomor):
    return f"peserta-{int(nomor):03d}"


<<<<<<< HEAD
def ambil_nomor_peserta():
    """
    Memberi nomor urut peserta berikutnya (sesuai urutan mulai simulasi) secara atomik.
    Melempar PesertaPenuhError bila sudah MAKS_PESERTA peserta.
    """
    db = get_db()
    # INSERT/UPDATE pertama mengunci tulis database sampai commit, jadi dua peserta
    # yang mulai bersamaan tidak mungkin mendapat nomor yang sama.
    try:
        db.execute("INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES (?, 0)", (_KUNCI_PESERTA,))
        naik = db.execute(
            "UPDATE pengaturan SET nilai = nilai + 1 WHERE kunci = ? AND nilai < ?",
            (_KUNCI_PESERTA, MAKS_PESERTA),
        ).rowcount
        nomor = db.execute("SELECT nilai FROM pengaturan WHERE kunci = ?", (_KUNCI_PESERTA,)).fetchone()[0]
        db.commit()
    except Exception:
        db.rollback()
        raise
    if not naik:
        raise PesertaPenuhError(f"Peserta sudah maksimal {MAKS_PESERTA}, harap reset jumlah peserta.")
    return format_kode_peserta(nomor)


def jumlah_peserta():
    row = get_db().execute("SELECT nilai FROM pengaturan WHERE kunci = ?", (_KUNCI_PESERTA,)).fetchone()
    return row[0] if row else 0


def reset_jumlah_peserta():
    """Nomor peserta berikutnya kembali ke peserta-001 (dipanggil saat Reset Leaderboard). Mengembalikan jumlah sebelumnya."""
    db = get_db()
    sebelum = jumlah_peserta()
    db.execute("DELETE FROM pengaturan WHERE kunci = ?", (_KUNCI_PESERTA,))
    db.commit()
    return sebelum
=======
def nomor_dari_kode(kode):
    """'peserta-007' -> 7; kode lain/kosong -> None."""
    kode = str(kode or "")
    if kode.startswith("peserta-") and kode[8:].isdigit():
        return int(kode[8:])
    return None


def nomor_tersimpan():
    """Nomor peserta yang sudah tercatat di leaderboard (peserta yang sudah selesai)."""
    rows = get_db().execute("SELECT kode_peserta FROM scores WHERE kode_peserta IS NOT NULL").fetchall()
    return {n for n in (nomor_dari_kode(r[0]) for r in rows) if n is not None}


def nomor_kosong_terkecil(terpakai):
    """
    Nomor peserta terkecil yang belum dipakai. `terpakai` = nomor di leaderboard + nomor yang
    sedang dipesan sesi aktif. Nomor peserta yang batal otomatis kosong lagi dan dipakai ulang.
    Melempar PesertaPenuhError bila 1..MAKS_PESERTA sudah terpakai semua.
    """
    for nomor in range(1, MAKS_PESERTA + 1):
        if nomor not in terpakai:
            return nomor
    raise PesertaPenuhError(PESAN_PESERTA_PENUH)


def reset_jumlah_peserta():
    """
    Dipanggil saat Reset Leaderboard. Nomor peserta dihitung dari tabel `scores`, jadi setelah
    skor dihapus nomor berikutnya otomatis peserta-001; di sini hanya penghitung lama dibersihkan.
    """
    db = get_db()
    db.execute("DELETE FROM pengaturan WHERE kunci = ?", (_KUNCI_PESERTA,))
    db.commit()
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587


def simpan_skor(nama_anonim, skor, waktu, kategori, kode_peserta=None):
    skor = max(0, min(100, int(skor)))
    # Kategori tidak dikenal -> dihitung ulang dari skor (daftar putih, bukan percaya input)
    kategori = kategori if kategori in KATEGORI_VALID else kategori_risiko(skor)
    db = get_db()
    db.execute(
        # created_at diisi dari Python (WIB, detik-menit-jam & tanggal-bulan-tahun),
        # bukan DEFAULT SQLite yang mengikuti jam server (bisa UTC).
        "INSERT INTO scores (kode_peserta, nama_anonim, skor, waktu, kategori_risiko, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (kode_peserta, nama_anonim, skor, waktu, kategori, cap_waktu()),
    )
    db.commit()


def top_skor(limit=LIMIT_LEADERBOARD):
    # Leaderboard menampilkan nomor peserta (peserta-001); data lama tanpa nomor -> nama pseudo.
    rows = get_db().execute(
        "SELECT kode_peserta, nama_anonim, skor, waktu, kategori_risiko FROM scores "
        "ORDER BY skor DESC, waktu ASC, id ASC LIMIT ?",
        (max(1, min(LIMIT_LEADERBOARD, int(limit))),),
    ).fetchall()
    return [
        {"name": r["kode_peserta"] or r["nama_anonim"], "score": r["skor"], "time": r["waktu"], "risk": r["kategori_risiko"]}
        for r in rows
    ]


def statistik_skor():
    db = get_db()
    total, rata = db.execute("SELECT COUNT(*), AVG(skor) FROM scores").fetchone()
    sebaran = {k: 0 for k in ("RENDAH", "SEDANG", "TINGGI")}
    for r in db.execute("SELECT kategori_risiko, COUNT(*) AS n FROM scores GROUP BY kategori_risiko"):
        if r["kategori_risiko"] in sebaran:
            sebaran[r["kategori_risiko"]] = r["n"]
    return {"total_sesi": total, "rata_rata_skor": round(rata) if rata is not None else 0, "sebaran_risiko": sebaran}


def semua_skor():
    return get_db().execute(
        "SELECT id, kode_peserta, nama_anonim, skor, waktu, kategori_risiko, created_at FROM scores ORDER BY id"
    ).fetchall()


def hapus_semua_skor():
    """Mengosongkan papan peringkat (menu Satgas)."""
    db = get_db()
    jumlah = db.execute("DELETE FROM scores").rowcount
    db.execute("DELETE FROM sqlite_sequence WHERE name = 'scores'")
    db.commit()
    return jumlah
