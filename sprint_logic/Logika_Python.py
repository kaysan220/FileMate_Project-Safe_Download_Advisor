from ast import main
import random
import json
import os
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
    # Buat pseudonim dengan menambahkan angka acak
    bersih ="".join(ch for ch in nama if ch.isalnum()) or "peserta"
    if len (bersih) == 1:
        return f"{bersih.upper()}***"
    return f"{bersih[0].upper()}***{bersih[-1].lower()}"

def buat_kode_peserta() -> str:
    while True:
        kode = input("Masukkan kode peserta (misal: peserta-001) atau tekan enter untuk otomatis: ").strip().upper()
        if not kode :
            return f"P{random.randint(10, 99)}"
        if len(kode) >= 3 and kode[0] == "P" and kode[1:].isdigit():
            return kode
        print ("Kode peserta tidak valid. gunakan format 'P' diikuti angka atau tekan enter untuk otomatis. Silakan coba lagi.")

def minta_pilihan(soal: dict) -> str:
    #key dict nanti disesuaikan dengan rohit/kaysan
    nomor = soal.get("id?", "?")
    teks = soal.get("situasi") or soal.get("pertanyaan") or ""
    pilihan = soal.get("opsi",{"A": "buka file", "B": "Hapus file", "C": "Periksa File"})

    print(f"\n--- Skenario [{nomor}] ---")
    if teks:
        print(teks)
    for kunci, deskripsi in pilihan.items():
        print(f"{kunci}: {deskripsi}")

    valid_keys = {str(k).upper() for k in pilihan.keys()}
    while True:
        pilihan=input(f"Pilihan Anda ({'/'.join(sorted(valid_keys))}): ").strip().upper()
        if pilihan in valid_keys:
            return pilihan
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
    
def pilihan_menu() -> str:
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

def mulai_simulasi() -> None:
    path_skenario = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "skenario.json")
    daftar_soal = validasi_soal(baca_skenario(path_skenario))
    if not daftar_soal:
        print("skenario belum tersedia. silahkan hubungin admin")
        return

    nama = minta_nama()
    pseudonim = buat_pseudonim(nama)
    kode_peserta = buat_kode_peserta()

    print(f"\nHI, {pseudonim} {kode_peserta}, simulasi akan segera dimulai!")
    daftar_hasil = []

    for idx, soal in enumerate(daftar_soal, start=1):
        pilihan = minta_pilihan(soal)

        #nanti disini tambahkan pemeriksa jawaban (kaysan)
        #disini tambahkan feedback step (yazid)
        #tambahkan juga log hasil (yazid)

    #hubungkan juga hitung skor, kategori resiko dan kelemahan (kaysan)
    #tambahkan juga feedback akhir (yazid)
    #tambahkan juga catatan log hasil (yazid)


def main() -> None:
    try:
        while True:
            pilihan = pilihan_menu()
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