# TESTING — FileMate

Panduan pengujian FileMate: unit test otomatis, uji API manual, uji keamanan, dan
checklist user testing. *(Diperbarui 29/12/2026.)*

---

## 1. Persiapan

```bash
pip install -r backend/requirements.txt    # Python 3.12 atau lebih baru
```

Tes Python memakai `unittest` bawaan (tanpa pytest). Tes backend membuat database SQLite dan file
admin di folder sementara, jadi data lokal asli **tidak tersentuh**. Node.js 22 atau lebih baru
diperlukan untuk menjalankan tes JavaScript; suite ini tidak mengunggah file atau menghubungi
VirusTotal.

---

## 2. Unit Test Otomatis (`tests/`)

Jalankan dari root proyek:

```bash
# Suite JavaScript scanner/analyzer (Node.js)
node --test tests/*.test.js

# Suite Python backend
python -m unittest discover -s tests -v
# atau per file:
python -m unittest tests.test_linux_utils -v
python -m unittest tests.test_sinkron_frontend -v
python -m unittest tests.test_virustotal tests.test_simulation_utils_endpoints -v
```

Di Windows PowerShell, perintah yang sama berlaku karena Node.js membaca pola `*` sendiri.
Perintah `node --test tests` (nama folder saja) gagal di Node.js 24.

### Tes Python: 316

| File | Yang diuji | Jumlah |
|------|------------|-------:|
| `test_sinkron_frontend.py` | Kontrak frontend, admin, log, scoring, sanitasi, waktu, dan kecocokan skenario dengan file dummy | 122 |
| `test_linux_utils.py` | Utilitas Linux: nama berbahaya, path traversal, symlink, environment bersih, timeout, fallback berlabel | 29 |
| `test_clamav.py` | `/api/cek/pindai` dan protokol ClamAV dengan server tiruan | 20 |
| `test_sprint_skor.py` | Skor CLI sama dengan web | 19 |
| `test_virustotal.py` | Input hash, respons provider, cache, batas per IP dan global, tidak ada upload | 18 |
| `test_sprint_bukti.py` | Submenu periksa dan Cek File di CLI | 17 |
| `test_sprint_tampilan.py` | Teks penutup kasus, panduan, dan menu CLI | 16 |
| `test_admin_system.py` | Status sistem di halaman admin | 15 |
| `test_daftar_phishing.py` | Daftar URLhaus/OpenPhish dan skrip pembaruannya | 9 |
| `test_umur_domain.py` | Umur domain lewat RDAP, tanpa internet | 9 |
| `test_sprint_link_menu.py` | Menu Cek Link di CLI | 9 |
| `test_cek_link.py` | `/api/cek/reputasi-link` | 8 |
| `test_sprint_link_skor.py` | Skor risiko link di CLI | 8 |
| `test_sprint_data.py` | Membaca `skenario.json` di CLI | 7 |
| `test_scenario_randomization.py` | Urutan kasus tetap, urutan isi diacak | 5 |
| `test_simulation_utils_endpoints.py` | `/api/hash` dan `/api/inspect` | 4 |
| `test_risiko_file.py` | Risiko file sesuai contoh di `data/uji/risiko_file.json` | 1 |

### Tes JavaScript: 111

| File | Yang diuji | Jumlah |
|------|------------|-------:|
| `inspector.test.js` | Cek File, nama menyamar, SHA-256 per ukuran, dan tahap lanjut | 56 |
| `pe_analyzer.test.js` | Struktur program Windows | 11 |
| `risk_assessment.test.js` | `assessFileRisk()` | 9 |
| `extended_format_analyzer.test.js` | Struktur format lain | 8 |
| `metadata_analyzer.test.js` | Metadata gambar, PDF, dan arsip | 8 |
| `static_threat_analyzer.test.js` | Tanda statis di program | 8 |
| `link_risk.test.js` | Skor risiko link | 6 |
| `digital_signature_analyzer.test.js` | Tanda tangan digital | 4 |
| `link_reputation_api.test.js` | Data yang dikirim saat cek reputasi link | 1 |

### Hasil terakhir

29/12/2026 di Windows, Python 3.14.0 dan Node.js 24.12.0:

- **JavaScript:** 111 lulus dari 111.
- **Python:** 316 tes, 304 lulus, 9 dilewati, 3 error.

Sembilan tes yang dilewati butuh Linux atau izin symlink. Tiga error berupa `PermissionError` saat Windows
menghapus database di folder sementara karena berkasnya masih terbuka:

- `test_admin_system`: `test_database_reports_size_counts_and_no_server_paths_or_secrets`
- `test_clamav`: `test_log_tidak_memuat_data_file_dan_pindai_tidak_menaikkan_hitungan_reputasi`
- `test_cek_link`: `test_link_logs_never_store_host_or_path_or_increment_file_check_count`

Hasil uji sebelumnya ada di [bagian 7](#7-hasil-uji-terakhir).

`test_sinkron_frontend.py` menguji request **persis seperti yang dikirim halaman web**, pengamanan admin,
kontrak utilitas, scoring, sanitasi, cap waktu, serta kecocokan skenario dengan file dummy.

Tes skrip server `backend/atur_password_admin.py` (atur password, `--buka-kunci`) juga ada di `TesAdmin` (`tests/test_sinkron_frontend.py`).

### 2.1 Pola fixture

```python
from backend.app import create_app
from backend.app.admin import auth
from backend.app.common import kiriman

# Database sementara
app = create_app({"TESTING": True, "DB_PATH": str(tmp / "test.db")})

# File penundaan login sementara + password admin dari .env palsu
mock.patch.object(auth, "LOCK_PATH", str(tmp / "admin_lock.json"))
mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": auth.buat_hash_password(sha256_hex)})

# Batas kiriman per IP disimpan di memori -> kosongkan tiap tes
kiriman.reset_batas_kiriman()
```

### 2.2 Tes CLI `sprint_logic/`

```bash
python -m unittest tests.test_sprint_data tests.test_sprint_bukti tests.test_sprint_skor tests.test_sprint_tampilan tests.test_sprint_link_skor tests.test_sprint_link_menu -v
```

| File | Yang diuji |
|------|------------|
| `test_sprint_data.py` | Membaca dan memvalidasi `skenario.json`, skenario rusak diabaikan |
| `test_sprint_bukti.py` | Submenu periksa, file dummy, ekstensi ganda di Cek File, izin file log |
| `test_sprint_skor.py` | Skor CLI sama dengan kalkulator web, petunjuk sekali per kasus, jebakan dan langganan mengakhiri kasus |
| `test_sprint_tampilan.py` | `tutup_kasus()` untuk status `selesai`, `jebakan_dibuka`, `langganan` di ketiga kasus (ending, pelajaran, teks langganan, risiko file tertinggi beserta alasan yang `cocok`); `feedback_akhir()` dengan ringkasan `None`, `aturan_terlemah` `None`, dan ringkasan lengkap, serta sisa file di HASH yang selesai ditulis "tidak dipakai" (bukan "tidak diputuskan"); panduan memakai angka penalti dari konstanta; `minta_pilihan()` mengembalikan huruf besar; urutan menu, dan pilihan 1-4 memanggil fungsi yang benar |
| `test_sprint_link_skor.py` | `rapikan_link()` dan `nilai_risiko_link()`: contoh di `cek_link.json`, link tidak valid, kredensial dan query dibuang |
| `test_sprint_link_menu.py` | Menu Cek Link: link tidak valid dan jawaban selain y/t diminta ulang, Enter kosong kembali ke menu, `merek.json` hilang atau rusak, link tidak masuk log, tanpa akses internet |

Uji manual: jalankan `python sprint_logic/Logika_Python.py`, pilih menu 3 (Mulai Simulasi), lalu mainkan alur di bawah.

| Alur | Input per kasus (FATIGUE / SPOOFING / HASH) | Yang diharapkan |
|------|---------------------------------------------|-----------------|
| Semua benar | Buka file aman, hapus jebakan; di HASH hapus versi Pro lalu buka versi Gratis | Tiga kasus "Selesai", goodEnding tampil, "Semua keputusanmu tepat" |
| HASH langsung pasang versi Gratis | FATIGUE dan SPOOFING benar; di HASH, kalau versi Gratis muncul lebih dulu (urutan file acak), langsung pilih A | Kasus HASH "Selesai, 1 file tidak dipakai", alasan tetap "Semua keputusanmu tepat" |
| Semua dibuka | Pilih A terus sampai jebakan terbuka | Tiap kasus berakhir di jebakan pertama, badEnding tampil, sisa file tercatat "tidak diputuskan", skor 40 TINGGI |
| Langganan | FATIGUE dan SPOOFING benar, HASH pilih L | Kasus HASH "Selesai lewat langganan", teks langganan tampil, skor 100 |

Uji manual menu 2 (Cek Link):

| Link | Ada desakan? | Yang diharapkan |
|------|--------------|-----------------|
| `https://mitraniaga.example/tagihan` | t | 0 dari 7, RENDAH, domain resmi |
| `http://toko-baru.example` | y | 3 dari 7, SEDANG |
| `https://mitranlaga.example/bayar` | y | 5 dari 7, TINGGI, beda tipis dengan `mitraniaga.example` |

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
curl -s -X POST $B/session/SID/inspect -H "Content-Type: application/json" -d '{"file_id":"FILE_ID","tool":"properti"}'
curl -s -X POST $B/session/SID/decide -H "Content-Type: application/json" -d '{"file_id":"FILE_ID","action":"delete"}'
curl -s -X POST $B/session/SID/hint   -H "Content-Type: application/json" -d '{"scenario_id":"SCENARIO_ID"}'
curl -s -X POST $B/session/SID/finish
curl -s -X POST $B/session/SID/save   -H "Content-Type: application/json" -d '{"username":"Rohit"}'
curl -s -X POST $B/session/SID/feedback -H "Content-Type: application/json" -d '{"message":"Bagus"}'

# --- Utilitas Linux ---
curl -s "$B/inspect?file=Daftar_Berkas_Rapat.pdf"
curl -s "$B/hash?file=Daftar_Berkas_Rapat.pdf"

# --- Admin (kirim SHA-256 dari password, simpan cookie) ---
H=$(printf '%s' 'password-admin' | sha256sum | cut -d' ' -f1)
curl -s $B/admin/status
curl -s -c jar.txt -X POST $B/admin/login -H "Content-Type: application/json" -d "{\"password_hash\":\"$H\"}"
curl -s -b jar.txt $B/admin/feedback
curl -s -b jar.txt $B/admin/summary
curl -s -b jar.txt -OJ $B/admin/export/feedback
# Request yang mengubah data butuh csrf_token dari respons login. Perintah ini menghapus semua masukan.
curl -s -b jar.txt -X POST $B/admin/clear/feedback -H "X-CSRF-Token: TOKEN"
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
| T-06 | XSS | Nama `<img src=x onerror=alert(1)>`, feedback `<script>alert(1)</script>` | Tidak ada alert di leaderboard / halaman admin | S-05 |
| T-07 | CSV injection | Feedback `=HYPERLINK("http://contoh")`, ekspor, buka di Excel | Sel tampil sebagai teks `'=HYPERLINK...` | S-06 |
| T-08 | Brute force password admin | 5x `POST /admin/login` dengan hash salah | Percobaan ke-5 `429` + `Retry-After: 30` | S-09 |
| T-09 | Akses admin tanpa login | `GET /api/admin/export/scores` tanpa cookie | `401` | S-09 |
| T-10 | Body besar | POST body > 16 KB | `413` | S-11 |
| T-11 | Security headers | `curl -I http://127.0.0.1:5000/api/leaderboard` | Ada `X-Frame-Options: DENY`, `nosniff` | S-10 |
| T-12 | Folder data tertutup | Buka `/data/skenario.json` dan `/data/filemate.db` di browser | `404` | S-15 |
| T-13 | Scanner lokal | Scan file di beranda sambil memantau Network | Tidak ada upload file | S-14 |
| T-14 | Skor palsu dari browser | `POST /api/submit-score` dengan `score` 100 | `404` (endpoint sudah dihapus) | K-03 |
| T-15 | Spam leaderboard | 6 sesi selesai lalu `/save` dalam 10 menit dari IP yang sama | Ke-6 `429` | S-16 |
| T-16 | Privasi dan kuota lookup reputasi | Pantau request browser; kirim hash berbeda dari beberapa IP uji | Body hanya berisi SHA-256; tidak ada file/byte atau API key; batas global menolak miss tambahan tetapi cache hit tetap tersedia | S-17 |

> T-08 dan T-15 mengubah state penundaan/batas. Jalankan di server uji, atau hapus
> `data/admin_lock.json` dan restart server setelahnya.
> Jangan gunakan API key produksi untuk uji error/provider; tes otomatis memakai key dummy.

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
- [ ] Server berjalan, data sudah di-reset (halaman admin → kosongkan data, atau `DB_PATH` khusus sesi uji)
- [ ] `SUBMIT_BATAS_PER_IP` dinaikkan bila responden memakai Wi-Fi yang sama (SECURITY.md K-09)
- [ ] Formulir observasi & stopwatch siap
- [ ] Responden belum pernah melihat kunci jawaban

### 6.2 Skenario tugas

| No | Tugas untuk responden | Indikator berhasil |
|----|-----------------------|--------------------|
| 1 | Buka beranda dan temukan cara memulai simulasi | < 30 detik tanpa bantuan |
| 2 | Pindai satu file milikmu di scanner beranda | Hasil scan terbaca dan dipahami |
| 3 | Selesaikan 3 kasus simulasi | Semua kasus selesai |
| 4 | Cek properti file dan bandingkan kode SHA-256 minimal sekali | Fitur ditemukan sendiri |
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
Unduh hasil dari halaman admin (CSV skor & masukan), lalu catat rata-rata skor, sebaran
kategori risiko, dan 3 masukan utama di laporan.

---

## 7. Hasil Uji Terakhir

| Tanggal | Penguji | Lingkup | Hasil |
|---------|---------|---------|-------|
| 14/11/2026 | Kaysan | Smoke test semua endpoint via Flask test client (Windows) | Semua endpoint merespons sesuai kontrak; path traversal ditolak (`400`); keputusan ganda `409`; admin tanpa login `401`; endpoint tak dikenal `404` JSON |
| 21/11/2026 | Kaysan | `python -m unittest tests.test_linux_utils tests.test_sinkron_frontend` (Windows, Python 3.10, Node 26) | **48 tes OK, 3 di-skip**. Kedua server (saat itu `app.py` & `backend/`) menjawab identik |
| 01/12/2026 | Kaysan | `python -m unittest discover -s tests` setelah penyatuan backend (Windows, Python 3.10.6) | **63 tes OK, 8 di-skip** (tes Linux asli & symlink) |
| 22/12/2026 | Kaysan | `node --test tests`; tes Python terarah; suite Python penuh (Windows) | JavaScript: **87/87 lulus**. Python terarah setelah perbaikan review: **15/15 lulus**. Suite penuh: **93 tes, 26 gagal, 15 error, 8 di-skip**; seluruh gagal/error berada di pemeriksaan `data/dummy_files` pada `test_sinkron_frontend.py` (placeholder OneDrive hilang/tidak terbaca dan CRLF/LF). Kegagalan fixture yang sama tercatat sebelum Tahap 9; tidak ada kegagalan scanner/VirusTotal pada suite penuh. |
| 28/12/2026 | Fardan | `python -m unittest discover -s tests` dan CLI `sprint_logic` dimainkan 3 kali (Windows) | Suite Python: **285 tes, 4 error, 9 di-skip, 0 gagal**. Tiga error berupa `PermissionError` Windows saat membersihkan folder sementara (`test_admin_system`, `test_cek_link`, `test_clamav`). Satu error di `test_sprint_skor.test_tampilkan_bukti_menandai_aturan_jenis_dan_checksum`: tes memanggil submenu `tampilkan_bukti()` tanpa input sehingga `EOFError`; error ini juga ada di `HEAD`. `test_sprint_tampilan.py`: **14/14 lulus**. CLI: semua benar skor 95 (1 petunjuk), semua dibuka skor 40 TINGGI, langganan di HASH skor 100, versi Gratis lebih dulu di HASH skor 100 dengan "1 file tidak dipakai"; ending, teks langganan, dan risiko file tampil sesuai status. |
| 29/12/2026 | Tes otomatis | Suite Python (dijalankan paralel per bagian) dan `node --test tests/*.test.js` (Windows, Python 3.14.0, Node.js 24.12.0) | JavaScript: **111/111 lulus**. Python: **316 tes, 304 lulus, 9 di-skip, 3 error, 0 gagal**. Ketiga error berupa `PermissionError` Windows yang sama seperti pada 28/12/2026. |

### Catatan validasi 25/12/2026

Pada 25/12/2026 di Windows: suite Python **120 lulus, 8 dilewati**; pemeriksaan sintaks
JavaScript (`node --check`) lulus untuk seluruh berkas `.js`. Suite Node.js menjalankan 49 tes:
**46 lulus dan 3 gagal**. Kegagalan yang tercatat berada di `inspector.test.js` dan integrasi
`metadata_analyzer.test.js` (test harness meminta simbol yang tidak tersedia pada `inspector.js`),
serta urutan pemuatan analyzer pada `pe_analyzer.test.js`. Kegagalan ini juga ada pada kondisi
`HEAD` yang diperiksa, jadi belum terbukti disebabkan perubahan Tahap 1–4; suite JavaScript tetap
belum hijau.

Format yang didukung sebagian, batas pembacaan, dan arti `partial`/`unsupported` ada di [SCANNER.md](SCANNER.md).
