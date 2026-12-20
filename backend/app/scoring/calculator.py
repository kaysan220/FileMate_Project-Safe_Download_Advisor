# =====================================================================
# KALKULATOR SKOR & KATEGORI RISIKO — Tugas Kaysan Nawfal
#   Skor awal 100, penalti:
#     - membuka file berbahaya (malware) : -15
#     - menghapus file aman (false alarm): -5
#     - memakai hint                     : -5
#   Kategori: <=50 TINGGI | 51-80 SEDANG | >80 RENDAH
# =====================================================================
from ..common.sanitize import ke_int

SKOR_AWAL = 100
PENALTI_MALWARE = 15
PENALTI_FALSE_ALARM = 5
PENALTI_HINT = 5

KATEGORI_VALID = ("RENDAH", "SEDANG", "TINGGI")

# Risiko FILE (rule matching), terpisah dari skor pemain di atas.
BOBOT_ATURAN = {"sumber": 2, "jenis": 4, "checksum": 4, "konteks": 1}
URUTAN_ATURAN = ("sumber", "jenis", "checksum", "konteks")
BATAS_RISIKO_SEDANG = 2
BATAS_RISIKO_TINGGI = 4
EKSTENSI_APLIKASI = frozenset({".apk", ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".vbs", ".ps1", ".sh", ".jar"})

COCOK = "cocok"
TIDAK_COCOK = "tidak"
BELUM_TERBUKTI = "belum_bisa_dibuktikan"


def kategori_risiko(skor):
    skor = ke_int(skor, default=0)
    if skor <= 50:
        return "TINGGI"
    if skor <= 80:
        return "SEDANG"
    return "RENDAH"


def nilai(jumlah_malware_dibuka, jumlah_salah_hapus, jumlah_hint):
    """Mengembalikan (skor_akhir, kategori). Skor tidak pernah < 0."""
    penalti = (
        ke_int(jumlah_malware_dibuka, minimum=0) * PENALTI_MALWARE
        + ke_int(jumlah_salah_hapus, minimum=0) * PENALTI_FALSE_ALARM
        + ke_int(jumlah_hint, minimum=0) * PENALTI_HINT
    )
    skor_akhir = max(0, SKOR_AWAL - penalti)
    return skor_akhir, kategori_risiko(skor_akhir)


def kategori_risiko_file(skor_risiko):
    skor_risiko = ke_int(skor_risiko, default=0)
    if skor_risiko >= BATAS_RISIKO_TINGGI:
        return "TINGGI"
    if skor_risiko >= BATAS_RISIKO_SEDANG:
        return "SEDANG"
    return "RENDAH"


def _rapikan(teks):
    # Beda huruf besar/kecil atau spasi tidak dianggap sumber yang berbeda.
    return " ".join(str(teks or "").split()).casefold()


def _jenis_asli(file):
    ext = _rapikan(file.get("realExt"))
    if not ext:
        return ""
    return "Aplikasi" if ext in EKSTENSI_APLIKASI else "Dokumen"


def _cek_sumber(fakta):
    sumber, resmi = fakta.get("sumber"), fakta.get("sumberResmi")
    if not _rapikan(sumber) or not _rapikan(resmi):
        return BELUM_TERBUKTI, "Sumber file atau sumber resminya tidak diketahui."
    if _rapikan(sumber) != _rapikan(resmi):
        return COCOK, f"Dikirim dari {sumber}, bukan dari {resmi}."
    return TIDAK_COCOK, f"Dikirim dari sumber resmi: {resmi}."


def _cek_jenis(fakta, file):
    diaku, asli = fakta.get("jenisDiaku"), _jenis_asli(file)
    if not _rapikan(diaku) or not asli:
        return BELUM_TERBUKTI, "Jenis yang diaku atau jenis aslinya tidak diketahui."
    if _rapikan(diaku) != _rapikan(asli):
        return COCOK, f"Mengaku {diaku}, padahal aslinya {asli}."
    return TIDAK_COCOK, f"Jenisnya sesuai pengakuan: {asli}."


def _cek_checksum(file):
    resmi, hash_file = _rapikan(file.get("expectedHash")), _rapikan(file.get("hash"))
    if not resmi or not hash_file:
        return BELUM_TERBUKTI, "Tidak ada kode resmi untuk dibandingkan."
    if resmi != hash_file:
        return COCOK, "Kode file berbeda dengan kode resmi."
    return TIDAK_COCOK, "Kode file sama dengan kode resmi."


def _cek_konteks(fakta):
    konteks = fakta.get("konteks") or []
    if isinstance(konteks, str):
        konteks = [konteks]
    tanda = [str(t).strip() for t in konteks if str(t or "").strip()]
    if tanda:
        return COCOK, "Ada desakan: " + "; ".join(tanda) + "."
    return TIDAK_COCOK, "Tidak ada desakan atau permintaan berbahaya."


def nilai_risiko_file(file):
    """Risiko file mulai 0, naik sebesar bobot tiap aturan yang cocok. Konteks maksimal 1."""
    file = file or {}
    fakta = file.get("fakta") or {}
    hasil = {
        "sumber": _cek_sumber(fakta),
        "jenis": _cek_jenis(fakta, file),
        "checksum": _cek_checksum(file),
        "konteks": _cek_konteks(fakta),
    }
    aturan = [
        {"nama": nama, "bobot": BOBOT_ATURAN[nama], "status": hasil[nama][0], "alasan": hasil[nama][1]}
        for nama in URUTAN_ATURAN
    ]
    skor_risiko = sum(a["bobot"] for a in aturan if a["status"] == COCOK)
    return {"skor": skor_risiko, "kategori": kategori_risiko_file(skor_risiko), "aturan": aturan}
