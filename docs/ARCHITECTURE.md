# Arsitektur FileMate — Safe Download Advisor

> Tim Satgas Salah Download — Kelompok 6 RKS Polibatam
>
> Dokumen ini menggabungkan tiga dokumen lama: `Arsitektur_Filemate_v1.0.md` (kegunaan tiap file),
> `Arsitektur_File_Folder.md` (rencana & progres), dan `docs/ARCHITECTURE.md` versi lama.
> Isinya menggambarkan kode yang **benar-benar ada** per **22/12/2026**.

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

FileMate adalah web edukasi keamanan siber berbentuk **lab simulasi unduhan**. Pengguna menghadapi
3 kasus acak (SPOOFING, HASH, FATIGUE) berisi file "unduhan" dummy, memeriksa setiap file (ekstensi
asli, magic bytes, permission, SHA-256), lalu memutuskan **buka** atau **hapus**. Hasilnya berupa
skor, kategori risiko, papan peringkat anonim, dan masukan pengguna.

Sistem terdiri dari dua bagian:

- **Frontend** (`page/`, `tampilan/`, `image/`): tampilan dan interaksi. Tidak menyimpan kunci jawaban atau skor.
- **Backend** (`backend/`): **satu** server Flask. Memegang kunci jawaban, menghitung skor, menyimpan
  data ke SQLite, dan mengurus menu admin.

| Fitur | Halaman | Keterangan |
|-------|---------|------------|
| Ikhtisar / dashboard | `page/dashboard.html` | Halaman pembuka (redirect dari `/`), statistik bank skenario & sesi |
| Beranda + scanner lokal | `page/index.html` | Scanner file milik pengguna di browser (tidak diunggah) + papan peringkat |
| Lab simulasi | `page/play.html` | 3 kasus, X-Ray Inspect, Cek SHA-256, hint, ending |
| Evaluasi akhir | `page/result.html` | Skor, kategori risiko, diagnosis, simpan skor, form masukan |
| Panduan | `page/guide.html` | Modul verifikasi file (perintah Linux/Windows/macOS) |
| Menu Satgas (admin) | Semua halaman, `Ctrl + Shift + L` | Login, lihat masukan, reset data, unduh CSV |

---

## 2. Teknologi

| Lapisan | Teknologi | Lokasi |
|---------|-----------|--------|
| Frontend | HTML + CSS + JavaScript vanilla (tanpa framework) | `page/`, `tampilan/`, `image/` |
| Backend | Python 3.10+ dan Flask 3 (application factory + blueprint) | `backend/` |
| Penyimpanan | SQLite (`data/filemate.db`) + file JSON untuk admin | `data/` |
| Utilitas OS | `sha256sum`, `file --mime-type`, `ls -l`, `stat` (fallback Python di non-Linux) | `backend/app/simulation/linux_utils.py` |
| Produksi (rencana) | Nginx + Gunicorn (1 worker) + systemd, Cloudflare | [NGINX_KEAMANAN_ADMIN.md](NGINX_KEAMANAN_ADMIN.md) |
| Dependensi | `Flask>=3.0,<4.0`, `gunicorn>=22.0` (non-Windows) | `backend/requirements.txt` |

---

## 3. Diagram komponen

```
┌──────────────────────────────── BROWSER ─────────────────────────────────┐
│ page/*.html + tampilan/css/*.css + tampilan/js/*.js                       │
│   game.js        → /api/session/*         (soal & penilaian di server)    │
│   result.js      → /api/session/<sid>/result, /save, /feedback            │
│   leaderboard.js → GET /api/leaderboard                                   │
│   dashboard.js   → GET /api/dashboard-stats                               │
│   admin.js       → /api/admin/*           (menu Satgas, cookie sesi)      │
│   inspector.js   → scanner lokal, file TIDAK dikirim ke server            │
└──────────────────────────────────┬───────────────────────────────────────┘
                                   │ fetch() JSON lewat api.js
                    ┌──────────────▼───────────────┐
                    │ (produksi) Cloudflare → Nginx │  real_ip, limit_req
                    └──────────────┬───────────────┘
                                   ▼
┌────────────── backend/wsgi.py → create_app() di backend/app/ ─────────────┐
│ config.py    .env + semua pengaturan     __init__.py  ProxyFix, header,   │
│                                                       error JSON, statis  │
│ simulation/  routes → service (sesi & skor) → scenario (bank soal)        │
│              linux_utils (sha256sum, file, ls, stat)                      │
│ leaderboard/ routes → repository (tabel scores)                           │
│ admin/       routes → auth (password & penundaan) · export (CSV unduhan)  │
│ feedback/    repository (tabel feedback)                                  │
│ scoring/     calculator (nilai, kategori risiko)                          │
│ common/      responses · sanitize · kiriman (batas per IP) · waktu        │
└───────┬──────────────────────────┬──────────────────────────┬────────────┘
        ▼                          ▼                          ▼
 data/filemate.db           data/skenario.json         data/admin_lock.json
 (scores, feedback)         data/dummy_files/ (baca)   data/admin_lock.json, .env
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
│   ├── atur_password_admin.py ← skrip server: atur/ganti/lupa password admin (.env) & buka blokir
│   ├── requirements.txt
│   └── app/
│       ├── __init__.py           ← create_app(): merakit server
│       ├── config.py             ← baca .env, lokasi file, semua pengaturan
│       ├── db.py                 ← SQLite: skema tabel + koneksi
│       ├── simulation/           ← routes.py, service.py, scenario.py, linux_utils.py
│       ├── leaderboard/          ← routes.py, repository.py
│       ├── feedback/             ← repository.py
│       ├── admin/                ← routes.py, auth.py, export.py
│       ├── virustotal/            ← routes.py, service.py (lookup hash-only)
│       ├── scoring/              ← calculator.py
│       └── common/               ← responses.py, sanitize.py, kiriman.py, waktu.py
│
├── data/                         ← data server (TIDAK disajikan ke browser)
│   ├── skenario.json             ← bank soal, satu-satunya sumber soal
│   ├── dummy_files/              ← 47 file latihan aman
│   ├── buat_dummy.py             ← pembuat ulang file dummy + hash
│   └── (dibuat otomatis, tidak di-commit) filemate.db, admin_lock.json
│
├── page/                         ← 5 halaman HTML
├── tampilan/                     ← css/ dan js/
├── image/                        ← logo
├── tests/                        ← Python backend tests + JavaScript scanner/analyzer tests
└── docs/                         ← dokumentasi arsitektur, API, keamanan, scanner, dan pengujian
```

---

## 5. Kegunaan setiap file

### 5.1 `backend/` — titik masuk

| File | Kegunaan |
|------|----------|
| `wsgi.py` | Titik masuk server. Pengembangan: `python backend/wsgi.py` (http://127.0.0.1:5000). Produksi: `gunicorn --chdir backend -w 1 --threads 4 wsgi:app`. Mode debug hanya jika `FLASK_DEBUG=1`. |
| `atur_password_admin.py` | Skrip CLI di server, satu-satunya cara membuat / mengganti / me-reset password admin: password diketik tersembunyi (min. 8 karakter) + konfirmasi, hash PBKDF2-nya disimpan ke `ADMIN_PASSWORD_HASH` di `.env`, `SECRET_KEY` acak ditambahkan bila belum ada, dan semua penundaan/blokir login dihapus. `--buka-kunci` hanya membuka blokir. Fungsi hash diambil dari `app/admin/auth.py`; aplikasi Flask tidak dijalankan. |
| `requirements.txt` | Flask 3.x dan gunicorn (hanya non-Windows). |

### 5.2 `backend/app/` — inti aplikasi

| File | Kegunaan |
|------|----------|
| `__init__.py` | `create_app()`: muat `Config`, `init_db()`, daftarkan blueprint simulation, leaderboard, admin, dan VirusTotal, pasang ProxyFix bila `PROXY_COUNT` > 0, security headers, error JSON untuk `/api/*`, dan rute statis `/page`, `/tampilan`, `/image` bila `SERVE_STATIC`. |
| `config.py` | Membaca `.env` (`muat_env()`, tanpa library tambahan), menentukan lokasi file (`ROOT_DIR`, `DATA_DIR`, `DUMMY_DIR`, `DB_PATH`, `SKENARIO_PATH`), dan menyimpan semua pengaturan, termasuk `SECRET_KEY`, cookie, batas body 16 KB, TTL sesi/cache, batas kiriman/lookup, `VIRUSTOTAL_API_KEY`, `PROXY_COUNT`, dan `SERVE_STATIC`. |
| `db.py` | SQLite: `SKEMA` tabel `scores` & `feedback`, `init_db()` membuat tabel bila belum ada, `get_db()` membuka satu koneksi per request. |

### 5.3 `backend/app/simulation/` — lab simulasi

| File | Kegunaan |
|------|----------|
| `routes.py` | Rute `/api/session/*` (start, inspect, decide, hint, finish, result, save, feedback) serta `/api/inspect` dan `/api/hash`. |
| `service.py` | **Inti permainan.** State sesi di memori (`_sesi`, `_hasil`, dijaga lock): `mulai_sesi`, `periksa`, `putuskan`, `minta_hint`, `selesaikan` (skor akhir, kesalahan per jenis SPOOFING/HASH/FATIGUE/IMPULSIVE, riwayat), `ambil_hasil`, `simpan_hasil` (1x), `ambil_data_feedback` (1x). `SesiError` untuk error 4xx. |
| `scenario.py` | Membaca `skenario.json`; `pilih_skenario()` (1 acak per kategori, urutan kasus & file diacak), `versi_publik()` (membuang kunci jawaban), `ringkasan_bank()` (statistik dashboard). |
| `linux_utils.py` | `sha256sum`, `file --mime-type`, `ls -l`, `stat` terhadap `data/dummy_files/`. Nama berbahaya ditolak, symlink & bukan-file ditolak, `realpath` + `commonpath`, `shell=False` + `--`, environment bersih, timeout 3 detik, keluaran divalidasi. Perintah gagal → `UtilitasLinuxError` (503). Fallback Python berlabel hanya di non-Linux. |

### 5.4 `leaderboard/`, `feedback/`, `scoring/`

| File | Kegunaan |
|------|----------|
| `leaderboard/routes.py` | `GET /api/leaderboard?limit=` dan `GET /api/dashboard-stats`. |
| `leaderboard/repository.py` | Query tabel `scores` (placeholder `?`): `simpan_skor`, `top_skor`, `statistik_skor`, `semua_skor`, `hapus_semua_skor`. |
| `feedback/repository.py` | Query tabel `feedback`: `simpan_feedback` (mengembalikan kode `P01`, `P02`, …), `semua_feedback`, `hapus_semua_feedback`, `ke_dict`. |
| `scoring/calculator.py` | `nilai()`: skor awal 100, −15 buka malware, −5 hapus file aman, −5 hint, minimal 0. `kategori_risiko()`: ≤50 TINGGI, 51–80 SEDANG, >80 RENDAH. |

### 5.5 `admin/` — menu Satgas

| File | Kegunaan |
|------|----------|
| `routes.py` | Blueprint `/api/admin`: status, login, logout, feedback, export, clear (tidak ada rute buat/ganti/lupa password). Selama penundaan, semua request ditolak `429`. |
| `auth.py` | Logika password admin (murni Python): PBKDF2-SHA256 200.000 iterasi + salt dari `ADMIN_PASSWORD_HASH` di `.env`, `hmac.compare_digest`, penundaan per IP (blokir di salah ke-35) & penundaan global sementara di `data/admin_lock.json`, sesi 30 menit idle / 8 jam maksimal. |
| `export.py` | SQLite → CSV unduhan (`hasil_<waktu>.csv`, `feedback_user_<waktu>.csv`), setiap sel disanitasi ulang. |

### 5.6 `common/` — alat bantu bersama

| File | Kegunaan |
|------|----------|
| `responses.py` | `sukses()`, `gagal()`, `ambil_json()`: format JSON seragam. |
| `sanitize.py` | `sensor_nama()` (Rohit → `R****T`, idempoten), `sanitasi_teks_csv() (saat ekspor)` (anti-XSS & CSV injection), `ke_int()`. |
| `kiriman.py` | Batas simpan skor & feedback per IP (`cek_batas_kiriman` → `429`), `MAKS_PANJANG_PESAN = 300`. |
| `waktu.py` | Cap waktu WIB: `cap_waktu()`, `pisah_cap_waktu()`, `cap_waktu_nama_file()`. |

### 5.7 `backend/app/virustotal/` — reputasi eksternal berbasis hash

| File | Kegunaan |
|------|----------|
| `routes.py` | `POST /api/virustotal/lookup`; validasi satu hash SHA-256 dan menerapkan rate limit per IP. |
| `service.py` | Mengirim GET ke VirusTotal API v3 dengan key server-side, timeout, cache TTL terbatas, dan pemetaan status reputasi; tidak menerima/mengunggah file. |

### 5.8 `data/`

| File | Kegunaan |
|------|----------|
| `skenario.json` | **Satu-satunya bank soal.** SPOOFING 4, HASH 3, FATIGUE 3 skenario (47 file, 23 malware). Struktur lengkap di [DATA_SCHEMA.md](DATA_SCHEMA.md). |
| `dummy_files/` | 47 file latihan **aman** (hanya header beberapa byte), satu per file skenario, agar `file`, `sha256sum`, `ls -l` bisa dijalankan sungguhan. |
| `buat_dummy.py` | Membuat ulang file dummy sesuai magic bytes, mengatur `chmod 755/644`, lalu menulis hash asli (dan `expectedHash`) ke `skenario.json`. |
| `filemate.db` | (otomatis) Skor & feedback. |
| `admin_lock.json` | (otomatis) Status penundaan & blokir login admin. |

### 5.9 `page/` dan `tampilan/` — frontend

Semua halaman memuat `base.css`, `components.css`, `pages.css` dan script `team_data.js`,
`api.js`, `common.js`, `admin.js`, ditambah script khusus halaman:

| Halaman | Script khusus | Kegunaan |
|---------|---------------|----------|
| `dashboard.html` | `dashboard.js` | Ikhtisar & statistik (`/api/dashboard-stats`). Halaman awal. |
| `index.html` | `inspector.js`, `risk_assessment.js`, `leaderboard.js` | Beranda: scanner lokal, penilaian risiko yang explainable, lookup reputasi hash opt-in, dan papan peringkat. |
| `play.html` | `forensic_desk.js`, `game.js` | Lab simulasi 3 kasus. |
| `result.html` | `result.js` | Evaluasi akhir, simpan skor, form masukan. |
| `guide.html` | `guide.js` | Panduan verifikasi + generator perintah per OS. |

| File | Kegunaan |
|------|----------|
| `js/api.js` | `apiFetchJSON()` & `apiKirimJSON()`: pembungkus `fetch`; membersihkan data `localStorage` versi lama. |
| `js/common.js` | Dipakai semua halaman: `escapeHTML`, tema terang/gelap, tombol Dashboard di navbar, toast, modal profil tim. |
| `js/team_data.js` | `SATGAS_TEAM` (profil tim). Tidak berisi bank soal. |
| `js/dashboard.js` | Khusus dashboard: scroll reveal, hero X-Ray curtain, statistik dari `/api/dashboard-stats` (server mati → "–"). |
| `js/guide.js` | Khusus panduan: tab OS, salin perintah, command builder, animasi kartu & tabel magic bytes. |
| `js/forensic_desk.js` | Engine visual 2D lab simulasi (meja X-Ray & pencocok segel SHA-256), dipanggil `game.js`. |
| `js/inspector.js` | Orkestrasi scanner beranda: identifikasi signature, hash SHA-256 streaming berbatas, hasil UI, dan lookup reputasi eksplisit. |
| `js/pe_analyzer.js`, `metadata_analyzer.js`, `static_threat_analyzer.js`, `digital_signature_analyzer.js`, `extended_format_analyzer.js` | Analyzer statis bertahap dengan validasi batas baca; tidak menjalankan konten. Cakupan dan limit per format ada di [SCANNER.md](SCANNER.md). |
| `js/risk_assessment.js` | Normalisasi temuan dan penggabungan bukti lokal dengan reputasi eksternal tanpa mencampur sumber; hasil `safe` bukan jaminan keamanan. |
| `js/leaderboard.js` | Merender papan peringkat dari server. |
| `js/game.js` | Engine lab simulasi; semua penilaian lewat `/api/session/*`. |
| `js/result.js` | Mengambil hasil, menyimpan skor 1x, mengirim masukan 1x. |
| `js/admin.js` | Menu Satgas (`Ctrl + Shift + L`) lewat `/api/admin/*`. |
| `css/base.css`, `components.css`, `pages.css` | Variabel tema & tipografi; komponen; gaya per halaman. |

### 5.10 `tests/` dan `docs/`

| File | Kegunaan |
|------|----------|
| `tests/test_linux_utils.py` | 29 tes keamanan & fungsi `linux_utils.py` (8 di-skip di Windows). |
| `tests/test_sinkron_frontend.py` | 34 tes: request persis seperti frontend (alur main, simpan, feedback, batas per IP), menu admin, `/api/hash` & `/api/inspect`, logika skor & sanitasi, serta kecocokan `skenario.json` dengan file dummy. |
| `docs/ARCHITECTURE.md` | Dokumen ini. |
| `docs/API_CONTRACT.md` | Semua endpoint + contoh request/respons. |
| `docs/DATA_SCHEMA.md` | Struktur `skenario.json`, tabel SQLite, state sesi, ekspor CSV. |
| `docs/SECURITY.md` | Model ancaman, kontrol keamanan (bahan sidang DKS), celah yang diketahui. |
| `docs/TESTING.md` | Cara menjalankan tes, uji API manual, uji keamanan, checklist user testing. |
| `docs/SCANNER.md` | Format scanner yang dikenali, status, limit, dan keterbatasan analyzer lokal. |
| `docs/PANDUAN_KONFIGURASI.md` | Pengaturan environment, termasuk konfigurasi VirusTotal tanpa nilai rahasia. |
| `docs/NGINX_KEAMANAN_ADMIN.md` | Panduan Nginx: IP asli, `PROXY_COUNT`, `limit_req`, firewall. |
| `docs/PANDUAN_TIM.md` | Pembagian tugas & contekan sidang per anggota. |
| `docs/PSEUDOCODE.md` | Alur logika program dalam bentuk pseudocode. |

---

## 6. Alur data

### 6.1 Alur bermain (game.js & result.js)

Kunci jawaban dan skor hanya ada di server. Browser mengirim **pilihan** pemain ("file X dihapus"),
tidak pernah mengirim **hasil** ("skor saya 100"). Yang disimpan browser hanya ID sesi dan nama panggilan.

```
play.html (game.js)
POST /api/session/start           → session_id + 3 skenario TANPA kunci jawaban
POST /api/session/<sid>/inspect   {file_id, tool: xray|hash} → X-Ray: bukti forensik 1 file
POST /api/session/<sid>/decide    {file_id, action: open|delete}
                                  → benar/salah, skor berjalan; ending & pembahasan saat 1 kasus selesai
POST /api/session/<sid>/hint      {scenario_id} → teks hint (−5, sekali per kasus)
POST /api/session/<sid>/finish    → skor akhir, kesalahan per jenis, riwayat

result.html (result.js)
GET  /api/session/<sid>/result    → hasil untuk ditampilkan
POST /api/session/<sid>/save      {username} → simpan 1x ke tabel scores (skor dari server, batas per IP)
POST /api/session/<sid>/feedback  {message}  → simpan 1x ke tabel feedback (inisial & skor dari sesi)
```

### 6.2 Alur lain

- **Scanner beranda**: file pengguna → `File.slice()` per chunk 1 MiB + SHA-256 inkremental di JavaScript → hasil tampil di browser. Tidak ada request ke server.
- **Leaderboard**: `index.html` → `GET /api/leaderboard` → `top_skor()` (urut skor tertinggi, lalu waktu tercepat).
- **Dashboard**: `GET /api/dashboard-stats` → jumlah skenario/file/malware dari `skenario.json` + total sesi, rata-rata skor & sebaran risiko dari tabel `scores`.
- **Inspeksi file dummy**: `GET /api/inspect?file=` dan `GET /api/hash?file=` → perintah Linux asli terhadap `data/dummy_files/` (fallback Python di Windows). Belum dipanggil frontend.
- **Admin**: `GET /api/admin/status` → `login` (SHA-256 password) → cookie sesi `is_admin` → `feedback` / `export/<scores|feedback>` / `clear/<scores|feedback>` → `logout`. Buat / ganti / lupa password: `python backend/atur_password_admin.py` di server (tidak ada di web).

---

## 7. Daftar endpoint

| Metode | Endpoint | File rute | Dipakai frontend |
|--------|----------|-----------|------------------|
| POST | `/api/session/start` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/inspect` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/decide` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/hint` | `simulation/routes.py` | `game.js` |
| POST | `/api/session/<sid>/finish` | `simulation/routes.py` | `game.js` |
| GET | `/api/session/<sid>/result` | `simulation/routes.py` | `result.js` |
| POST | `/api/session/<sid>/save` | `simulation/routes.py` | `result.js` |
| POST | `/api/session/<sid>/feedback` | `simulation/routes.py` | `result.js` |
| GET | `/api/leaderboard` | `leaderboard/routes.py` | `leaderboard.js` |
| GET | `/api/dashboard-stats` | `leaderboard/routes.py` | `dashboard.js` |
| GET | `/api/inspect?file=` | `simulation/routes.py` | – |
| GET | `/api/hash?file=` | `simulation/routes.py` | – |
| POST | `/api/virustotal/lookup` | `virustotal/routes.py` | `inspector.js` (setelah aksi eksplisit pengguna) |
| GET/POST | `/api/admin/status`, `login`, `logout` | `admin/routes.py` | `admin.js` |
| GET/POST | `/api/admin/feedback`, `export/<jenis>`, `clear/<jenis>` (wajib login) | `admin/routes.py` | `admin.js` |

Format respons: sukses `{"status":"ok","data":...}`, gagal `{"status":"error","message":"..."}`
(kecuali `/api/leaderboard` dan `/api/dashboard-stats` yang mengembalikan JSON langsung).
Detail tiap endpoint: [API_CONTRACT.md](API_CONTRACT.md).
Endpoint VirusTotal hanya menerima SHA-256; file pengguna tidak diunggah. Key provider dibaca
server-side dari `VIRUSTOTAL_API_KEY`.

---

## 8. Penyimpanan data

| Tempat | Isi | Ditulis oleh |
|--------|-----|--------------|
| `data/filemate.db` → tabel `scores` | Papan peringkat (nama tersensor, skor, durasi, kategori, cap waktu) | `leaderboard/repository.py` |
| `data/filemate.db` → tabel `feedback` | Masukan responden (inisial, skor, pesan, cap waktu) | `feedback/repository.py` |
| Memori proses (`_sesi`, `_hasil`) | State sesi simulasi (TTL 1 jam, maks 500) | `simulation/service.py` — wajib **1 worker** |
| Memori proses (`_riwayat`) | Hitungan per-IP per jenis; jendela tiap key dipertahankan saat cleanup | `common/kiriman.py` |
| `data/admin_lock.json` | Status penundaan & blokir login admin | `admin/auth.py` |
| Memori proses | Cache VirusTotal (TTL/ukuran terbatas), batas per-IP, dan batas cache miss global (4/menit, 100/hari per default) | `virustotal/service.py`, `virustotal/routes.py` |
| `.env` (tidak di-commit) | `SECRET_KEY`, `ADMIN_PASSWORD_HASH`, `VIRUSTOTAL_*`, `COOKIE_SECURE`, `PROXY_COUNT`, `SUBMIT_*`, `ZONA_WAKTU_JAM`, `DB_PATH`, `SERVE_STATIC` | manual / `atur_password_admin.py` |
| `localStorage` browser | Tema, nama agen, ID sesi | frontend |

CSV **tidak lagi dipakai sebagai penyimpanan**. CSV hanya dibuat saat admin menekan "Unduh CSV"
(`admin/export.py`). Detail kolom: [DATA_SCHEMA.md](DATA_SCHEMA.md).

---

## 9. Kontrol keamanan

| Ancaman | Kontrol | Lokasi |
|---------|---------|--------|
| Kunci jawaban bocor | `versi_publik()` membuang field rahasia; bukti X-Ray dikirim per file | `simulation/scenario.py`, `service.py` |
| Skor palsu dari browser | Skor dihitung server; keputusan dikunci 1x; `/api/submit-*` dihapus | `simulation/service.py` |
| Spam skor/feedback | `SUBMIT_BATAS_PER_IP` per `SUBMIT_JENDELA_DETIK` (bawaan 5 / 10 menit) | `common/kiriman.py` |
| Path traversal (`../../.env`) | Nama ber-`/`, `\`, NUL, karakter kontrol ditolak; `realpath` + `commonpath`; symlink ditolak | `simulation/linux_utils.py` |
| Command injection | `subprocess.run([...], shell=False)` + `--`, environment bersih, timeout 3 detik | `simulation/linux_utils.py` |
| SQL injection | Query berparameter `?`, constraint `CHECK` | `*/repository.py`, `db.py` |
| XSS | `escapeHTML()` di frontend, buang `< >` di server | `common.js`, `common/sanitize.py` |
| CSV injection | Awalan `= + - @` diberi `'`, disanitasi ulang saat ekspor | `common/sanitize.py`, `admin/export.py` |
| Privasi nama | Sensor `R****T` | `sensor_nama()` |
| Brute force admin | Penundaan bertahap per IP (blokir di salah ke-35) & global (sementara), PBKDF2 + `compare_digest`, tidak ada ganti/reset password lewat web | `admin/auth.py` |
| Pembajakan sesi / CSRF admin | Cookie HttpOnly, SameSite=Strict, Secure (opsional), idle 30 menit | `config.py`, `admin/auth.py` |
| IP palsu di balik proxy | ProxyFix sesuai `PROXY_COUNT` | `__init__.py` |
| Clickjacking / MIME sniffing | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | `__init__.py` |
| DoS sederhana | Body maks 16 KB, maks 500 sesi aktif, file dummy maks 50 MB | `config.py`, `linux_utils.py` |
| File scanner malformed/berukuran besar | Pembacaan analyzer dibatasi; hash browser dibatasi 2 GiB dan dihitung per chunk 1 MiB | `inspector.js`, analyzer di `tampilan/js/` |
| Kebocoran file/API key pada lookup reputasi | Browser mengirim SHA-256 saja; API key hanya di backend | `inspector.js`, `virustotal/` |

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
| Scanner statis dengan status cakupan | Tidak menjalankan konten aktif dan tidak menganggap hasil terbatas sebagai aman | Beberapa format hanya `partial`/`unsupported`; lihat [SCANNER.md](SCANNER.md) |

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
| `deployment/nginx.conf` & `deployment/filemate.service` (panduannya sudah ada di NGINX_KEAMANAN_ADMIN.md) | ⬜ |
| Tes login dari `.env`, blokir IP, kunci global sementara, skrip `atur_password_admin.py` | ✅ |
| `CHANGELOG.md` | ⬜ |
| **Scanner berlapis, endpoint lookup hash VirusTotal, dan test regresi** | ✅ 22/12/2026 |
| Dokumentasi scanner, konfigurasi, kontrak API, keamanan, dan hasil tes | ✅ 22/12/2026 |

Rencana lama yang **sengaja tidak dipakai** (supaya tidak dikerjakan ulang):

| Rencana awal | Keputusan |
|--------------|-----------|
| `frontend/pages/`, `frontend/assets/` | Tetap `page/`, `tampilan/`, `image/` |
| `database/schema.sql` | Skema ada di `backend/app/db.py` (`SKEMA`) |
| `scripts/init_db.py`, `scripts/export_csv.py` | Tabel dibuat otomatis oleh `init_db()`; ekspor lewat menu admin |
| `scripts/buat_dummy.py` | Tetap di `data/buat_dummy.py`, di samping data yang dibuatnya |
| `data/exports/hasil.csv`, `feedback_user.csv` | CSV dibuat saat diunduh, tidak disimpan di server |
| `ADMIN_PIN` di `.env` | Diganti password admin (hash di `data/admin_password.json`) + `ADMIN_RECOVERY_HASH` |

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
| 22/12/2026 | Scanner beranda diperkuat dengan analyzer statis terbatas, risk assessment yang menjelaskan sumber bukti, dan lookup reputasi VirusTotal hash-only. Ditambahkan dokumentasi cakupan format, konfigurasi, kontrak API, keamanan, serta hasil uji dan known limitations. | Hasil scan lebih konsisten dan batas kemampuan/privasi dinyatakan jelas |

---

## 13. Cara menjalankan

```bash
pip install -r backend/requirements.txt

# Server (pengembangan)
python backend/wsgi.py                  # → http://127.0.0.1:5000 (redirect ke /page/dashboard.html)

# Produksi (Linux, Nginx menyajikan frontend)
SERVE_STATIC=0 gunicorn --chdir backend -w 1 --threads 4 -b 127.0.0.1:5000 wsgi:app

# Utilitas
python backend/atur_password_admin.py      # atur / ganti / lupa password admin & SECRET_KEY di .env
python data/buat_dummy.py                  # buat ulang file dummy + hash dari skenario.json
node --test tests                         # tes scanner/analyzer JavaScript
python -m unittest discover -s tests -v    # semua tes
```

Hasil tes dan masalah fixture yang diketahui dicatat di [TESTING.md](TESTING.md).

---

## 14. Penanggung jawab (PIC)

| Area | File utama | PIC |
|------|-----------|-----|
| Project leader, frontend, UI/UX, panduan | `page/`, `tampilan/`, `image/` | Muhammad Fardan |
| Skenario & data dummy | `data/skenario.json`, `data/buat_dummy.py`, `backend/app/simulation/scenario.py` | Rohit Al Bukhori |
| Backend, scoring, sanitasi, API, auth admin | `backend/app/` (kecuali `linux_utils.py`) | Kaysan Nawfal |
| Utilitas Linux, server, Nginx, systemd | `backend/app/simulation/linux_utils.py`, `docs/NGINX_KEAMANAN_ADMIN.md` | Muhamad Yazid Firdaus |

Panduan tugas per anggota: [PANDUAN_TIM.md](PANDUAN_TIM.md).
