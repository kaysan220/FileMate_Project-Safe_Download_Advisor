# Algoritma penilaian
# Kaysan Nawfal


SKOR_AWAL = 100
PENALTI_MALWARE = 15
PENALTI_SALAH_HAPUS = 5


def periksa_jawaban(soal, pilihan):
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
    skor = SKOR_AWAL
    for hasil in daftar_hasil:
        if hasil["status"] == "malware_dibuka":
            skor -= PENALTI_MALWARE
        elif hasil["status"] == "salah_hapus":
            skor -= PENALTI_SALAH_HAPUS
            
    return max(0, skor)

def kategori_risiko(skor):
    if skor > 80:
        return "RENDAH"
    elif skor > 50:
        return "SEDANG"
    else:
        return "TINGGI"
    
def cari_kelemahan(daftar_hasil):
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


if __name__ == "__main__":
    soal_contoh = [
        {"jenis": "SPOOFING", "nama_asli": "Undangan.pdf.exe", "bahaya": True},
        {"jenis": "HASH", "nama_asli": "Installer_Game.exe", "bahaya": True},
        {"jenis": "FATIGUE", "nama_asli": "Tiket_Wisata.pdf", "bahaya": False},
    ]
    pilihan_contoh = ["aman", "bahaya", "bahaya"]

    daftar_hasil = []
    for soal, pilihan in zip(soal_contoh, pilihan_contoh):
        daftar_hasil.append(periksa_jawaban(soal, pilihan))

    for h in daftar_hasil:
        print(h)
    skor = hitung_skor(daftar_hasil)
    print("Skor     :", skor)
    print("Kategori :", kategori_risiko(skor))
    print("Kelemahan:", cari_kelemahan(daftar_hasil))