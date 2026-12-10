# SECURITY — FileMate

Dokumen ini merangkum kontrol keamanan FileMate untuk bahan sidang **Dasar Keamanan Siber (DKS)**.
Setiap kontrol ditautkan ke ancaman yang dicegah dan lokasi kodenya.
*(Diperbarui 01/12/2026 — disesuaikan dengan kode di `backend/`, satu-satunya server.)*

---

## 1. Aset & Model Ancaman

| Aset | Mengapa dilindungi |
|------|--------------------|
| Kunci jawaban skenario (`isMalware`, hint, ending) | Kalau bocor, simulasi tidak bermakna dan leaderboard bisa dicurangi |
| Data pengguna (nama, feedback) | Privasi peserta |
| Leaderboard | Integritas skor |
| Server & file sistem | Perintah Linux dijalankan dari input pengguna |
<<<<<<< HEAD
| Password admin, password cadangan & data ekspor | Akses ke seluruh feedback dan reset data |
=======
| Password admin & data ekspor | Akses ke seluruh feedback dan reset data |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

| Pelaku | Kemampuan |
|--------|-----------|
| Peserta iseng | Membuka DevTools, mengubah request, mengirim skor palsu |
| Penyerang web | XSS, SQL Injection, Path Traversal, Command Injection, brute force password |
| Pengguna Excel (tim) | Membuka CSV ekspor yang mungkin berisi formula jahat |

---

## 2. Pemetaan ke CIA Triad

| Prinsip | Kontrol di FileMate |
|---------|---------------------|
<<<<<<< HEAD
| **Confidentiality** | Nama disensor `R****T`; `data/` tidak disajikan ke browser; password admin disimpan sebagai PBKDF2; password cadangan & `SECRET_KEY` hanya di `.env`; scanner beranda tidak mengunggah file; `/api/session/*` tidak mengirim kunci jawaban |
=======
| **Confidentiality** | Nama disensor `R****T`; `data/` tidak disajikan ke browser; hash PBKDF2 password admin & `SECRET_KEY` hanya di `.env`; scanner beranda tidak mengunggah file; `/api/session/*` tidak mengirim kunci jawaban |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
| **Integrity** | Skor hanya dihitung server dari keputusan yang tersimpan; keputusan tiap file dikunci 1x; query SQL berparameter; constraint `CHECK` di tabel; verifikasi SHA-256 sebagai materi |
| **Availability** | Batas body 16 KB; batas 500 sesi aktif; TTL sesi 1 jam; timeout 3 detik & batas ukuran 50 MB untuk perintah Linux; batas kiriman skor/feedback per IP; penundaan login admin bertahap |

---

## 3. Daftar Kontrol

Semua path di bawah relatif terhadap `backend/app/`.

### S-01 Kunci jawaban disimpan di server
- **Ancaman:** Peserta membaca `isMalware` lewat DevTools/Network.
- **Kontrol:** `scenario.versi_publik()` menghapus `isMalware`, `payloadStatus`, `hintText`,
  `goodEnding`, `badEnding`, `lessonTitle`, `lessonBody`, `realLifeTip` sebelum dikirim.
  Penilaian di `service.putuskan()` dan `service.selesaikan()`. Bukti X-Ray (status ancaman +
  payload) hanya dikirim per file lewat `/inspect` setelah file itu diperiksa; `/inspect` dengan
  `tool: hash` tidak mengirim status ancaman. Status "sudah diperiksa" dicatat server, bukan kata browser.
- **Kode:** `simulation/scenario.py`, `simulation/service.py`
- **Bukti uji:** `test_start_tidak_mengirim_kunci_jawaban`, `test_kunci_jawaban_tidak_ada_di_frontend`.

### S-02 Skor dihitung di server
- **Ancaman:** Mengirim `{"score": 100}` palsu.
- **Kontrol:** `/api/session/<sid>/finish` menghitung skor dari keputusan yang tersimpan; `/save`
  menyimpan skor itu **1x**. Keputusan tiap file hanya bisa dikirim sekali (`409`). Ini satu-satunya
  jalur menyimpan skor — `/api/submit-*` sudah dihapus (K-03).
- **Kode:** `simulation/routes.py`, `simulation/service.py`, `scoring/calculator.py`

### S-03 Pseudonimisasi nama
- **Ancaman:** Kebocoran identitas peserta di leaderboard / database.
- **Kontrol:** `sensor_nama()` membuang `< > " ' & = + - @`, memotong 20 karakter, lalu hanya
  menyimpan huruf awal & akhir (`Rohit` → `R****T`). Fungsi ini **idempoten**: inisial yang sudah
  tersensor (`R****T`, `A****`) tidak disensor dua kali. Nama asli tidak pernah disimpan.
- **Kode:** `common/sanitize.py`

### S-04 Anti SQL Injection
- **Kontrol:** Semua query memakai placeholder `?`. Nilai juga dibatasi (`skor` 0–100, kategori
  dari daftar putih; kategori tak dikenal dihitung ulang dari skor) dan dijaga constraint `CHECK`.
- **Kode:** `leaderboard/repository.py`, `feedback/repository.py`, `db.py`

### S-05 Anti XSS
- **Kontrol berlapis:**
  1. Backend: `sanitasi_teks_csv()` membuang `<` dan `>` dari feedback; `sensor_nama()` membuang karakter berbahaya.
  2. Frontend: `escapeHTML()` di `common.js` dipakai sebelum memasukkan data ke DOM.
  3. Header `X-Content-Type-Options: nosniff`.
- **Catatan:** field HTML di `skenario.json` adalah konten tepercaya milik tim, bukan input pengguna.

### S-06 Anti CSV / Formula Injection
- **Ancaman:** Feedback `=HYPERLINK("http://jahat")` tereksekusi saat CSV dibuka di Excel.
- **Kontrol:** Teks yang diawali `= + - @ \t \r` diberi awalan `'`. Disanitasi saat disimpan
  **dan** sekali lagi saat diekspor.
- **Kode:** `sanitasi_teks_csv()` di `common/sanitize.py`; `_sel()` di `admin/export.py`

### S-07 Anti Path Traversal
- **Ancaman:** `GET /api/hash?file=../../.env`
- **Kontrol:** nama file **ditolak** (bukan dibersihkan diam-diam) jika bukan string, kosong, `.`/`..`,
  lebih dari 255 byte, berisi `/` atau `\`, NUL, karakter kontrol (termasuk `\n`, `\r`), atau karakter
  Unicode pembalik arah (RLO). Semua symlink dan entri yang bukan file biasa (folder, FIFO, device)
  ditolak. Path akhir diurai dengan `realpath` dan wajib berada di dalam `data/dummy_files/`
  (`os.path.commonpath`). Penolakan dicatat di log `filemate.linux_utils` dengan `repr()` (aman dari
  log forging).
- **Kode:** `validasi_path_aman()` di `simulation/linux_utils.py`
- **Bukti uji:** `tests/test_linux_utils.py`, `test_nama_berbahaya_atau_tidak_ada_ditolak_400`.

### S-08 Anti Command Injection
- **Ancaman:** `?file=a.pdf; rm -rf /` atau nama file `-rf` (argument injection).
- **Kontrol:** `subprocess.run([...], shell=False)` — argumen berupa list, tidak ditafsirkan shell;
  argumen `--` sebelum path; `shutil.which()` dicek lebih dulu; `stdin=DEVNULL`, `close_fds=True`;
  environment dibersihkan (`PATH` standar, `LC_ALL=C`, tanpa `SECRET_KEY`); `timeout=3` detik;
  keluaran divalidasi dengan regex & batas panjang.
- **Gagal itu jujur:** perintah tidak ada / timeout / exit code gagal / keluaran aneh →
  `UtilitasLinuxError` (`503`) dengan pesan generik; stderr hanya ke log, tidak ke pengguna.
  Fallback Python hanya di OS non-Linux (pengembangan) dan diberi label jelas.
- **Kode:** `simulation/linux_utils.py`, `_utilitas_linux()` di `simulation/routes.py`

### S-09 Autentikasi admin
<<<<<<< HEAD
- Frontend mengirim SHA-256(password); server menyimpan **PBKDF2-SHA256** (200.000 iterasi, salt acak)
  di `data/admin_password.json`. Perbandingan constant-time `hmac.compare_digest`.
- **Penundaan bertahap per IP:** salah ke-5/15/25 → tunda 30 dtk / 5 mnt / 1 jam; ke-35 → IP itu
  wajib password cadangan (`423`). **Global:** 50 → 5 mnt, 100 → 1 jam, 150 → login ditutup.
  Hitungan kembali 0 setelah 24 jam tanpa salah. Status disimpan di `data/admin_lock.json`.
- **Password cadangan:** hanya hash PBKDF2-SHA256 + salt-nya di `.env` (`ADMIN_RECOVERY_HASH=pbkdf2_sha256$iterasi$salt$hash`; format lama SHA-256 polos masih diterima); 5x salah / 5 mnt per IP
  + 20x / 24 jam total. Belum diatur → `503`.
=======
- Frontend mengirim SHA-256(password); `.env` server hanya berisi **PBKDF2-SHA256** (200.000 iterasi, salt acak)
  di `ADMIN_PASSWORD_HASH`. Perbandingan constant-time `hmac.compare_digest`.
- **Web hanya bisa login.** Tidak ada rute buat / ganti / lupa password; semuanya lewat `python backend/atur_password_admin.py`
  di server, jadi orang tanpa akses server tidak bisa mengubah password.
- **Penundaan bertahap per IP:** salah ke-5/15/25 → tunda 30 dtk / 5 mnt / 1 jam; ke-35 → IP itu
  diblokir (`423`) sampai `--buka-kunci` dijalankan di server. **Global (sementara):** 50 → 5 mnt,
  100/150/200/… → 1 jam, lalu dibuka otomatis, supaya penyerang tidak bisa mengunci admin selamanya.
  Hitungan kembali 0 setelah 24 jam tanpa salah (kecuali IP yang diblokir). Status disimpan di `data/admin_lock.json`.
- `ADMIN_PASSWORD_HASH` belum diatur / formatnya salah → login `503`.
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
- Selama ditunda, **semua** `/api/admin/*` → `429` dan sesi admin aktif dicabut.
- Cookie: `HttpOnly`, `SameSite=Strict` (mitigasi CSRF), `Secure` bila `COOKIE_SECURE=1`;
  sesi berakhir 30 menit idle / 8 jam maks.
- **Kode:** `admin/auth.py` (logika), `admin/routes.py` (rute), `config.py` (cookie)
- **Bukti uji:** `TesAdmin` di `tests/test_sinkron_frontend.py`.

### S-10 Security headers
Dipasang `_pasang_security_headers()` di `__init__.py` untuk setiap respons:

| Header | Nilai |
|--------|-------|
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Cache-Control` | `no-store` (respons JSON & CSV) |

`X-XSS-Protection` sengaja **tidak** dipakai: header ini sudah usang dan diabaikan browser modern.
Perlindungan XSS mengandalkan S-05 dan nanti Content-Security-Policy (K-07).

### S-11 Pembatasan sumber daya (DoS sederhana)
- `MAX_CONTENT_LENGTH = 16 KB` → `413`.
- Maks 500 sesi aktif → `503`; TTL sesi 1 jam.
- `limit` pada leaderboard (1–50) dan admin feedback (1–1000) dibatasi.
- File dummy di atas 50 MB tidak di-hash (`MAX_FILE_SIZE_BYTES`).

### S-12 Penanganan error yang aman
- Error `/api/*` dijawab JSON generik; detail exception hanya di log server (`500`).
- `debug=True` hanya jika `FLASK_DEBUG=1` (`backend/wsgi.py`).

### S-13 Rahasia & konfigurasi
<<<<<<< HEAD
- `SECRET_KEY` dan `ADMIN_RECOVERY_HASH` di `.env` (tidak di-commit; lihat `.env.example`).
  Isi lewat `python backend/atur_password_cadangan.py`.
=======
- `SECRET_KEY` dan `ADMIN_PASSWORD_HASH` di `.env` (tidak di-commit; lihat `.env.example`).
  Isi lewat `python backend/atur_password_admin.py`.
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
- Jika `SECRET_KEY` kosong, dibuat acak setiap start (sesi admin hilang saat restart — aman, tidak bocor).
- IP asli di balik Nginx/Cloudflare: `PROXY_COUNT` + ProxyFix (`_pasang_proxy_fix()` di `__init__.py`);
  kosong saat di laptop.

### S-14 Privasi scanner beranda
- `inspector.js` membaca file pengguna dan menghitung SHA-256 **di browser** (Web Crypto).
  File tidak pernah dikirim ke server FileMate.

### S-15 Isolasi data
- Folder `data/` tidak pernah disajikan sebagai statis (hanya `/page`, `/tampilan`, `/image`).
- File dummy hanya berisi header simulasi, bukan malware asli.

### S-16 Batas simpan skor & feedback per IP
- **Ancaman:** bot memainkan sesi berulang-ulang (lewat API) untuk membanjiri leaderboard / feedback.
  Skor tetap hitungan server, tetapi jumlah entri bisa membengkak.
- **Kontrol:** `POST /api/session/<sid>/save` dan `/feedback` dibatasi `SUBMIT_BATAS_PER_IP` per
  `SUBMIT_JENDELA_DETIK` (bawaan 5 / 10 menit), dihitung terpisah untuk skor dan feedback → `429`.
  Sesi yang tidak ada dijawab `404` tanpa memakai jatah. Tiap sesi hanya bisa disimpan 1x (`409`).
- **Kode:** `common/kiriman.py`
- **Bukti uji:** `test_batas_simpan_skor_per_ip`, `test_sesi_palsu_tidak_memakai_jatah_kiriman`,
  `test_endpoint_lama_sudah_dihapus`.

---

## 4. Celah yang Diketahui (Known Issues)

| ID | Tingkat | Status | Temuan | Rekomendasi |
|----|---------|--------|--------|-------------|
| K-01 | **Tinggi** | Ditutup | PIN maintainer pernah ditulis langsung di `tampilan/js/admin.js` dan dicek di browser. | Sudah: `admin.js` memakai `/api/admin/*` (S-09) dan `main.js` (salinan lama berisi PIN) dihapus. PIN lama masih ada di riwayat git tetapi tidak berfungsi lagi. |
| K-02 | **Tinggi** | Ditutup | `tampilan/js/scenario_data.js` (kini `team_data.js`) pernah memuat `SCENARIO_BANK` lengkap dengan kunci jawaban. | Sudah: `SCENARIO_BANK` dihapus dari browser; `game.js` memakai `/api/session/*` (S-01). |
| K-03 | **Tinggi** | Ditutup | `/api/submit-score` & `/api/submit-feedback` pernah menerima skor dari browser. | Sudah: kedua endpoint dihapus; skor hanya lewat `/api/session/<sid>/save` (S-02). |
| K-04 | Sedang | Ditutup | `payloadStatus` membocorkan jawaban. | Sekarang hanya dikirim lewat `/inspect` (X-Ray, per file) dan `/decide`. |
| K-05 | Sedang | Ditutup | Di balik Nginx, `remote_addr` selalu IP proxy. | Sudah: ProxyFix + `PROXY_COUNT` (`__init__.py`), panduan di `NGINX_KEAMANAN_ADMIN.md`. |
| K-06 | Sedang | Ditutup | Leaderboard & feedback pernah disalin ke `localStorage`. | Sudah: frontend hanya memakai server; `api.js` membersihkan key lama. |
| K-07 | Rendah | Terbuka | Belum ada Content-Security-Policy. | Tambahkan CSP setelah inline script/style dipindah ke file. |
| K-08 | Rendah | Diterima | Sesi simulasi & batas kiriman disimpan di memori → hilang saat restart, tidak bisa >1 worker. | Gunicorn `-w 1 --threads N`. |
| K-09 | Sedang | Terbuka | Saat user testing, semua laptop di Wi-Fi kampus keluar lewat **satu IP publik** → simpan skor ke-6 dst. dalam 10 menit ditolak `429`. | Naikkan `SUBMIT_BATAS_PER_IP` (mis. 60) selama sesi uji; Nginx `limit_req` tetap jadi lapis pertama. |
| K-10 | Rendah | Ditutup | Pernah ada dua implementasi utilitas Linux; versi `backend/` lebih lemah (nama dibersihkan, fallback diam-diam). | Sudah (01/12/2026): hanya satu implementasi, versi yang lengkap & teruji, di `simulation/linux_utils.py`. |
| K-11 | Rendah | Ditutup | `data/admin_password.json`, `data/filemate.db`, `data/hasil.csv`, `data/feedback_user.csv` dan `__pycache__/` pernah terlacak git. | Sudah: dihapus dari git + `.gitignore`. Hash lama masih ada di riwayat git → ganti password admin. |

---

## 5. Checklist Deploy Aman

- [ ] `.env` berisi `SECRET_KEY` acak panjang (`python -c "import secrets;print(secrets.token_hex(32))"`)
<<<<<<< HEAD
- [ ] `ADMIN_RECOVERY_HASH` diisi lewat `python backend/atur_password_cadangan.py` (min. 12 karakter)
=======
- [ ] `ADMIN_PASSWORD_HASH` diisi lewat `python backend/atur_password_admin.py` (min. 8 karakter) dan `.env` yang sama disalin ke setiap server
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
- [ ] Password admin dibuat ulang di server (segera setelah server jalan, sebelum link disebar)
- [ ] `COOKIE_SECURE=1` dan situs memakai HTTPS
- [ ] `PROXY_COUNT` sesuai jumlah proxy tepercaya (lihat `NGINX_KEAMANAN_ADMIN.md`)
- [ ] `SUBMIT_BATAS_PER_IP` disesuaikan untuk sesi user testing (K-09)
- [ ] `SERVE_STATIC=0` bila Nginx yang menyajikan frontend
- [ ] `FLASK_DEBUG` tidak diset
- [ ] Gunicorn bind ke `127.0.0.1`, 1 worker
- [ ] Nginx tidak mengarah ke folder `data/`, `backend/`, `tests/`, atau `.git/`
- [ ] Permission: `data/dummy_files/` read-only; `filemate.db`, `admin_*.json`, `.env` hanya bisa dibaca/ditulis user service (`chmod 600`)
- [ ] Service berjalan sebagai user non-root
- [x] K-01 s.d. K-03 sudah ditutup
