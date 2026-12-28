SKOR_AWAL = 100
PENALTI_MALWARE = 20
PENALTI_SALAH_HAPUS = 5
PENALTI_PETUNJUK = 5

BOBOT_ATURAN = {"sumber": 2, "jenis": 4, "checksum": 4, "konteks": 1}
URUTAN_ATURAN = ("sumber", "jenis", "checksum", "konteks")
BATAS_RISIKO_SEDANG = 2
BATAS_RISIKO_TINGGI = 4
EKSTENSI_APLIKASI = frozenset({
    ".apk", ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".vbs", ".ps1", ".sh", ".jar"
})

COCOK = "cocok"
TIDAK_COCOK = "tidak"
BELUM_TERBUKTI = "belum_bisa_dibuktikan"


def periksa_jawaban(soal, pilihan):
    """Bandingkan pilihan pengguna dengan kunci jawaban soal."""
    if soal["bahaya"] and pilihan == "aman":
        status = "malware_dibuka"
    elif not soal["bahaya"] and pilihan == "bahaya":
        status = "salah_hapus"
    else:
        status = "tepat"

    return {
        "jenis": soal["jenis"],
        "file": soal["nama_asli"],
        "pilihan": pilihan,
        "status": status,
    }


def hitung_skor(daftar_hasil, jumlah_petunjuk=0):
    """Hitung skor akhir, termasuk penalti petunjuk, dengan batas minimum 0."""
    skor = SKOR_AWAL
    for hasil in daftar_hasil:
        if hasil["status"] == "malware_dibuka":
            skor -= PENALTI_MALWARE
        elif hasil["status"] == "salah_hapus":
            skor -= PENALTI_SALAH_HAPUS
    try:
        jumlah_petunjuk = max(0, int(jumlah_petunjuk))
    except (TypeError, ValueError):
        jumlah_petunjuk = 0
    skor -= jumlah_petunjuk * PENALTI_PETUNJUK
    return max(0, skor)


def kategori_risiko(skor):
    """Mengubah skor menjadi kategori risiko."""
    if skor > 80:
        return "RENDAH"
    elif skor > 50:
        return "SEDANG"
    else:
        return "TINGGI"


def kategori_risiko_file(skor_risiko):
    if skor_risiko >= BATAS_RISIKO_TINGGI:
        return "TINGGI"
    if skor_risiko >= BATAS_RISIKO_SEDANG:
        return "SEDANG"
    return "RENDAH"


def _rapikan(teks):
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
    """Nilai risiko file dengan bobot yang sama seperti kalkulator web."""
    file = file or {}
    fakta = file.get("fakta") or {}
    hasil = {
        "sumber": _cek_sumber(fakta),
        "jenis": _cek_jenis(fakta, file),
        "checksum": _cek_checksum(file),
        "konteks": _cek_konteks(fakta),
    }
    aturan = [
        {
            "nama": nama,
            "bobot": BOBOT_ATURAN[nama],
            "status": hasil[nama][0],
            "alasan": hasil[nama][1],
        }
        for nama in URUTAN_ATURAN
    ]
    skor_risiko = sum(a["bobot"] for a in aturan if a["status"] == COCOK)
    return {
        "skor": skor_risiko,
        "kategori": kategori_risiko_file(skor_risiko),
        "aturan": aturan,
    }


def aturan_terlewat(file, dicek):
    """Ambil aturan berisiko yang belum diperiksa, kecuali aturan konteks."""
    dicek = set(dicek)
    return [
        aturan["nama"]
        for aturan in nilai_risiko_file(file)["aturan"]
        if aturan["status"] == COCOK
        and aturan["nama"] != "konteks"
        and aturan["nama"] not in dicek
    ]


def aturan_terlemah(terlewat):
    """Pilih aturan yang paling sering terlewat; seri diputuskan berdasarkan bobot."""
    if not terlewat:
        return None
    return max(URUTAN_ATURAN, key=lambda nama: (terlewat.count(nama), BOBOT_ATURAN[nama]))


def cari_kelemahan(daftar_hasil):
    """Ambil jenis kesalahan terbanyak; jika seri, pilih yang muncul lebih dulu."""
    jumlah_salah = {}
    for hasil in daftar_hasil:
        if hasil["status"] != "tepat":
            jenis = hasil["jenis"]
            jumlah_salah[jenis] = jumlah_salah.get(jenis, 0) + 1

    kelemahan = "-"
    for jenis in jumlah_salah:
        if kelemahan == "-" or jumlah_salah[jenis] > jumlah_salah[kelemahan]:
            kelemahan = jenis
    return kelemahan


def _uji(nama_kasus, soal_list, pilihan_list, skor_harapan, kategori_harapan, kelemahan_harapan):
    daftar_hasil = [periksa_jawaban(s, p) for s, p in zip(soal_list, pilihan_list)]
    skor = hitung_skor(daftar_hasil)
    kategori = kategori_risiko(skor)
    kelemahan = cari_kelemahan(daftar_hasil)
    lulus = (skor, kategori, kelemahan) == (skor_harapan, kategori_harapan, kelemahan_harapan)
    print(f"[{'LULUS' if lulus else 'GAGAL'}] {nama_kasus}")
    print(f"        skor={skor} kategori={kategori} kelemahan={kelemahan}")
    return lulus


if __name__ == "__main__":
    soal_contoh = [
        {"jenis": "SPOOFING", "nama_asli": "Undangan.pdf.exe", "bahaya": True},
        {"jenis": "HASH", "nama_asli": "Installer_Game.exe", "bahaya": True},
        {"jenis": "FATIGUE", "nama_asli": "Tiket_Wisata.pdf", "bahaya": False},
    ]

    print("== Contoh 1 simulasi ==")
    pilihan_contoh = ["aman", "bahaya", "bahaya"]
    daftar_hasil = [periksa_jawaban(s, p) for s, p in zip(soal_contoh, pilihan_contoh)]
    for h in daftar_hasil:
        print(" ", h)
    skor = hitung_skor(daftar_hasil)
    print("  Skor     :", skor)
    print("  Kategori :", kategori_risiko(skor))
    print("  Kelemahan:", cari_kelemahan(daftar_hasil))

    print("\n== Kasus uji ==")
    soal_fatigue = [{"jenis": "FATIGUE", "nama_asli": f"File_{i}.exe", "bahaya": True} for i in range(8)]
    hasil_uji = [
        _uji("Semua jawaban tepat", soal_contoh, ["bahaya", "bahaya", "aman"], 100, "RENDAH", "-"),
        _uji("Contoh campuran (seri -> yang pertama)", soal_contoh, ["aman", "bahaya", "bahaya"], 75, "SEDANG", "SPOOFING"),
        _uji("Semua salah", soal_contoh, ["aman", "aman", "bahaya"], 55, "SEDANG", "SPOOFING"),
        _uji("8 malware dibuka -> skor tidak minus", soal_fatigue, ["aman"] * 8, 0, "TINGGI", "FATIGUE"),
    ]
    print("\n== Batas kategori ==")
    for s, harapan in [(100, "RENDAH"), (81, "RENDAH"), (80, "SEDANG"), (51, "SEDANG"), (50, "TINGGI"), (0, "TINGGI")]:
        ok = kategori_risiko(s) == harapan
        hasil_uji.append(ok)
        print(f"[{'LULUS' if ok else 'GAGAL'}] skor {s:>3} -> {kategori_risiko(s)}")

    print(f"\n{sum(hasil_uji)}/{len(hasil_uji)} uji lulus")