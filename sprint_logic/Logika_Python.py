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

