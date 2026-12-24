SKOR_AWAL = 100
PENALTI_MALWARE = 15
PENALTI_SALAH_HAPUS = 5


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


def hitung_skor(daftar_hasil):
    """Hitung skor akhir, dengan batas minimum 0."""
    skor = SKOR_AWAL
    for hasil in daftar_hasil:
        if hasil["status"] == "malware_dibuka":
            skor -= PENALTI_MALWARE
        elif hasil["status"] == "salah_hapus":
            skor -= PENALTI_SALAH_HAPUS
    return max(0, skor)


def kategori_risiko(skor):
    """Mengubah skor menjadi kategori risiko."""
    if skor > 80:
        return "RENDAH"
    elif skor > 50:
        return "SEDANG"
    else:
        return "TINGGI"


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
        _uji("Contoh campuran (seri -> yang pertama)", soal_contoh, ["aman", "bahaya", "bahaya"], 80, "SEDANG", "SPOOFING"),
        _uji("Semua salah", soal_contoh, ["aman", "aman", "bahaya"], 65, "SEDANG", "SPOOFING"),
        _uji("8 malware dibuka -> skor tidak minus", soal_fatigue, ["aman"] * 8, 0, "TINGGI", "FATIGUE"),
    ]
    print("\n== Batas kategori ==")
    for s, harapan in [(100, "RENDAH"), (81, "RENDAH"), (80, "SEDANG"), (51, "SEDANG"), (50, "TINGGI"), (0, "TINGGI")]:
        ok = kategori_risiko(s) == harapan
        hasil_uji.append(ok)
        print(f"[{'LULUS' if ok else 'GAGAL'}] skor {s:>3} -> {kategori_risiko(s)}")

    print(f"\n{sum(hasil_uji)}/{len(hasil_uji)} uji lulus")