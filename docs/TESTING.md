# TESTING — FileMate

Panduan pengujian FileMate: unit test otomatis, uji API manual, uji keamanan, dan
checklist user testing. *(Diperbarui 01/12/2026.)*

---

## 1. Persiapan

```bash
pip install -r backend/requirements.txt
```

Tes memakai `unittest` bawaan Python (tanpa pytest). Setiap tes membuat database SQLite dan file
admin di folder sementara, jadi `data/filemate.db` dan `data/admin_*.json` asli **tidak tersentuh**.
Node.js (opsional) dipakai untuk memastikan `team_data.js` tidak lagi berisi bank soal; jika
tidak ada, tes itu otomatis di-skip.

---

## 2. Unit Test Otomatis (`tests/`)

Jalankan dari root proyek:

```bash
python -m unittest discover -s tests -v
# atau per file:
python -m unittest tests.test_linux_utils -v
python -m unittest tests.test_sinkron_frontend -v
```

| File | Yang diuji | Jumlah |
|------|------------|--------|
| `test_linux_utils.py` | `backend/app/simulation/linux_utils.py`: nama berbahaya ditolak, path traversal & symlink, `shell=False` + `--`, environment bersih, timeout/exit code/keluaran aneh → `UtilitasLinuxError`, pesan error tidak bocor, fallback non-Linux berlabel, tes Linux asli | 29 (8 di-skip di Windows) |
| `test_sinkron_frontend.py` | Lihat rincian di bawah | 34 |

Rincian `test_sinkron_frontend.py`:

| Kelas | Yang diuji |
|-------|------------|
| `TesKontrakFrontend` (14) | Request **persis seperti `game.js` / `result.js` / `leaderboard.js` / `dashboard.js`**: alur main sampai simpan & feedback, kunci jawaban tidak terkirim di awal, `/inspect`, batas simpan per IP, sanitasi nama & feedback, urutan & limit leaderboard, statistik dashboard, endpoint lama `/api/submit-*` menjawab 404, cap waktu di ekspor CSV |
<<<<<<< HEAD
| `TesAdmin` (3) | Menu Satgas: buat password, login, logout, `401` tanpa login, ekspor CSV ber-BOM, kosongkan data, penundaan setelah 5x password salah, password disimpan sebagai PBKDF2 |
=======
| `TesAdmin` (13) | Menu Satgas: login dengan password dari `.env`, logout, `401` tanpa login, `503` jika password belum diatur, rute setup/recovery/reset tidak ada, ekspor CSV ber-BOM, kosongkan data, penundaan setelah 5x salah, blokir IP di salah ke-35 (hanya dibuka skrip), kunci global sementara, `.env` hanya berisi PBKDF2, skrip `atur_password_admin.py` |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
| `TesUtilitasLinuxAPI` (4) | `/api/hash` & `/api/inspect`: nama berbahaya `400`, hash sama dengan isi file, field respons, perintah gagal `503` tanpa detail |
| `TesLogika` (5) | `nilai()`, batas `kategori_risiko()`, `sensor_nama()` (termasuk idempoten), `sanitasi_teks_csv()` |
| `TesCapWaktu` (2) | Format cap waktu & zona WIB |
| `TesDataSinkron` (6) | Kunci jawaban tidak ada di file frontend, kode SHA-256 skenario HASH, file dummy lengkap & isinya sesuai `buat_dummy.py`, id unik |

<<<<<<< HEAD
Tes recovery & reset password cadangan (`/api/admin/recovery`, `/reset`) ada di `TesAdmin` (`tests/test_sinkron_frontend.py`).
=======
Tes skrip server `backend/atur_password_admin.py` (atur password, `--buka-kunci`) juga ada di `TesAdmin` (`tests/test_sinkron_frontend.py`).
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

### 2.1 Pola fixture

```python
from backend.app import create_app
from backend.app.admin import auth
from backend.app.common import kiriman

# Database sementara
app = create_app({"TESTING": True, "DB_PATH": str(tmp / "test.db")})

<<<<<<< HEAD
# File admin sementara (password & penundaan login)
mock.patch.object(auth, "PASSWORD_PATH", str(tmp / "admin_password.json"))
mock.patch.object(auth, "LOCK_PATH", str(tmp / "admin_lock.json"))
=======
# File penundaan login sementara + password admin dari .env palsu
mock.patch.object(auth, "LOCK_PATH", str(tmp / "admin_lock.json"))
mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": auth.buat_hash_password(sha256_hex)})
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

# Batas kiriman per IP disimpan di memori -> kosongkan tiap tes
kiriman.reset_batas_kiriman()
```

---

## 3. Uji API Manual (curl)

Jalankan server: `python backend/wsgi.py`.

```bash
B=http://127.0.0.1:5000/api

# --- Data publik ---
curl -s $B/dashboard-stats
curl -s "$B/leaderboard?limit=3"
curl -s -X POST $B/submit-score -H "Content-Type: application/json" -d '{"username":"x","score":100,"time":"00:10"}'   # 404 (sudah dihapus)

# --- Alur sesi (skor dihitung server) ---
curl -s -X POST $B/session/start
curl -s -X POST $B/session/SID/inspect -H "Content-Type: application/json" -d '{"file_id":"FILE_ID","tool":"xray"}'
curl -s -X POST $B/session/SID/decide -H "Content-Type: application/json" -d '{"file_id":"FILE_ID","action":"delete"}'
curl -s -X POST $B/session/SID/hint   -H "Content-Type: application/json" -d '{"scenario_id":"SCENARIO_ID"}'
curl -s -X POST $B/session/SID/finish
curl -s -X POST $B/session/SID/save   -H "Content-Type: application/json" -d '{"username":"Rohit"}'
curl -s -X POST $B/session/SID/feedback -H "Content-Type: application/json" -d '{"message":"Bagus"}'

# --- Utilitas Linux ---
curl -s "$B/inspect?file=Aplikasi_Edit_Video_Pro.zip"
curl -s "$B/hash?file=Aplikasi_Edit_Video_Pro.zip"

# --- Admin (kirim SHA-256 dari password, simpan cookie) ---
H=$(printf '%s' 'password-admin' | sha256sum | cut -d' ' -f1)
curl -s $B/admin/status
curl -s -c jar.txt -X POST $B/admin/login -H "Content-Type: application/json" -d "{\"password_hash\":\"$H\"}"
curl -s -b jar.txt $B/admin/feedback
curl -s -b jar.txt -OJ $B/admin/export/feedback
```

---

## 4. Uji Keamanan

| ID | Uji | Langkah | Hasil yang diharapkan | Kontrol |
|----|-----|---------|-----------------------|---------|
| T-01 | Kunci jawaban tidak bocor | DevTools → Network → respons `/session/start` | Tidak ada `isMalware`, `payloadStatus`, `hintText`, ending | S-01 |
| T-02 | Keputusan ganda | Kirim `decide` 2x untuk file yang sama | Kedua kali `409` | S-02 |
| T-03 | Path traversal | `/api/hash?file=../../.env`, `?file=..%2F..%2F.env`, `?file=..\\..\\.env` | `400 "Nama file tidak valid"`, isi file tidak tampil | S-07 |
| T-04 | Command injection | `/api/inspect?file=a.pdf;ls`, `?file=$(whoami)`, `?file=-rf` | `400` (file tidak ada), perintah tidak dijalankan | S-08 |
| T-05 | SQL injection | Feedback `{"message":"'); DROP TABLE scores;--"}` | Tersimpan sebagai teks biasa, tabel tetap ada | S-04 |
| T-06 | XSS | Nama `<img src=x onerror=alert(1)>`, feedback `<script>alert(1)</script>` | Tidak ada alert di leaderboard / menu admin | S-05 |
| T-07 | CSV injection | Feedback `=HYPERLINK("http://contoh")`, ekspor, buka di Excel | Sel tampil sebagai teks `'=HYPERLINK...` | S-06 |
| T-08 | Brute force password admin | 5x `POST /admin/login` dengan hash salah | Percobaan ke-5 `429` + `Retry-After: 30` | S-09 |
| T-09 | Akses admin tanpa login | `GET /api/admin/export/scores` tanpa cookie | `401` | S-09 |
| T-10 | Body besar | POST body > 16 KB | `413` | S-11 |
| T-11 | Security headers | `curl -I http://127.0.0.1:5000/api/leaderboard` | Ada `X-Frame-Options: DENY`, `nosniff` | S-10 |
| T-12 | Folder data tertutup | Buka `/data/skenario.json` dan `/data/filemate.db` di browser | `404` | S-15 |
| T-13 | Scanner lokal | Scan file di beranda sambil memantau Network | Tidak ada upload file | S-14 |
| T-14 | Skor palsu dari browser | `POST /api/submit-score` dengan `score` 100 | `404` (endpoint sudah dihapus) | K-03 |
| T-15 | Spam leaderboard | 6 sesi selesai lalu `/save` dalam 10 menit dari IP yang sama | Ke-6 `429` | S-16 |

> T-08 dan T-15 mengubah state penundaan/batas. Jalankan di server uji, atau hapus
> `data/admin_lock.json` dan restart server setelahnya.

---

## 5. Uji Lintas Lingkungan

| Lingkungan | Yang dicek | Hasil yang diharapkan |
|------------|------------|-----------------------|
| Windows (dev) | `/api/hash`, `/api/inspect` | Berhasil; `engine` berisi `fallback NON-Linux`, `mime_linux: null` |
| Linux / server | Endpoint yang sama | `engine` = `Linux CLI (...)`; hash sama dengan `sha256sum` manual |
| Linux / server | `python3 -m unittest -v tests.test_linux_utils` | 0 skipped (bukti untuk dosen) |
| Tanpa server | Buka `page/play.html` langsung dari file | Simulasi tidak bisa dimulai dan muncul pesan bahwa server harus dijalankan |
| Tema | Gelap/terang di semua halaman | Teks terbaca, pilihan tersimpan |
| Layar HP (360 px) | Semua halaman | Tidak ada scroll horizontal |
| Browser | Chrome, Firefox, Edge | Fungsi utama berjalan |

---

## 6. Checklist User Testing

Lakukan dengan **minimal 5 responden** di luar tim. Catat kode responden (`P01`, `P02`, …) dari feedback.

### 6.1 Persiapan
- [ ] Server berjalan, data sudah di-reset (menu admin → kosongkan data, atau `DB_PATH` khusus sesi uji)
- [ ] `SUBMIT_BATAS_PER_IP` dinaikkan bila responden memakai Wi-Fi yang sama (SECURITY.md K-09)
- [ ] Formulir observasi & stopwatch siap
- [ ] Responden belum pernah melihat kunci jawaban

### 6.2 Skenario tugas

| No | Tugas untuk responden | Indikator berhasil |
|----|-----------------------|--------------------|
| 1 | Buka beranda dan temukan cara memulai simulasi | < 30 detik tanpa bantuan |
| 2 | Pindai satu file milikmu di scanner beranda | Hasil scan terbaca dan dipahami |
| 3 | Selesaikan 3 kasus simulasi | Semua kasus selesai |
| 4 | Gunakan X-Ray Inspect dan Cek SHA-256 minimal sekali | Fitur ditemukan sendiri |
| 5 | Baca halaman hasil: skor, kategori risiko, dan pelajaran | Bisa menjelaskan kesalahannya |
| 6 | Kirim feedback | Feedback tersimpan |
| 7 | Buka halaman panduan dan temukan materi ekstensi ganda | Materi ditemukan |

### 6.3 Yang diamati
- [ ] Waktu penyelesaian simulasi
- [ ] Skor & kategori risiko
- [ ] Jumlah hint yang dipakai
- [ ] Titik di mana responden bingung / bertanya
- [ ] Error atau tampilan rusak

### 6.4 Pertanyaan pasca-uji (skala 1–5)
1. Simulasi mudah dipahami.
2. Saya sekarang bisa mengenali ekstensi ganda (`.pdf.exe`).
3. Saya paham kegunaan pengecekan SHA-256.
4. Hint dan pelajaran di halaman hasil membantu.
5. Tampilan nyaman dilihat.
6. Saya akan merekomendasikan FileMate ke teman.

### 6.5 Rekap
Unduh hasil dari menu Satgas (Unduh CSV skor & masukan), lalu catat rata-rata skor, sebaran
kategori risiko, dan 3 masukan utama di laporan.

---

## 7. Hasil Uji Terakhir

| Tanggal | Penguji | Lingkup | Hasil |
|---------|---------|---------|-------|
| 14/11/2026 | Kaysan | Smoke test semua endpoint via Flask test client (Windows) | Semua endpoint merespons sesuai kontrak; path traversal ditolak (`400`); keputusan ganda `409`; admin tanpa login `401`; endpoint tak dikenal `404` JSON |
<<<<<<< HEAD
| 21/11/2026 | Kaysan (dibantu Claude) | `python -m unittest tests.test_linux_utils tests.test_sinkron_frontend` (Windows, Python 3.10, Node 26) | **48 tes OK, 3 di-skip**. Kedua server (saat itu `app.py` & `backend/`) menjawab identik |
| 01/12/2026 | Kaysan (dibantu Claude) | `python -m unittest discover -s tests` setelah penyatuan backend (Windows, Python 3.10.6) | **63 tes OK, 8 di-skip** (tes Linux asli & symlink) |
=======
| 21/11/2026 | Kaysan | `python -m unittest tests.test_linux_utils tests.test_sinkron_frontend` (Windows, Python 3.10, Node 26) | **48 tes OK, 3 di-skip**. Kedua server (saat itu `app.py` & `backend/`) menjawab identik |
| 01/12/2026 | Kaysan | `python -m unittest discover -s tests` setelah penyatuan backend (Windows, Python 3.10.6) | **63 tes OK, 8 di-skip** (tes Linux asli & symlink) |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
