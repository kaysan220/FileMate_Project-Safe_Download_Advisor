# Panduan Tim FileMate (Kelompok 6)

Gabungan dari `PANDUAN_TIM_BACKEND.md`, `core/PANDUAN_KAYSAN.txt`, `core/PANDUAN_YAZID.txt`, dan
`data/PANDUAN_ROHIT.txt`. Isinya: file yang dipegang tiap anggota, perintah penting, dan contekan
saat ditanya dosen. Gambaran sistem lengkap ada di [ARCHITECTURE.md](ARCHITECTURE.md).

## Pembagian tugas

| Anggota | Peran | File utama |
|---------|-------|------------|
| Muhammad Fardan | Project Leader & Frontend | `page/`, `tampilan/`, `image/` |
| Rohit Al Bukhori | Scenario & Data Handling | `data/skenario.json`, `data/buat_dummy.py`, `backend/app/simulation/scenario.py` |
| Kaysan Nawfal | Backend & Logic | `backend/app/` (skor, sanitasi, sesi, database, admin) |
| Muhamad Yazid Firdaus | Linux & Infrastructure | `backend/app/simulation/linux_utils.py`, `data/dummy_files/`, Nginx |

Menjalankan server (semua anggota):

```bash
pip install -r backend/requirements.txt
python backend/wsgi.py          # buka http://127.0.0.1:5000
```

---

## Muhammad Fardan — Frontend

- Seluruh tampilan ada di `page/` (HTML) dan `tampilan/` (CSS & JavaScript).
- Frontend **tidak boleh** menyimpan kunci jawaban atau menghitung skor. Semua data diambil lewat
  `tampilan/js/api.js` dari endpoint di [API_CONTRACT.md](API_CONTRACT.md).
- Setelah mengubah file JS/HTML, jalankan tes berikut untuk memastikan tidak ada kunci jawaban yang
  ikut terkirim ke browser:

  ```bash
  python -m unittest tests.test_sinkron_frontend -v
  ```

---

## Rohit Al Bukhori — Skenario & data

**File:** `data/skenario.json` (bank soal SPOOFING, HASH, FATIGUE), `data/buat_dummy.py`,
dan `pilih_skenario()` di `backend/app/simulation/scenario.py`.

**Setelah mengubah `skenario.json`** (menambah soal atau mengganti nama file), jalankan:

```bash
python data/buat_dummy.py                          # buat ulang file dummy + hash
python -m unittest tests.test_sinkron_frontend -v  # cek id unik & file dummy lengkap
```

`buat_dummy.py` membuat file dummy aman sesuai magic bytes, mengatur permission (755 jika `perm`
berisi `x`, selain itu 644), lalu menulis hash SHA-256 asli ke `skenario.json`. Untuk file malware
di kasus HASH, `expectedHash` sengaja dibuat berbeda.

Aturan menulis soal: `id` skenario dan `id` file harus unik di seluruh bank, dan `realName` harus
sama dengan nama file di `data/dummy_files/`. Detail field: [DATA_SCHEMA.md](DATA_SCHEMA.md).

**Contekan sidang:**

- *"Bagaimana cara program mengacak soal?"*
  `pilih_skenario()` membaca `data/skenario.json`, mengambil **1 skenario acak per kategori** dengan
  `random.choice()`, lalu mengacak urutan kasus dan urutan file di dalamnya dengan `random.shuffle()`.
- *"Bagaimana kunci jawaban tidak bocor?"*
  Sebelum dikirim ke browser, `versi_publik()` membuang `isMalware`, `payloadStatus`, hint, ending,
  dan pembahasan. Semua itu hanya dikirim server setelah pemain mengambil keputusan.

---

## Kaysan Nawfal — Backend & logika

**File:** semua di `backend/app/`, terutama `scoring/calculator.py`, `common/sanitize.py`,
`simulation/service.py`, `leaderboard/repository.py`, `feedback/repository.py`, `admin/auth.py`.

**Fungsi untuk sidang Algoritma & Pemrograman:**

| No | Fungsi | File | Yang dijelaskan |
|----|--------|------|-----------------|
| 1 | `pilih_skenario()` | `simulation/scenario.py` | Membaca JSON, pemilihan acak, pengacakan urutan |
| 2 | `nilai()`, `kategori_risiko()` | `scoring/calculator.py` | Perhitungan skor & percabangan kategori |
| 3 | `sensor_nama()`, `sanitasi_teks_csv()` | `common/sanitize.py` | Pengolahan string, privasi & anti-injection |
| 4 | `simpan_skor()`, `top_skor()` | `leaderboard/repository.py` | Menyimpan & mengurutkan papan peringkat |
| 5 | `simpan_feedback()` | `feedback/repository.py` | Menyimpan masukan + kode responden `P01`, `P02`, … |
| 6 | `selesaikan()` | `simulation/service.py` | Perulangan atas semua kasus & file untuk skor akhir |

Penjelasan singkat:

- `nilai(jumlah_malware_dibuka, jumlah_salah_hapus, jumlah_hint)`: modal 100 poin. Buka malware −15,
  hapus file aman −5, pakai hint −5. `max(0, skor)` menangani edge case agar skor tidak minus.
  Kategori risiko: `<= 50` TINGGI, `51–80` SEDANG, `> 80` RENDAH.
- `sensor_nama(nama_input)`: membuang karakter berbahaya (`< > " ' & = + - @`), lalu hanya menyisakan
  huruf awal dan akhir (`Rohit` → `R****T`). Input kosong → `A****M`.
- `simpan_skor()` & `simpan_feedback()`: menulis ke tabel SQLite `scores` dan `feedback` dengan query
  berparameter (`?`), sehingga aman dari SQL injection.

Pseudocode semua fungsi di atas: [PSEUDOCODE.md](PSEUDOCODE.md).

---

## Muhamad Yazid Firdaus — Linux & infrastruktur

**File:** `backend/app/simulation/linux_utils.py` (memanggil `sha256sum`, `file --mime-type`,
`ls -l`, `stat`), folder `data/dummy_files/`, dan konfigurasi server.

**Perintah di server Linux/Ubuntu** (dari folder proyek):

```bash
# a) Permission file dummy: buat_dummy.py sudah mengatur 755 (bisa dieksekusi) / 644 (hanya baca)
python3 data/buat_dummy.py
ls -l data/dummy_files/

# b) Kunci file data & rahasia (hanya pemilik server yang bisa baca/tulis — least privilege)
<<<<<<< HEAD
chmod 600 data/filemate.db data/admin_password.json data/admin_lock.json .env
=======
chmod 600 data/filemate.db data/admin_lock.json .env
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

# c) Perintah demo ke dosen
file --mime-type data/dummy_files/Kupon_Belanja_Gratis.pdf.exe
sha256sum data/dummy_files/Aplikasi_Edit_Video_Pro.zip
sqlite3 data/filemate.db "SELECT nama_anonim, skor, waktu, kategori_risiko FROM scores;"

# d) Bukti pengujian (harus 0 skipped di Linux)
python3 -m unittest -v tests.test_linux_utils
```

**Keamanan kode `linux_utils.py` (poin plus DKS & Linux):**

- Nama file berbahaya **ditolak**, bukan dibersihkan diam-diam: `/`, `\`, `..`, NUL, karakter kontrol,
  dan karakter Unicode pembalik arah (RLO). Path akhir dicek dengan `realpath` + `commonpath`, dan
  symlink ditolak → kebal Path Traversal (`../../etc/passwd`).
- `subprocess.run([...], shell=False)` + argumen `--` → kebal Command Injection (`; rm -rf /`) dan
  argument injection (nama file `-rf`).
- Environment perintah dibersihkan (`SECRET_KEY` tidak ikut), timeout 3 detik, keluaran divalidasi.
- Jika perintah gagal, server menjawab `503` dengan pesan umum; detail hanya masuk log server.

**Nginx & reverse proxy:** ikuti [NGINX_KEAMANAN_ADMIN.md](NGINX_KEAMANAN_ADMIN.md) (IP asli dari
Cloudflare, `PROXY_COUNT` di `.env`, `limit_req` untuk login admin, firewall). Contoh konfigurasi
singkat di panduan lama tidak lagi dipakai karena belum meneruskan IP asli.
