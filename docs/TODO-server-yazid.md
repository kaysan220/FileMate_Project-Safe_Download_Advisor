# TODO server untuk Yazid

Versi redesign akan masuk `main` lewat PR (lihat [ALUR-INTEGRASI.md](ALUR-INTEGRASI.md)). Setelah itu, Yazid yang menguji di Linux dan memasang versi baru di server.

Isi redesign ada di [RANGKUMAN-PERUBAHAN.md](RANGKUMAN-PERUBAHAN.md). Pengaturan Nginx dari Kaysan ada di [NGINX_KEAMANAN_ADMIN.md](NGINX_KEAMANAN_ADMIN.md): IP asli, `PROXY_COUNT`, dan `limit_req`.

Aturan:
- Jangan menampilkan atau mengirim isi `.env` ke grup atau repo.
- Bukti uji cukup berisi output perintah dan screenshot, tanpa secret.

| Item | Isi | Prioritas |
| --- | --- | --- |
| 1 | Uji Linux sampai 0 skipped, simpan buktinya | Tinggi |
| 2 | Deploy versi baru dari `main` | Tinggi, setelah semua PR masuk |
| 3 | Header dan cache untuk file statis baru | Sedang |
| 4 | Log error supaya error 500 bisa dilacak | Sedang |
| 5 | Penyesuaian lain yang dibutuhkan kode | Rendah |

## 1. Uji Linux sampai 0 skipped

**Kebutuhan:** di Windows, 8 tes di `tests/test_linux_utils.py` selalu di-skip karena butuh perintah Linux asli, symlink, dan named pipe. Di server Linux, semuanya harus jalan.

**File:** `tests/test_linux_utils.py`, `backend/app/simulation/linux_utils.py`, `data/dummy_files/`

**Tes yang di-skip di Windows** (dari `python -m unittest tests.test_linux_utils -v`, hasilnya `OK (skipped=8)`):

| Tes | Butuh |
| --- | --- |
| `TestSha256.test_memakai_perintah_asli_linux` | Perintah `file`, `sha256sum`, `ls`, `stat` |
| `TestInspeksi.test_mime_dibaca_dari_isi_bukan_ekstensi` | Perintah `file`, `sha256sum`, `ls`, `stat` |
| `TestInspeksi.test_jpg_palsu_terbongkar` | Perintah `file`, `sha256sum`, `ls`, `stat` |
| `TestInspeksi.test_permission_dan_ukuran_sesuai` | Perintah `file`, `sha256sum`, `ls`, `stat` |
| `TestInspeksi.test_engine_linux` | Perintah `file`, `sha256sum`, `ls`, `stat` |
| `TestKeamananFilesystem.test_symlink_keluar_folder_ditolak` | Izin membuat symlink |
| `TestKeamananFilesystem.test_symlink_internal_juga_ditolak` | Izin membuat symlink |
| `TestKeamananFilesystem.test_fifo_named_pipe_ditolak` | `mkfifo` (POSIX) |

**Langkah:**

```bash
git switch main && git pull origin main
python3 -m venv .venv && . .venv/bin/activate
pip install -r backend/requirements.txt
which file stat sha256sum
python3 data/buat_dummy.py
python3 -m unittest discover -s tests -v 2>&1 | tee uji-linux-$(date +%F).txt
```

`buat_dummy.py` membuat ulang isi dummy dan izin filenya (755 untuk aplikasi, 644 untuk dokumen).

**Target:** baris terakhir `OK` tanpa `skipped=`. Kalau masih ada yang skipped, cek alasan di output `-v`. Biasanya ada perintah yang belum terpasang.

**Bukti untuk dosen:**
- [ ] `uji-linux-YYYY-MM-DD.txt`: output tes lengkap.
- [ ] Screenshot terminal: `uname -a`, `python3 --version`, dan baris terakhir hasil tes.
- [ ] Demo manual dari server:

  ```bash
  curl -s "http://127.0.0.1:5000/api/inspect?file=Tagihan_Jatuh_Tempo.pdf.exe"
  curl -s "http://127.0.0.1:5000/api/hash?file=Tagihan_Jatuh_Tempo.pdf.exe"
  sha256sum data/dummy_files/Tagihan_Jatuh_Tempo.pdf.exe
  ```

  Bandingkan hash dari API dengan `sha256sum`, dan cek apakah MIME dari API cocok dengan `file --mime-type`.
- [ ] Simpan bukti di luar repo, atau di `docs/bukti/` kalau tim setuju. Pastikan tidak ada path home, IP server, atau isi `.env` yang terlihat.

Catatan:
- Perintah demo di `docs/PANDUAN_TIM.md` masih memakai file yang sudah dihapus (`Kupon_Belanja_Gratis.pdf.exe`, `Aplikasi_Edit_Video_Pro.zip`). Pakai salah satu dari 9 file di `data/dummy_files/` sekarang.
- Pengecekan dummy bareng Rohit ada di [TODO-data-rohit.md](TODO-data-rohit.md) item 4.

## 2. Deploy versi baru dari `main`

**Kebutuhan:** server menjalankan versi redesign dari `main`, tanpa kehilangan data papan peringkat dan masukan.

**File:** `backend/wsgi.py`, `backend/app/config.py`, `.env` di server (jangan di-commit), dan konfigurasi Nginx serta systemd di server.

**Fakta dari kode:**
- Sesi simulasi disimpan **di memori proses**, jadi gunicorn wajib **1 worker** (boleh beberapa thread). Kalau worker lebih dari satu, sesi pemain bisa "hilang" di tengah main.
- Restart gunicorn memutus semua orang yang sedang main. Deploy di jam sepi.
- Lokasi database diambil dari `DB_PATH` di `.env`. Kalau kosong, dipakai `data/filemate.db`.
- Isi body JSON maksimal 16 KB (`MAX_CONTENT_LENGTH`).
- Sesi kedaluwarsa setelah 1 jam. Maksimal 500 sesi aktif. Lebih dari itu, server membalas 503.

**Langkah:**

```bash
# 1. Backup database dulu
sqlite3 data/filemate.db ".backup 'backup/filemate-$(date +%F-%H%M).db'"
chmod 600 backup/*.db

# 2. Catat versi yang sedang jalan (buat rollback)
git rev-parse --short HEAD

# 3. Tarik main
git switch main
git pull origin main

# 4. Dependensi dan dummy
. .venv/bin/activate
pip install -r backend/requirements.txt
python3 data/buat_dummy.py
python3 -m unittest discover -s tests

# 5. Jalankan ulang
sudo systemctl restart filemate   # sesuaikan nama service
```

Perintah gunicorn di service:

```bash
SERVE_STATIC=0 gunicorn --chdir backend -w 1 --threads 4 -b 127.0.0.1:5000 wsgi:app
```

**Cek setelah deploy:**
- [ ] `https://<domain>/page/index.html` terbuka dengan tema terang.
- [ ] Main satu putaran penuh di `/page/play.html`, dari layar nama sampai halaman hasil.
- [ ] Papan peringkat lama masih ada.
- [ ] Logo di `tampilan/aset/logo/` dan gambar peta di `tampilan/aset/peta/` tampil, tanpa 404 di console browser.
- [ ] `page/dashboard.html` mengalihkan ke Beranda.

**Rollback:** `git switch --detach <hash lama>`, kembalikan backup database kalau perlu, lalu restart.

## 3. Header dan cache untuk file statis baru

**Kebutuhan:** Nginx menyajikan `page/` dan `tampilan/` langsung (`SERVE_STATIC=0`). Di versi baru ada folder dan jenis file baru.

**File:** konfigurasi Nginx di server.

**Yang berubah dari versi lama:**
- Folder `image/` **sudah tidak ada**. Logo pindah ke `tampilan/aset/logo/`, dan aset peta ada di `tampilan/aset/peta/` (PNG dan SVG). Hapus `location /image/` kalau ada.
- `config.py` masih menulis `"image"` di `STATIC_DIRS`. Ini tidak berbahaya, tapi sudah usang. Laporkan ke Kaysan.
- Suara nanti ada di `tampilan/aset/suara/`. Sekarang foldernya belum ada, dan formatnya kemungkinan `.mp3` atau `.ogg`.
- Semua CSS dan JS dipanggil dengan `?v=angka` yang dinaikkan setiap kali file berubah.

**Usulan cache:**

| Jenis | Cache | Alasan |
| --- | --- | --- |
| `page/*.html` | `no-cache` | Supaya angka `?v=` baru langsung terbaca |
| `tampilan/css/*`, `tampilan/js/*` | Lama, misalnya 30 hari | Aman karena ada `?v=` |
| `tampilan/aset/**` (gambar, suara) | Sedang, misalnya 1 hari | Tidak ada `?v=`, jadi gambar yang diganti dengan nama sama perlu cepat terbaru |
| `/api/*` | Tidak di-cache | Data sesi |

```nginx
location /page/ {
    alias /srv/filemate/page/;
    add_header Cache-Control "no-cache";
}
location /tampilan/ {
    alias /srv/filemate/tampilan/;
    location ~* \.(css|js)$ { expires 30d; }
    location /tampilan/aset/ { expires 1d; }
}
```

Sesuaikan path dengan server. Header keamanan dari Flask tidak ikut ke file yang disajikan Nginx, jadi samakan dengan `docs/SECURITY.md` kalau perlu.

- [ ] Pastikan MIME type `.svg` (`image/svg+xml`), `.mp3` (`audio/mpeg`), dan `.ogg` (`audio/ogg`) ada di `mime.types`.
- [ ] **Ukuran upload:** tidak ada fitur unggah file. FileMate Check memproses file di browser, dan semua request API berupa JSON di bawah 16 KB. `client_max_body_size` boleh kecil, misalnya `64k`.
- [ ] Folder `data/` tidak boleh disajikan Nginx, karena berisi database dan kunci jawaban.

## 4. Log error supaya error 500 bisa dilacak

**Kebutuhan:** saat uji UI, `POST /api/session/start` beberapa kali membalas 500, dan tracebacknya tidak muncul di log (TODO Kaysan item 12). Di server, error seperti ini harus tercatat.

- [ ] Jalankan gunicorn dengan log yang tersimpan:

  ```bash
  gunicorn ... --error-logfile /var/log/filemate/error.log --access-logfile /var/log/filemate/access.log --capture-output
  ```

  Atau pakai `journalctl -u filemate` kalau lewat systemd.
- [ ] Atur logrotate supaya log tidak memenuhi disk.
- [ ] Kalau error 500 muncul lagi, kirim potongan traceback ke Kaysan, tanpa cookie, IP pemain, atau isi `.env`.

## 5. Penyesuaian lain yang dibutuhkan kode

- [ ] **HTTPS:** setel `COOKIE_SECURE=1` di `.env`.
- [ ] **`PROXY_COUNT`:** ikuti `NGINX_KEAMANAN_ADMIN.md`. Isinya 1 kalau cuma ada satu Nginx di depan.
- [ ] **Zona waktu:** cek `ZONA_WAKTU_JAM` di `.env`, supaya waktu di papan peringkat dan ekspor admin sesuai WIB.
- [ ] **Izin file:** database dan backup memakai `chmod 600`. Folder `data/` dimiliki user service, bukan root.
- [ ] **Setelah `skenario.json` berubah:** jalankan `python3 data/buat_dummy.py` dan restart. Data skenario dibaca ulang setiap sesi dimulai, tapi file dummy di folder harus ikut diperbarui.
- [ ] **Dokumen:** setelah deploy berhasil, perbarui perintah demo di `docs/PANDUAN_TIM.md`, serta perintah server di `docs/ARCHITECTURE.md` kalau ada yang berubah.

---

# Logika inti v2: integrasi Linux ke logika

Pembagian dan urutan kerja tim ada di [ALUR-INTEGRASI.md](ALUR-INTEGRASI.md), bagian "Logika inti v2". Item di bawah melanjutkan nomor sebelumnya.

Label:
- **SUDAH ADA**: cukup dicek atau dirapikan.
- **UBAH**: ada, tapi perlu diubah.
- **BARU**: belum ada.

| Item | Isi | Label |
| --- | --- | --- |
| 6 | Hasil `file`, `sha256sum`, `ls -l`, `stat` dipakai sebagai fakta rule matching | UBAH |
| 7 | Umur domain (RDAP/whois) di server tanpa membuka link | BARU |
| 8 | Hak akses database, log, dan dummy, serta log anonim | UBAH (sebagian SUDAH ADA) |
| 9 | Semua tes jalan di Linux sampai 0 skipped | SUDAH ADA (item 1), tinggal dijalankan |
| 10 | Bukti untuk video | BARU |

## 6. Fakta Linux untuk rule matching

**Label:** UBAH.

**Titik awal:** `backend/app/simulation/linux_utils.py`:
- `jalankan_inspeksi_linux()` mengembalikan `mime_linux`, `permission_linux`, `bisa_dieksekusi`, dan `ukuran_bytes`;
- `jalankan_sha256sum_linux()` mengembalikan `sha256`;
- `validasi_path_aman()` menolak symlink, FIFO, path keluar folder, dan karakter kontrol.

**Sekarang:**
- Fungsi-fungsi itu cuma dipakai `GET /api/inspect` dan `GET /api/hash`.
- Rule matching (`nilai_risiko_file()` di `calculator.py`) membaca jenis asli dari `realExt` dan hash dari `skenario.json`.
- Alat Properti di simulasi (`periksa()` di `service.py`) juga mengambil dari `skenario.json`.

**Usulan:**
- [ ] Fungsi baru, misalnya `fakta_linux(nama_file)`, yang menggabungkan kedua hasil jadi satu bentuk:

  ```json
  {"mime": "application/x-dosexec", "jenisAsli": "Program Windows", "sha256": "…", "perm": "-rw-r--r--", "bisaDijalankan": false, "ukuran": 1258291, "engine": "Linux CLI"}
  ```

- [ ] Tabel pemetaan MIME ke jenis asli. Contoh: `application/x-dosexec` → Program Windows, `application/vnd.android.package-archive` atau `application/zip` → APK atau ZIP. Isi tabel ini disepakati dengan Kaysan, karena dipakai `_jenis_asli()`.
- [ ] Tes yang mencocokkan hasil Linux dengan data di `skenario.json` untuk kesembilan file dummy. Contohnya, `sha256` harus sama dengan `hash`. Ini sekaligus memastikan `buat_dummy.py` benar.
- [ ] Kaysan yang memutuskan bagaimana fakta ini masuk ke rule matching (TODO Kaysan item 15). Di Windows tetap ada cadangan Python (`_sha256_python`), dan mime-nya `None`.

## 7. Umur domain di server

**Label:** BARU. Belum ada kode untuk ini, dan backend belum punya library HTTP (`requirements.txt` cuma berisi Flask dan gunicorn).

**Kebutuhan:** fakta "umur domain" (bobot 2) untuk skor cek link (TODO Kaysan item 16), **tanpa membuka link yang ditempel pemain**.

**Aturan keamanan (cegah SSRF):**
- [ ] Server **tidak pernah** mengakses URL dari pemain. Yang diambil cuma host-nya, lalu divalidasi:
  - huruf, angka, titik, dan tanda minus saja;
  - punycode diubah dulu;
  - alamat IP ditolak;
  - `localhost` dan domain internal ditolak.
- [ ] Yang dihubungi cuma server RDAP resmi dari daftar bootstrap IANA (`https://data.iana.org/rdap/dns.json`). Daftarnya disimpan lokal. Jangan mengikuti redirect ke host di luar daftar itu.
- [ ] Batasan:
  - timeout pendek (misalnya 3 detik);
  - ukuran respons dibatasi;
  - hasil di-cache per domain (misalnya 1 hari);
  - ada `limit_req` di Nginx.
- [ ] Domain `.example` dan domain lain yang tidak ada di RDAP mengembalikan "belum bisa dibuktikan", bukan 0 hari.
- [ ] `whois` lewat `subprocess` cuma sebagai cadangan. Kalau dipakai, aturannya sama dengan `_jalankan()`: tanpa `shell=True`, `--` sebelum argumen, dan env bersih.
- [ ] Tes memakai data palsu (fungsi pencarian bisa diganti), dengan data dari dataset Rohit ([TODO-data-rohit.md](TODO-data-rohit.md) item 10). Tes tidak butuh internet.

Contoh hasil:

```json
{"host": "mitranlaga.example", "umurHari": null, "status": "belum_bisa_dibuktikan", "sumber": "RDAP"}
{"host": "contoh-asli.co.id", "umurHari": 4380, "terdaftar": "2014-03-02", "status": "ok", "sumber": "RDAP"}
```

**Tunggu keputusan tim:** skor link dihitung di server atau browser. Kalau di browser, item ini tidak dikerjakan dan umur domain tampil "belum bisa dicek".

## 8. Hak akses dan log anonim

**Label:** UBAH (sebagian SUDAH ADA).

| Bagian | Keadaan sekarang | Yang dikerjakan |
| --- | --- | --- |
| `.env` | SUDAH ADA: `os.chmod(path, 0o600)` di `admin/auth.py` dan `backend/atur_password_admin.py` | Cek di server |
| Database `data/filemate.db` dan backup | Belum diatur kode | `chmod 600`, dimiliki user service (item 2 dan 5) |
| Log gunicorn dan aplikasi | Belum diatur | `chmod 600` atau `640`, logrotate (item 4) |
| File dummy | `buat_dummy.py` memberi 755 ke file aplikasi dan 644 ke dokumen. `skenario.json` menulis `perm: "-rwxr-xr-x"`. Properti di Kamar menampilkan "bisa dijalankan". | **Tunggu keputusan tim** (lihat di bawah) |
| Log anonim | `linux_utils` cuma mencatat nama file. `admin/auth.py` mencatat **IP** saat login admin, untuk mendeteksi brute force. Access log Nginx juga berisi IP. | Pastikan log aplikasi tidak memuat nama pemain, `sid`, atau cookie. Putuskan apakah IP login admin tetap dicatat. |

Soal izin eksekusi file dummy, pilih salah satu:
- (a) tetap 755, tapi folder `data/dummy_files` di-mount `noexec` dan tidak disajikan Nginx;
- (b) semua 644, lalu Rohit mengubah `perm` di `skenario.json` dan Fardan mengubah teks Properti.

Pilihan (a) tidak mengubah layar.

Untuk log anonim, sepakati apakah IP disingkat (misalnya `203.0.113.x`) atau disimpan penuh dengan masa simpan pendek.

## 9. Semua tes jalan di Linux sampai 0 skipped

**Label:** SUDAH ADA. Langkahnya ada di item 1. Setelah logika v2 masuk, jalankan ulang, karena item 6 dan 7 menambah tes. Target tetap `OK` tanpa `skipped=`.

## 10. Bukti untuk video

**Label:** BARU.
- [ ] Terminal Linux:
  - `uname -a`;
  - `file --mime-type`, `ls -l`, `stat`, `sha256sum` pada satu file dummy;
  - hasil `GET /api/inspect` untuk file yang sama.

  Tunjukkan bahwa hasilnya sama.
- [ ] `python3 -m unittest discover -s tests -v` lulus dengan 0 skipped.
- [ ] Kalau item 7 dikerjakan: satu pencarian umur domain, dan satu link berbahaya yang **tidak** dibuka (tunjukkan dari log Nginx bahwa tidak ada request keluar ke host itu).
- [ ] `ls -l` untuk database, backup, dan log, yang menunjukkan izin 600.

# FileMate Check 3 tahap dan halaman admin

Konsepnya ada di `docs/FILEMATE-CHECK-V2.md`. UI sudah jadi dengan data contoh, endpoint-nya di daftar tugas Kaysan item 20–29. Bagian server di bawah ini yang membuat tahap 2, tahap 3, dan halaman admin bisa jalan di Linux. Item melanjutkan nomor sebelumnya.

| Item | Isi | Label | Terkait Kaysan |
| --- | --- | --- | --- |
| 11 | ClamAV (clamd + freshclam) untuk pindai mendalam | BARU | 21, 22 |
| 12 | Proxy reputasi tanpa log, plus RDAP/WHOIS | BARU (RDAP menggantikan item 7) | 20 |
| 13 | Feed URLhaus dan OpenPhish lewat cron | BARU | 20 |
| 14 | `ADMIN_PATH` dan penyajian halaman admin | BARU | 29 |
| 15 | HTTPS dan cookie aman | UBAH | 28 |
| 16 | Cloudflare Access di depan halaman admin (opsional) | BARU | — |
| 17 | Log tanpa IP untuk endpoint cek, retensi 30 hari | BARU | 24 |
| 18 | Data untuk halaman Sistem | BARU | 23, 26 |

## 11. ClamAV untuk pindai mendalam

**Kebutuhan:** `POST /api/cek/pindai` memindai bagian berisiko (program, skrip, `vbaProject.bin`) dengan ClamAV, tanpa pernah menjalankannya.

- [ ] Pasang `clamav-daemon` dan `clamav-freshclam`. `freshclam` jalan otomatis (systemd timer atau cron), minimal sekali sehari.
- [ ] clamd berjalan sebagai user non-root sendiri (bawaan paket: `clamav`), tidak sama dengan user aplikasi.
- [ ] Aplikasi mengirim data ke clamd lewat socket (`INSTREAM`), jadi file **tidak perlu ditulis ke disk**. Kalau terpaksa memakai folder sementara: `tmpfs`, `noexec,nosuid,nodev`, dihapus langsung setelah dipindai.
- [ ] Batas di `clamd.conf` disamakan: `StreamMaxLength 20M`, `MaxFileSize 20M`, `MaxScanSize 20M`.
- [ ] Batas di Nginx: `client_max_body_size 21m` khusus untuk `/api/cek/pindai`, plus `limit_req` (misalnya 5 per menit per IP).
- [ ] Uji dengan file EICAR **di dalam ZIP**, di server saja, tidak di repo (daftar tugas Rohit item 15). Hasilnya harus `Eicar-Test-Signature`.
- [ ] Kalau clamd mati, endpoint menjawab `503` (UI menampilkan "Pindai mendalam lagi nggak tersedia").

## 12. Proxy reputasi tanpa log, plus RDAP/WHOIS

**Kebutuhan:** server menghubungi layanan luar atas nama pengunjung, tanpa menyimpan apa yang dicek.

| Layanan | Yang dikirim | Catatan |
| --- | --- | --- |
| MalwareBazaar (abuse.ch) | SHA-256 | Butuh Auth-Key gratis |
| VirusTotal | SHA-256 | Kuota gratis 500 per hari, 4 per menit |
| CIRCL hashlookup | SHA-256 | Tanpa kunci |
| Google Safe Browsing (Update API) | Potongan hash URL | Butuh API key; URL utuh tidak dikirim |
| RDAP (bootstrap IANA) | Nama domain | Aturan SSRF dari item 7 tetap berlaku |

- [ ] Semua API key di `.env`, tidak di repo dan tidak di log.
- [ ] Hanya host di tabel di atas yang boleh dihubungi (daftar izin), dengan timeout pendek dan ukuran respons dibatasi.
- [ ] **Tanpa log isi:** hash, host, dan path tidak tercatat di log aplikasi maupun access log Nginx (lihat item 17).
- [ ] Cache hasil per hash/domain di memori (misalnya 1 jam) supaya kuota VirusTotal awet. Cache hilang saat restart, tidak disimpan ke disk.
- [ ] Hitung pemakaian kuota per hari untuk halaman Sistem (item 18).
- [ ] RDAP: item 7 sekarang dipakai untuk tahap 2 cek link, bukan lagi menunggu keputusan tempat hitung skor.

## 13. Feed URLhaus dan OpenPhish lewat cron

- [ ] Cron tiap 6 jam mengunduh daftar URLhaus dan OpenPhish (versi publik) ke `data/feed/` (hak akses 640, dimiliki user aplikasi).
- [ ] Simpan versi terakhir yang berhasil. Kalau unduhan gagal, file lama dipakai terus dan halaman Sistem menampilkan kapan terakhir berhasil.
- [ ] Backend mencocokkan host dan path dari pengunjung dengan feed ini secara lokal, jadi tidak ada request keluar untuk pengecekan ini.
- [ ] Catat waktu unduhan terakhir (misalnya file `data/feed/terakhir.txt`) untuk item 18.

## 14. `ADMIN_PATH` dan penyajian halaman admin

**Kebutuhan:** halaman admin (`admin/` di repo) hanya bisa dibuka di alamat rahasia. Menu Satgas di halaman publik sudah dihapus.

- [ ] Tambah `ADMIN_PATH` di `.env` server (misalnya `/kelola-` diikuti kode acak). Nilainya tidak masuk GitHub, tidak ditulis di dokumen, cukup dibagikan langsung ke tim.
- [ ] Kalau Nginx menyajikan file statis: `location` khusus untuk `ADMIN_PATH` yang mengarah ke folder `admin/`. Path lain yang tidak dikenal tetap 404 biasa, tanpa petunjuk.
- [ ] `admin/` **tidak** boleh bisa dibuka lewat `/admin/`, `/page/`, atau `/tampilan/`.
- [ ] Tambah header `X-Robots-Tag: noindex, nofollow` dan `Cache-Control: no-store` di lokasi itu.
- [ ] `ADMIN_PATH` tidak ditulis di `robots.txt` (kalau robots.txt menyebutnya, alamatnya malah ketahuan).
- [ ] Endpoint `/api/admin/*` tetap di alamat yang sama. Yang dirahasiakan halamannya, keamanannya tetap dari password, kunci login, sesi, dan CSRF.

## 15. HTTPS dan cookie aman

- [ ] Situs memakai HTTPS (Cloudflare atau Let's Encrypt).
- [ ] `COOKIE_SECURE=1` di `.env`, supaya cookie sesi admin bertanda `Secure`. `HttpOnly` dan `SameSite=Strict` sudah diatur di kode (`config.py`).
- [ ] Cek di DevTools browser: cookie `session` punya ketiga tanda itu.

## 16. Cloudflare Access di depan halaman admin (opsional)

- [ ] Kalau situs lewat Cloudflare: buat aplikasi Cloudflare Access untuk `ADMIN_PATH` dan `/api/admin/*`, hanya untuk email anggota tim.
- [ ] Dengan begitu, orang harus masuk pakai email tim dulu sebelum layar password FileMate muncul.
- [ ] Kalau tidak dipakai, cukup catat alasannya di laporan.

## 17. Log tanpa IP untuk endpoint cek, retensi 30 hari

- [ ] Nginx: `access_log off` (atau format log tanpa IP dan tanpa query string) untuk `/api/cek/`.
- [ ] Log aplikasi untuk tahap 2 dan 3 cuma mencatat jenis dan hasil (misalnya `cek tahap=3 hasil=terdeteksi`), tanpa nama file, hash, host, atau IP.
- [ ] Log lain (log admin dari Kaysan item 24, log gunicorn, Nginx) dihapus otomatis setelah 30 hari (`logrotate` dengan `maxage 30`, atau cron yang menghapus baris lama di database).
- [ ] IP di log admin disamarkan (`103.xx.xx.12`). Sepakati dengan Kaysan, karena `admin/auth.py` sekarang mencatat IP penuh saat login.

## 18. Data untuk halaman Sistem

Halaman Sistem (AD5) sekarang memakai data contoh. Usulan: satu endpoint admin dari Kaysan (`GET /api/admin/sistem`) yang membaca data berikut. Yazid menyiapkan sumbernya di server.

| Kartu | Sumber data |
| --- | --- |
| Aplikasi | Commit yang sedang jalan (`git rev-parse --short HEAD` saat deploy, simpan ke file) dan jumlah worker gunicorn |
| ClamAV (clamd) | Status socket clamd (`PING` → `PONG`) dan tanggal database signature (`sigtool --info` atau `freshclam.log`) |
| Feed link | Waktu dari `data/feed/terakhir.txt` (item 13) |
| Kuota API hari ini | Hitungan pemakaian dari item 12 |
| Disk server | `shutil.disk_usage()` untuk partisi aplikasi, plus isi folder sementara pindai (harus kosong) |
| Database | Ukuran `filemate.db`, hak akses (`stat`, harus 600), dan tanggal backup terakhir |

- [ ] Data ini cukup dibaca saat halaman dibuka. Jangan menjalankan perintah berat atau perintah yang menerima masukan dari pengguna.
