# Panduan Konfigurasi FileMate

## Menyiapkan environment

1. Salin `.env.example` menjadi `.env` pada root repository.
2. Isi hanya pengaturan yang diperlukan untuk lingkungan tersebut.
3. Jangan commit atau membagikan `.env`; file itu dapat memuat rahasia server.
4. Restart proses Flask setelah mengubah nilai environment.

Contoh PowerShell:

```powershell
Copy-Item .env.example .env
```

Variabel yang sudah tersedia di environment proses tidak ditimpa oleh nilai `.env`. Untuk
produksi, berikan rahasia melalui secret manager/environment service bila tersedia, bukan dari
frontend. `.env.example` hanya berisi nilai contoh kosong dan bukan tempat menyimpan key aktif.

## VirusTotal (opsional)

Scanner lokal tetap dapat dipakai tanpa VirusTotal. Agar lookup reputasi tersedia, set
`VIRUSTOTAL_API_KEY` hanya di environment server atau `.env` lokal yang tidak di-commit.
Jangan menambahkan nilai key ke HTML, JavaScript, screenshot, issue, dokumentasi, maupun log.

| Environment variable | Fungsi | Default |
|---|---|---:|
| `VIRUSTOTAL_API_KEY` | API key untuk permintaan server ke VirusTotal; kosong menonaktifkan lookup eksternal | kosong |
| `VIRUSTOTAL_REQUEST_TIMEOUT_DETIK` | Timeout request upstream | 5 detik |
| `VIRUSTOTAL_CACHE_TTL_DETIK` | Masa cache hasil `available` dan `not_found` | 900 detik |
| `VIRUSTOTAL_CACHE_MAKS_ENTRI` | Maksimum entri cache per proses | 1.000 |
| `VIRUSTOTAL_LOOKUP_BATAS_PER_IP` | Maksimum request lookup per IP dalam jendela | 4 |
| `VIRUSTOTAL_LOOKUP_JENDELA_DETIK` | Jendela rate limit lokal | 60 detik |
| `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT` | Maksimum cache miss yang diteruskan ke provider per proses dalam 60 detik | 4 |
| `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI` | Maksimum cache miss yang diteruskan ke provider per proses dalam 24 jam | 100 |

Endpoint menerima hanya SHA-256; file pengguna tidak diunggah. Jika key tidak ada atau provider
tidak tersedia, API mengembalikan status reputasi `unavailable`/`unknown`; hasil analisis lokal
tetap terpisah. Rate limiter dan cache berada di memori proses, sehingga deployment multi-worker
memerlukan pembatas tambahan pada reverse proxy. Batas global berlaku hanya untuk hash yang tidak
ada di cache; lookup cache tidak menghabiskan kuota provider. Nilai default 4/menit dan 100/hari
adalah pagar lokal konservatif, dan dapat disesuaikan dengan kuota akun provider.

## Konfigurasi umum

Variabel aplikasi lain seperti `SECRET_KEY`, `ADMIN_PASSWORD_HASH`, `COOKIE_SECURE`,
`PROXY_COUNT`, `SUBMIT_BATAS_PER_IP`, `SUBMIT_JENDELA_DETIK`, `ZONA_WAKTU_JAM`, `DB_PATH`, dan
`SERVE_STATIC` dijelaskan di tabel konfigurasi [README](../README.md#konfigurasi-opsional) dan
template [.env.example](../.env.example). Pengaturan password admin dilakukan melalui
`python backend/atur_password_admin.py`; jangan menaruh password plaintext di `.env`.

Untuk konfigurasi proxy produksi, lihat [NGINX_KEAMANAN_ADMIN.md](NGINX_KEAMANAN_ADMIN.md).
