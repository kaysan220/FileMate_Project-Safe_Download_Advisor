# Arsitektur FileMate — Safe Download Advisor

> Tim Satgas Salah Download — Kelompok 6 RKS Polibatam
>
> Dokumen ini menggabungkan tiga dokumen lama: `Arsitektur_Filemate_v1.0.md` (kegunaan tiap file),
> `Arsitektur_File_Folder.md` (rencana & progres), dan `docs/ARCHITECTURE.md` versi lama.
> Isinya menggambarkan kode yang **benar-benar ada** per **29/12/2026**. Bagian 12 adalah catatan riwayat.

## Daftar isi

1. [Gambaran singkat](#1-gambaran-singkat)
2. [Teknologi](#2-teknologi)
3. [Diagram komponen](#3-diagram-komponen)
4. [Struktur folder](#4-struktur-folder)
5. [Kegunaan setiap file](#5-kegunaan-setiap-file)
6. [Alur data](#6-alur-data)
7. [Daftar endpoint](#7-daftar-endpoint)
8. [Penyimpanan data](#8-penyimpanan-data)
9. [Kontrol keamanan](#9-kontrol-keamanan)
10. [Keputusan desain](#10-keputusan-desain)
11. [Status pekerjaan](#11-status-pekerjaan)
12. [Riwayat perubahan](#12-riwayat-perubahan)
13. [Cara menjalankan](#13-cara-menjalankan)
14. [Penanggung jawab (PIC)](#14-penanggung-jawab-pic)

---

## 1. Gambaran singkat

FileMate adalah web edukasi keamanan siber berbentuk **lab simulasi unduhan**. Pemain menjalani tiga
kasus tetap dalam satu hari: Kantor (`FATIGUE`), Halte (`SPOOFING`), lalu Kamar (`HASH`). Di tiap kasus,
pemain mengecek file lewat aplikasi yang sudah akrab (email, chat, browser), lalu memutuskan **buka**
atau **hapus**. Hasilnya berupa skor, kategori risiko, papan peringkat anonim, dan masukan pengguna.

Kasus dan urutannya selalu sama. Yang diacak hanya urutan isinya: daftar file, email, dan kontak chat.

Sistem terdiri dari dua bagian:

- **Frontend** (`page/`, `tampilan/`, `admin/`): tampilan dan interaksi. Tidak menyimpan kunci jawaban atau skor.
- **Backend** (`backend/`): **satu** server Flask. Memegang kunci jawaban, menghitung skor, menyimpan
  data ke SQLite, dan mengurus halaman admin.

Selain itu ada versi terminal untuk Alpro di `sprint_logic/`, yang memakai bank soal yang sama.

| Fitur | Halaman | Keterangan |
|-------|---------|------------|
| Beranda + FileMate Check | `page/index.html` | Cek File, Cek Link, dan papan peringkat |
| Lab simulasi | `page/play.html` | Prolog, peta tiga tempat, dan tiga kasus |
| Evaluasi akhir | `page/result.html` | Skor, kategori risiko, pembahasan, simpan skor, form masukan |
| Panduan | `page/guide.html` | Cara mengecek file di Windows, macOS, Linux, dan HP |
| Halaman admin | `/<ADMIN_PATH>/` | Login, ringkasan, skor, masukan, log, status sistem, unduh CSV |

`page/dashboard.html` hanya mengalihkan pengunjung ke `index.html`.

---

## 2. Teknologi

| Lapisan | Teknologi | Lokasi |
|---------|-----------|--------|
| Frontend | HTML + CSS + JavaScript tanpa framework | `page/`, `tampilan/`, `admin/` |
| Backend | Python 3.12+ dan Flask 3 (application factory + blueprint) | `backend/` |
| Penyimpanan | SQLite (`data/filemate.db`) + file JSON untuk penundaan login admin | `data/` |
| Utilitas OS | `sha256sum`, `file --mime-type`, `ls -l`, `stat` (fallback Python di non-Linux) | `backend/app/simulation/linux_utils.py` |
| Layanan luar (opsional) | VirusTotal, URLhaus, OpenPhish, RDAP, ClamAV | `virustotal/`, `cek_link/`, `pindai/` |
| Server | Docker (Python 3.12), Gunicorn 1 worker, Nginx, Cloudflare | Panduan Nginx tim (dibagikan langsung, tidak di repo) |
| Dependensi | `Flask>=3.1,<4.0`, `gunicorn>=22.0` (non-Windows) | `backend/requirements.txt` |

---

## 3. Diagram komponen

```
┌──────────────────────────────── BROWSER ─────────────────────────────────┐
│ page/*.html + tampilan/css/*.css + tampilan/js/*.js                       │
│   game.js + workspace_*.js → /api/session/*  (soal & penilaian di server) │
│   result.js      → /api/session/<sid>/result, /save, /feedback            │
│   leaderboard.js → GET /api/leaderboard                                   │
│   inspector.js   → tahap 1 di browser; tahap lanjut lewat /api/cek/*      │
│                    hanya setelah pengguna menekan tombolnya               │
│ admin/ (index.html, admin.js, admin.css) → /api/admin/* (cookie + CSRF)   │
└──────────────────────────────────┬───────────────────────────────────────┘
                                   │ fetch() lewat api.js
                    ┌──────────────▼───────────────┐
                    │ (server) Cloudflare → Nginx   │  IP asli, limit_req
                    └──────────────┬───────────────┘
                                   ▼
┌────────────── backend/wsgi.py → create_app() di backend/app/ ─────────────┐
│ config.py    .env + semua pengaturan     __init__.py  ProxyFix, header,   │
│                                          error JSON, rute admin, statis   │
│ simulation/  routes → service (sesi & skor) → scenario (bank soal)        │
│              linux_utils (sha256sum, file, ls, stat)                      │
│ leaderboard/ routes → repository (tabel scores)                           │
│ virustotal/  routes → service (cek hash, cache & batas)                   │
│ cek_link/    routes → daftar_phishing (data lokal) · umur_domain (RDAP)   │
│ pindai/      routes → clamav (pindai mendalam)                            │
│ admin/       routes → auth (password, sesi, penundaan) · export (CSV)     │
│ feedback/    repository (tabel feedback)                                  │
│ log_kejadian/ log anonim (tabel log_kejadian)                             │
│ scoring/     calculator (skor, kategori risiko, risiko file)              │
│ common/      responses · sanitize · kiriman (batas per IP) · waktu        │
└───────┬──────────────────────────┬──────────────────────────┬────────────┘
        ▼                          ▼                          ▼
 data/filemate.db           data/skenario.json         data/admin_lock.json
 (scores, feedback,         data/teks_umum.json        data/feed/
  pengaturan, log_kejadian) data/dummy_files/          .env
```

Folder `data/` **tidak pernah disajikan ke browser**. Semua akses ke data lewat API.

**Cara membaca backend:** setiap fitur memakai pola yang sama:

```
routes.py  (terima request HTTP, baca JSON, kirim jawaban)
   └─► logika: service.py / auth.py / calculator.py  (aturan permainan & keamanan)
         └─► repository.py  (query SQL ke tabel)
```

Untuk tahu "apa yang terjadi saat tombol X ditekan", cari URL-nya di `routes.py` fitur itu,
lalu ikuti fungsi yang dipanggil.

---

## 4. Struktur folder

```
FileMate/
├── README.md                     ← pengantar & cara menjalankan
├── .env.example                  ← contoh konfigurasi (salin menjadi .env)
├── .gitignore
│
├── backend/                      ← SERVER (satu-satunya)
│   ├── wsgi.py                   ← titik masuk: python backend/wsgi.py / gunicorn
│   ├── atur_password_admin.py    ← skrip server: atur/ganti/lupa password admin & buka blokir
│   ├── perbarui_daftar_phishing.py ← skrip server: unduh daftar URLhaus & OpenPhish
│   ├── requirements.txt
│   └── app/
│       ├── __init__.py           ← create_app(): merakit server
│       ├── config.py             ← baca .env, lokasi file, semua pengaturan
│       ├── db.py                 ← SQLite: skema tabel + koneksi
│       ├── simulation/           ← routes.py, service.py, scenario.py, linux_utils.py
│       ├── leaderboard/          ← routes.py, repository.py
│       ├── feedback/             ← repository.py
│       ├── admin/                ← routes.py, auth.py, export.py
│       ├── virustotal/           ← routes.py, service.py (cek hash)
│       ├── cek_link/             ← routes.py, daftar_phishing.py, umur_domain.py
│       ├── pindai/               ← routes.py, clamav.py
│       ├── log_kejadian/         ← log anonim
│       ├── scoring/              ← calculator.py
│       └── common/               ← responses.py, sanitize.py, kiriman.py, waktu.py
│
├── data/                         ← data server (TIDAK disajikan ke browser)
│   ├── skenario.json             ← bank soal, satu-satunya sumber soal
│   ├── teks_umum.json            ← teks umum UI, dibaca lewat endpoint baca-saja
│   ├── dummy_files/              ← 9 file latihan aman
│   ├── buat_dummy.py             ← pembuat ulang file dummy + hash
│   ├── uji/                      ← contoh kasus untuk tes (jenis file, link, risiko)
│   └── (dibuat otomatis, tidak di-commit) filemate.db, admin_lock.json, feed/
│
├── page/                         ← 5 halaman HTML
├── admin/                        ← halaman admin, disajikan hanya di /<ADMIN_PATH>/
├── tampilan/                     ← css/, js/, dan aset/ (logo, icon, peta, suara)
├── sprint_logic/                 ← versi CLI untuk Alpro
├── tests/                        ← tes Python dan JavaScript
└── docs/                         ← dokumentasi (daftar lengkap di 5.12)
```

---

## 5. Kegunaan setiap file

### 5.1 `backend/` — titik masuk dan skrip server

| File | Kegunaan |
|------|----------|
| `wsgi.py` | Titik masuk server. Pengembangan: `python backend/wsgi.py` (http://127.0.0.1:5000). Server: Gunicorn dengan 1 worker. Mode debug hanya jika `FLASK_DEBUG=1`. |
| `atur_password_admin.py` | Satu-satunya cara membuat / mengganti / me-reset password admin: password diketik tersembunyi (min. 8 karakter) + konfirmasi, hash PBKDF2-nya disimpan ke `ADMIN_PASSWORD_HASH` di `.env`, `SECRET_KEY` acak ditambahkan bila belum ada, dan semua penundaan/blokir login dihapus. `--buka-kunci` hanya membuka blokir. |
| `perbarui_daftar_phishing.py` | Mengunduh daftar URLhaus dan OpenPhish ke `data/feed/`, dijalankan berkala di server. URLhaus butuh `URLHAUS_AUTH_KEY`. |
| `requirements.txt` | Flask 3 dan gunicorn (hanya non-Windows). |

### 5.2 `backend/app/` — inti aplikasi

| File | Kegunaan |
|------|----------|
| `__init__.py` | `create_app()`: muat `Config`, `init_db()`, daftarkan 7 blueprint (simulation, leaderboard, admin, cek link, VirusTotal, reputasi file, dan pindai), pasang ProxyFix bila `PROXY_COUNT` > 0, halaman admin di `ADMIN_PATH`, security headers, error JSON untuk `/api/*`, dan rute statis `/page` serta `/tampilan` bila `SERVE_STATIC`. |
| `config.py` | Membaca `.env` (`muat_env()`, tanpa library tambahan), menentukan lokasi file, dan menyimpan semua pengaturan: `SECRET_KEY`, cookie, `ADMIN_PATH`, batas body 16 KB, TTL sesi, batas kiriman, VirusTotal, ClamAV, `PROXY_COUNT`, `SERVE_STATIC`. |
| `db.py` | SQLite: `SKEMA` tabel `scores`, `feedback`, `pengaturan`, dan `log_kejadian`; `init_db()` membuat tabel bila belum ada, `_migrasi()` menambah kolom baru pada database lama, `get_db()` membuka satu koneksi per request. |

### 5.3 `backend/app/simulation/` — lab simulasi

| File | Kegunaan |
|------|----------|
| `routes.py` | Rute `/api/simulation/texts`, `/api/session/*` (next-participant, start, cancel, inspect, download, subscribe, report, leave, ask, preview, decide, hint, finish, result, save, feedback), serta `/api/inspect` dan `/api/hash`. |
| `service.py` | **Inti permainan.** State sesi di memori (`_sesi`, `_hasil`, dijaga lock): `mulai_sesi`, `batalkan_sesi`, `periksa`, `unduh`, `berlangganan`, `tanya`, `coba_buka`, `laporkan`, `tinggalkan_skenario`, `putuskan`, `minta_hint`, `selesaikan`, `ambil_hasil`, `simpan_hasil` (1x), `ambil_data_feedback` (1x). File yang belum diputuskan tidak mengurangi skor dan dihitung terpisah. `SesiError` untuk error 4xx. |
| `scenario.py` | Membaca `skenario.json` dan `teks_umum.json`; `pilih_skenario()` (1 kasus per kategori dengan urutan tetap, lalu mengacak urutan file, email, dan kontak), `versi_publik()` (membuang kunci jawaban dan bukti), `bukti_file()`, `jawaban_orang()`, `ringkasan_bank()`. Rincian acakan: [ATURAN-ACAK.md](ATURAN-ACAK.md). |
| `linux_utils.py` | `sha256sum`, `file --mime-type`, `ls -l`, `stat` terhadap `data/dummy_files/`. Nama berbahaya ditolak, symlink & bukan-file ditolak, `realpath` + `commonpath`, `shell=False` + `--`, environment bersih, timeout 3 detik, keluaran divalidasi. Perintah gagal → `UtilitasLinuxError` (503). Fallback Python berlabel hanya di non-Linux. |

### 5.4 `leaderboard/`, `feedback/`, `scoring/`

| File | Kegunaan |
|------|----------|
| `leaderboard/routes.py` | `GET /api/leaderboard?limit=` dan `GET /api/dashboard-stats`. |
| `leaderboard/repository.py` | Query tabel `scores` (placeholder `?`): nomor peserta, `simpan_skor`, `top_skor`, `statistik_skor`, `skor_admin`, `ringkasan_admin`, `hapus_skor`, `semua_skor`, `hapus_semua_skor`. |
| `feedback/repository.py` | Query tabel `feedback`: `simpan_feedback` (mengembalikan kode `P01`, `P02`, …), `semua_feedback`, `hapus_semua_feedback`, `ke_dict`. |
| `scoring/calculator.py` | `nilai()`: skor awal 100, −20 buka malware, −5 hapus file aman, −5 hint, minimal 0. `kategori_risiko()`: ≤50 TINGGI, 51–80 SEDANG, >80 RENDAH. Juga menilai risiko file untuk pembahasan kasus. |

### 5.5 `backend/app/admin/` — API admin

| File | Kegunaan |
|------|----------|
| `routes.py` | Blueprint `/api/admin`: status, login, logout, feedback, scores, hapus satu skor, summary, system, logs, export, clear. Tidak ada rute buat/ganti/lupa password. Request yang mengubah data wajib membawa token CSRF. Selama penundaan, semua request ditolak `429`. |
| `auth.py` | Logika password admin: PBKDF2-SHA256 200.000 iterasi + salt dari `ADMIN_PASSWORD_HASH` di `.env`, `hmac.compare_digest`, penundaan per IP (blokir di salah ke-35) & penundaan global sementara di `data/admin_lock.json`, sesi 30 menit idle / 8 jam maksimal. |
| `export.py` | SQLite → CSV unduhan (`hasil_<waktu>.csv`, `feedback_user_<waktu>.csv`, `log_kejadian_<waktu>.csv`), setiap sel disanitasi ulang. |

### 5.6 `common/` — alat bantu bersama

| File | Kegunaan |
|------|----------|
| `responses.py` | `sukses()`, `gagal()`, `ambil_json()`: format JSON seragam. |
| `sanitize.py` | `sensor_nama()` (Rohit → `R****T`, idempoten), `bersihkan_masukan()`, `sanitasi_teks_csv()` (saat ekspor, anti CSV injection), `ke_int()`. |
| `kiriman.py` | `cek_batas_kiriman()`: batas request per IP untuk skor, masukan, VirusTotal, cek link, dan pindai → `429`. |
| `waktu.py` | Cap waktu WIB: `cap_waktu()`, `pisah_cap_waktu()`, `cap_waktu_nama_file()`. |

### 5.7 `virustotal/`, `cek_link/`, `pindai/` — pemeriksaan lanjut

| File | Kegunaan |
|------|----------|
| `virustotal/routes.py` | `POST /api/cek/reputasi-file` (dipakai FileMate Check) dan `POST /api/virustotal/lookup` (hasil mentah). |
| `virustotal/service.py` | Mencari hash di VirusTotal; cache dan batas global per proses. Tidak mengirim atau menyimpan isi file. |
| `cek_link/routes.py` | `POST /api/cek/reputasi-link`: gabungan daftar phishing dan umur domain. Link tidak pernah dibuka. |
| `cek_link/daftar_phishing.py` | Mencocokkan link dengan daftar URLhaus/OpenPhish lokal di `data/feed/`. |
| `cek_link/umur_domain.py` | Mencari tanggal pendaftaran domain lewat server RDAP resmi. |
| `pindai/routes.py` | `POST /api/cek/pindai`: menerima bagian file setelah pengguna setuju (maks. 20 MiB, 1–50 bagian). |
| `pindai/clamav.py` | Mengirim bagian file ke ClamAV (`zINSTREAM`) dari memori, tanpa menulis ke disk. |

### 5.8 `log_kejadian/` — log anonim

`catat()` / `catat_aman()` menulis kejadian ke tabel `log_kejadian` tanpa nama, hash, link, atau IP lengkap.
`daftar()` dan `semua()` dipakai halaman admin. Log dibersihkan setelah 30 hari, maksimal 20.000 baris.

### 5.9 `data/`

| File | Kegunaan |
|------|----------|
| `skenario.json` | **Satu-satunya bank soal.** 3 skenario, satu per kategori: 9 file, 4 di antaranya jebakan. Struktur lengkap di [DATA_SCHEMA.md](DATA_SCHEMA.md). |
| `teks_umum.json` | Teks umum simulasi; dikirim lewat `GET /api/simulation/texts`, bukan sebagai file statis. |
| `dummy_files/` | 9 file latihan **aman** (hanya beberapa byte), satu per file skenario, agar `file`, `sha256sum`, `ls -l` bisa dijalankan sungguhan. |
| `buat_dummy.py` | Membuat ulang file dummy sesuai magic bytes, mengatur `chmod 755/644`, lalu menulis hash asli (dan `expectedHash`) ke `skenario.json`. |
| `uji/` | Contoh kasus yang dipakai tes untuk menyamakan hasil Python dan JavaScript. |
| `filemate.db` | (otomatis) Skor, masukan, dan log kejadian. |
| `admin_lock.json` | (otomatis) Status penundaan & blokir login admin. |
| `feed/` | (otomatis) Daftar phishing hasil unduhan dan waktu pembaruannya. |

### 5.10 `page/`, `tampilan/`, dan `admin/` — frontend

| Halaman | Script | Kegunaan |
|---------|--------|----------|
| `index.html` | `team_data.js`, `api.js`, `common.js`, `inspector.js` + lima `*_analyzer.js`, `leaderboard.js` | Beranda, Cek File, Cek Link, papan peringkat. |
| `play.html` | `api.js`, `common.js`, `tampilan_config.js`, `suara.js`, `peta.js`, `workspace_*.js`, `game.js` | Lab simulasi 3 kasus. |
| `result.html` | `team_data.js`, `api.js`, `common.js`, `result.js` | Evaluasi akhir, simpan skor, form masukan. |
| `guide.html` | `team_data.js`, `api.js`, `common.js`, `guide.js` | Panduan mengecek file per sistem operasi. |
| `dashboard.html` | – | Mengalihkan ke `index.html`. |
| `admin/index.html` | `common.js`, `admin/admin.js` | Halaman admin. |

| File | Kegunaan |
|------|----------|
| `js/api.js` | `apiFetchJSON()`, `apiKirimJSON()`, `cekLanjut()`: pembungkus `fetch`; membersihkan data `localStorage` versi lama. |
| `js/common.js` | `escapeHTML`, tema terang/gelap, toast, modal profil tim. |
| `js/team_data.js` | `SATGAS_TEAM` (profil tim). Tidak berisi bank soal. |
| `js/game.js` | Alur simulasi: nama, prolog, peta, membuka kasus, petunjuk, dan selesai. |
| `js/peta.js` | Peta tiga tempat dan benda di dalamnya. |
| `js/workspace_email.js` | Kasus Kantor: aplikasi email. |
| `js/workspace_chat.js` | Kasus Halte: aplikasi chat. |
| `js/workspace_browser.js` | Kasus Kamar: browser, folder Download, dan aplikasi edit video. |
| `js/tampilan_config.js` | Posisi benda di adegan dan teks UI umum. |
| `js/suara.js` | Efek suara simulasi. |
| `js/inspector.js` | FileMate Check: Cek File, Cek Link, SHA-256, dan tahap lanjut. |
| `js/pe_analyzer.js`, `digital_signature_analyzer.js`, `metadata_analyzer.js`, `extended_format_analyzer.js`, `static_threat_analyzer.js` | Membaca struktur file untuk "Detail teknis". Bukan penentu skor. Rinciannya di [SCANNER.md](SCANNER.md). |
| `js/risk_assessment.js` | `assessFileRisk()`: hanya dipakai tes, tidak dimuat halaman mana pun. |
| `js/leaderboard.js` | Merender papan peringkat dari server. |
| `js/result.js` | Mengambil hasil, menyimpan skor 1x, mengirim masukan 1x. |
| `js/guide.js` | Tab sistem operasi, salin perintah, dan daftar isi panduan. |
| `css/base.css`, `components.css`, `pages.css` | Variabel tema & tipografi; komponen; gaya per halaman. |
| `css/peta.css`, `workspace_email.css`, `workspace_chat.css`, `workspace_browser.css` | Gaya peta dan tiap kasus. |
| `admin/admin.js`, `admin/admin.css` | Logika dan gaya halaman admin. |

### 5.11 `sprint_logic/` — versi CLI

| File | Kegunaan |
|------|----------|
| `Logika_Python.py` | Menu terminal: Cek File, Cek Link, Mulai Simulasi, dan Panduan. |
| `algoritma.py` | Fungsi murni: skor, kategori risiko, aturan terlemah, risiko file, dan risiko link. |

### 5.12 `tests/` dan `docs/`

`tests/` berisi 17 berkas tes Python dan 9 berkas tes JavaScript. Isi dan jumlahnya ada di [TESTING.md](TESTING.md).

| File | Kegunaan |
|------|----------|
| `docs/ARCHITECTURE.md` | Dokumen ini. |
| `docs/API_CONTRACT.md` | Semua endpoint + contoh request/respons. |
| `docs/DATA_SCHEMA.md` | Struktur `skenario.json`, tabel SQLite, state sesi, ekspor CSV. |
| `docs/SECURITY.md` | Model ancaman, kontrol keamanan (bahan sidang DKS), celah yang diketahui. |
| `docs/SCANNER.md` | Format file yang dibaca FileMate Check dan batasannya. |
| `docs/TESTING.md` | Cara menjalankan tes, uji API manual, uji keamanan, checklist user testing. |
| `docs/PSEUDOCODE.md` | Alur logika program dalam bentuk pseudocode. |
| `docs/PANDUAN_KONFIGURASI.md` | Pengaturan lewat `.env`. |
| `docs/ATURAN-ACAK.md` | Bagian simulasi yang diacak dan yang tetap. |
| `docs/SKENARIO-ANCAMAN.md` | Sumber dan alasan tiap kasus. |
| `docs/FILEMATE-CHECK-V2.md` | Aturan penilaian FileMate Check. |
| `docs/FORMAT-UJI-PENGGUNA.md` | Format pencatatan uji pengguna. |

---

## 6. Alur data

### 6.1 Alur bermain (game.js, workspace_*.js, result.js)

Kunci jawaban dan skor hanya ada di server. Browser mengirim **pilihan** pemain ("file X dihapus"),
tidak pernah mengirim **hasil** ("skor saya 100"). Yang disimpan browser hanya tema, ID sesi, dan nama panggilan.

```
play.html (game.js + workspace_*.js)
GET  /api/simulation/texts        → teks umum simulasi
GET  /api/session/next-participant → pratinjau nomor peserta
POST /api/session/start           → session_id + 3 kasus TANPA kunci jawaban
POST /api/session/<sid>/inspect   {file_id, tool: properti|sumber|hash} → fakta 1 file
POST /api/session/<sid>/ask       {scenario_id, person_id, choice} → jawaban orang (Kantor, Halte)
POST /api/session/<sid>/report    {file_id} → lapor tanpa memilih open/delete (Kantor, Halte)
POST /api/session/<sid>/preview   {file_id} → apakah file minta dipasang (Halte)
POST /api/session/<sid>/download  {file_id} → tandai file diunduh (Kamar)
POST /api/session/<sid>/subscribe {scenario_id} → pilih berlangganan (Kamar)
POST /api/session/<sid>/decide    {file_id, action: open|delete}
                                  → benar/salah, skor berjalan; pembahasan saat 1 kasus selesai
POST /api/session/<sid>/leave     {scenario_id} → tutup kasus; file yang belum diputuskan tidak dianggap dibuka
POST /api/session/<sid>/hint      {scenario_id} → teks hint (−5, sekali per kasus)
POST /api/session/<sid>/cancel    → pemain keluar sebelum selesai; nomor peserta dilepas
POST /api/session/<sid>/finish    → skor akhir, kesalahan per jenis, riwayat

result.html (result.js)
GET  /api/session/<sid>/result    → hasil untuk ditampilkan
POST /api/session/<sid>/save      {username} → simpan 1x ke tabel scores (skor dari server, batas per IP)
POST /api/session/<sid>/feedback  {message}  → simpan 1x ke tabel feedback (inisial & skor dari sesi)
```

### 6.2 Alur lain

- **Cek File, tahap 1 (di browser)**: nama, jenis asli, dan sumber file dinilai di browser. SHA-256 dihitung dengan `crypto.subtle` sampai 200 MB, lalu per 1 MB sampai 2 GB. File di atas 2 GB tidak dihitung kodenya.
- **Cek File, tahap 2**: setelah tombol ditekan, SHA-256 dikirim ke `POST /api/cek/reputasi-file` → VirusTotal. Minimal 5 mesin harus menandai malware agar disebut terdeteksi. Isi file tidak dikirim.
- **Cek File, tahap 3**: untuk program, skrip, arsip berisi program, atau dokumen bermakro sampai 20 MB. Setelah pengguna setuju, bagian berisiko dikirim ke `POST /api/cek/pindai` → ClamAV, diproses di memori, lalu dibuang.
- **Cek Link**: tahap 1 menilai alamatnya di browser. Tahap 2 mengirim host dan path (tanpa query) ke `POST /api/cek/reputasi-link` → daftar URLhaus/OpenPhish lokal dan umur domain RDAP. Link tidak dibuka.
- **Leaderboard**: `index.html` → `GET /api/leaderboard` → `top_skor()` (urut skor tertinggi, lalu waktu tercepat).
- **Statistik publik**: `GET /api/dashboard-stats` masih tersedia, tetapi tidak dipakai halaman mana pun. Ringkasan admin memakai `/api/admin/summary`.
- **Inspeksi file dummy**: `GET /api/inspect?file=` dan `GET /api/hash?file=` → perintah Linux asli terhadap `data/dummy_files/` (fallback Python di Windows). Belum dipanggil frontend.
- **Admin**: buka `/<ADMIN_PATH>/` → `GET /api/admin/status` → `login` (SHA-256 password) → cookie sesi + token CSRF → baca data, unduh CSV, hapus data → `logout`. Buat / ganti / lupa password: `python backend/atur_password_admin.py` di server (tidak ada di web).

---

## 7. Daftar endpoint

| Metode | Endpoint | File rute | Dipakai frontend |
|--------|----------|-----------|------------------|
| GET | `/api/simulation/texts` | `simulation/routes.py` | `game.js` |
| GET | `/api/session/next-participant` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/start` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/cancel` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/inspect` | `simulation/routes.py` | `workspace_*.js` |
| POST | `/api/session/<sid>/decide` | `simulation/routes.py` | `workspace_*.js` |
| POST | `/api/session/<sid>/leave` | `simulation/routes.py` | `workspace_*.js` |
| POST | `/api/session/<sid>/ask` | `simulation/routes.py` | `workspace_email.js`, `workspace_chat.js` |
| POST | `/api/session/<sid>/report` | `simulation/routes.py` | `workspace_email.js`, `workspace_chat.js` |
| POST | `/api/session/<sid>/preview` | `simulation/routes.py` | `workspace_chat.js` |
| POST | `/api/session/<sid>/download` | `simulation/routes.py` | `workspace_browser.js` |
| POST | `/api/session/<sid>/subscribe` | `simulation/routes.py` | `workspace_browser.js` |
| POST | `/api/session/<sid>/hint` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/finish` | `simulation/routes.py` | `game.js` |
| GET | `/api/session/<sid>/result` | `simulation/routes.py` | `result.js` |
| POST | `/api/session/<sid>/save` | `simulation/routes.py` | `result.js` |
| POST | `/api/session/<sid>/feedback` | `simulation/routes.py` | `result.js` |
| GET | `/api/inspect?file=` | `simulation/routes.py` | – |
| GET | `/api/hash?file=` | `simulation/routes.py` | – |
| GET | `/api/leaderboard` | `leaderboard/routes.py` | `leaderboard.js` |
| GET | `/api/dashboard-stats` | `leaderboard/routes.py` | – |
| POST | `/api/cek/reputasi-file` | `virustotal/routes.py` | `inspector.js` |
| POST | `/api/virustotal/lookup` | `virustotal/routes.py` | – |
| POST | `/api/cek/reputasi-link` | `cek_link/routes.py` | `inspector.js` |
| POST | `/api/cek/pindai` | `pindai/routes.py` | `inspector.js` |
| GET/POST | `/api/admin/status`, `login`, `logout` | `admin/routes.py` | `admin/admin.js` |
| GET | `/api/admin/feedback`, `scores`, `summary`, `system`, `logs`, `export/<jenis>` (wajib login) | `admin/routes.py` | `admin/admin.js` |
| POST | `/api/admin/clear/<jenis>` (wajib login + CSRF) | `admin/routes.py` | `admin/admin.js` |
| DELETE | `/api/admin/scores/<id>` (wajib login + CSRF) | `admin/routes.py` | `admin/admin.js` |

Format respons: sukses `{"status":"ok","data":...}`, gagal `{"status":"error","message":"..."}`
(kecuali `/api/leaderboard` dan `/api/dashboard-stats` yang mengembalikan JSON langsung).
Detail tiap endpoint: [API_CONTRACT.md](API_CONTRACT.md).

---

## 8. Penyimpanan data

| Tempat | Isi | Ditulis oleh |
|--------|-----|--------------|
| `data/filemate.db` → tabel `scores` | Papan peringkat (nomor peserta, nama tersensor, skor, durasi, kategori, aturan terlewat, jebakan dibuka, cap waktu) | `leaderboard/repository.py` |
| `data/filemate.db` → tabel `feedback` | Masukan responden (inisial, skor, pesan, cap waktu) | `feedback/repository.py` |
| `data/filemate.db` → tabel `log_kejadian` | Log anonim, 30 hari terakhir | `log_kejadian/__init__.py` |
| `data/filemate.db` → tabel `pengaturan` | Penghitung peserta versi lama, tidak dipakai lagi | – |
| Memori proses (`_sesi`, `_hasil`) | State sesi simulasi (TTL 1 jam, maks 500) | `simulation/service.py` — wajib **1 worker** |
| Memori proses (`_riwayat`) | Hitungan request per IP | `common/kiriman.py` |
| Memori proses (cache) | Hasil VirusTotal dan umur domain | `virustotal/service.py`, `cek_link/umur_domain.py` |
| `data/admin_lock.json` | Status penundaan & blokir login admin | `admin/auth.py` |
| `data/feed/` | Daftar phishing URLhaus dan OpenPhish | `backend/perbarui_daftar_phishing.py` |
| `.env` (tidak di-commit) | Pengaturan dan rahasia server, dijelaskan di [PANDUAN_KONFIGURASI.md](PANDUAN_KONFIGURASI.md) | manual / `atur_password_admin.py` |
| `localStorage` browser | Tema, nama panggilan, ID sesi | frontend |

CSV **tidak lagi dipakai sebagai penyimpanan**. CSV hanya dibuat saat admin mengunduhnya
(`admin/export.py`). Detail kolom: [DATA_SCHEMA.md](DATA_SCHEMA.md).

---

## 9. Kontrol keamanan

| Ancaman | Kontrol | Lokasi |
|---------|---------|--------|
| Kunci jawaban bocor | `versi_publik()` membuang field rahasia; bukti dikirim per file saat dicek | `simulation/scenario.py`, `service.py` |
| Skor palsu dari browser | Skor dihitung server; keputusan dikunci 1x; `/api/submit-*` dihapus | `simulation/service.py` |
| Spam skor/feedback | `SUBMIT_BATAS_PER_IP` per `SUBMIT_JENDELA_DETIK` (bawaan 5 / 10 menit) | `common/kiriman.py` |
| Penyalahgunaan cek lanjut | Batas per IP dan batas proses bersamaan untuk VirusTotal, cek link, dan pindai | `virustotal/`, `cek_link/`, `pindai/` |
| Path traversal (`../../.env`) | Nama ber-`/`, `\`, NUL, karakter kontrol ditolak; `realpath` + `commonpath`; symlink ditolak | `simulation/linux_utils.py` |
| Command injection | `subprocess.run([...], shell=False)` + `--`, environment bersih, timeout 3 detik | `simulation/linux_utils.py` |
| SQL injection | Query berparameter `?`, constraint `CHECK` | `*/repository.py`, `db.py` |
| XSS | `escapeHTML()` di frontend, `sensor_nama()` membuang karakter berbahaya | `common.js`, `common/sanitize.py` |
| CSV injection | Awalan `= + - @ \|` diberi `'` saat ekspor | `common/sanitize.py`, `admin/export.py` |
| Privasi nama | Sensor `R****T` dan nomor peserta | `sensor_nama()` |
| Halaman admin ditemukan orang lain | Hanya ada di `ADMIN_PATH`; kosong berarti halaman mati | `__init__.py`, `config.py` |
| Brute force admin | Penundaan bertahap per IP (blokir di salah ke-35) & global (sementara), PBKDF2 + `compare_digest`, tidak ada ganti/reset password lewat web | `admin/auth.py` |
| Pembajakan sesi / CSRF admin | Token CSRF untuk request tulis; cookie HttpOnly, SameSite=Strict, Secure (opsional), idle 30 menit | `config.py`, `admin/` |
| IP palsu di balik proxy | ProxyFix sesuai `PROXY_COUNT` | `__init__.py` |
| Clickjacking / MIME sniffing | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | `__init__.py` |
| DoS sederhana | Body maks 16 KB (pindai 21 MiB), maks 500 sesi aktif, file dummy maks 50 MB | `config.py`, `pindai/routes.py`, `linux_utils.py` |

Penjelasan lengkap untuk sidang: [SECURITY.md](SECURITY.md).

---

## 10. Keputusan desain

| Keputusan | Alasan | Konsekuensi |
|-----------|--------|-------------|
| **Satu server** (`backend/`). Server CSV lama (`app.py` + `core/`) digabung ke sini pada 01/12/2026 | Dua server membuat data terpecah (CSV vs SQLite) dan kode dobel | Semua fitur, tes, dan dokumen mengacu ke satu kode |
| Pola `routes → logika → repository` per fitur (blueprint) | Mudah dibedah: tiap file punya satu tugas | Untuk satu alur kadang perlu membuka 2–3 file |
| SQLite, bukan CSV / MySQL | Aman untuk multi-thread, query berparameter, nol konfigurasi | CSV hanya untuk ekspor |
| Skor hanya dihitung server | Skor dari browser bisa dipalsukan | Game wajib dijalankan lewat server |
| State sesi & batas kiriman di memori proses | Sederhana, tanpa Redis | Gunicorn **wajib 1 worker** (boleh banyak thread); hilang saat restart |
| Logika admin terpisah dari rute (`auth.py` vs `routes.py`) | Logika keamanan bisa diuji tanpa HTTP | – |
| Fallback Python untuk perintah Linux hanya di non-Linux | Tim mengembangkan di Windows; di Linux kegagalan harus jujur | Kolom `engine` menunjukkan mesin yang dipakai |
| Format respons `{status, data}` / `{status, message}` | Penanganan error di frontend cukup di satu tempat | `/leaderboard` & `/dashboard-stats` tetap JSON langsung |

---

## 11. Status pekerjaan

Tanda: ✅ selesai, ⬜ belum. Saat menyelesaikan pekerjaan, ubah ⬜ menjadi ✅ dan tulis tanggalnya.

| Pekerjaan | Status |
|-----------|--------|
| Frontend halaman, CSS, JS dipecah per fungsi | ✅ 14/10/2026 |
| Dokumentasi `docs/` | ✅ 14/11/2026 |
| Migrasi penilaian dari browser ke server (`game.js`, `result.js`, `leaderboard.js`, `admin.js`) | ✅ 16/11/2026 |
| Keamanan login admin bertahap (password cadangan di `.env`, ProxyFix, penundaan per IP & global) | ✅ 18/11/2026 |
| Sinkronisasi backend ↔ frontend + `tests/test_sinkron_frontend.py` | ✅ 21/11/2026 |
| `README.md` | ✅ |
| Cap waktu WIB di penyimpanan & ekspor CSV | ✅ 01/12/2026 |
| Bank soal 10 skenario + 47 file dummy | ✅ 01/12/2026 |
| **Penyatuan backend**: `app.py` + `core/` digabung ke `backend/`, penyimpanan CSV diganti SQLite | ✅ 01/12/2026 |
| Tes Linux asli tanpa skip (bukti untuk dosen, dijalankan di server Linux) | ⬜ |
| Hapus `tampilan/css/style.css` (CSS lama, tidak dimuat halaman mana pun) | ✅ 01/12/2026 |
| Pakai `/api/inspect` & `/api/hash` di frontend | ⬜ |
| Content-Security-Policy (SECURITY.md K-07) | ⬜ |
| Menyimpan contoh berkas deploy (Docker, Nginx) di repo; sekarang hanya ada di panduan tim | ⬜ |
| Tes login dari `.env`, blokir IP, kunci global sementara, skrip `atur_password_admin.py` | ✅ |
| `CHANGELOG.md` | ⬜ |

Rencana lama yang **sengaja tidak dipakai** (supaya tidak dikerjakan ulang):

| Rencana awal | Keputusan |
|--------------|-----------|
| `frontend/pages/`, `frontend/assets/` | Tetap `page/`, `tampilan/`, `admin/` |
| `database/schema.sql` | Skema ada di `backend/app/db.py` (`SKEMA`) |
| `scripts/init_db.py`, `scripts/export_csv.py` | Tabel dibuat otomatis oleh `init_db()`; ekspor lewat halaman admin |
| `scripts/buat_dummy.py` | Tetap di `data/buat_dummy.py`, di samping data yang dibuatnya |
| `data/exports/hasil.csv`, `feedback_user.csv` | CSV dibuat saat diunduh, tidak disimpan di server |
| `ADMIN_PIN` di `.env` | Diganti password admin (`ADMIN_PASSWORD_HASH` di `.env`) |

---

## 12. Riwayat perubahan

Ringkasan saja; detail tiap langkah ada di riwayat git.

| Tanggal | Perubahan | Alasan |
|---------|-----------|--------|
| 14/11/2026 | `docs/` dibuat; `backend/` terstruktur (blueprint + SQLite) disiapkan di samping `app.py` | Persiapan deploy |
| 16/11/2026 | **Migrasi JS → server.** `game.js`, `result.js`, `leaderboard.js`, `admin.js` memakai API. `SCENARIO_BANK` dihapus dari browser. `GET /api/start-session` dihapus | Kunci jawaban & skor tidak bisa lagi dicontek atau dipalsukan lewat DevTools |
| 18/11/2026 | Password cadangan pindah ke `.env`, ProxyFix, penundaan login per IP & global, batas password cadangan, sesi admin kedaluwarsa | Mencegah brute force dan pemalsuan IP |
| 21/11/2026 | Sinkronisasi backend ↔ frontend, `linux_utils.py` ditulis ulang mengikuti tes, file dummy dilengkapi, tes sinkronisasi ditambah | Kedua server menjawab sama untuk frontend |
| 01/12/2026 | `/api/submit-score` & `/api/submit-feedback` dihapus permanen; cap waktu WIB (`common/waktu.py`); bank soal 10 skenario / 47 file | Skor hanya lewat sesi; data ekspor mencatat jam & tanggal |
| 01/12/2026 | **Penyatuan backend.** `app.py` dihapus; modul `core/` yang masih dibutuhkan dipindah (`admin_auth.py` → `admin/auth.py`, `linux_utils.py` → `simulation/linux_utils.py`, `proxy.py` → `__init__.py`, `env.py` → `config.py`, `atur_password_cadangan.py` → `backend/`); `core/algorithms.py` & `core/admin_data.py` (versi CSV) dihapus karena sudah ada padanannya di `backend/`; CSV lama & impor CSV dihapus; dokumen arsitektur & panduan digabung | Satu sumber kode & data, struktur lebih mudah dibaca |
| 02/12/2026 | **Perapian frontend.** `common.js` (±1000 baris) dipecah: `common.js` (semua halaman), `dashboard.js`, `guide.js`, `forensic_desk.js`; `scenario_data.js` diganti nama `team_data.js`; `atur_password_cadangan.py` memakai `buat_recovery_hash` dari `admin/auth.py` (bukan salinan) | Tiap halaman hanya memuat kode yang dipakainya; iterasi PBKDF2 tidak bisa lagi berbeda antara skrip & server |
| 02/12/2026 | **Password admin hanya diatur di server.** Hash password admin pindah ke `ADMIN_PASSWORD_HASH` di `.env` (diatur sekali lewat `python backend/atur_password_admin.py`, berlaku di semua server yang memakai `.env` yang sama). Rute `setup`, `recovery`, `reset` dan password cadangan (`ADMIN_RECOVERY_HASH`) dihapus; web hanya menampilkan form login. Salah ke-35 dari satu IP → IP diblokir sampai skrip dijalankan; kunci global jadi penundaan sementara (tidak pernah permanen) | Password tidak perlu dibuat ulang tiap deploy; orang tanpa akses server tidak bisa mengganti password; penyerang tidak bisa mengunci admin selamanya |

---

## 13. Cara menjalankan

```bash
# Butuh Python 3.12 atau lebih baru
pip install -r backend/requirements.txt

# Server (pengembangan)
python backend/wsgi.py                  # → http://127.0.0.1:5000 (berakhir di /page/index.html)

# Server (di dalam container Docker, Nginx menyajikan frontend)
SERVE_STATIC=0 gunicorn --chdir backend -w 1 --threads 4 wsgi:app

# Utilitas
python backend/atur_password_admin.py      # atur / ganti / lupa password admin & SECRET_KEY di .env
python backend/perbarui_daftar_phishing.py # unduh daftar phishing untuk Cek Link
python data/buat_dummy.py                  # buat ulang file dummy + hash dari skenario.json
python -m unittest discover -s tests -v    # semua tes Python
node --test tests/*.test.js                # semua tes JavaScript
```

---

## 14. Penanggung jawab (PIC)

| Area | File utama | PIC |
|------|-----------|-----|
| Project leader, frontend, UI/UX, panduan | `page/`, `tampilan/`, `admin/` | Muhammad Fardan |
| Skenario & data dummy | `data/skenario.json`, `data/buat_dummy.py`, `backend/app/simulation/scenario.py` | Rohit Al Bukhori |
| Backend, scoring, sanitasi, API, auth admin | `backend/app/` (kecuali `linux_utils.py`) | Kaysan Nawfal |
| Utilitas Linux, server, Docker, Nginx | `backend/app/simulation/linux_utils.py`, panduan Nginx tim | Muhamad Yazid Firdaus |

Panduan tugas per anggota, daftar tugas, panduan Nginx, dan panduan password admin dibagikan langsung ke masing-masing anggota, tidak disimpan di repo.
