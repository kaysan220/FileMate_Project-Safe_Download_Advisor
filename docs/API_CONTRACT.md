# API CONTRACT — FileMate

Base URL: `/api` (pengembangan: `http://127.0.0.1:5000/api`, server dijalankan dengan `python backend/wsgi.py`).
Semua body request & respons berformat JSON (`Content-Type: application/json`), kecuali unduhan CSV.
Body request maksimal **16 KB** (lebih dari itu → `413`).

Semua endpoint dilayani satu server, `backend/`, dengan data di `data/filemate.db` (SQLite).
Kesesuaian jawaban server dengan yang dibaca frontend diuji otomatis di
`tests/test_sinkron_frontend.py`. *(Diperbarui 01/12/2026.)*

---

## 1. Format Respons Standar

Didefinisikan di `backend/app/common/responses.py`.

```json
// Sukses
{ "status": "ok", "data": { ... } }

// Gagal
{ "status": "error", "message": "Pesan yang aman ditampilkan ke pengguna." }
```

Pengecualian: `GET /api/leaderboard` (array langsung) dan `GET /api/dashboard-stats` (objek langsung),
karena frontend membacanya apa adanya.

| Kode | Arti |
|------|------|
| 200  | Berhasil |
| 201  | Data baru dibuat (sesi, skor, feedback) |
| 400  | Input tidak valid |
| 401  | Belum login admin / password salah |
| 404  | Endpoint, sesi, file, atau skenario tidak ditemukan |
| 405  | Metode HTTP salah |
| 409  | Data sudah dikunci / sudah dikirim / password admin sudah/belum dibuat |
| 413  | Body terlalu besar |
<<<<<<< HEAD
| 423  | Login admin ditutup, wajib password cadangan |
| 429  | Terlalu banyak percobaan / kiriman |
| 500  | Error server (detail hanya di log server) |
| 503  | Server penuh (sesi) / perintah Linux gagal / password cadangan belum diatur |
=======
| 423  | Login admin dari IP ini diblokir (dibuka tim backend di server) |
| 429  | Terlalu banyak percobaan / kiriman |
| 500  | Error server (detail hanya di log server) |
| 503  | Server penuh (sesi) / perintah Linux gagal / password admin belum diatur di server |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

---

## 2. Ringkasan Endpoint

| Metode | Path | File rute (`backend/app/`) | Auth | Dipakai frontend |
|--------|------|----------------------------|------|------------------|
| GET    | `/api/dashboard-stats` | `leaderboard/routes.py` | – | `dashboard.js` |
| GET    | `/api/leaderboard?limit=<n>` | `leaderboard/routes.py` | – | `leaderboard.js` |
| POST   | `/api/session/start` | `simulation/routes.py` | – | `game.js` |
| POST   | `/api/session/<sid>/inspect` | `simulation/routes.py` | sid | `game.js` |
| POST   | `/api/session/<sid>/decide` | `simulation/routes.py` | sid | `game.js` |
| POST   | `/api/session/<sid>/hint` | `simulation/routes.py` | sid | `game.js` |
| POST   | `/api/session/<sid>/finish` | `simulation/routes.py` | sid | `game.js` |
| GET    | `/api/session/<sid>/result` | `simulation/routes.py` | sid | `result.js` |
| POST   | `/api/session/<sid>/save` | `simulation/routes.py` | sid | `result.js` |
| POST   | `/api/session/<sid>/feedback` | `simulation/routes.py` | sid | `result.js` |
| GET    | `/api/inspect?file=<nama>` | `simulation/routes.py` | – | – |
| GET    | `/api/hash?file=<nama>` | `simulation/routes.py` | – | – |
| GET    | `/api/admin/status` | `admin/routes.py` | – | `admin.js` |
<<<<<<< HEAD
| POST   | `/api/admin/setup` | `admin/routes.py` | – | `admin.js` |
| POST   | `/api/admin/login` | `admin/routes.py` | – | `admin.js` |
| POST   | `/api/admin/recovery` | `admin/routes.py` | – | `admin.js` |
| POST   | `/api/admin/reset` | `admin/routes.py` | – | `admin.js` |
=======
| POST   | `/api/admin/login` | `admin/routes.py` | – | `admin.js` |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
| POST   | `/api/admin/logout` | `admin/routes.py` | – | `admin.js` |
| GET    | `/api/admin/feedback?limit=<n>` | `admin/routes.py` | admin | `admin.js` |
| GET    | `/api/admin/export/<scores\|feedback>` | `admin/routes.py` | admin | `admin.js` |
| POST   | `/api/admin/clear/<scores\|feedback>` | `admin/routes.py` | admin | `admin.js` |

> Browser hanya menyimpan ID sesi (`filemate_session_id`) dan nama panggilan. Soal, penilaian, skor,
> ending, dan hint semuanya dari server.
>
> Endpoint lama yang **sudah dihapus**: `POST /api/submit-score` & `POST /api/submit-feedback` (menerima
> skor dari browser, bisa dipalsukan), `GET /api/start-session` (mengirim kunci jawaban), dan
> `POST /api/feedback`. Semuanya menjawab `404`.

---

## 3. Data Publik

### 3.1 `GET /api/dashboard-stats`
Dipakai `dashboard.js`. Jika server mati, frontend menampilkan "–".

**Respons `200`** — *objek langsung* (angka bank soal per 01/12/2026)
```json
{
  "total_skenario": 10,
  "total_file": 47,
  "total_malware": 23,
  "total_aman": 24,
  "kategori": {
    "SPOOFING": { "skenario": 4, "file": 13, "malware": 8 },
    "HASH":     { "skenario": 3, "file": 9,  "malware": 3 },
    "FATIGUE":  { "skenario": 3, "file": 25, "malware": 12 }
  },
  "total_sesi": 5,
  "rata_rata_skor": 69,
  "sebaran_risiko": { "RENDAH": 3, "SEDANG": 1, "TINGGI": 1 }
}
```
Field yang dibaca frontend: `total_skenario`, `total_file`, `total_malware`, `total_aman`,
`total_sesi`, `rata_rata_skor`.

### 3.2 `GET /api/leaderboard?limit=15`
Dipakai `leaderboard.js`. `limit` 1–15 (bawaan 15 = 15 skor terbesar; nilai tidak valid → 15).
`name` = nomor peserta (`peserta-001`); baris lama tanpa nomor peserta memakai nama pseudo (`R****T`).
Urut skor tertinggi, lalu waktu tercepat, lalu yang lebih dulu masuk.

**Respons `200`** — *array langsung*
```json
[
  { "name": "peserta-003", "score": 95, "time": "01:12", "risk": "RENDAH" },
  { "name": "peserta-001", "score": 90, "time": "01:28", "risk": "RENDAH" }
]
```
Array kosong → frontend menampilkan "Belum ada skor".

---

## 4. Simulasi Berbasis Sesi

Skor dihitung server; kunci jawaban tidak pernah dikirim sebelum pemain memutuskan.
Logika di `backend/app/simulation/service.py`. State sesi disimpan di memori: TTL 1 jam, maks 500 sesi aktif.

### 4.1 `POST /api/session/start`
Body boleh kosong; `{ "username": "..." }` opsional.
<<<<<<< HEAD
Setiap sesi mendapat nomor peserta sesuai urutan mulai (`participant_code`: `peserta-001` … `peserta-999`).
=======
Sesi memesan nomor peserta **terkecil yang masih kosong** (`participant_code`: `peserta-001` … `peserta-999`)
dan langsung ditampilkan ke pemain; nomor yang sama tercatat di leaderboard & database setelah selesai.
Nomor dianggap terpakai bila sudah ada di tabel `scores` atau sedang dipesan sesi yang belum selesai.
Pemain keluar sebelum selesai → `game.js` memanggil `/cancel` (4.1b) sehingga nomornya dipakai peserta berikutnya.
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
Bila sudah 999 peserta → `409 "Peserta sudah maksimal 999, harap reset jumlah peserta."`
(`game.js` menampilkan popup; admin menekan **Reset Leaderboard** = `POST /api/admin/clear/scores`,
yang menghapus semua skor dan mengembalikan nomor peserta ke `peserta-001`).

**Respons `201`**
```json
{
  "status": "ok",
  "data": {
    "session_id": "q3Zt1kX0d9...",
    "participant_code": "peserta-001",
    "current_score": 100,
    "scenarios": [
      {
        "id": "hash_app_edit_01", "type": "HASH",
        "title": "Unduhan Aplikasi Edit Video & Filter dari Blog Tidak Resmi", "story": "...",
        "path": "~/Downloads/Aplikasi_Edit_Video/", "hintAuthor": "Tim Edukasi FileMate",
        "files": [
          { "id": "aw5_f1", "shownName": "Aplikasi_Edit_Video_Pro.zip", "realName": "Aplikasi_Edit_Video_Pro.zip",
            "fakeExt": null, "realExt": ".zip", "mime": "application/zip",
            "magicBytes": "50 4B 03 04 (Arsip ZIP)", "perm": "-rw-r--r--", "size": "24.5 MB",
            "hash": "b614fbbe...", "expectedHash": "b614fbbe...00000000..." }
        ]
      }
    ]
  }
}
```
Field yang **dihapus** dari versi publik: `isMalware`, `payloadStatus` (file); `hintText`,
`goodEnding`, `badEnding`, `lessonTitle`, `lessonBody`, `realLifeTip` (skenario).
**Error:** `503` jika sesi aktif mencapai 500.

### 4.2 `POST /api/session/<sid>/inspect`
**Request** `{ "file_id": "aw5_f1", "tool": "xray" }` — `tool` ∈ `xray` | `hash`. Dipanggil saat pemain
menekan **X-Ray Inspect** / **Cek SHA-256**. Server mencatat file sebagai "sudah diperiksa".

**Respons `200`** (`tool: xray`)
```json
{ "status": "ok", "data": { "file_id": "aw5_f1", "tool": "xray", "inspected": true,
  "is_threat": true, "payload_status": "Kode SHA-256 Tidak Cocok! (File Disisipi Ransomware)" } }
```
`tool: hash` hanya mengembalikan `{file_id, tool, inspected}` (kode hash sudah ada di data file).
**Error:** `400` tool tidak valid, `404` sesi / file tidak ditemukan.

### 4.3 `POST /api/session/<sid>/decide`
**Request** `{ "file_id": "aw5_f1", "action": "delete" }` — `action` ∈ `open` | `delete`.
Keputusan untuk file yang belum pernah di-`/inspect` dihitung sebagai keputusan impulsif.

**Respons `200`**
```json
{
  "status": "ok",
  "data": {
    "file_id": "aw5_f1", "action": "delete", "correct": true, "is_malware": true,
    "outcome": "safe", "payload_status": "Kode SHA-256 Tidak Cocok! (File Disisipi Ransomware)",
    "current_score": 100, "scenario_done": false
  }
}
```
Jika `scenario_done: true`, ditambah `ending_type` (`good`/`bad`), `ending`, `lesson_title`,
`lesson_body`, `real_life_tip`.

| `outcome` | Arti |
|-----------|------|
| `safe` | Keputusan benar |
| `malware_opened` | Membuka file berbahaya (−15) |
| `false_alarm` | Menghapus file aman (−5) |

**Error:** `400` aksi tidak valid, `404` sesi/file tidak ada, `409` keputusan sudah dikunci.

### 4.4 `POST /api/session/<sid>/hint`
**Request** `{ "scenario_id": "hash_app_edit_01" }` — penalti −5 **sekali per skenario**.
**Respons `200`** `{ "scenario_id", "hint_author", "hint_text", "hints_used", "current_score" }`.

<<<<<<< HEAD
### 4.5 `POST /api/session/<sid>/finish`
Menghitung skor akhir (file yang belum diputuskan dianggap `open`). **Belum** menyimpan ke leaderboard.
**Respons `200`** `{ score, risk_category, time, seconds, malware_opened, false_alarm, hints_used,
mistakes: {SPOOFING, HASH, FATIGUE, IMPULSIVE}, history: [...], scenarios: [...] }`.
=======
### 4.1a `GET /api/session/next-participant`
Pratinjau nomor peserta untuk form registrasi `{ "participant_code": "peserta-002" }` (`null` bila kuota 999 habis).
Belum memesan nomor; nomor baru dipesan saat `/start`.

### 4.1b `POST /api/session/<sid>/cancel`
Pemain keluar/refresh/tutup tab sebelum `/finish` (dikirim `game.js` saat `pagehide`).
Sesi dihapus dan nomor pesertanya kosong lagi. **Respons `200`** `{ "cancelled": true }`
(`false` bila sesi sudah selesai/tidak ada; nomor sesi yang sudah selesai tidak dilepas).

### 4.5 `POST /api/session/<sid>/finish`
Menghitung skor akhir (file yang belum diputuskan dianggap `open`). **Belum** menyimpan ke leaderboard.
`participant_code` = nomor yang dipesan saat `/start`.
**Respons `200`** `{ score, risk_category, time, seconds, malware_opened, false_alarm, hints_used,
mistakes: {SPOOFING, HASH, FATIGUE, IMPULSIVE}, history: [...], scenarios: [...], participant_code }`.
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587

### 4.6 `GET /api/session/<sid>/result`
Hasil `/finish` + `saved`, `masked_name`, `participant_code`, `feedback_sent`. Kedaluwarsa 1 jam setelah selesai (`404`).

### 4.7 `POST /api/session/<sid>/save`
**Request** `{ "username": "Rohit" }` → simpan **1x** ke tabel `scores` dengan skor dari server.
Yang disimpan: `kode_peserta` (`peserta-001`) + `nama_anonim` pseudo (`R****T`); nama asli tidak disimpan.
**Respons `201`** `{ participant_code, masked_name, score, time, risk_category }`; kedua kali `409`.

### 4.8 `POST /api/session/<sid>/feedback`
**Request** `{ "message": "..." }` — inisial & skor diambil dari sesi. **1x** per sesi (`409`).
Pesan kosong → `400` (boleh dicoba lagi).
**Respons `201`** `{ "saved": true, "kode_responden": "P01" }`.

### 4.9 Batas kiriman per IP
`/save` dan `/feedback` dibatasi `SUBMIT_BATAS_PER_IP` kiriman per `SUBMIT_JENDELA_DETIK`
(bawaan 5 / 10 menit), dihitung terpisah: `429 "Terlalu banyak kiriman skor. Coba lagi nanti."`
atau `"... masukan ..."`. Sesi yang tidak ada dijawab `404` tanpa memakai jatah.

---

## 5. Utilitas Linux

Logika di `backend/app/simulation/linux_utils.py`. Hanya untuk file di `data/dummy_files/`.
Belum dipanggil frontend.

### 5.1 `GET /api/inspect?file=<nama>`
**Respons `200`** (server Linux)
```json
{
  "status": "ok",
  "data": {
    "file": "Aplikasi_Edit_Video_Pro.zip",
    "mime_linux": "application/zip",
    "permission_linux": "-rw-r--r--",
    "bisa_dieksekusi": false,
    "ukuran_bytes": 68,
    "engine": "Linux CLI (file --mime-type, ls -l, stat)"
  }
}
```
Di Windows/macOS (pengembangan): `mime_linux: null` dan
`engine: "Python os.stat (fallback NON-Linux, hanya untuk pengembangan)"`.

### 5.2 `GET /api/hash?file=<nama>`
**Respons `200`** `{ "file", "sha256", "engine": "Linux CLI (sha256sum)" }`
(non-Linux: `"Python hashlib (fallback NON-Linux, hanya untuk pengembangan)"`).

**Error kedua endpoint:**

| Kode | Pesan | Penyebab |
|------|-------|----------|
| `400` | `Nama file tidak valid` | Nama kosong, `.`/`..`, berisi `/` `\` NUL / karakter kontrol, symlink, bukan file biasa |
| `400` | `File tidak ditemukan` | Nama valid tetapi tidak ada di `data/dummy_files/` |
| `503` | `Perintah '...' tidak tersedia di server` / `... gagal dijalankan` / `... melewati batas waktu` / `Keluaran ... tidak valid` / `Ukuran file melebihi batas yang diizinkan` | Perintah Linux gagal. Detail teknis hanya di log server |

---

## 6. Admin (Maintainer)

Rute di `backend/app/admin/routes.py`, logika di `backend/app/admin/auth.py`. Frontend mengirim
<<<<<<< HEAD
**SHA-256(password)**, bukan password asli; server menyimpan PBKDF2-SHA256 (200.000 iterasi + salt)
di `data/admin_password.json`. Login berhasil → cookie sesi `is_admin` (`HttpOnly`, `SameSite=Strict`),
=======
**SHA-256(password)**, bukan password asli; `.env` server hanya berisi PBKDF2-SHA256 (200.000 iterasi + salt)
di `ADMIN_PASSWORD_HASH`. Web hanya bisa login: membuat, mengganti, dan lupa password hanya lewat
`python backend/atur_password_admin.py` di server. Login berhasil → cookie sesi `is_admin` (`HttpOnly`, `SameSite=Strict`),
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
berakhir setelah 30 menit tidak aktif atau 8 jam sejak login.

Selama penundaan aktif, **semua** `/api/admin/*` menjawab `429` (+ header `Retry-After`).

| Endpoint | Request | Respons utama |
|----------|---------|---------------|
<<<<<<< HEAD
| `GET /status` | – | `200 { has_password, has_recovery, retry_after, require_recovery, failed_attempts, lock_scope }` |
| `POST /setup` | `{ password_hash }` | `200 { logged_in: true }`; `409` sudah ada; `400` format hash |
| `POST /login` | `{ password_hash }` | `200 { logged_in: true }`; `401` salah; `429` ditunda; `423` wajib cadangan; `409` belum dibuat |
| `POST /recovery` | `{ recovery_hash }` | `200 { valid: true }`; `401`; `429`; `503` cadangan belum diatur |
| `POST /reset` | `{ recovery_hash, new_password_hash }` | `200 { logged_in: true }`; `400`; `401`; `429`; `503` |
=======
| `GET /status` | – | `200 { has_password, retry_after, blocked, failed_attempts, lock_scope }` |
| `POST /login` | `{ password_hash }` | `200 { logged_in: true }`; `401` salah; `429` ditunda; `423` IP diblokir; `503` password belum diatur di server |
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
| `POST /logout` | – | `200 { logged_in: false }` |
| `GET /feedback?limit=100` | – | `200 [ { kode_responden, inisial_anonim, skor, waktu_input, pesan } ]` (terbaru dulu, limit 1–1000) |
| `GET /export/<scores\|feedback>` | – | file CSV UTF-8 + BOM; jenis lain `404` |
| `POST /clear/<scores\|feedback>` | – | `200 { cleared, deleted }` (`scores` juga mereset nomor peserta ke `peserta-001`); jenis lain `404` |

Tanpa login, `feedback` / `export` / `clear` → `401 "Sesi admin berakhir atau belum login. Silakan login lagi."`

| Ekspor | Nama file (waktu ekspor, WIB) | Kolom |
|--------|-------------------------------|-------|
| `scores` | `hasil_2026-12-01_14-30-05.csv` | `kode_peserta, nama_anonim, skor, durasi_main, kategori_risiko, jam_simpan, tanggal_simpan` |
| `feedback` | `feedback_user_2026-12-01_14-30-05.csv` | `kode_responden, inisial_anonim, skor, jam_input, tanggal_input, saran_dan_masukan` |

---

## 7. Contoh Pemakaian di Frontend

```js
// tampilan/js/api.js
//   apiFetchJSON(url)        -> GET, mengembalikan JSON atau null bila gagal
//   apiKirimJSON(url, data)  -> POST JSON, mengembalikan {ok, status, body}
const mulai = await apiKirimJSON('/api/session/start', { username: 'Rohit' });
const sid = mulai.body.data.session_id;
await apiKirimJSON(`/api/session/${sid}/inspect`, { file_id: 'aw5_f1', tool: 'xray' });
await apiKirimJSON(`/api/session/${sid}/decide`, { file_id: 'aw5_f1', action: 'delete' });
await apiKirimJSON(`/api/session/${sid}/finish`, {});
await apiKirimJSON(`/api/session/${sid}/save`, { username: 'Rohit' });
const lb = await apiFetchJSON('/api/leaderboard');      // array
const st = await apiFetchJSON('/api/dashboard-stats');  // objek
```
