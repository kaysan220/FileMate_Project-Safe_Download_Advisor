import random
import json
import os
import csv
import hashlib
from datetime import datetime
import re
import stat
import subprocess
import sys

from algoritma import (
    periksa_jawaban,
    hitung_skor,
    kategori_risiko,
    cari_kelemahan,
    aturan_terlewat,
    aturan_terlemah,
    PENALTI_MALWARE,
    PENALTI_SALAH_HAPUS,
    PENALTI_PETUNJUK,
    SKOR_AWAL,
    BOBOT_ATURAN,
    COCOK,
    TIDAK_COCOK,
    BELUM_TERBUKTI,
    nilai_risiko_file,
    rapikan_link,
    nilai_risiko_link,
)

KATEGORI = ("FATIGUE", "SPOOFING", "HASH")
OPSI_PILIHAN = {"A": "Buka file", "B": "Hapus file", "C": "Periksa file"}
TERJEMAH_PILIHAN = {"A": "aman", "B": "bahaya"}
FOLDER_SPRINT = os.path.dirname(os.path.abspath(__file__))
ROOT_PROYEK = os.path.dirname(FOLDER_SPRINT)
FOLDER_LOG = os.path.join(FOLDER_SPRINT, "log")
LOG_PILIHAN = os.path.join(FOLDER_LOG, "log_pilihan.csv")
LOG_HASIL = os.path.join(FOLDER_LOG, "hasil.csv")
HEADER_PILIHAN = ["waktu", "kode", "step", "id_soal", "jenis", "nama_file", "pilihan", "status"]
HEADER_HASIL = ["waktu", "kode", "skor", "kategori", "kelemahan"]
EKSTENSI_DOKUMEN_MEDIA = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".txt", ".csv", ".jpg", ".jpeg", ".png", ".gif", ".mp3", ".mp4", ".zip",
}


def baca_skenario(nama_berkas: str) -> list:
    """Membuka skenario.json (dict per kategori) dan mengubahnya menjadi list skenario."""
    try:
        with open(nama_berkas, "r", encoding="utf-8") as berkas:
            data = json.load(berkas)
    except (FileNotFoundError, PermissionError, OSError, json.JSONDecodeError, UnicodeDecodeError, RecursionError) as error:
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
                salinan["type"] = str(salinan.get("type") or "").strip().upper()

                raw_files = salinan.get("files")
                if raw_files is None:
                    raw_files = []
                elif not isinstance(raw_files, list):
                    raw_files = []

                files_terolah = []
                for f_info in raw_files:
                    if isinstance(f_info, dict):
                        f_copy = dict(f_info)
                        real_name = f_copy.get("realName", "")
                        if isinstance(real_name, str) and real_name:
                            f_copy.setdefault("dummyPath", os.path.join(dummy_dir, real_name))
                        files_terolah.append(f_copy)
                salinan["files"] = files_terolah
                daftar_skenario.append(salinan)

    return daftar_skenario


def validasi_soal(daftar: list) -> list:
    """Memvalidasi struktur skenario dan daftar files dari skenario.json."""
    if not isinstance(daftar, list) or not daftar:
        return []

    wajib_teks = ["id", "title", "story", "hintText", "goodEnding", "badEnding"]
    wajib_file = ["id", "realName", "realExt", "hash", "magicBytes", "payloadStatus"]
    soal_valid = []

    for idx, sken in enumerate(daftar, start=1):
        if not isinstance(sken, dict):
            print(f"Skenario ke-{idx} diabaikan: bukan dictionary.")
            continue

        sken_id = sken.get("id")
        label_id = sken_id.strip() if isinstance(sken_id, str) and sken_id.strip() else f"index-{idx}"

        if not all(isinstance(sken.get(k), str) and sken.get(k).strip() for k in wajib_teks):
            print(f"Skenario [{label_id}] diabaikan: field teks wajib tidak lengkap.")
            continue

        tipe_sken = str(sken.get("type") or "").strip().upper()
        if tipe_sken not in KATEGORI:
            print(f"Skenario [{label_id}] diabaikan: type '{sken.get('type')}' tidak valid.")
            continue

        files = sken.get("files")
        if not isinstance(files, list) or not files:
            print(f"Skenario [{label_id}] diabaikan: 'files' kosong, null, atau bukan list.")
            continue

        files_valid = []
        seen_file_ids = set()
        file_lengkap = True

        for f_idx, f_info in enumerate(files, start=1):
            if not isinstance(f_info, dict):
                print(f"Skenario [{label_id}] diabaikan: file ke-{f_idx} bukan dictionary.")
                file_lengkap = False
                break

            if not all(isinstance(f_info.get(k), str) and f_info.get(k).strip() for k in wajib_file):
                print(f"Skenario [{label_id}] diabaikan: file ke-{f_idx} kurang field teks wajib.")
                file_lengkap = False
                break

            file_id = f_info["id"].strip()
            if file_id in seen_file_ids:
                print(f"Skenario [{label_id}] diabaikan: id file kembar '{file_id}'.")
                file_lengkap = False
                break
            seen_file_ids.add(file_id)

            if not isinstance(f_info.get("isMalware"), bool):
                print(f"Skenario [{label_id}] diabaikan: file '{file_id}' harus memiliki boolean 'isMalware'.")
                file_lengkap = False
                break

            if "expectedHash" in f_info and f_info.get("expectedHash") is not None:
                if not isinstance(f_info.get("expectedHash"), str):
                    print(f"Skenario [{label_id}] diabaikan: 'expectedHash' pada file '{file_id}' harus string atau null.")
                    file_lengkap = False
                    break

            fakta = f_info.get("fakta")
            if not isinstance(fakta, dict):
                print(f"Skenario [{label_id}] diabaikan: 'fakta' pada file '{file_id}' harus dictionary.")
                file_lengkap = False
                break

            wajib_fakta_teks = ["sumber", "sumberResmi", "jenisDiaku"]
            if not all(isinstance(fakta.get(k), str) and fakta.get(k).strip() for k in wajib_fakta_teks):
                print(f"Skenario [{label_id}] diabaikan: 'fakta' pada file '{file_id}' kurang field teks wajib.")
                file_lengkap = False
                break

            if not isinstance(fakta.get("konteks"), list):
                print(f"Skenario [{label_id}] diabaikan: 'fakta.konteks' pada file '{file_id}' harus list.")
                file_lengkap = False
                break

            files_valid.append(f_info)

        if not file_lengkap:
            continue

        tersusun = dict(sken)
        tersusun["type"] = tipe_sken
        tersusun["files"] = files_valid
        soal_valid.append(tersusun)

    return soal_valid


def kode_terpakai(nama_file: str = LOG_HASIL) -> set:
    """Mengambil semua kode peserta yang sudah tercatat di hasil.csv."""
    try:
        with open(nama_file, encoding="utf-8-sig", errors="replace", newline="") as f:
            return {(baris.get("kode") or "").strip().upper() for baris in csv.DictReader(f)}
    except (OSError, csv.Error):
        return set()


def buat_kode_peserta(nama_file: str = LOG_HASIL) -> str:
    """Meminta kode P01-P99. Kalau kosong, memakai nomor terkecil yang belum tercatat."""
    while True:
        kode = input("Masukkan kode peserta (P01-P99) atau tekan Enter untuk otomatis: ").strip().upper()
        if re.fullmatch(r"P(0[1-9]|[1-9][0-9])", kode):
            return kode
        if kode:
            print("Kode peserta tidak valid. Gunakan P01 sampai P99, atau tekan Enter untuk otomatis.")
            continue

        terpakai = kode_terpakai(nama_file)
        for nomor in range(1, 100):
            if f"P{nomor:02d}" not in terpakai:
                return f"P{nomor:02d}"
        print("Kode P01-P99 sudah terpakai semua. Pindahkan hasil.csv dari folder sprint_logic/log/")
        print("untuk mulai dari P01 lagi, atau ketik sendiri kode yang mau dipakai ulang.")


def minta_pilihan(soal: dict) -> str:
    """Menampilkan 1 soal beserta opsinya, lalu mengembalikan huruf pilihan yang valid."""
    nomor = soal.get("id", "?")
    teks = soal.get("situasi", "")
    pilihan = soal.get("opsi", OPSI_PILIHAN)

    print(f"\n--- Langkah {nomor} ---")
    if teks:
        print(teks)
    print("Mau diapakan?")
    for kunci, deskripsi in pilihan.items():
        print(f"  {str(kunci).upper()}  {deskripsi}")

    valid_keys = [str(k).upper() for k in pilihan]
    while True:
        pilih = input(f"Ketik pilihanmu ({'/'.join(valid_keys)}): ").strip().upper()
        if pilih in valid_keys:
            return pilih
        if not pilih:
            print("Belum ada yang diketik. Ketik salah satu huruf di atas, lalu tekan Enter.")
        else:
            print(f"Pilihan itu tidak ada. Ketik salah satu huruf ini: {', '.join(valid_keys)}.")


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


def tampilkan_panduan() -> None:
    print("\n--- PANDUAN FILEMATE CLI ---")
    print("Menu 1: Cek File")
    print("  Tempel lokasi file di komputermu (boleh pakai tanda petik). FileMate menunjukkan")
    print("  kode file (SHA-256), jenis aslinya, dan tanda kalau namanya menyamar.")
    print("")
    print("Menu 2: Mulai Simulasi")
    print("  1. Isi kode peserta P01-P99, atau tekan Enter untuk kode otomatis. Nama tidak ditanyakan.")
    print("  2. Ada 3 kasus, selalu dengan urutan ini:")
    print("       FATIGUE  : email kantor yang mendesak")
    print("       SPOOFING : undangan lewat chat")
    print("       HASH     : tutorial aplikasi gratis")
    print("  3. Untuk tiap file, pilih salah satu:")
    print(f"       A  Buka file     Kalau ternyata jebakan, skor -{PENALTI_MALWARE} dan kasus langsung berakhir.")
    print("                        File yang belum kamu putuskan di kasus itu dilewati.")
    print(f"       B  Hapus file    Kalau ternyata file aman, skor -{PENALTI_SALAH_HAPUS}.")
    print("       C  Periksa file  Tidak mengurangi skor. Pilih yang mau dicek:")
    print("                        1 pengirim, 2 jenis file, 3 kode file (SHA-256), 0 kembali.")
    print(f"       P  Petunjuk      Skor -{PENALTI_PETUNJUK}, dihitung sekali per kasus walau dibuka berkali-kali.")
    print("       L  Berlangganan  Hanya ada di kasus HASH. Tidak mengurangi skor, dan kasus langsung selesai")
    print("                        tanpa perlu memasang file.")
    print("  4. Di kasus HASH cukup satu aplikasi. Begitu satu pemasang dibuka, kasus selesai.")
    print(f"  5. Skor awal {SKOR_AWAL}. Kategori risiko kebiasaanmu: di atas 80 RENDAH, 51-80 SEDANG,")
    print("     50 ke bawah TINGGI. Makin rendah makin baik.")
    print("  6. Pilihanmu dicatat dengan kode peserta di folder sprint_logic/log/")
    print("     (log_pilihan.csv dan hasil.csv).")
    print("")
    print("Menu 4: Cek Link")
    print("  Tempel link, lalu jawab apakah pengirimnya mendesak. FileMate menilai alamatnya saja:")
    print("  kemiripan dengan merek, ciri teknis, dan desakan. Link tidak dibuka dan tidak dicatat.")
    print("  Laporan phishing dan umur domain hanya dicek di versi web.")


def pilih_menu() -> str:
    tampilkan_header()
    print("\n--- FILEMATE CLI ---")
    print("1: Cek File")
    print("2: Mulai Simulasi")
    print("3: Tampilkan Panduan")
    print("4: Cek Link")
    print("0: Keluar")
    while True:
        pilih = input("Pilih menu (0-4): ").strip()
        if pilih in {"0", "1", "2", "3", "4"}:
            return pilih
        print("Pilihan tidak valid. Masukkan angka 0-4.")


def pilih_3_skenario(daftar: list) -> list:
    """Ambil 1 skenario acak dari tiap kategori -> 3 step."""
    terpilih = []
    for kategori in KATEGORI:
        kandidat = [sken for sken in daftar if sken.get("type") == kategori]
        if kandidat:
            sken_dipilih = dict(random.choice(kandidat))
            files_asli = sken_dipilih.get("files")
            if isinstance(files_asli, list):
                sken_dipilih["files"] = random.sample(files_asli, k=len(files_asli))
            terpilih.append(sken_dipilih)
    return terpilih


def jadikan_soal(sken: dict, file_info: dict, nomor: str) -> dict:
    """Ubah 1 file dari skenario.json (format web) ke bentuk soal yang dipakai
    minta_pilihan() milik Fardan dan periksa_jawaban() milik Kaysan."""
    nama_tampil = str(file_info.get("shownName") or file_info["realName"]).strip()
    return {
        "id": nomor,
        "file_id": file_info["id"],
        "file": file_info,
        "situasi": f"File: {nama_tampil} ({file_info.get('size', '-')})",
        "opsi": OPSI_PILIHAN,
        "jenis": sken["type"],
        "nama_asli": file_info["realName"],
        "bahaya": file_info["isMalware"],
    }


def tampilkan_bukti(file_info: dict) -> set:
    """Pilihan C (Periksa file): submenu bukti pengirim, jenis, dan kode SHA-256."""
    dicek = set()
    fakta = file_info.get("fakta") if isinstance(file_info.get("fakta"), dict) else {}
    dummy_path = file_info.get("dummyPath")
    bukti_sistem_dimuat = False
    bukti_sistem = None

    while True:
        print("\n--- PILIH BUKTI YANG MAU DICEK ---")
        print("1: Cek pengirim")
        print("2: Cek jenis file")
        print("3: Cek kode file (SHA-256)")
        print("0: Kembali")

        pilih = input("Pilih pemeriksaan (0-3): ").strip()
        if pilih == "0":
            return dicek

        if pilih == "1":
            sumber = fakta.get("sumber", "-")
            sumber_resmi = fakta.get("sumberResmi", "-")
            print(f"  Pengirim              : {sumber}")
            print(f"  Alamat/kontak dikenal : {sumber_resmi}")
            dicek.add("sumber")
        elif pilih == "2":
            print(f"  Nama asli             : {file_info.get('realName', '-')}")
            print(f"  Jenis file            : {file_info.get('jenis', '-')}")
            print(f"  Magic bytes           : {file_info.get('magicBytes', '-')}")
            print(f"  Tipe (MIME)           : {file_info.get('mime', '-')}")
            dicek.add("jenis")
        elif pilih == "3":
            if not bukti_sistem_dimuat:
                bukti_sistem = baca_bukti_sistem(dummy_path) if dummy_path else None
                bukti_sistem_dimuat = True

            if bukti_sistem and bukti_sistem.get("sha256"):
                kode_file = bukti_sistem["sha256"]
                asal_hitung = f"isi file ({bukti_sistem['mesin']})"
            else:
                kode_file = file_info.get("hash") or ""
                asal_hitung = "catatan FileMate (isi file tidak terbaca)"

            kode_resmi = file_info.get("expectedHash")
            print(f"  Kode file (SHA-256)   : {kode_file or '-'}")
            print(f"  Sumber perhitungan    : {asal_hitung}")
            if not kode_resmi:
                print("  Kode resmi            : Tidak ada kode resmi untuk dibandingkan")
            else:
                status_kode = "SAMA" if kode_file == kode_resmi else "BEDA"
                print(f"  Kode resmi            : {kode_resmi}")
                print(f"  Hasil perbandingan    : {status_kode}")
            dicek.add("checksum")
        else:
            print("Pilihan tidak valid. Masukkan angka 0-3.")



TANDA_TANGAN_FILE = [
    (b"MZ", 0, "Program Windows (PE executable)", {".exe", ".dll", ".scr", ".com", ".sys", ".msi"}),
    (b"\x7fELF", 0, "Program Linux (ELF executable)", {".elf", ".bin", ".so", ""}),
    (b"%PDF", 0, "Dokumen PDF", {".pdf"}),
    (b"\xff\xd8\xff", 0, "Gambar JPEG", {".jpg", ".jpeg"}),
    (b"\x89PNG\r\n\x1a\n", 0, "Gambar PNG", {".png"}),
    (b"GIF8", 0, "Gambar GIF", {".gif"}),
    (b"PK\x03\x04", 0, "Arsip ZIP (termasuk .docx/.xlsx/.pptx/.apk/.jar)",
     {".zip", ".docx", ".xlsx", ".pptx", ".apk", ".jar", ".odt", ".ods"}),
    (b"Rar!", 0, "Arsip RAR", {".rar"}),
    (b"7z\xbc\xaf\x27\x1c", 0, "Arsip 7-Zip", {".7z"}),
    (b"\x1f\x8b", 0, "Arsip GZIP", {".gz", ".tgz"}),
    (b"\xd0\xcf\x11\xe0", 0, "Dokumen Office lama (.doc/.xls/.ppt)", {".doc", ".xls", ".ppt", ".msi"}),
    (b"ID3", 0, "Audio MP3", {".mp3"}),
    (b"ftyp", 4, "Video/Audio MP4", {".mp4", ".m4a", ".mov"}),
    (b"#!", 0, "Script (shebang, mis. shell/python)", {".sh", ".py", ".pl", ""}),
]

EKSTENSI_BERBAHAYA = {".exe", ".scr", ".bat", ".cmd", ".com", ".vbs", ".js", ".ps1", ".sh", ".msi", ".jar", ".apk"}


def bersihkan_path(teks: str) -> str:
    """Membersihkan input path agar terbaca sebagai path asli.

    Menangani: spasi di awal/akhir, tanda petik ("..." atau '...') dari
    'Copy as path' Windows, awalan '& ' dari drag-drop ke PowerShell,
    serta '~' dan variabel lingkungan seperti %USERPROFILE% / $HOME.
    """
    path = teks.strip()
    if path.startswith("& "):
        path = path[2:].strip()
    while len(path) >= 1 and path[0] in "\"'":
        path = path[1:]
    while len(path) >= 1 and path[-1] in "\"'":
        path = path[:-1]
    path = os.path.expandvars(os.path.expanduser(path.strip()))
    return os.path.normpath(path) if path else ""


def hitung_sha256(path: str) -> str:
    """Menghitung SHA-256 file sedikit demi sedikit (aman untuk file besar)."""
    sha = hashlib.sha256()
    with open(path, "rb") as f:
        for potongan in iter(lambda: f.read(65536), b""):
            sha.update(potongan)
    return sha.hexdigest()

def baca_bukti_sistem(path: str):
    """Membaca hash, MIME, izin, dan ukuran file lewat perintah Linux atau Python."""
    if not isinstance(path, str) or not path or not os.path.isfile(path):
        return None

    if sys.platform.startswith("linux"):
        try:
            res_sha = subprocess.run(
                ["sha256sum", "--", path],
                capture_output=True,
                text=True,
                timeout=5,
                shell=False,
                check=False,
            )
            res_mime = subprocess.run(
                ["file", "-b", "--mime-type", "--", path],
                capture_output=True,
                text=True,
                timeout=5,
                shell=False,
                check=False,
            )
            res_stat = subprocess.run(
                ["stat", "-c", "%A %s", "--", path],
                capture_output=True,
                text=True,
                timeout=5,
                shell=False,
                check=False,
            )

            if (
                res_sha.returncode == 0
                and res_mime.returncode == 0
                and res_stat.returncode == 0
            ):
                sha256 = (res_sha.stdout or "").strip().split()[0]
                mime = (res_mime.stdout or "").strip()
                bagian_stat = (res_stat.stdout or "").strip().split()
                if (
                    re.fullmatch(r"[0-9a-fA-F]{64}", sha256)
                    and mime
                    and len(bagian_stat) == 2
                    and bagian_stat[1].isdigit()
                ):
                    return {
                        "sha256": sha256.lower(),
                        "mime": mime,
                        "izin": bagian_stat[0],
                        "ukuran": int(bagian_stat[1]),
                        "mesin": "Perintah Linux",
                    }
        except (OSError, subprocess.TimeoutExpired, IndexError, ValueError):
            pass

    # Fallback ke Python jika bukan Linux atau perintah Linux tidak ada/gagal
    try:
        sha256 = hitung_sha256(path)
        st = os.stat(path)
        return {
            "sha256": sha256,
            "mime": None,
            "izin": stat.filemode(st.st_mode),
            "ukuran": st.st_size,
            "mesin": "Python",
        }
    except (OSError, PermissionError):
        return None

def kenali_magic_bytes(kepala: bytes):
    """Mencocokkan byte awal file dengan TANDA_TANGAN_FILE.

    Mengembalikan (jenis_file, set_ekstensi_wajar). Bila tidak dikenali,
    dibedakan antara file teks biasa dan data biner tidak dikenal.
    """
    for tanda, offset, jenis, ekstensi in TANDA_TANGAN_FILE:
        if kepala[offset:offset + len(tanda)] == tanda:
            return jenis, ekstensi
    if not kepala:
        return "File kosong (0 byte)", set()
    try:
        kepala.decode("utf-8")
        ekstensi_teks = {".txt", ".csv", ".log", ".md", ".bat", ".cmd", ".vbs", ".js",
                         ".ps1", ".py", ".sh", ".html", ".json"}
        return "Teks biasa / script (tanpa signature khusus)", ekstensi_teks
    except UnicodeDecodeError:
        return "Data biner tidak dikenal", set()


def cek_file() -> None:
    """Menu 1: pengguna memasukkan path file, lalu ditampilkan SHA-256, magic bytes, dan ekstensi aslinya."""
    print("\n--- CEK FILE ---")
    print("Masukkan path file-nya: tentukan file-nya lalu salin path-nya")
    print("(Windows: klik kanan file > 'Copy as path', atau Shift + klik kanan > 'Copy as path').")
    print("Input dapat berupa path asli maupun path yang diapit tanda petik.")
    print("Tekan Enter tanpa isi untuk kembali ke menu.")

    while True:
        path = bersihkan_path(input("Path file: "))
        if not path:
            return
        if not os.path.exists(path):
            print(f"File tidak ditemukan: {path}")
            continue
        if not os.path.isfile(path):
            print(f"Path tersebut adalah folder, bukan file: {path}")
            continue
        break

    try:
        with open(path, "rb") as f:
            kepala = f.read(16)
    except (PermissionError, OSError) as error:
        print(f"File tidak dapat dibaca: {error}")
        return

    bukti = baca_bukti_sistem(path)
    if bukti is None:
        print("File tidak dapat dibaca saat menghitung hash dan info sistem.")
        return

    nama = os.path.basename(path)
    bagian = nama.lower().split(".")
    ekstensi_nama = f".{bagian[-1]}" if len(bagian) > 1 else ""
    ekstensi_sebelum = f".{bagian[-2]}" if len(bagian) >= 3 else ""
    jenis, ekstensi_wajar = kenali_magic_bytes(kepala)
    hex_awal = " ".join(f"{b:02X}" for b in kepala[:8]) or "-"

    print("\n--- HASIL CEK FILE ---")
    print(f"  Nama file           : {nama}")
    print(f"  Lokasi              : {path}")
    print(f"  Ukuran              : {bukti['ukuran']:,} byte".replace(",", "."))
    print(f"  SHA-256             : {bukti['sha256']}")
    print(f"  Mesin pembaca       : {bukti['mesin']}")
    print(f"  Magic bytes         : {hex_awal}")
    print(f"  Jenis asli          : {jenis}")
    if bukti["mime"]:
        print(f"  Tipe (MIME)         : {bukti['mime']}")
    print(f"  Izin file           : {bukti['izin']}")
    print(f"  Ekstensi asli       : {ekstensi_nama or '(tanpa ekstensi)'}")
    if ekstensi_wajar:
        print(f"  Ekstensi sesuai isi : {', '.join(sorted(e for e in ekstensi_wajar if e))}")

    peringatan = []
    if ekstensi_nama in EKSTENSI_BERBAHAYA and ekstensi_sebelum in EKSTENSI_DOKUMEN_MEDIA:
        peringatan.append(
            f"Ekstensi ganda: tampil seperti '{ekstensi_sebelum}', padahal ekstensi aslinya '{ekstensi_nama}'."
        )
    if ekstensi_wajar and ekstensi_nama not in ekstensi_wajar:
        peringatan.append(
            f"Isi file adalah '{jenis}', tidak sesuai dengan ekstensi '{ekstensi_nama or '(tanpa ekstensi)'}'."
        )
    if ekstensi_nama in EKSTENSI_BERBAHAYA or jenis.startswith("Program"):
        peringatan.append("File ini dapat menjalankan program/script. Jangan dibuka bila sumbernya tidak jelas.")

    if peringatan:
        print("  Kesimpulan          : MENCURIGAKAN")
        for p in peringatan:
            print(f"    - {p}")
    else:
        print("  Kesimpulan          : Tidak ditemukan tanda penyamaran.")
    print("  Tips                : Bandingkan SHA-256 di atas dengan hash resmi dari situs pembuat file.")


def baca_merek():
    """Membaca daftar domain resmi. Mengembalikan None kalau berkasnya tidak bisa dipakai."""
    path = os.path.join(ROOT_PROYEK, "data", "uji", "merek.json")
    try:
        with open(path, "r", encoding="utf-8") as berkas:
            merek = json.load(berkas)
        if not isinstance(merek, list) or not merek or not all(isinstance(m, str) and m for m in merek):
            raise ValueError("isinya harus daftar domain")
        return merek
    except (OSError, ValueError, RecursionError) as error:
        print(f"Peringatan: daftar merek tidak bisa dibaca ({error}). Kemiripan merek tidak dicek.")
        return None


def cek_link() -> None:
    """Menu 4: menilai alamat link tanpa membukanya dan tanpa mencatatnya ke log."""
    print("\n--- CEK LINK ---")
    print("Tempel link yang mau dicek. Link tidak dibuka, yang dinilai hanya alamatnya.")
    print("Tekan Enter tanpa isi untuk kembali ke menu.")

    while True:
        teks = input("Link: ").strip()
        if not teks:
            return
        link = rapikan_link(teks)
        if link:
            break
        print("Link tidak valid. Contoh yang benar: https://tokobuku.example/promo")

    while True:
        jawaban = input("Ada desakan? (y/t): ").strip().lower()
        if jawaban in {"y", "t"}:
            break
        print("Jawab dengan y atau t.")

    hasil = nilai_risiko_link(link, baca_merek(), jawaban == "y")
    alamat = "".join(kar if kar.isprintable() else "?" for kar in link["tampil"])
    teks_status = {COCOK: "ada tanda", TIDAK_COCOK: "tidak ada tanda", BELUM_TERBUKTI: "belum bisa dicek"}

    print("\n--- HASIL CEK LINK ---")
    print(f"  Alamat      : {alamat}")
    print(f"  Skor risiko : {hasil['skor']} dari {hasil['skor_maks']}")
    print(f"  Kategori    : {hasil['kategori']}")
    print("  Tanda yang dicek:")
    for aturan in hasil["aturan"]:
        nilai = f", +{aturan['bobot']}" if aturan["status"] == COCOK else ""
        print(f"    - {aturan['nama']} ({teks_status[aturan['status']]}{nilai})")
        print(f"      {aturan['alasan']}")
    print("  Langkah aman:")
    for langkah in LANGKAH_AMAN_LINK[hasil["kategori"]]:
        print(f"    - {langkah}")
    print("  Catatan:")
    print("    - Laporan phishing dan umur domain hanya dicek di versi web.")
    print("    - Risiko rendah bukan jaminan aman.")


LANGKAH_AMAN_LINK = {
    "RENDAH": (
        "Kalau ragu, buka situs resminya dengan mengetik alamatnya sendiri.",
        "Kalau link ini mengunduh file, cek file-nya lewat menu Cek File.",
    ),
    "SEDANG": (
        "Jangan isi login, OTP, atau data apa pun sebelum yakin.",
        "Buka situs resminya dengan mengetik alamatnya sendiri.",
        "Tanya pengirimnya lewat kontak yang kamu simpan.",
    ),
    "TINGGI": (
        "Jangan buka link ini, dan jangan isi login, OTP, atau data apa pun.",
        "Buka situs resminya dengan mengetik alamatnya sendiri.",
        "Tanya pengirimnya lewat kontak yang kamu simpan.",
    ),
}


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

    print("\n--- Hasil langkah ini ---")
    if status == "tepat":
        if soal["bahaya"]:
            print(f"Tepat. '{nama_file}' memang jebakan, dan kamu tidak membukanya.")
        else:
            print(f"Tepat. '{nama_file}' memang file aman.")
    elif status == "malware_dibuka":
        print(f"Waduh, '{nama_file}' ternyata jebakan. Skor -{PENALTI_MALWARE}.")
        tanda = [
            a["alasan"] for a in nilai_risiko_file(soal.get("file"))["aturan"] if a["status"] == COCOK
        ]
        if tanda:
            print("Tanda yang sebenarnya bisa kamu lihat:")
            for alasan in tanda:
                print(f"  - {alasan}")
        else:
            print(f"Kenapa: {PENJELASAN_JENIS.get(jenis, 'File ini ternyata berbahaya.')}")
        print("Kasus ini langsung berakhir.")
    elif status == "salah_hapus":
        print(f"Sayang, '{nama_file}' sebenarnya aman, jadi tidak perlu dihapus. Skor -{PENALTI_SALAH_HAPUS}.")
        print("Lain kali, pilih C (Periksa file) dulu sebelum menghapus.")


def tutup_kasus(sken: dict, status_kasus: str) -> None:
    """Tampilkan status dan penutup yang sesuai setelah satu kasus berakhir."""
    judul = {
        "selesai": "Kasus selesai",
        "jebakan_dibuka": "Kasus berakhir: jebakan sempat terbuka",
        "langganan": "Kasus selesai: kamu memilih berlangganan",
    }
    penutup = "badEnding" if status_kasus == "jebakan_dibuka" else "goodEnding"
    print(f"\n--- {judul.get(status_kasus, 'Kasus selesai')} ---")
    print(sken.get(penutup, ""))

    workspace = sken.get("workspace") if isinstance(sken.get("workspace"), dict) else {}
    if status_kasus == "langganan" and workspace.get("langganan"):
        print(workspace["langganan"])

    if sken.get("lessonTitle"):
        print(f"\nPelajaran: {sken['lessonTitle']}")
    if sken.get("lessonBody"):
        print(f"  {sken['lessonBody']}")
    if sken.get("realLifeTip"):
        print(f"Tips sehari-hari: {sken['realLifeTip']}")

    files = [f for f in sken.get("files") or [] if isinstance(f, dict)]
    if not files:
        return
    dinilai = [(nilai_risiko_file(f), f) for f in files]
    nilai, file_tertinggi = max(dinilai, key=lambda pasangan: pasangan[0]["skor"])
    nama = file_tertinggi.get("realName") or file_tertinggi.get("shownName") or file_tertinggi.get("id", "-")
    print("\nRisiko file paling tinggi di kasus ini (ini nilai file, bukan nilaimu):")
    print(f"  File        : {nama}")
    print(f"  Risiko file : {nilai['skor']} dari {sum(BOBOT_ATURAN.values())} ({nilai['kategori']})")
    tanda = [a["alasan"] for a in nilai["aturan"] if a["status"] == COCOK]
    if tanda:
        print("  Tandanya    :")
        for alasan in tanda:
            print(f"    - {alasan}")
    else:
        print("  Tandanya    : tidak ada tanda bahaya yang cocok.")


def feedback_akhir(
    kode: str,
    skor: int,
    kategori: str,
    kelemahan: str,
    daftar_hasil: list,
    ringkasan=None,
) -> None:
    """Menampilkan ringkasan akhir berisi Hasil, Alasan, dan Saran."""
    ada_ringkasan = isinstance(ringkasan, dict)
    ringkasan = ringkasan if ada_ringkasan else {}
    teks_status_file = {
        "tepat": "tepat",
        "malware_dibuka": "jebakan dibuka",
        "salah_hapus": "file aman terhapus",
    }
    teks_aturan = {
        "sumber": "mengecek pengirim",
        "jenis": "mengecek jenis file",
        "checksum": "mencocokkan kode file",
        "konteks": "memperhatikan desakan di pesan",
    }
    teks_status_kasus = {
        "selesai": "Selesai",
        "jebakan_dibuka": "Berakhir karena jebakan terbuka",
        "langganan": "Selesai lewat langganan",
    }

    print("\n=======================================")
    print(f"RINGKASAN SIMULASI — {kode}")
    print("=======================================")
    print(f"Skor: {skor} dari {SKOR_AWAL}")
    print(f"Kategori risiko: {kategori}")
    print("  Ini nilai kebiasaanmu, makin rendah makin baik. Beda dengan \"risiko file\"")
    print("  di penutup tiap kasus, yang menilai file-nya.")
    print(f"Petunjuk digunakan: {ringkasan.get('petunjuk', 0)}")

    belum_diputuskan = 0
    daftar_kasus = [k for k in ringkasan.get("kasus") or [] if isinstance(k, dict)]
    if daftar_kasus:
        print("\nStatus tiap kasus:")
    for nomor, kasus in enumerate(daftar_kasus, start=1):
        sken = kasus.get("sken") if isinstance(kasus.get("sken"), dict) else {}
        id_file = [f.get("id") for f in sken.get("files") or [] if isinstance(f, dict)]
        keputusan = kasus.get("keputusan") or {}
        sisa = sum(1 for i in id_file if i not in keputusan)
        status = kasus.get("status")
        teks = teks_status_kasus.get(status, "Status tidak diketahui")
        # HASH selesai berarti satu aplikasi aman sudah dipasang, jadi sisanya memang tidak dipakai
        if sken.get("type") == "HASH" and status == "selesai":
            if sisa:
                teks += f", {sisa} file tidak dipakai"
        elif status != "langganan":
            belum_diputuskan += sisa
            if sisa:
                teks += f", {sisa} file tidak diputuskan"
        print(f"  {nomor}. {sken.get('type', '-')}: {teks}")

    aturan = ringkasan.get("aturan_terlemah")
    if aturan:
        print(f"\nAturan terlemah: {aturan} ({teks_aturan.get(aturan, aturan)})")
    elif ada_ringkasan and daftar_hasil:
        print("\nAturan terlemah: - (tidak ada tanda penting yang terlewat)")
    else:
        print("\nAturan terlemah: -")

    if kelemahan == "-":
        if not daftar_hasil:
            print("Alasan: Belum ada file yang kamu putuskan.")
        elif belum_diputuskan:
            print(f"Alasan: Semua file yang kamu putuskan sudah tepat. Ada {belum_diputuskan} file yang tidak kamu putuskan.")
        else:
            print("Alasan: Semua keputusanmu tepat.")
    else:
        print(f"Alasan: Paling banyak salah di kasus {kelemahan}:")
        for item in daftar_hasil:
            if item["jenis"] == kelemahan and item["status"] != "tepat":
                print(f"  - {item['file']} ({teks_status_file.get(item['status'], 'keputusan kurang tepat')})")

    print(f"Saran: {SARAN_KELEMAHAN.get(kelemahan, SARAN_KELEMAHAN['-'])}")
    print("=======================================\n")


def cadangkan_log_lama(nama_file: str, header: list) -> None:
    """Mengganti nama log yang header-nya berbeda supaya dua format tidak tercampur."""
    if not os.path.exists(nama_file) or os.path.getsize(nama_file) == 0:
        return
    with open(nama_file, encoding="utf-8-sig", errors="replace") as f:
        if f.readline().strip() == ",".join(header):
            return

    dasar, ekstensi = os.path.splitext(nama_file)
    cadangan = f"{dasar}_lama{ekstensi}"
    nomor = 2
    while os.path.exists(cadangan):
        cadangan = f"{dasar}_lama_{nomor}{ekstensi}"
        nomor += 1
    os.rename(nama_file, cadangan)
    print(f"Log format lama disimpan sebagai {os.path.basename(cadangan)}.")


def tulis_log(nama_file: str, header: list, baris: list) -> None:
    folder = os.path.dirname(nama_file) or "."
    os.makedirs(folder, mode=0o700, exist_ok=True)
    if os.name == "posix":
        os.chmod(folder, 0o700)

    cadangkan_log_lama(nama_file, header)
    file_baru = not os.path.exists(nama_file) or os.path.getsize(nama_file) == 0
    with open(nama_file, mode="a", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        if file_baru:
            writer.writerow(header)
        writer.writerow(baris)

    if os.name == "posix":
        os.chmod(nama_file, 0o600)


def catat_log_pilihan(
    kode: str,
    nomor_step: int,
    soal: dict,
    pilihan: str,
    hasil: dict,
    nama_file: str = LOG_PILIHAN,
) -> None:
    """Mencatat log detail setiap keputusan pengguna ke file CSV secara anonim."""
    waktu = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    baris = [
        waktu,
        kode,
        nomor_step,
        soal.get("id", "-"),
        hasil["jenis"],
        hasil["file"],
        pilihan,
        hasil["status"],
    ]
    try:
        tulis_log(nama_file, HEADER_PILIHAN, baris)
    except OSError as error:
        print(f"Peringatan: gagal mencatat log pilihan ({error}). Simulasi tetap dilanjutkan.")


def catat_log_hasil(
    kode: str,
    skor: int,
    kategori: str,
    kelemahan: str,
    nama_file: str = LOG_HASIL,
) -> None:
    """Mencatat rekap hasil akhir (1 baris per peserta) ke hasil.csv secara anonim."""
    waktu = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        tulis_log(nama_file, HEADER_HASIL, [waktu, kode, skor, kategori, kelemahan])
    except OSError as error:
        print(f"Peringatan: gagal mencatat log hasil ({error}). Simulasi tetap dilanjutkan.")


def mulai_simulasi() -> None:
    path_skenario = os.path.join(ROOT_PROYEK, "data", "skenario.json")
    daftar_soal = validasi_soal(baca_skenario(path_skenario))
    if not daftar_soal:
        print("Skenario belum tersedia. Silakan hubungi admin.")
        return

    kode_peserta = buat_kode_peserta()

    print(f"\nHai, {kode_peserta}, simulasi akan segera dimulai!")
    daftar_hasil = []
    daftar_aturan_terlewat = []
    ringkasan = {
        "petunjuk": 0,
        "aturan_terlemah": None,
        "kasus": [],
    }

    skenario_terpilih = pilih_3_skenario(daftar_soal)

    for idx, sken in enumerate(skenario_terpilih, start=1):
        print(f"\n========== STEP {idx}/{len(skenario_terpilih)} · {sken['type']} ==========")
        print(sken["title"])
        print(f"Lokasi: {sken.get('path', '-')}")
        print(sken["story"])
        print("Daftar file:")
        for file_info in sken["files"]:
            nama_file = file_info.get("shownName") or file_info.get("realName") or file_info["id"]
            print(f"  - {nama_file}")

        is_hash = sken["type"] == "HASH"
        petunjuk_dipakai = False
        status_kasus = "selesai"
        ringkasan_kasus = {
            "sken": sken,
            "status": status_kasus,
            "keputusan": {},
            "diperiksa": {},
        }
        for n, file_info in enumerate(sken["files"], start=1):  # (8) masih ada file?
            soal = jadikan_soal(sken, file_info, f"{idx}.{n}")  # (1) tampilkan file
            soal["opsi"] = {
                **OPSI_PILIHAN,
                "P": f"Petunjuk (-{PENALTI_PETUNJUK} poin, sekali per kasus)",
            }
            if is_hash:
                soal["opsi"]["L"] = "Berlangganan (tanpa penalti)"
            dicek = set()
            ringkasan_kasus["diperiksa"][file_info["id"]] = dicek
            while True:
                huruf = minta_pilihan(soal)  # (2) pilihan pemain
                if huruf == "C":  # (3) bukti atau petunjuk
                    dicek |= tampilkan_bukti(file_info)
                    continue
                if huruf == "P":
                    print(f"\nPetunjuk: {sken['hintText']}")
                    if not petunjuk_dipakai:
                        ringkasan["petunjuk"] += 1
                        petunjuk_dipakai = True
                    continue
                if huruf == "L":  # (4) langganan khusus HASH
                    status_kasus = "langganan"
                    break
                break

            if huruf == "L":
                ringkasan_kasus["status"] = status_kasus
                break

            ringkasan_kasus["keputusan"][file_info["id"]] = TERJEMAH_PILIHAN[huruf]
            hasil = periksa_jawaban(soal, TERJEMAH_PILIHAN[huruf])  # (5) nilai keputusan, feedback, log
            daftar_hasil.append(hasil)
            daftar_aturan_terlewat.extend(aturan_terlewat(file_info, dicek))
            feedback_step(soal, hasil)
            catat_log_pilihan(kode_peserta, idx, soal, hasil["pilihan"], hasil)

            if hasil["status"] == "malware_dibuka":  # (6) jebakan dibuka?
                status_kasus = "jebakan_dibuka"
                break
            if is_hash and huruf == "A" and not file_info["isMalware"]:  # (7) HASH dan file aman dibuka?
                status_kasus = "selesai"
                break

        ringkasan_kasus["status"] = status_kasus
        tutup_kasus(sken, status_kasus)  # (9) tutup kasus
        ringkasan["kasus"].append(ringkasan_kasus)

    skor = hitung_skor(daftar_hasil, ringkasan["petunjuk"])
    kategori = kategori_risiko(skor)
    kelemahan = cari_kelemahan(daftar_hasil)
    ringkasan["aturan_terlemah"] = aturan_terlemah(daftar_aturan_terlewat)

    feedback_akhir(kode_peserta, skor, kategori, kelemahan, daftar_hasil, ringkasan)
    catat_log_hasil(kode_peserta, skor, kategori, kelemahan)


def main() -> None:
    try:
        while True:
            pilihan = pilih_menu()
            if pilihan == "0":
                print("Terima kasih telah menggunakan FILEMATE CLI. Sampai jumpa!")
                break
            elif pilihan == "1":
                cek_file()
            elif pilihan == "2":
                mulai_simulasi()
            elif pilihan == "3":
                tampilkan_panduan()
            elif pilihan == "4":
                cek_link()
    except (KeyboardInterrupt, EOFError):
        print("\nProgram dihentikan oleh pengguna. Terima kasih telah menggunakan FILEMATE CLI.")


if __name__ == "__main__":
    main()