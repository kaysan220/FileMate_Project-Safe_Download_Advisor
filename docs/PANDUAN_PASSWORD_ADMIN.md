# Panduan Password Admin (Menu Satgas)

Untuk: seluruh tim yang memegang laptop pengembangan atau server. Dari: Kaysan (backend).

Password admin diatur **sekali**, lalu dipakai di semua server. Di web hanya ada form login, tanpa menu buat, ganti, atau lupa password. Semua pengaturan password dilakukan lewat satu skrip yang dijalankan langsung di laptop atau server:

```
python backend/atur_password_admin.py
```

Hash password disimpan di file `.env` pada baris `ADMIN_PASSWORD_HASH`. Isinya hanya hash PBKDF2, bukan password aslinya. Penjelasan teknisnya ada di [SECURITY.md](SECURITY.md) (S-09) dan [PSEUDOCODE.md](PSEUDOCODE.md) (bagian 15).

Panduan ini membahas tiga situasi:

1. [Pertama kali (cukup sekali)](#1-pertama-kali-cukup-sekali)
2. [Deploy ke server](#2-deploy-ke-server)
3. [Perawatan](#3-perawatan): ganti password, lupa password, akses diblokir

---

## 1. Pertama kali (cukup sekali)

Di terminal laptop, dari folder proyek, jalankan:

```
python backend/atur_password_admin.py
```

Ketik password admin (minimal 8 karakter) dua kali. Ketikan memang tidak tampil di layar. Skrip akan:

- menulis hash password ke `.env` (`ADMIN_PASSWORD_HASH`),
- membuat `SECRET_KEY` kalau belum ada, supaya login admin tidak hilang setiap server restart,
- menghapus sisa fitur lama (`ADMIN_RECOVERY_HASH` dan `data/admin_password.json`) kalau masih ada.

Setelah itu restart server:

```
python backend/wsgi.py
```

### Cara login

1. Buka web FileMate.
2. Tekan **Ctrl + Shift + L**.
3. Masukkan password, lalu klik **Masuk**.

---

## 2. Deploy ke server

Salin file `.env` dari laptop ke folder proyek di server. **Jangan lewat git atau chat.** Contoh memakai `scp`:

```
scp .env user@alamat-server:/path/ke/proyek/.env
```

Di server, batasi hak baca file itu:

```
chmod 600 .env
```

Lalu restart server. Pakai perintah yang sesuai dengan cara server dijalankan:

```
sudo systemctl restart filemate               # jika memakai systemd
docker compose restart filemate_flask         # jika memakai docker compose
```

Nama service `filemate` dan `filemate_flask` di atas hanya contoh. Sesuaikan dengan nama di server kalian.

Setelah restart, login langsung bisa dipakai dengan password yang sama.

- **Deploy berikutnya** (misalnya `git pull`): `.env` tidak tersentuh, jadi tidak perlu disalin lagi.
- **Server baru:** cukup salin `.env` yang sama.

---

## 3. Perawatan

| Situasi | Yang dilakukan |
|---|---|
| **Ganti password** | Jalankan `python backend/atur_password_admin.py`, ketik password baru, lalu restart server |
| **Lupa password** | Sama persis seperti ganti password. Password lama tidak perlu diingat |
| **Muncul "Akses dari perangkat/jaringan ini diblokir"** (IP itu sudah 35 kali salah) | Di server, jalankan `python backend/atur_password_admin.py --buka-kunci`. Berlaku langsung, tanpa restart |
| **Muncul "Akses ditunda X menit/jam"** | Tunggu saja, nanti terbuka sendiri. Kalau mau dibuka sekarang, pakai `--buka-kunci` |
| **Muncul "Password admin belum diatur di server"** | `.env` di server itu belum ada atau belum berisi `ADMIN_PASSWORD_HASH`. Salin `.env` atau jalankan skrip di server itu |

### Aturan penundaan login

Supaya tahu kenapa akses bisa ditunda atau diblokir:

| Password salah | Akibat |
|---|---|
| Ke-5 / 15 / 25 dari IP yang sama | IP itu ditunda 30 detik / 5 menit / 1 jam |
| Ke-35 dari IP yang sama | IP itu **diblokir** sampai `--buka-kunci` dijalankan. Admin dari IP lain tetap bisa login |
| Ke-50 dari semua IP digabung | Semua orang ditunda 5 menit |
| Ke-100, 150, 200, dan seterusnya dari semua IP | Semua orang ditunda 1 jam, lalu terbuka lagi otomatis |

Hitungan salah kembali ke 0 setelah 24 jam tanpa password salah, kecuali untuk IP yang sudah diblokir.

### Kalau servernya lebih dari satu

Setelah ganti password, jalankan skrip di **satu tempat saja** (misalnya laptop). Salin `.env` hasilnya ke semua server, lalu restart masing-masing.

Jangan menjalankan skrip terpisah di tiap server, karena password di tiap server jadi berbeda.

---

## Yang perlu dijaga

- **`.env` adalah satu-satunya kunci akses admin.** Simpan salinan cadangannya di tempat aman (misalnya password manager tim), jangan di repo. File ini sudah ada di `.gitignore`.
- **Minimal dua orang di tim punya akses ke server.** Kalau yang punya akses cuma satu orang dan dia tidak bisa dihubungi, tidak ada yang bisa ganti password atau membuka blokir.
- **Jangan menulis `ADMIN_PASSWORD_HASH` secara manual.** Selalu lewat skrip, supaya formatnya pasti sama dengan yang dicek server.
