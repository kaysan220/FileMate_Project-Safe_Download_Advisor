# Query skor dan nomor peserta.
import json
import statistics
from collections import Counter

from ..common.waktu import cap_waktu
from ..db import get_db
from ..scoring.calculator import KATEGORI_VALID, kategori_risiko

MAKS_PESERTA = 999
LIMIT_LEADERBOARD = 15
_KUNCI_PESERTA = "jumlah_peserta"   # penghitung versi lama; kini hanya dibersihkan saat reset
PESAN_PESERTA_PENUH = f"Peserta sudah maksimal {MAKS_PESERTA}, harap reset jumlah peserta."


class PesertaPenuhError(Exception):
    """Nomor peserta sudah mencapai MAKS_PESERTA; admin harus reset jumlah peserta."""


def format_kode_peserta(nomor):
    return f"peserta-{int(nomor):03d}"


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


def simpan_skor(
    nama_anonim,
    skor,
    waktu,
    kategori,
    kode_peserta=None,
    aturan_terlewat=None,
    jebakan_dibuka=None,
):
    skor = max(0, min(100, int(skor)))
    # Hitung ulang kategori yang tidak dikenal.
    kategori = kategori if kategori in KATEGORI_VALID else kategori_risiko(skor)
    db = get_db()
    db.execute(
        # Gunakan waktu WIB, bukan zona waktu server SQLite.
        "INSERT INTO scores (kode_peserta, nama_anonim, skor, waktu, kategori_risiko, created_at, "
        "aturan_terlewat, jebakan_dibuka) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            kode_peserta,
            nama_anonim,
            skor,
            waktu,
            kategori,
            cap_waktu(),
            aturan_terlewat,
            json.dumps(jebakan_dibuka if jebakan_dibuka is not None else [], ensure_ascii=False),
        ),
    )
    db.commit()


def top_skor(limit=LIMIT_LEADERBOARD):
    # Data lama tanpa nomor peserta menampilkan nama pseudo.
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


def skor_admin(limit=100):
    rows = get_db().execute(
        "SELECT id, kode_peserta, nama_anonim, skor, waktu, kategori_risiko, created_at FROM scores "
        "ORDER BY skor DESC, waktu ASC, id ASC LIMIT ?",
        (max(1, min(999, int(limit))),),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "participant_code": row["kode_peserta"],
            "masked_name": row["nama_anonim"],
            "score": row["skor"],
            "time": row["waktu"],
            "risk": row["kategori_risiko"],
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def _detik_dari_waktu(waktu):
    if not isinstance(waktu, str):
        return None
    bagian = waktu.split(":")
    if len(bagian) != 2 or not all(nilai.isdecimal() for nilai in bagian):
        return None
    menit, detik = map(int, bagian)
    if detik > 59:
        return None
    return menit * 60 + detik


def ringkasan_admin(info_jebakan):
    rows = get_db().execute(
        "SELECT skor, waktu, kategori_risiko, aturan_terlewat, jebakan_dibuka FROM scores"
    ).fetchall()
    skor = [row["skor"] for row in rows]
    sebaran = Counter(row["kategori_risiko"] for row in rows)
    detik_valid = [detik for detik in (_detik_dari_waktu(row["waktu"]) for row in rows) if detik is not None]
    hitung_aturan = Counter(
        row["aturan_terlewat"]
        for row in rows
        if row["aturan_terlewat"] in ("sumber", "jenis", "checksum")
    )
    aturan_terlewat = [
        {"aturan": aturan, "jumlah": hitung_aturan[aturan]}
        for aturan in ("sumber", "jenis", "checksum")
        if hitung_aturan[aturan]
    ]

    peserta_dengan_data_jebakan = [row for row in rows if row["jebakan_dibuka"] is not None]
    hitung_jebakan = Counter()
    for row in peserta_dengan_data_jebakan:
        try:
            ids = json.loads(row["jebakan_dibuka"])
        except (json.JSONDecodeError, TypeError):
            continue
        if isinstance(ids, list):
            hitung_jebakan.update({
                file_id for file_id in ids if isinstance(file_id, str) and file_id
            })

    jebakan_dibuka = []
    penyebut = len(peserta_dengan_data_jebakan)
    for file_id, jumlah in sorted(hitung_jebakan.items(), key=lambda item: (-item[1], item[0])):
        info = info_jebakan.get(file_id, {})
        jebakan_dibuka.append({
            "id": file_id,
            "nama_file": info.get("nama_file") or file_id,
            "judul_kasus": info.get("judul_kasus") or file_id,
            "jumlah": jumlah,
            "persen": round(jumlah * 100 / penyebut, 1) if penyebut else 0,
        })

    return {
        "total": len(rows),
        "rata_rata_skor": round(statistics.mean(skor), 2) if skor else None,
        "median_skor": statistics.median(skor) if skor else None,
        "rata_rata_detik": round(statistics.mean(detik_valid), 2) if detik_valid else None,
        "detik_tercepat": min(detik_valid) if detik_valid else None,
        "sebaran_risiko": (
            {kategori: sebaran[kategori] for kategori in ("RENDAH", "SEDANG", "TINGGI")}
            if rows else {}
        ),
        "aturan_terlewat": aturan_terlewat,
        "jebakan_dibuka": jebakan_dibuka,
    }


def hapus_skor(id_skor):
    hasil = get_db().execute("DELETE FROM scores WHERE id = ?", (id_skor,))
    get_db().commit()
    return hasil.rowcount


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
