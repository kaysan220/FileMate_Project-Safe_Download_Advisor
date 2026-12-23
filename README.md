<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="image/filemate_dark.png">
    <img src="image/filemate-light.png" alt="FileMate — Safe Download Advisor" width="520">
  </picture>
</p>

<p align="center">
  Web edukasi keamanan siber untuk melatih kebiasaan memeriksa file unduhan sebelum dibuka.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+">
  <img src="https://img.shields.io/badge/Flask-3.x-000000?logo=flask&logoColor=white" alt="Flask 3.x">
  <img src="https://img.shields.io/badge/Frontend-HTML%20%C2%B7%20CSS%20%C2%B7%20JavaScript-0E86A8" alt="HTML, CSS, JavaScript">
</p>

## Tentang FileMate

Banyak orang menilai keamanan file hanya dari nama dan ikonnya. Padahal `Kontrak_Magang_2026.pdf.exe` dapat terlihat seperti dokumen PDF biasa ketika sistem operasi menyembunyikan ekstensi aslinya.

FileMate mengajarkan cara mengenali jebakan seperti itu lewat simulasi interaktif dan alat pemeriksa file. Tujuannya bukan menggantikan antivirus, melainkan melatih pengguna menjadi *human firewall* yang teliti.

Proyek ini adalah Mini PBL Semester 1 dari Tim Satgas Salah Download, Kelompok 6 Rekayasa Keamanan Siber (RKS), Politeknik Negeri Batam.

## Fitur

- **Lab simulasi.** Tiga kasus acak dengan tombol X-Ray Inspect, Cek SHA-256, dan petunjuk analis. Setiap file harus diputuskan: buka atau hapus.
- **Scanner file lokal.** Mengidentifikasi signature, membandingkan tipe dengan ekstensi, membaca metadata/struktur terbatas, dan menampilkan temuan serta keterbatasan analisis. File tidak dijalankan atau diunggah.
- **SHA-256 dan reputasi opsional.** Hash dihitung lokal (batas 2 GiB), dapat dicocokkan dengan hash resmi, dan dapat dikirim secara eksplisit untuk lookup reputasi VirusTotal. Lookup hanya mengirim hash, bukan isi file.
- **Evaluasi akhir.** Menampilkan skor, kategori risiko, diagnosis kesalahan, dan rincian keputusan.
- **Papan peringkat anonim.** Nama disamarkan sebelum disimpan, misalnya `Rohit` menjadi `Peserta-001`.
- **Panduan praktis.** Langkah verifikasi file untuk Windows, macOS, dan Linux, termasuk prosedur darurat jika terlanjur membuka malware.

## Cara kerja simulasi

Setiap sesi berisi satu kasus dari masing-masing kategori:

| Kategori | Yang diuji |
|----------|------------|
| `SPOOFING` | Mengenali file yang menyamar, misalnya dengan ekstensi ganda atau isi yang berbeda dari ekstensinya |
| `HASH` | Mengenali file yang isinya sudah diubah dengan mencocokkan SHA-256 |
| `FATIGUE` | Tetap teliti saat harus memeriksa banyak file sekaligus |

Skor dimulai dari **100** dan berkurang sesuai keputusan pengguna:

| Tindakan | Penalti |
|----------|---------|
| Membuka file berbahaya | −15 |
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

Kebutuhan: **Python 3.10 atau lebih baru** dan Git.

```bash
git clone https://github.com/kaysan220/FileMate-Save_Download_Advisor.git
cd FileMate-Save_Download_Advisor
pip install -r backend/requirements.txt
python backend/wsgi.py
```

Buka <http://127.0.0.1:5000> di browser.

Skor dan masukan disimpan di database SQLite `data/filemate.db`, yang dibuat otomatis saat server pertama kali dijalankan. Di Windows, perintah `sha256sum`, `file`, dan `ls -l` diganti otomatis dengan fallback Python.

### Konfigurasi (opsional)

Server dapat berjalan tanpa konfigurasi tambahan. Untuk mengubah pengaturan, salin `.env.example` menjadi `.env` (`Copy-Item .env.example .env` di PowerShell):

| Variabel | Kegunaan |
|----------|----------|
| `SECRET_KEY` | Kunci cookie sesi admin. Jika kosong, dibuat acak setiap server dijalankan |
| `ADMIN_PASSWORD_HASH` | Hash password admin. Diatur sekali lewat `python backend/atur_password_admin.py` (juga untuk ganti atau lupa password), lalu salin `.env` ke setiap server. Web hanya menyediakan form login |
| `COOKIE_SECURE` | Isi `1` jika situs diakses lewat HTTPS |
| `PROXY_COUNT` | Jumlah reverse proxy tepercaya. Kosongkan di komputer lokal |
| `SUBMIT_BATAS_PER_IP` | Batas kiriman skor dan masukan per IP (bawaan 5) |
| `SUBMIT_JENDELA_DETIK` | Rentang waktu batas kiriman (bawaan 600 detik) |
| `ZONA_WAKTU_JAM` | Zona waktu cap waktu simpan & ekspor (bawaan 7, WIB) |
| `DB_PATH` | Lokasi database (bawaan `data/filemate.db`) |
| `SERVE_STATIC` | Isi `0` jika halaman disajikan Nginx di server produksi |
| `VIRUSTOTAL_API_KEY` | Opsional; hanya environment server. Kosong menonaktifkan lookup VirusTotal |
| `VIRUSTOTAL_REQUEST_TIMEOUT_DETIK` | Timeout upstream (bawaan 5 detik) |
| `VIRUSTOTAL_CACHE_TTL_DETIK` / `VIRUSTOTAL_CACHE_MAKS_ENTRI` | TTL cache hasil tersedia/tidak ditemukan (900 detik) dan maksimum 1.000 entri |
| `VIRUSTOTAL_LOOKUP_BATAS_PER_IP` / `VIRUSTOTAL_LOOKUP_JENDELA_DETIK` | Batas lookup per IP (4 request per 60 detik) |
| `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT` / `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI` | Batas cache miss per proses (4 per menit dan 100 per 24 jam) untuk melindungi kuota key bersama |

Jangan pernah meng-commit file `.env`. Untuk pemasangan di server, lihat [panduan Nginx dan keamanan admin](docs/NGINX_KEAMANAN_ADMIN.md). Untuk password admin, lihat [panduan password admin](docs/PANDUAN_PASSWORD_ADMIN.md).
Detail environment dan setup aman: [Panduan Konfigurasi](docs/PANDUAN_KONFIGURASI.md).

### Cakupan scanner

Signature yang dikenali mencakup PE/MZ, ELF, JPEG/PNG/GIF, PDF, ZIP/OOXML, OLE, RAR, 7z,
ISO BMFF, EBML, dan MP3. Analyzer format tertentu hanya memeriksa metadata/header atau daftar
entri secara terbatas; macro, script, executable, isi arsip, dan media tidak dijalankan atau
diurai penuh. Status `partial`, `unsupported`, atau `unknown` bukan hasil aman. Scanner bukan
pengganti antivirus; batas hash browser 2 GiB. Rincian per format dan skema hasil ada di
[dokumen Scanner](docs/SCANNER.md).

## Teknologi

| Lapisan | Teknologi |
|---------|-----------|
| Frontend | HTML, CSS, dan JavaScript tanpa framework |
| Backend | Python, Flask 3 |
| Penyimpanan | SQLite (CSV hanya untuk unduhan admin) |
| Utilitas sistem | `sha256sum`, `file`, `ls -l`, `stat` |
| Rencana produksi | Nginx, Gunicorn, systemd, Cloudflare |

## Struktur folder

```
├── backend/            Server Flask: wsgi.py (titik masuk) dan app/ (rute, logika, database)
├── page/               Halaman HTML
├── tampilan/           CSS dan JavaScript
├── image/              Logo
├── data/               Bank skenario, file latihan, dan database (dibuat otomatis)
├── tests/              Tes otomatis
└── docs/               Dokumentasi teknis
```

Penjelasan setiap file ada di [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Pengujian

```bash
# Tes JavaScript analyzer/scanner (Node.js)
node --test tests

# Tes backend Python
python -m unittest discover -s tests -v
```

Tes backend memakai `unittest` bawaan Python serta database/folder sementara. Beberapa tes hanya berjalan di Linux dan otomatis dilewati di Windows. Catatan hasil terakhir, termasuk known limitation fixture pada Windows, ada di [TESTING.md](docs/TESTING.md). Untuk uji API manual dan checklist keamanan, lihat dokumen yang sama.

## Batasan saat ini

- **Scanner tidak melakukan pemindaian antivirus penuh.** Analyzer hanya membaca struktur/pola yang didukung dengan batas byte/waktu. Hash file lebih dari 2 GiB tidak dihitung di browser.
- **Tidak semua arsip dapat dibuka di browser.** RAR/7z tidak memiliki parser entri; ZIP/OOXML hanya diperiksa dari struktur/nama entri, tidak diekstrak.
- **VirusTotal opsional.** Tanpa `VIRUSTOTAL_API_KEY`, reputasi berstatus `unavailable`; kegagalan provider tidak menghapus hasil lokal.
- **Utilitas Linux simulasi belum terhubung ke frontend.** Endpoint `/api/inspect` dan `/api/hash` hanya memeriksa file latihan di `data/dummy_files/`.
- **Sesi simulasi disimpan di memori.** Server harus berjalan dengan satu worker, dan sesi yang sedang dimainkan hilang saat server di-restart.
- **Batas kiriman per IP.** Saat user testing di Wi-Fi yang sama, naikkan `SUBMIT_BATAS_PER_IP` agar skor tidak ditolak.
- **Belum ada Content-Security-Policy.**

Daftar celah keamanan yang diketahui ada di [SECURITY.md](docs/SECURITY.md).

## Dokumentasi

| Dokumen | Isi |
|---------|-----|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Komponen, kegunaan setiap file, alur data, status pekerjaan, dan riwayat perubahan |
| [API_CONTRACT.md](docs/API_CONTRACT.md) | Daftar endpoint beserta format request dan respons |
| [SCANNER.md](docs/SCANNER.md) | Format yang dikenali, cakupan analyzer, skema status, dan batas scanner lokal |
| [PANDUAN_KONFIGURASI.md](docs/PANDUAN_KONFIGURASI.md) | Setup `.env` dan konfigurasi VirusTotal server-side |
| [DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | Struktur skenario, tabel SQLite, dan ekspor CSV |
| [SECURITY.md](docs/SECURITY.md) | Model ancaman, kontrol keamanan, dan celah yang diketahui |
| [TESTING.md](docs/TESTING.md) | Panduan pengujian |
| [PSEUDOCODE.md](docs/PSEUDOCODE.md) | Alur logika program dalam bentuk pseudocode |
| [PANDUAN_TIM.md](docs/PANDUAN_TIM.md) | Pembagian tugas dan panduan tiap anggota tim |
| [NGINX_KEAMANAN_ADMIN.md](docs/NGINX_KEAMANAN_ADMIN.md) | Pemasangan Nginx dan keamanan login admin |
| [PANDUAN_PASSWORD_ADMIN.md](docs/PANDUAN_PASSWORD_ADMIN.md) | Cara mengatur, mengganti, dan me-reset password admin, serta membuka blokir login |

## Tim

**Tim Satgas Salah Download** — Kelompok 6 RKS, Politeknik Negeri Batam

| Nama | Peran |
|------|-------|
| Muhammad Fardan | Project Leader & UI/UX Designer |
| Muhamad Yazid Firdaus | Linux & Infrastructure Specialist |
| Kaysan Nawfal | Backend & Logic Developer |
| Rohit Al Bukhori | Scenario & Data Handling Developer |
