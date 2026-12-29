<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="tampilan/aset/logo/filemate_dark.png">
    <img src="tampilan/aset/logo/filemate-light.png" alt="FileMate — Safe Download Advisor" width="520">
  </picture>
</p>

<p align="center">
  Web edukasi keamanan siber untuk melatih kebiasaan memeriksa file unduhan sebelum dibuka.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12+">
  <img src="https://img.shields.io/badge/Flask-3.x-000000?logo=flask&logoColor=white" alt="Flask 3.x">
  <img src="https://img.shields.io/badge/Frontend-HTML%20%C2%B7%20CSS%20%C2%B7%20JavaScript-0E86A8" alt="HTML, CSS, JavaScript">
</p>

## Tentang FileMate

Banyak orang menilai keamanan file hanya dari nama dan ikonnya. Padahal `Revisi_Rapat.pdf.exe` dapat terlihat seperti dokumen PDF biasa ketika sistem operasi menyembunyikan ekstensi aslinya.

FileMate mengajarkan cara mengenali jebakan seperti itu lewat simulasi interaktif dan alat pemeriksa file. Tujuannya bukan menggantikan antivirus, melainkan melatih pengguna menjadi *human firewall* yang teliti.

Proyek ini adalah Mini PBL Semester 1 dari Tim Satgas Salah Download, Kelompok 6 Rekayasa Keamanan Siber (RKS), Politeknik Negeri Batam.

## Fitur

- **Lab simulasi.** Tiga kasus dalam satu hari: email kantor, chat undangan, dan tutorial aplikasi gratis. Pemain bisa melihat properti file, mengecek pengirim, bertanya ke orangnya, melaporkan file, membandingkan kode SHA-256, atau meminta petunjuk, lalu memutuskan: buka atau hapus. Alat periksa hanya menampilkan fakta, jadi pemain yang menilai.
- **Cek File.** Memeriksa *magic bytes*, ekstensi ganda, dan sumber file, lalu memberi tingkat risiko Rendah, Sedang, atau Tinggi. Pemeriksaan awal berjalan di browser dan isi file tidak diunggah.
- **Cek SHA-256.** Menghitung sidik jari file sampai 2 GB di browser, mencocokkannya dengan kode resmi, dan mencarinya di VirusTotal kalau pengguna memintanya. Yang dikirim hanya kodenya.
- **Pindai mendalam.** Untuk program, skrip, arsip berisi program, atau dokumen bermakro sampai 20 MB, bagian yang berisiko bisa dipindai ClamAV di server setelah pengguna setuju.
- **Cek Link.** Menilai alamat link tanpa membukanya: mirip merek, ciri teknis, dan desakan. Kalau diminta, server mencocokkannya dengan daftar phishing URLhaus dan OpenPhish serta melihat umur domainnya.
- **Evaluasi akhir.** Menampilkan skor, kategori risiko, diagnosis kesalahan, dan rincian keputusan.
- **Papan peringkat anonim.** Yang tampil hanya nomor peserta, misalnya `peserta-001`. Nama disamarkan sebelum disimpan.
- **Panduan praktis.** Langkah verifikasi file untuk Windows, macOS, dan Linux, termasuk prosedur darurat jika terlanjur membuka malware.

## Cara kerja simulasi

Setiap sesi berisi tiga kasus yang sama dengan urutan tetap: Kantor, Halte, lalu Kamar. Yang diacak hanya urutan isinya, yaitu daftar file, email, dan kontak chat. Rinciannya ada di [ATURAN-ACAK.md](docs/ATURAN-ACAK.md).

| Kasus | Kategori | Yang diuji |
|-------|----------|------------|
| Kantor | `FATIGUE` | Tetap teliti saat harus memeriksa banyak lampiran email sekaligus |
| Halte | `SPOOFING` | Mengenali pengirim dan file yang menyamar di chat |
| Kamar | `HASH` | Mengenali file yang isinya sudah diubah dengan mencocokkan SHA-256 |

Skor dimulai dari **100** dan berkurang sesuai keputusan pengguna:

| Tindakan | Penalti |
|----------|---------|
| Membuka file berbahaya | −20 |
| Menghapus file aman | −5 |
| Memakai petunjuk | −5 |

| Skor akhir | Kategori risiko |
|------------|-----------------|
| 81–100 | Rendah |
| 51–80 | Sedang |
| 0–50 | Tinggi |

> [!NOTE]
> Semua file di `data/dummy_files/` adalah file latihan, bukan malware asli.

## Menjalankan proyek

Kebutuhan: **Python 3.12 atau lebih baru** dan Git.

```bash
git clone https://github.com/kaysan220/FileMate_Project-Safe_Download_Advisor.git
cd FileMate_Project-Safe_Download_Advisor
pip install -r backend/requirements.txt
python backend/wsgi.py
```

Buka <http://127.0.0.1:5000> di browser.

Skor dan masukan disimpan di database SQLite `data/filemate.db`, yang dibuat otomatis saat server pertama kali dijalankan. Di Windows, perintah `sha256sum`, `file`, dan `ls -l` diganti otomatis dengan fallback Python.

### Konfigurasi (opsional)

Server dapat berjalan tanpa konfigurasi tambahan. Untuk mengubah pengaturan, salin `.env.example` menjadi `.env`:

| Variabel | Kegunaan |
|----------|----------|
| `SECRET_KEY` | Kunci cookie sesi admin. Jika kosong, dibuat acak setiap server dijalankan |
| `ADMIN_PASSWORD_HASH` | Hash password admin. Diatur sekali lewat `python backend/atur_password_admin.py` (juga untuk ganti atau lupa password), lalu salin `.env` ke setiap server. Web hanya menyediakan form login |
| `ADMIN_PATH` | Alamat halaman admin, 12–64 karakter berupa huruf, angka, `-`, atau `_`. Kosong berarti halaman admin mati |
| `COOKIE_SECURE` | Isi `1` jika situs diakses lewat HTTPS |
| `PROXY_COUNT` | Jumlah reverse proxy tepercaya. Kosongkan di komputer lokal |
| `SUBMIT_BATAS_PER_IP` | Batas kiriman skor dan masukan per IP (bawaan 5) |
| `SUBMIT_JENDELA_DETIK` | Rentang waktu batas kiriman (bawaan 600 detik) |
| `ZONA_WAKTU_JAM` | Zona waktu cap waktu simpan & ekspor (bawaan 7, WIB) |
| `VIRUSTOTAL_API_KEY` | Kunci API VirusTotal untuk cek reputasi file. Kosong berarti fitur ini mati |
| `CLAMAV_HOST` | Alamat layanan ClamAV untuk pindai mendalam. Kosong berarti fitur ini mati |
| `CLAMAV_PORT` | Port ClamAV (bawaan 3310) |
| `CLAMAV_TIMEOUT_DETIK` | Batas waktu satu kali pindai (bawaan 60 detik) |
| `DB_PATH` | Lokasi database (bawaan `data/filemate.db`) |
| `SERVE_STATIC` | Isi `0` jika halaman disajikan Nginx di server produksi |

Pengaturan VirusTotal lainnya dan daftar phishing dijelaskan di [PANDUAN_KONFIGURASI.md](docs/PANDUAN_KONFIGURASI.md).

Jangan pernah meng-commit file `.env`. Panduan pemasangan Nginx, keamanan admin, dan pengaturan password admin dibagikan langsung ke anggota tim, tidak disimpan di repo.

## Versi CLI (Alpro)

Versi terminal dari simulasi yang sama, dengan `data/skenario.json` dan aturan skor yang sama seperti versi web. Cukup Python 3.12 atau lebih baru, tanpa memasang paket tambahan. Jalankan dari folder proyek di Linux:

```bash
python3 sprint_logic/Logika_Python.py
```

Di Windows, pakai `python sprint_logic/Logika_Python.py`.

| Menu | Kegunaan |
|------|----------|
| `1` Cek File | Menampilkan SHA-256, *magic bytes*, jenis asli, tipe MIME, dan izin sebuah file, serta tanda kalau namanya menyamar |
| `2` Cek Link | Menilai alamat link tanpa membukanya: mirip merek, ciri teknis, dan desakan |
| `3` Mulai Simulasi | Tiga kasus berurutan: `FATIGUE`, `SPOOFING`, lalu `HASH` |
| `4` Tampilkan Panduan | Cara bermain, pilihan tombol, dan aturan skor |
| `0` Keluar | Menutup program |

Simulasi tidak menanyakan nama. Peserta memakai kode `P01` sampai `P99`. Kalau dikosongkan, program memakai nomor terkecil yang belum ada di `hasil.csv`.

### Contoh sesi

Disalin dari program yang dijalankan di Windows. Bagian yang dipotong ditandai `...`. Di Linux, tulisan `(Python)` menjadi `(Perintah Linux)`.

```text
--- FILEMATE CLI ---
1: Cek File
2: Cek Link
3: Mulai Simulasi
4: Tampilkan Panduan
0: Keluar
Pilih menu (0-4): 3
Masukkan kode peserta (P01-P99) atau tekan Enter untuk otomatis:

Hai, P01, simulasi akan segera dimulai!

...

========== STEP 2/3 · SPOOFING ==========
Undangan dari nomor baru
Lokasi: HP kamu
Senin sore di jalan pulang, ada pesan baru di HP kamu.
Daftar file:
  - Undangan_Pernikahan_Rina_da...
  - Undangan_Pernikahan_Rina_da...

...

--- Langkah 2.2 ---
File: Undangan_Pernikahan_Rina_da... (5,1 MB)
Mau diapakan?
  A  Buka file
  B  Hapus file
  C  Periksa file
  P  Petunjuk (-5 poin, sekali per kasus)
Ketik pilihanmu (A/B/C/P): C

--- PILIH BUKTI YANG MAU DICEK ---
1: Cek pengirim
2: Cek jenis file
3: Cek kode file (SHA-256)
0: Kembali
Pilih pemeriksaan (0-3): 1
  Pengirim              : +62 8xx-xxxx-0101
  Alamat/kontak dikenal : Rina (kontak tersimpan)

--- PILIH BUKTI YANG MAU DICEK ---
1: Cek pengirim
2: Cek jenis file
3: Cek kode file (SHA-256)
0: Kembali
Pilih pemeriksaan (0-3): 2
  Nama asli             : Undangan_Pernikahan_Rina_dan_Dimas.apk
  Jenis file            : Aplikasi Android
  Magic bytes           : 50 4B 03 04 (Arsip ZIP, dipakai juga oleh APK)
  Tipe (MIME)           : application/vnd.android.package-archive

--- PILIH BUKTI YANG MAU DICEK ---
1: Cek pengirim
2: Cek jenis file
3: Cek kode file (SHA-256)
0: Kembali
Pilih pemeriksaan (0-3): 3
  Kode file (SHA-256)   : b78c71db4250c90820495242d4b38101616e74a1a802154afe6676236451c8be
  Sumber perhitungan    : isi file (Python)
  Kode resmi            : Tidak ada kode resmi untuk dibandingkan

...

Ketik pilihanmu (A/B/C/P): P

Petunjuk: Kamu punya nomor Rina yang lama. Coba tanya dia di sana.

...

Ketik pilihanmu (A/B/C/P): B

--- Hasil langkah ini ---
Tepat. 'Undangan_Pernikahan_Rina_dan_Dimas.apk' memang jebakan, dan kamu tidak membukanya.

--- Kasus selesai ---
Undangan palsu itu tidak jadi terpasang di HP kamu.

...

=======================================
RINGKASAN SIMULASI — P01
=======================================
Skor: 95 dari 100
Kategori risiko: RENDAH
  Ini nilai kebiasaanmu, makin rendah makin baik. Beda dengan "risiko file"
  di penutup tiap kasus, yang menilai file-nya.
Petunjuk digunakan: 1

Status tiap kasus:
  1. FATIGUE: Selesai
  2. SPOOFING: Selesai
  3. HASH: Selesai

Aturan terlemah: sumber (mengecek pengirim)
Alasan: Semua keputusanmu tepat.
Saran: Pertahankan ketelitianmu dan selalu periksa detail file sebelum mengambil keputusan.
=======================================
```

Contoh menu Cek Link:

```text
Pilih menu (0-4): 2

--- CEK LINK ---
Tempel link yang mau dicek. Link tidak dibuka, yang dinilai hanya alamatnya.
Tekan Enter tanpa isi untuk kembali ke menu.
Link: https://mitranlaga.example/bayar?id=123
Ada desakan? (y/t): y

--- HASIL CEK LINK ---
  Alamat      : mitranlaga.example/bayar
  Skor risiko : 5 dari 7
  Kategori    : TINGGI
  Tanda yang dicek:
    - Mirip merek (ada tanda, +4)
      Beda tipis dengan mitraniaga.example ("mitranlaga" vs "mitraniaga").
    - Ciri teknis (tidak ada tanda)
      Bukan alamat IP, tanpa tanda @, bukan pemendek link. HTTPS bukan tanda aman.
    - Desakan (ada tanda, +1)
      Ada desakan dari pengirim.
  Langkah aman:
    - Jangan buka link ini, dan jangan isi login, OTP, atau data apa pun.
    - Buka situs resminya dengan mengetik alamatnya sendiri.
    - Tanya pengirimnya lewat kontak yang kamu simpan.
  Catatan:
    - Laporan phishing dan umur domain hanya dicek di versi web.
    - Risiko rendah bukan jaminan aman.
```

Cek Link berjalan tanpa internet dan link-nya tidak ditulis ke log. Laporan phishing dan umur domain hanya dicek di versi web, jadi risiko rendah bukan jaminan aman.

### Integrasi Linux

| Perintah | Dipakai untuk |
|----------|---------------|
| `sha256sum` | Menghitung kode SHA-256 di Cek File dan di pemeriksaan kode file saat simulasi |
| `file -b --mime-type` | Membaca tipe MIME dari isi file di Cek File |
| `stat -c "%A %s"` | Membaca izin dan ukuran file di Cek File |
| `chmod 600` | Membatasi berkas log supaya hanya bisa dibaca pemiliknya, lewat `os.chmod()`. Folder log memakai izin `700` |

Kalau perintah `sha256sum`, `file`, atau `stat` tidak tersedia, program memakai Python sebagai cadangan. Pada mode cadangan, baris `Tipe (MIME)` di Cek File tidak ditampilkan.

### Lokasi log

Log tersimpan di `sprint_logic/log/` dan tidak ikut masuk ke Git:

- `log_pilihan.csv`: satu baris per keputusan.
- `hasil.csv`: satu baris per simulasi yang selesai, berisi waktu, kode peserta, skor, kategori, dan kelemahan.

Kalau ada log dengan format lama, berkasnya diganti nama menjadi `hasil_lama.csv` atau `log_pilihan_lama.csv`, lalu log baru dibuat.

## Teknologi

| Lapisan | Teknologi |
|---------|-----------|
| Frontend | HTML, CSS, dan JavaScript tanpa framework |
| Backend | Python, Flask 3 |
| Penyimpanan | SQLite (CSV hanya untuk unduhan admin) |
| Utilitas sistem | `sha256sum`, `file`, `ls -l`, `stat` |
| Layanan luar (opsional) | VirusTotal, URLhaus, OpenPhish, RDAP, ClamAV |
| Server | Docker (Python 3.12), Gunicorn 1 worker, Nginx, Cloudflare |

## Struktur folder

```
├── backend/            Server Flask: wsgi.py (titik masuk) dan app/ (rute, logika, database)
├── page/               Halaman HTML
├── admin/              Halaman admin
├── tampilan/           CSS, JavaScript, dan aset (logo, ikon, gambar peta, suara)
├── sprint_logic/       Versi CLI untuk Alpro
├── data/               Bank skenario, file latihan, dan database (dibuat otomatis)
├── tests/              Tes otomatis
└── docs/               Dokumentasi teknis
```

Penjelasan setiap file ada di [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Pengujian

```bash
python -m unittest discover -s tests -v    # tes Python
node --test tests/*.test.js                # tes JavaScript, butuh Node.js 22 atau lebih baru
```

Tes Python memakai `unittest` bawaan serta database dan folder sementara, sehingga data asli tidak berubah. Beberapa tes hanya berjalan di Linux dan otomatis dilewati di Windows. Untuk uji API manual dan uji keamanan, lihat [TESTING.md](docs/TESTING.md).

## Batasan saat ini

- **Utilitas Linux belum terhubung ke frontend.** Endpoint `/api/inspect` dan `/api/hash` sudah tersedia di server.
- **Sesi simulasi disimpan di memori.** Server harus berjalan dengan satu worker, dan sesi yang sedang dimainkan hilang saat server di-restart.
- **Batas kiriman per IP.** Saat user testing di Wi-Fi yang sama, naikkan `SUBMIT_BATAS_PER_IP` agar skor tidak ditolak.
- **Belum ada Content-Security-Policy.**

Daftar celah keamanan yang diketahui ada di [SECURITY.md](docs/SECURITY.md).

## Dokumentasi

| Dokumen | Isi |
|---------|-----|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Komponen, kegunaan setiap file, alur data, status pekerjaan, dan riwayat perubahan |
| [API_CONTRACT.md](docs/API_CONTRACT.md) | Daftar endpoint beserta format request dan respons |
| [DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | Struktur skenario, tabel SQLite, dan ekspor CSV |
| [SECURITY.md](docs/SECURITY.md) | Model ancaman, kontrol keamanan, dan celah yang diketahui |
| [SCANNER.md](docs/SCANNER.md) | Format file yang dibaca pemeriksa file dan batasannya |
| [TESTING.md](docs/TESTING.md) | Panduan pengujian |
| [PSEUDOCODE.md](docs/PSEUDOCODE.md) | Alur logika program dalam bentuk pseudocode |
| [PANDUAN_KONFIGURASI.md](docs/PANDUAN_KONFIGURASI.md) | Pengaturan server lewat `.env` |
| [ATURAN-ACAK.md](docs/ATURAN-ACAK.md) | Bagian simulasi yang diacak dan yang tetap |
| [SKENARIO-ANCAMAN.md](docs/SKENARIO-ANCAMAN.md) | Sumber dan alasan tiap kasus |
| [FILEMATE-CHECK-V2.md](docs/FILEMATE-CHECK-V2.md) | Aturan penilaian FileMate Check |
| [FORMAT-UJI-PENGGUNA.md](docs/FORMAT-UJI-PENGGUNA.md) | Format pencatatan uji pengguna |

Panduan tim, daftar tugas tiap anggota, panduan Nginx, dan panduan password admin tidak disimpan di repo. Dokumen itu dibagikan langsung ke anggota yang membutuhkan.

## Tim

**Tim Satgas Salah Download** — Kelompok 6 RKS, Politeknik Negeri Batam

| Nama | Peran |
|------|-------|
| Muhammad Fardan | Project Leader & UI/UX Designer |
| Muhamad Yazid Firdaus | Linux & Infrastructure Specialist |
| Kaysan Nawfal | Backend & Logic Developer |
| Rohit Al Bukhori | Scenario & Data Handling Developer |
