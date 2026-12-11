import random
import json
import os
import csv
from datetime import datetime

from algoritma import (
    periksa_jawaban,
    hitung_skor,
    kategori_risiko,
    cari_kelemahan,
    PENALTI_MALWARE,
    PENALTI_SALAH_HAPUS,
)  
# Bagian Kaysan
# Logika inti program backend 


# baca skenario
# minta jawaban
# hitung skor
# berikan feedback

# catat log
# hasil csv


#saran daftar fungsi def()

#Data skenario (rohit)
#baca skenario(nama_berkas) - fungsi membuka file json daftar soal
#validasi soal (daftar) - memastikan konsistensi format file, nama_asli, bahaya, alasan, saran

def baca_skenario(nama_berkas: str) -> list:
    """Membuka skenario.json (dict per kategori) dan mengubahnya menjadi list skenario."""
    try:
        with open(nama_berkas, "r", encoding="utf-8") as berkas:
            data = json.load(berkas)
    except (FileNotFoundError, PermissionError, OSError, json.JSONDecodeError) as error:
        print(f"Gagal membaca file skenario '{nama_berkas}': {error}")
        return []

    if not isinstance(data, dict):
        print("Format skenario.json harus berupa object/dictionary kategori (SPOOFING, HASH, FATIGUE).")
        return []

    daftar_skenario = []
    dummy_dir = os.path.join(os.path.dirname(os.path.abspath(nama_berkas)), "dummy_files")

    for kategori, items in data.items():
        if not isinstance(items, list):
            continue
        for sken in items:
            if isinstance(sken, dict):
                salinan = dict(sken)
                salinan.setdefault("kategori", kategori)
                salinan.setdefault("type", kategori)

                files_terolah = []
                for f_info in salinan.get("files", []):
                    if isinstance(f_info, dict):
                        f_copy = dict(f_info)
                        real_name = f_copy.get("realName", "")
                        if real_name:
                            f_copy.setdefault("dummyPath", os.path.join(dummy_dir, real_name))
                        files_terolah.append(f_copy)
                salinan["files"] = files_terolah
                daftar_skenario.append(salinan)

    return daftar_skenario

def validasi_soal(daftar: list) -> list:
    """Memvalidasi struktur skenario dan daftar files dari skenario.json."""
    if not isinstance(daftar, list) or not daftar:
        return []

    wajib_teks = ["id", "title", "story"]
    wajib_file = ["realName", "magicBytes", "payloadStatus"]
    soal_valid = []

    for idx, sken in enumerate(daftar, start=1):
        if not isinstance(sken, dict):
            print(f"Skenario ke-{idx} diabaikan: bukan dictionary.")
            continue

        if not all(isinstance(sken.get(k), str) and sken.get(k).strip() for k in wajib_teks):
            print(f"Skenario ke-{idx} diabaikan: field id/title/story tidak lengkap.")
            continue

        tipe_valid = {"SPOOFING", "HASH", "FATIGUE"}
        tipe_sken = str(sken.get("type") or "").strip().upper()
        if tipe_sken not in tipe_valid:
            print(f"Skenario [{sken['id']}] diabaikan: type '{sken.get('type')}' tidak valid.")
            continue
        
        files = sken.get("files")
        if not isinstance(files, list) or not files:
            print(f"Skenario [{sken['id']}] diabaikan: 'files' kosong atau bukan list.")
            continue

        files_valid = []
        file_lengkap = True
        for f_idx, f_info in enumerate(files, start=1):
            if not isinstance(f_info, dict):
                print(f"Skenario [{sken['id']}] file ke-{f_idx} bukan dictionary.")
                file_lengkap = False
                break

            if not all(isinstance(f_info.get(k), str) and f_info.get(k).strip() for k in wajib_file):
                print(f"Skenario [{sken['id']}] file ke-{f_idx} kurang field realName/magicBytes/payloadStatus.")
                file_lengkap = False
                break

            if not isinstance(f_info.get("isMalware"), bool):
                print(f"Skenario [{sken['id']}] file '{f_info['realName']}' harus memiliki boolean 'isMalware'.")
                file_lengkap = False
                break

            files_valid.append(f_info)

        if not file_lengkap:
            continue

        tersusun = dict(sken)
        tersusun["files"] = files_valid
        soal_valid.append(tersusun)

    return soal_valid

#Menu
def minta_nama() -> str:
    while True:
        nama = input("Masukkan nama Anda: ").strip()
        if nama :
            return nama
        print("Nama tidak boleh kosong. Silakan coba lagi.")

def buat_pseudonim(nama: str) -> str:
    # menyamarkan nama asli menjadi pseudonim anonim (misal: A***e, atau P***a)
    bersih ="".join(ch for ch in nama if ch.isalnum()) or "peserta"
    if len (bersih) == 1:
        return f"{bersih.upper()}***"
    return f"{bersih[0].upper()}***{bersih[-1].lower()}"

def buat_kode_peserta() -> str:
    while True:
        kode = input("Masukkan kode peserta (misal: P001) atau tekan enter untuk otomatis: ").strip().upper()
        if not kode :
            return f"P{random.randint(10, 99)}"
        if len(kode) >= 3 and kode[0] == "P" and kode[1:].isdigit():
            return kode
        print ("Kode peserta tidak valid. gunakan format 'P' diikuti angka atau tekan enter untuk otomatis. Silakan coba lagi.")

def minta_pilihan(soal: dict) -> str:
    #key dict nanti disesuaikan dengan rohit/kaysan
    nomor = soal.get("id", "?")
    teks = soal.get("situasi") or soal.get("pertanyaan") or ""
    pilihan = soal.get("opsi",{"A": "buka file", "B": "Hapus file", "C": "Periksa File"})

    print(f"\n--- Skenario [{nomor}] ---")
    if teks:
        print(teks)
    for kunci, deskripsi in pilihan.items():
        print(f"{kunci}: {deskripsi}")

    valid_keys = {str(k).upper() for k in pilihan.keys()}
    while True:
        pilih=input(f"Pilihan Anda ({'/'.join(sorted(valid_keys))}): ").strip().upper()
        if pilih in valid_keys:
            return pilih
        print (f"input tidak valid. Silakan pilih dari {', '.join(sorted(valid_keys))}.")

def tampilkan_header() -> None:
    banner = [
        "=======================================================",
        "  _____ ___ _     _____ __  __    _  _____ _____       ",
        " |  ___|_ _| |   | ____|  \\/  |  / \\|_   _| ____|      ",
        " | |_   | || |   |  _| | |\\/| | / _ \\ | | |  _|        ",
        " |  _|  | || |___| |___| |  | |/ ___ \\| | | |___       ",
        " |_|   |___|_____|_____|_|  |_/_/   \\_\\_| |_____|      ",
        "                                                       ",
        "             SAFE DOWNLOAD ADVISOR (CLI)               ",
        "=======================================================",
    ]
    print("\n" + "\n".join(banner))
    
def pilih_menu() -> str:
    tampilkan_header()
    print("\n--- FILEMATE CLI ---")
    print("1: Cek File")
    print("2: Mulai Simulasi")
    print("3: Tampilkan Panduan")
    print("0: Keluar")
    while True:
        pilih = input("pilih menu (0-3): ").strip()
        if pilih in {"0", "1", "2", "3"}:
            return pilih
        print("Pilihan tidak valid. masukkan angka 0-3.")

# ========================
# BAGIAN KAYSAN - Integrasi

KATEGORI = ("SPOOFING", "HASH", "FATIGUE")
TERJEMAH_PILIHAN = {"A": "aman", "B": "bahaya"}   # A = buka file, B = hapus file, C = periksa
ROOT_PROYEK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # naik 1 folder dari sprint_logic/


def pilih_3_skenario(daftar):
    """Ambil 1 skenario acak dari tiap kategori -> 3 step."""
    terpilih = []
    for kategori in KATEGORI:
        kandidat = [sken for sken in daftar if sken.get("type") == kategori]
        if kandidat:
            terpilih.append(random.choice(kandidat))
    return terpilih


def jadikan_soal(sken, file_info, nomor):
    """Ubah 1 file dari skenario.json (format web) ke bentuk soal yang dipakai
    minta_pilihan() milik Fardan dan periksa_jawaban() milik Kaysan."""
    nama_tampil = file_info.get("shownName", file_info["realName"]).strip()
    return {
        "id": nomor,
        "situasi": f"File: {nama_tampil} ({file_info.get('size', '-')})",
        "jenis": sken["type"],
        "nama_asli": file_info["realName"],
        "bahaya": file_info["isMalware"],
    }

def tampilkan_bukti(file_info):
    """Pilihan C (Periksa File): tampilkan metadata & hash file."""
    print(f"  Nama asli   : {file_info.get('realName', '-')}")
    print(f"  Magic bytes : {file_info.get('magicBytes', '-')}")
    print(f"  Tipe (MIME) : {file_info.get('mime', '-')}")
    print(f"  Permission  : {file_info.get('perm', '-')}")
    hash_file, hash_resmi = file_info.get("hash"), file_info.get("expectedHash")
    if not hash_file:
        print("  SHA-256     : belum dihitung (jalankan data/buat_dummy.py)")
    elif not hash_resmi:
        print("  SHA-256     : tidak ada hash resmi untuk dibandingkan")
    else:
        print("  SHA-256     :", "COCOK dengan hash resmi" if hash_file == hash_resmi else "TIDAK COCOK, file sudah diubah!")





# =======================
# BAGIAN YAZID — Feedback & log

PENJELASAN_JENIS = {
    "SPOOFING": "File memakai teknik penyamaran nama atau ekstensi ganda untuk mengelabui pengguna.",
    "HASH": "Integritas file diragukan karena tidak cocok dengan hash resmi dari sumber terpercaya.",
    "FATIGUE": "Skenario memanfaatkan rasa terburu-buru atau kelelahan agar pengguna langsung membuka file.",
}

SARAN_KELEMAHAN = {
    "SPOOFING": "Aktifkan tampilan ekstensi file penuh dan selalu cek nama asli file sebelum membuka.",
    "HASH": "Biasakan memeriksa nilai SHA-256 file unduhan terhadap hash resmi sebelum dijalankan.",
    "FATIGUE": "Jangan terburu-buru membuka file mendesak; verifikasi pengirim dan periksa metadata file dulu.",
    "-": "Pertahankan ketelitianmu dan selalu periksa detail file sebelum mengambil keputusan.",
}


def feedback_step(soal: dict, hasil: dict) -> None:
    """Menampilkan feedback edukatif langsung setelah 1 file diputuskan."""
    status = hasil["status"]
    jenis = hasil["jenis"]
    nama_file = hasil["file"]

    print("\n--- Feedback Langkah ---")
    if status == "tepat":
        if soal["bahaya"]:
            print(f"Tepat! Kamu berhasil menghindari file berbahaya '{nama_file}' ({jenis}).")
        else:
            print(f"Tepat! File '{nama_file}' memang aman untuk dibuka.")
    elif status == "malware_dibuka":
        print(f"Berisiko! Kamu membuka file berbahaya '{nama_file}' (penalti -{PENALTI_MALWARE} poin).")
        print(f"Alasan : {PENJELASAN_JENIS.get(jenis, 'File ini terindikasi berbahaya.')}")
    elif status == "salah_hapus":
        print(f"Kurang tepat. File '{nama_file}' sebenarnya aman, namun terhapus (penalti -{PENALTI_SALAH_HAPUS} poin).")
        print("Alasan : Gunakan opsi 'C: Periksa File' terlebih dahulu sebelum memutuskan menghapus.")



def feedback_akhir(
    pseudonim: str,
    skor: int,
    kategori: str,
    kelemahan: str,
    daftar_hasil: list,
) -> None:
    """Menampilkan ringkasan akhir berisi Hasil, Alasan, dan Saran."""
    print("\n=======================================")
    print(f"RINGKASAN SIMULASI — {pseudonim}")
    print("=======================================")
    print(f"Hasil     : Skor {skor}/100 | Risiko {kategori}")
    print(f"Kelemahan : {kelemahan}")

    if kelemahan == "-":
        print("Alasan    : Semua file berhasil diidentifikasi dengan tepat tanpa kesalahan.")
    else:
        print(f"Alasan    : Kesalahan terbanyak terjadi pada kategori {kelemahan}:")
        for item in daftar_hasil:
            if item["jenis"] == kelemahan and item["status"] != "tepat":
                print(f"            - {item['file']} ({item['status']})")

    print(f"Saran     : {SARAN_KELEMAHAN.get(kelemahan, SARAN_KELEMAHAN['-'])}")
    print("=======================================\n")


def catat_log_pilihan(
    kode: str,
    pseudonim: str,
    nomor_step: int,
    soal: dict,
    pilihan: str,
    hasil: dict,
    nama_file: str = os.path.join(ROOT_PROYEK, "data", "log_pilihan.csv"),
) -> None:
    os.makedirs(os.path.dirname(nama_file), exist_ok=True)
    """Mencatat log detail setiap keputusan pengguna ke file CSV secara anonim."""
    file_baru = not os.path.exists(nama_file)
    waktu = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    baris = [
        waktu,
        kode,
        pseudonim,
        nomor_step,
        soal.get("id", "-"),
        hasil["jenis"],
        hasil["file"],
        pilihan,
        hasil["status"],
    ]

    with open(nama_file, mode="a", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        if file_baru:
            writer.writerow([
                "waktu", "kode", "pseudonim", "step",
                "id_soal", "jenis", "nama_file", "pilihan", "status",
            ])
        writer.writerow(baris)


def catat_log_hasil(
    kode: str,
    pseudonim: str,
    skor: int,
    kategori: str,
    kelemahan: str,
    nama_file: str = os.path.join(ROOT_PROYEK, "data", "hasil.csv"),
) -> None:
    os.makedirs(os.path.dirname(nama_file), exist_ok=True)
    """Mencatat rekap hasil akhir (1 baris per peserta) ke hasil.csv secara anonim."""
    file_baru = not os.path.exists(nama_file)
    waktu = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    baris = [waktu, kode, pseudonim, skor, kategori, kelemahan]

    with open(nama_file, mode="a", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        if file_baru:
            writer.writerow(["waktu", "kode", "pseudonim", "skor", "kategori", "kelemahan"])
        writer.writerow(baris)

def mulai_simulasi() -> None:
    path_skenario = os.path.join(ROOT_PROYEK, "data", "skenario.json")
    daftar_soal = validasi_soal(baca_skenario(path_skenario))
    if not daftar_soal:
        print("skenario belum tersedia. silahkan hubungi admin")
        return

    nama = minta_nama()
    pseudonim = buat_pseudonim(nama)
    kode_peserta = buat_kode_peserta()

    print(f"\nHI, {pseudonim} {kode_peserta}, simulasi akan segera dimulai!")
    daftar_hasil = []

    # Tambahan dari Kaysan: 1 skenario acak per kategori
    skenario_terpilih = pilih_3_skenario(daftar_soal)

    for idx, sken in enumerate(skenario_terpilih, start=1):
        print(f"\n========== STEP {idx}/{len(skenario_terpilih)} · {sken['type']} ==========")
        print(sken["title"])
        print(f"Lokasi: {sken.get('path', '-')}")
        print(sken["story"])

        for n, file_info in enumerate(sken["files"], start=1):
            soal = jadikan_soal(sken, file_info, f"{idx}.{n}")
            while True:
                huruf = minta_pilihan(soal)
                if huruf == "C":
                    tampilkan_bukti(file_info)
                    continue
                break

            hasil = periksa_jawaban(soal, TERJEMAH_PILIHAN[huruf])
            daftar_hasil.append(hasil)
            feedback_step(soal, hasil)
            catat_log_pilihan(kode_peserta, pseudonim, idx, soal, hasil["pilihan"], hasil)

    skor = hitung_skor(daftar_hasil)
    kategori = kategori_risiko(skor)
    kelemahan = cari_kelemahan(daftar_hasil)

    feedback_akhir(pseudonim, skor, kategori, kelemahan, daftar_hasil)
    catat_log_hasil(kode_peserta, pseudonim, skor, kategori, kelemahan)




def main() -> None:
    try:
        while True:
            pilihan = pilih_menu()
            if pilihan == "0":
                print("Terima kasih telah menggunakan FILEMATE CLI. Sampai jumpa!")
                break
            elif pilihan == "1":
                print("Fitur Cek File belum tersedia.")
            elif pilihan == "2":
                mulai_simulasi()
            elif pilihan == "3":
                print("Panduan penggunaan akan segera tersedia.")
    except KeyboardInterrupt:
        print("\nProgram dihentikan. user menekan Ctrl+C. Terima kasih telah menggunakan FILEMATE CLI.")

if __name__ == "__main__":
    main()
    
    
