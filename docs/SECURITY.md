# SECURITY — FileMate

Dokumen ini merangkum kontrol keamanan FileMate untuk bahan sidang **Dasar Keamanan Siber (DKS)**.
Setiap kontrol ditautkan ke ancaman yang dicegah dan lokasi kodenya.
*(Diperbarui 29/12/2026.)*

---

## 1. Aset & Model Ancaman

| Aset | Mengapa dilindungi |
|------|--------------------|
| Kunci jawaban skenario (`isMalware`, hint, ending) | Kalau bocor, simulasi tidak bermakna dan leaderboard bisa dicurangi |
| Data pengguna (nama, feedback) | Privasi peserta |
| Leaderboard | Integritas skor |
| Server & file sistem | Perintah Linux dijalankan dari input pengguna |
| Password admin & data ekspor | Akses ke seluruh feedback dan reset data |
| API key VirusTotal | Akses ke kuota reputasi eksternal |

| Pelaku | Kemampuan |
|--------|-----------|
| Peserta iseng | Membuka DevTools, mengubah request, mengirim skor palsu |
| Penyerang web | XSS, SQL Injection, Path Traversal, Command Injection, brute force password |
| Pengguna Excel (tim) | Membuka CSV ekspor yang mungkin berisi formula jahat |

---

## 2. Pemetaan ke CIA Triad

| Prinsip | Kontrol di FileMate |
|---------|---------------------|
| **Confidentiality** | Nama disensor `R****T`; `data/` tidak disajikan ke browser; hash PBKDF2 password admin, `SECRET_KEY`, dan API key VirusTotal hanya di server; scanner tidak mengunggah file asli; lookup reputasi hanya mengirim SHA-256 ke VirusTotal; `/api/session/*` tidak mengirim kunci jawaban |
| **Integrity** | Skor hanya dihitung server dari keputusan yang tersimpan; keputusan tiap file dikunci 1x; query SQL berparameter; constraint `CHECK` di tabel; verifikasi SHA-256 sebagai materi |
| **Availability** | Batas body 16 KB; batas 500 sesi aktif; TTL sesi 1 jam; timeout 3 detik & batas ukuran 50 MB untuk perintah Linux; batas kiriman skor/feedback per IP; penundaan login admin bertahap |

---

## 3. Daftar Kontrol

Semua path di bawah relatif terhadap `backend/app/`.

### S-01 Kunci jawaban disimpan di server
- **Ancaman:** Peserta membaca `isMalware` lewat DevTools/Network.
- **Kontrol:** `scenario.versi_publik()` menghapus `isMalware`, `payloadStatus`, `hintText`,
  `goodEnding`, `badEnding`, `lessonTitle`, `lessonBody`, `realLifeTip` sebelum dikirim. Untuk kasus
  `workspace` (ketiga kasus saat ini), bukti file seperti nama asli, jenis, magic bytes, dan hash juga
  dibuang, begitu pula `fakta`, `filePenipu`, `fileAsli`, `kasusNyata`, dan `setelahKeputusan`.
  Penilaian di `service.putuskan()` dan `service.selesaikan()`. Bukti hanya dikirim per file lewat
  `/inspect`. Alat yang dipakai frontend (`properti`, `sumber`, `hash`) hanya mengirim fakta tanpa status
  ancaman; alat lama `xray` masih mengirim status ancaman per file. Status "sudah diperiksa" dicatat server, bukan kata browser.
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
  1. Backend: `sensor_nama()` membuang karakter berbahaya; feedback disimpan apa adanya (hanya dipotong panjangnya) dan dibersihkan saat ekspor CSV.
  2. Frontend: `escapeHTML()` di `common.js` dipakai sebelum memasukkan data ke DOM.
  3. Header `X-Content-Type-Options: nosniff`.
- **Catatan:** field HTML di `skenario.json` adalah konten tepercaya milik tim, bukan input pengguna.

### S-06 Anti CSV / Formula Injection
- **Ancaman:** Feedback `=HYPERLINK("http://jahat")` tereksekusi saat CSV dibuka di Excel.
- **Kontrol:** Sanitasi hanya dilakukan saat ekspor CSV, dan database tetap menyimpan teks asli.
  Karakter kontrol (selain tab, CR, LF) dibuang. Jika karakter bermakna pertama (setelah melewati spasi,
  karakter kontrol, dan karakter format; dinormalisasi NFKC) adalah `= + - @ |`, teks diberi awalan `'`.
- **Kode:** `sanitasi_teks_csv()` dan `bersihkan_masukan()` di `common/sanitize.py`; `_sel()` di `admin/export.py`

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
- Frontend mengirim SHA-256(password); `.env` server hanya berisi **PBKDF2-SHA256** (200.000 iterasi, salt acak)
  di `ADMIN_PASSWORD_HASH`. Perbandingan constant-time `hmac.compare_digest`.
- **Web hanya bisa login.** Tidak ada rute buat / ganti / lupa password; semuanya lewat `python backend/atur_password_admin.py`
  di server, jadi orang tanpa akses server tidak bisa mengubah password.
- **Lokasi halaman:** hanya `/<ADMIN_PATH>/`, `admin.js`, dan `admin.css` yang disajikan. Path harus
  12–64 karakter alfanumerik, `-` atau `_`; kosong atau tidak valid menonaktifkan halaman, dan nilai
  tidak valid hanya dicatat sebagai peringatan tanpa mencetak nilainya.
- **Penundaan bertahap per IP:** salah ke-5/15/25 → tunda 30 dtk / 5 mnt / 1 jam; ke-35 → IP itu
  diblokir (`423`) sampai `--buka-kunci` dijalankan di server. **Global (sementara):** 50 → 5 mnt,
  100/150/200/… → 1 jam, lalu dibuka otomatis, supaya penyerang tidak bisa mengunci admin selamanya.
  Hitungan kembali 0 setelah 24 jam tanpa salah (kecuali IP yang diblokir). Status disimpan di `data/admin_lock.json`.
- `ADMIN_PASSWORD_HASH` belum diatur / formatnya salah → login `503`.
- Selama ditunda, **semua** `/api/admin/*` → `429` dan sesi admin aktif dicabut.
- **CSRF:** sesudah login, token acak disimpan dalam sesi dan dikirim sebagai `data.csrf_token`.
  Status mengembalikannya hanya selama sesi admin aktif. Semua `POST`, `PUT`, `PATCH`, dan `DELETE`
  ke `/api/admin/` (kecuali login) harus mengirim `X-CSRF-Token`; perbandingan memakai
  `hmac.compare_digest`. Penundaan `429` diperiksa sebelum login `401`, lalu token `403`.
  Logout tanpa sesi aktif tetap berhasil. Token tidak dicatat ke log.
- Cookie: `HttpOnly`, `SameSite=Strict`, `Secure` bila `COOKIE_SECURE=1`;
  sesi berakhir 30 menit idle / 8 jam maks.
- **Kode:** `admin/auth.py` (logika), `admin/routes.py` (rute), `config.py` (cookie)
- **Bukti uji:** `TesAdmin` di `tests/test_sinkron_frontend.py`.

### S-10 Security headers
Dipasang `_pasang_security_headers()` di `__init__.py` untuk setiap respons:

| Header | Nilai |
|--------|-------|
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin`; `no-referrer` untuk halaman/aset admin |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Cache-Control` | `no-store` (respons JSON, CSV, dan halaman/aset admin) |
| `X-Robots-Tag` | `noindex, nofollow` untuk halaman/aset admin |

`X-XSS-Protection` sengaja **tidak** dipakai: header ini sudah usang dan diabaikan browser modern.
Perlindungan XSS mengandalkan S-05 dan nanti Content-Security-Policy (K-07).

### S-11 Pembatasan sumber daya (DoS sederhana)
- Batas body umum `MAX_CONTENT_LENGTH = 16 KB` → `413`. Hanya `POST /api/cek/pindai` yang menaikkan
  batas request per-request menjadi 21 MiB; byte file gabungan dibatasi 20 MiB.
- `CLAMAV_TIMEOUT_DETIK` menjadi deadline total semua bagian dalam satu request pindai; bagian yang
  belum dipindai ketika deadline habis dihitung gagal, bukan bersih.
- Maks 500 sesi aktif → `503`; TTL sesi 1 jam.
- `limit` pada leaderboard (1–15) dan admin feedback (1–1000) dibatasi.
- File dummy di atas 50 MB tidak di-hash (`MAX_FILE_SIZE_BYTES`).

### S-12 Penanganan error yang aman
- Error `/api/*` dijawab JSON generik; detail exception hanya di log server (`500`).
- `debug=True` hanya jika `FLASK_DEBUG=1` (`backend/wsgi.py`).

### S-13 Rahasia & konfigurasi
- `SECRET_KEY`, `ADMIN_PASSWORD_HASH`, `ADMIN_PATH`, `VIRUSTOTAL_API_KEY`, dan `URLHAUS_AUTH_KEY` di `.env` (tidak di-commit; lihat `.env.example`).
  Password dan `SECRET_KEY` diisi lewat `python backend/atur_password_admin.py`.
- Jika `SECRET_KEY` kosong, dibuat acak setiap start (sesi admin hilang saat restart — aman, tidak bocor).
- IP asli di balik Nginx/Cloudflare: `PROXY_COUNT` + ProxyFix (`_pasang_proxy_fix()` di `__init__.py`);
  kosong saat di laptop.

### S-14 Privasi scanner beranda
- `inspector.js` membaca file pengguna dan menghitung SHA-256 **di browser**: `crypto.subtle` sampai 200 MB, di atasnya per 1 MB.
- Pemeriksaan dasar tidak mengirim byte file. Lookup reputasi file hanya berlangsung setelah pengguna
  memilih tombolnya dan hanya mengirim SHA-256; hash tersebut dapat diketahui VirusTotal. Pindai
  mendalam ClamAV hanya mengirim bagian berisiko setelah persetujuan eksplisit.
- Hasil tiap tahap ditampilkan terpisah. Kegagalan lookup tidak menghapus temuan lokal, dan risiko
  Rendah bukan bukti file pasti aman.
- Analyzer membaca struktur/pola secara statis, tidak mengeksekusi executable, macro, atau script.
  Cakupan terbatas ditandai `partial`, `unsupported`, atau `unknown`; limit per format ada di
  [SCANNER.md](SCANNER.md).
- `/api/cek/reputasi-link` memeriksa daftar phishing lokal URLhaus/OpenPhish dan umur domain melalui
  RDAP; server tidak membuka host atau link dan tidak menyimpan host/path di log. Ada batas 10
  request/IP/60 detik serta maksimal 2 lookup umur bersamaan. Sandbox link dan Google Safe Browsing
  tidak dipakai di versi ini. YARA belum dipakai.
- Hash browser dibatasi 2 GB. Di atas 200 MB, hash dihitung per 1 MB supaya memori tetap terbatas;
  file di atas 2 GB tidak di-hash dan tidak dapat di-lookup, dan analyzer lokal yang relevan tetap mematuhi limitnya.

### S-15 Isolasi data
- Folder `data/` tidak pernah disajikan sebagai statis (hanya `/page` dan `/tampilan`; halaman admin punya rute sendiri di `ADMIN_PATH`).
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

### S-17 Lookup reputasi VirusTotal hanya dengan hash
- **Ancaman:** API key bocor ke browser/log, file pengguna terunggah, atau endpoint dipakai untuk
  menghabiskan kuota provider.
- **Kontrol:** `VIRUSTOTAL_API_KEY` hanya dibaca di backend; rute menerima satu nilai SHA-256
  64-hex dan service hanya membuat GET ke host VirusTotal resmi dengan key di header `x-apikey`.
  Redirect tidak diikuti, respons/error tidak memuat key, file, atau body upstream. Timeout 5 detik,
  respons dibatasi 1 MiB, cache sukses/not-found 15 menit (maks. 1.000 hash), rate limit lokal
  4 request/IP/60 detik, serta batas cache miss global per proses 4/menit dan 100/24 jam.
  Cache hit tidak memakai jatah upstream. Provider 404 menghasilkan `not_found`/`unknown`;
  provider rate-limit atau kegagalan menjadi `unavailable`/`unknown`, terpisah dari temuan lokal.
- **Kode:** `virustotal/routes.py`, `virustotal/service.py`, `config.py`, `common/kiriman.py`.
- **Bukti uji:** `tests/test_virustotal.py` menguji validasi, header, respons 404/429/timeout,
  cache, pembatasan request, dan redirect.

### S-18 Log kejadian anonim
- **Ancaman:** Log operasional mengungkap identitas peserta, kredensial, session id, hash, atau
  informasi jaringan; input log juga dapat menyebabkan SQL injection atau CSV formula injection.
- **Kontrol:** `log_kejadian` hanya menerima jenis dan level yang diizinkan, menulis lewat koneksi
  SQLite singkat yang terpisah dari transaksi request, dan memakai query berparameter. Ringkasan
  kejadian hanya memuat data yang diperlukan; peserta disimpan sebagai kode peserta, dan IP login
  (bila tersedia) hanya dua bagian awal IPv4/IPv6. Hash reputasi, nama file yang diperiksa pengunjung,
  nama asli/samaran pemain, session id, token, password, cookie, nilai `ADMIN_PATH`, serta traceback
  tidak dimasukkan ke tabel. Gagal menulis log hanya menghasilkan peringatan server dan tidak
  menggagalkan operasi utama.
- **Retensi:** Log lebih dari 30 hari dibersihkan maksimal sekali per jam; jumlah tabel dibatasi
  20.000 baris dengan membuang yang tertua lebih dulu. Pencarian admin memakai parameter dan
  memperlakukan `%` / `_` sebagai teks literal. Ekspor memakai `sanitasi_teks_csv()` dan BOM UTF-8.
- `jumlah_cek_30_hari()` mengecualikan ringkasan berawalan `Pindai file:` dan `Cek link:` agar hanya
  cek reputasi file yang dihitung.
- **Akses:** `GET /api/admin/logs` dan `GET /api/admin/export/logs` memerlukan sesi admin.
- **Kode:** `log_kejadian/`, `db.py`, `admin/routes.py`, `admin/export.py`, `_pasang_error_handler()` di `__init__.py`.

### S-19 Pindai mendalam ClamAV
- **Ancaman:** unggahan bagian yang sensitif, konsumsi resource, atau menyatakan aman saat pemindai gagal.
- **Kontrol:** `POST /api/cek/pindai` meminta persetujuan di browser, menerima 1–50 bagian dengan total
  maksimal 20 MiB, mengirim `zINSTREAM` ke ClamAV dari memori, dan tidak pernah menulis unggahan ke disk
  atau menjalankannya. Nama file asli tidak dikirim dari browser.
- Maksimal 5 request/IP/60 detik dan 2 pindai aktif per proses; `CLAMAV_HOST` kosong menonaktifkan
  layanan. Timeout total, koneksi gagal, respons kosong/ERROR/tidak dikenal, atau kegagalan bagian
  tanpa deteksi positif menjadi `503`, tidak pernah “aman”. Jika ada deteksi positif, temuannya tetap
  ditampilkan meskipun bagian lain gagal. Nama signature `FOUND` disanitasi ke huruf, angka, titik,
  garis bawah, dan tanda hubung, lalu dibatasi 100 karakter.
- Log hanya menyimpan kategori anonim `Pindai file: terdeteksi`, `Pindai file: tidak terdeteksi`,
  atau `Pindai file: layanan tidak tersedia`; nama file, isi, ukuran, hash, dan IP tidak dicatat.
- YARA belum dipakai. Sandbox link tidak dibuat; pemeriksaan link menggunakan endpoint reputasi
  tersendiri, bukan tahap pindai ClamAV.
- **Kode:** `pindai/clamav.py`, `pindai/routes.py`, `config.py`, `common/kiriman.py`.
- **Bukti uji:** `tests/test_clamav.py` memakai server `clamd` tiruan lokal.

### S-20 Status sistem admin
- `GET /api/admin/system` memerlukan sesi admin. Pemeriksaan tiap bagian diisolasi sehingga error satu
  pemeriksaan tidak menggagalkan respons keseluruhan; respons hanya memuat nilai ringkas dan status,
  bukan path file, host, port, API key, atau pesan error mentah.
- Status ClamAV hanya mengirim `zPING` dan `zVERSION` (masing-masing lewat koneksi baru, timeout 2
  detik) dan menyimpan hasil selama 15 detik. Pemeriksaan VirusTotal hanya membaca counter lookup
  dalam lock yang sama dengan pembatas kuota dan tidak membuat request keluar.
- Pemeriksaan database memberi peringatan jika di Linux file dapat dibaca group atau pengguna lain;
  pemeriksaan disk dan kuota juga memberi peringatan pada ambang kapasitas yang ditetapkan.
- Status daftar phishing membaca waktu pembaruan URLhaus dan OpenPhish dari `terakhir.json`.
  Respons tidak menampilkan path file dan file JSON yang hilang atau rusak tidak menggagalkan
  endpoint.

Konfigurasi dan nilai default tanpa rahasia ada di [PANDUAN_KONFIGURASI.md](PANDUAN_KONFIGURASI.md).
Pengujian regresi dan known limitations dicatat di [TESTING.md](TESTING.md).

---

## 4. Celah yang Diketahui (Known Issues)

| ID | Tingkat | Status | Temuan | Rekomendasi |
|----|---------|--------|--------|-------------|
| K-01 | **Tinggi** | Ditutup | PIN maintainer pernah ditulis langsung di `tampilan/js/admin.js` dan dicek di browser. | Sudah: `admin.js` memakai `/api/admin/*` (S-09) dan `main.js` (salinan lama berisi PIN) dihapus. PIN lama masih ada di riwayat git tetapi tidak berfungsi lagi. |
| K-02 | **Tinggi** | Ditutup | `tampilan/js/scenario_data.js` (kini `team_data.js`) pernah memuat `SCENARIO_BANK` lengkap dengan kunci jawaban. | Sudah: `SCENARIO_BANK` dihapus dari browser; `game.js` memakai `/api/session/*` (S-01). |
| K-03 | **Tinggi** | Ditutup | `/api/submit-score` & `/api/submit-feedback` pernah menerima skor dari browser. | Sudah: kedua endpoint dihapus; skor hanya lewat `/api/session/<sid>/save` (S-02). |
| K-04 | Sedang | Ditutup | `payloadStatus` membocorkan jawaban. | Sekarang hanya dikirim lewat `/decide` dan `/inspect` dengan alat lama `xray` (per file), yang tidak dipakai frontend. |
| K-05 | Sedang | Ditutup | Di balik Nginx, `remote_addr` selalu IP proxy. | Sudah: ProxyFix + `PROXY_COUNT` (`__init__.py`), langkah server ada di panduan Nginx tim (dibagikan langsung, tidak di repo). |
| K-06 | Sedang | Ditutup | Leaderboard & feedback pernah disalin ke `localStorage`. | Sudah: frontend hanya memakai server; `api.js` membersihkan key lama. |
| K-07 | Rendah | Terbuka | Belum ada Content-Security-Policy. | Tambahkan CSP setelah inline script/style dipindah ke file. |
| K-08 | Rendah | Diterima | Sesi simulasi, rate limiter, dan cache VirusTotal disimpan di memori → hilang saat restart dan berbeda per worker. | Gunicorn `-w 1 --threads N`; rate limit tambahan di Nginx bila multi-worker. |
| K-09 | Sedang | Terbuka | Saat user testing, semua laptop di Wi-Fi kampus keluar lewat **satu IP publik** → simpan skor ke-6 dst. dalam 10 menit ditolak `429`. | Naikkan `SUBMIT_BATAS_PER_IP` (mis. 60) selama sesi uji; Nginx `limit_req` tetap jadi lapis pertama. |
| K-10 | Rendah | Ditutup | Pernah ada dua implementasi utilitas Linux; versi `backend/` lebih lemah (nama dibersihkan, fallback diam-diam). | Sudah (01/12/2026): hanya satu implementasi, versi yang lengkap & teruji, di `simulation/linux_utils.py`. |
| K-11 | Rendah | Ditutup | `data/admin_password.json`, `data/filemate.db`, `data/hasil.csv`, `data/feedback_user.csv` dan `__pycache__/` pernah terlacak git. | Sudah: dihapus dari git + `.gitignore`. Hash lama masih ada di riwayat git → ganti password admin. |

---

## 5. Checklist Deploy Aman

- [ ] `.env` berisi `SECRET_KEY` acak panjang (`python -c "import secrets;print(secrets.token_hex(32))"`)
- [ ] `VIRUSTOTAL_API_KEY` disimpan hanya di `.env` server (atau dibiarkan kosong); tidak ditaruh di frontend/log
- [ ] `ADMIN_PASSWORD_HASH` diisi lewat `python backend/atur_password_admin.py` (min. 8 karakter) dan `.env` yang sama disalin ke setiap server
- [ ] Password admin dibuat ulang di server (segera setelah server jalan, sebelum link disebar)
- [ ] `ADMIN_PATH` diisi nilai acak 12–64 karakter dan tidak ditulis di dokumen, screenshot, atau issue
- [ ] `COOKIE_SECURE=1` dan situs memakai HTTPS
- [ ] `PROXY_COUNT` sesuai jumlah proxy tepercaya (lihat panduan Nginx tim)
- [ ] `SUBMIT_BATAS_PER_IP` disesuaikan untuk sesi user testing (K-09)
- [ ] `SERVE_STATIC=0` bila Nginx yang menyajikan frontend
- [ ] `FLASK_DEBUG` tidak diset
- [ ] Gunicorn 1 worker dan port-nya hanya bisa dijangkau Nginx, tidak terbuka ke internet
- [ ] Layanan ClamAV juga tidak terbuka ke internet
- [ ] Nginx mengizinkan body 21 MiB hanya untuk `/api/cek/pindai`
- [ ] Nginx tidak mengarah ke folder `data/`, `backend/`, `tests/`, atau `.git/`
- [ ] Permission: `data/dummy_files/` read-only; `filemate.db`, `admin_*.json`, `.env` hanya bisa dibaca/ditulis user service (`chmod 600`)
- [ ] Proses di dalam container berjalan sebagai user non-root
- [x] K-01 s.d. K-03 sudah ditutup
