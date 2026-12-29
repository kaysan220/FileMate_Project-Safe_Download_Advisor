# API CONTRACT — FileMate

Base URL: `/api` (pengembangan: `http://127.0.0.1:5000/api`, server dijalankan dengan `python backend/wsgi.py`).
Semua body request & respons berformat JSON (`Content-Type: application/json`), kecuali unduhan CSV
dan `POST /api/cek/pindai` yang memakai `multipart/form-data`. Batas body umum **16 KB** (lebih dari
itu → `413`); endpoint pindai menerima body sampai 21 MiB untuk menampung overhead multipart, dengan
isi semua bagian dibatasi 20 MiB.

Semua endpoint dilayani satu server, `backend/`, dengan data di `data/filemate.db` (SQLite).
Kontrak endpoint simulasi diuji di `tests/test_sinkron_frontend.py`; endpoint reputasi link diuji
di `tests/test_cek_link.py`, dan endpoint VirusTotal serta utilitas file diuji di
`tests/test_virustotal.py` serta `tests/test_simulation_utils_endpoints.py`.
Pemeriksaan dasar berjalan di browser; pindai mendalam hanya mengirim bagian berisiko setelah
persetujuan pengguna. *(Diperbarui 2026-12-26.)*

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
| 423  | Login admin dari IP ini diblokir (dibuka lewat `python backend/atur_password_admin.py --buka-kunci` di server) |
| 429  | Terlalu banyak percobaan / kiriman |
| 500  | Error server (traceback tersanitasi di log server; respons tetap generik) |
| 503  | Server penuh (sesi/pemindai) / layanan pindai atau reputasi gagal / perintah Linux gagal / password admin belum diatur di server |

---

## 2. Ringkasan Endpoint

| Metode | Path | File rute (`backend/app/`) | Auth | Dipakai frontend |
|--------|------|----------------------------|------|------------------|
| GET    | `/api/dashboard-stats` | `leaderboard/routes.py` | – | – |
| GET    | `/api/leaderboard?limit=<n>` | `leaderboard/routes.py` | – | `leaderboard.js` |
| GET    | `/api/simulation/texts` | `simulation/routes.py` | – | `game.js` |
| GET    | `/api/session/next-participant` | `simulation/routes.py` | – | `game.js` |
| POST   | `/api/session/start` | `simulation/routes.py` | – | `game.js` |
| POST   | `/api/session/<sid>/cancel` | `simulation/routes.py` | sid | `game.js` |
| POST   | `/api/session/<sid>/inspect` | `simulation/routes.py` | sid | `workspace_email.js`, `workspace_chat.js`, `workspace_browser.js` |
| POST   | `/api/session/<sid>/download` | `simulation/routes.py` | sid | `workspace_browser.js` |
| POST   | `/api/session/<sid>/subscribe` | `simulation/routes.py` | sid | `workspace_browser.js` |
| POST   | `/api/session/<sid>/report` | `simulation/routes.py` | sid | `workspace_email.js`, `workspace_chat.js` |
| POST   | `/api/session/<sid>/leave` | `simulation/routes.py` | sid | `workspace_email.js`, `workspace_browser.js`, `workspace_chat.js` |
| POST   | `/api/session/<sid>/ask` | `simulation/routes.py` | sid | `workspace_chat.js`, `workspace_email.js` |
| POST   | `/api/session/<sid>/preview` | `simulation/routes.py` | sid | `workspace_chat.js` |
| POST   | `/api/session/<sid>/decide` | `simulation/routes.py` | sid | `workspace_email.js`, `workspace_chat.js`, `workspace_browser.js` |
| POST   | `/api/session/<sid>/hint` | `simulation/routes.py` | sid | `game.js` |
| POST   | `/api/session/<sid>/finish` | `simulation/routes.py` | sid | `game.js` |
| GET    | `/api/session/<sid>/result` | `simulation/routes.py` | sid | `result.js` |
| POST   | `/api/session/<sid>/save` | `simulation/routes.py` | sid | `result.js` |
| POST   | `/api/session/<sid>/feedback` | `simulation/routes.py` | sid | `result.js` |
| GET    | `/api/inspect?file=<nama>` | `simulation/routes.py` | – | – |
| GET    | `/api/hash?file=<nama>` | `simulation/routes.py` | – | – |
| POST   | `/api/virustotal/lookup` | `virustotal/routes.py` | – (rate limit per IP dan global) | – |
| POST   | `/api/cek/reputasi-file` | `virustotal/routes.py` | – (rate limit per IP dan global) | `inspector.js` (setelah tombol ditekan) |
| POST   | `/api/cek/reputasi-link` | `cek_link/routes.py` | – (10 request/IP/60 detik) | `inspector.js` (setelah tombol ditekan) |
| POST   | `/api/cek/pindai` | `pindai/routes.py` | – (5 request/IP/60 detik; maks. 2 pindai bersamaan) | `inspector.js` (setelah persetujuan) |
| GET    | `/api/admin/status` | `admin/routes.py` | – | `admin.js` |
| POST   | `/api/admin/login` | `admin/routes.py` | – | `admin.js` |
| POST   | `/api/admin/logout` | `admin/routes.py` | CSRF bila sesi aktif | `admin.js` |
| GET    | `/api/admin/feedback?limit=<n>` | `admin/routes.py` | admin | `admin.js` |
| GET    | `/api/admin/scores?limit=<n>` | `admin/routes.py` | admin | `admin.js` |
| GET    | `/api/admin/summary` | `admin/routes.py` | admin | `admin.js` |
| GET    | `/api/admin/system` | `admin/routes.py` | admin | `admin.js` |
| GET    | `/api/admin/logs?jenis=&cari=&halaman=&per_halaman=` | `admin/routes.py` | admin | `admin.js` |
| DELETE | `/api/admin/scores/<id>` | `admin/routes.py` | admin + CSRF | `admin.js` |
| GET    | `/api/admin/export/<scores\|feedback\|logs>` | `admin/routes.py` | admin | `admin.js` |
| POST   | `/api/admin/clear/<scores\|feedback>` | `admin/routes.py` | admin + CSRF | `admin.js` |

`admin.js` adalah `admin/admin.js`, bukan bagian dari `tampilan/js/`.

> **Status FileMate Check tahap lanjut (2026-12-26):** `POST /api/cek/reputasi-file` tersedia sebagai
> adapter VirusTotal, `POST /api/cek/reputasi-link` memeriksa URLhaus, OpenPhish, dan umur domain
> lewat RDAP, serta `POST /api/cek/pindai` tersedia untuk ClamAV. Sandbox dan Google Safe Browsing
> tidak dipakai di versi ini; YARA juga belum dipakai.
> `POST /api/virustotal/lookup` tetap menjadi endpoint lookup mentah.

### 2.1 `POST /api/cek/reputasi-link`

Menerima JSON yang tepat berisi `host` dan `path` sebagai teks. Host maksimal 253 karakter dan
tidak boleh mengandung `/`, `@`, `?`, `#`, spasi, atau karakter kontrol. Path maksimal 2048 karakter
dan tidak boleh mengandung `?` atau `#`. Field tambahan, tipe selain teks, dan input tidak valid
menjawab `400`.

Server tidak membuka host atau link. Pencocokan daftar URLhaus/OpenPhish memakai data lokal; lookup
umur hanya meminta data RDAP domain lewat server RDAP resmi. Maksimal 10 request per IP per 60 detik
dan 2 pencarian umur domain bersamaan. Jika kedua sumber tidak tersedia, respons `503`; bila salah
satu tersedia, respons tetap `200`. Link yang belum tercatat tidak dinyatakan aman.

**Respons `200`** (dibungkus format standar):
```json
{
  "status": "ok",
  "data": {
    "dilaporkan": false,
    "umurHari": 30,
    "umurKet": "Tanggal pendaftaran: 2026-11-26",
    "sumber": [
      {
        "nama": "Daftar phishing (URLhaus dan OpenPhish)",
        "hasil": "Belum tercatat.",
        "status": "belum"
      },
      {
        "nama": "Umur domain (RDAP)",
        "hasil": "Terdaftar 2026-11-26; umur 30 hari.",
        "status": "aman"
      }
    ]
  }
}
```

Status daftar `bahaya` berarti tercatat; `belum` dengan hasil `Belum tercatat.` berarti daftar
tersedia tanpa kecocokan, sedangkan `Daftar belum tersedia.` berarti hasil daftar tidak diketahui.
Umur di bawah 30 hari berstatus `bahaya`, umur 30 hari atau lebih `aman`, dan umur tidak diketahui
`belum`. Ringkasan log tidak menyimpan host atau path; entri `Cek link:` tidak dihitung sebagai
cek reputasi file oleh ringkasan admin.

> Browser hanya menyimpan ID sesi (`filemate_session_id`) dan nama panggilan. Soal, penilaian, skor,
> ending, dan hint semuanya dari server.
>
> Endpoint lama yang **sudah dihapus**: `POST /api/submit-score` & `POST /api/submit-feedback` (menerima
> skor dari browser, bisa dipalsukan), `GET /api/start-session` (mengirim kunci jawaban), dan
> `POST /api/feedback`. Semuanya menjawab `404`.

---

## 3. Data Publik

### 3.1 `GET /api/dashboard-stats`
Statistik bank soal dan sesi. Saat ini tidak dipakai halaman mana pun; halaman admin memakai `GET /api/admin/summary`.

**Respons `200`** — *objek langsung* (angka sesi hanya contoh)
```json
{
  "total_skenario": 3,
  "total_file": 9,
  "total_malware": 4,
  "total_aman": 5,
  "kategori": {
    "SPOOFING": { "skenario": 1, "file": 2, "malware": 1 },
    "HASH":     { "skenario": 1, "file": 2, "malware": 1 },
    "FATIGUE":  { "skenario": 1, "file": 5, "malware": 2 }
  },
  "total_sesi": 5,
  "rata_rata_skor": 69,
  "sebaran_risiko": { "RENDAH": 3, "SEDANG": 1, "TINGGI": 1 }
}
```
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

### 4.0 `GET /api/simulation/texts`

Mengirim teks umum UI dari `data/teks_umum.json` sebelum layar nama ditampilkan.
Endpoint ini baca-saja dan tidak membuat sesi.

**Respons `200`**
```json
{
  "status": "ok",
  "data": {
    "nama": { "...": "..." },
    "prolog": [ "..." ],
    "keluarKasus": { "...": "..." }
  }
}
```

### 4.1 `POST /api/session/start`
Body boleh kosong; `{ "username": "..." }` opsional.
Sesi memesan nomor peserta **terkecil yang masih kosong** (`participant_code`: `peserta-001` … `peserta-999`)
dan langsung ditampilkan ke pemain; nomor yang sama tercatat di leaderboard & database setelah selesai.
Nomor dianggap terpakai bila sudah ada di tabel `scores` atau sedang dipesan sesi yang belum selesai.
Pemain keluar sebelum selesai → `game.js` memanggil `/cancel` (4.1b) sehingga nomornya dipakai peserta berikutnya.
Bila sudah 999 peserta → `409 "Peserta sudah maksimal 999, harap reset jumlah peserta."`
(`game.js` menampilkan popup; admin mengosongkan skor lewat `POST /api/admin/clear/scores`,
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
        "id": "browser_tutorial_01", "type": "HASH",
        "title": "Tutorial aplikasi edit video gratis", "story": "...",
        "path": "~/Downloads/", "hintAuthor": "FileMate",
        "workspace": { "jenis": "browser", "...": "..." },
        "files": [
          { "id": "bt1_f1", "shownName": "Setup_EditVideo_Pro.exe", "size": "84 MB" },
          { "id": "bt1_f2", "shownName": "Setup_EditVideo_Gratis.exe", "size": "79 MB" }
        ]
      }
    ]
  }
}
```
Contoh di atas hanya menampilkan satu dari tiga kasus. Isi `scenarios` selalu tiga kasus tetap dengan urutan
`FATIGUE` (Kantor), `SPOOFING` (Halte), lalu `HASH` (Kamar). Yang diacak tiap sesi hanya urutan `files`,
email `e1`–`e4`, dan kontak `rina`, `keluarga`, `ibu` (lihat [ATURAN-ACAK.md](ATURAN-ACAK.md)).

Field yang **dihapus** dari versi publik: `isMalware`, `payloadStatus` (file); `hintText`,
`goodEnding`, `badEnding`, `lessonTitle`, `lessonBody`, `realLifeTip` (skenario).
Pada kasus `workspace`, yaitu ketiga kasus saat ini, file hanya memuat `id`, `shownName`, `size`, dan `isi`
(khusus Kantor). Bukti file (`realName`, `fakeExt`, `realExt`, `mime`, `jenis`, `magicBytes`, `perm`, `hash`,
`expectedHash`, `fakta`), balasan orang yang ditanya, asal unduhan, `filePenipu`, `fileAsli`,
`kasusNyata`, dan `setelahKeputusan` juga dihapus. Isi umum UI datang terpisah dari
`GET /api/simulation/texts`; `files[].isi` tetap publik, termasuk untuk file jebakan.
Teks dan label khusus workspace ikut dikirim sebagai bagian `workspace` dari respons ini; frontend
tidak menyimpan salinan teks kasus. `fakta.balasanIT`, `fakta.setelahKonfirmasi`, dan balasan
konfirmasi juga tetap rahasia dan hanya dikirim melalui endpoint interaksi yang sesuai.
**Error:** `503` jika sesi aktif mencapai 500.

### 4.2 `POST /api/session/<sid>/inspect`
**Request** `{ "file_id": "bt1_f1", "tool": "properti" }` — `tool` ∈ `xray` | `hash` | `properti` | `sumber`.
Server mencatat file sebagai "sudah diperiksa" beserta aturan yang dicek: `sumber` → sumber,
`properti`/`xray` → jenis, `hash` → checksum. Pengecekan setelah file diputuskan tidak dihitung sebagai temuan.
Pada kasus browser, pemeriksaan juga mencatat file sebagai diunduh. Setelah berlangganan,
`inspect` dan keputusan file di kasus tersebut menjawab `409`.

**Respons `200`** (`tool: properti`): fakta file, tanpa vonis
```json
{ "status": "ok", "data": { "file_id": "bt1_f1", "tool": "properti", "inspected": true,
  "real_name": "Setup_EditVideo_Pro.exe", "file_type": "Program Windows", "size": "84 MB",
  "mime": "application/x-msdownload", "magic_bytes": "4D 5A (Program Windows)",
  "permission": "-rwxr-xr-x", "sha256": "d911d4ca..." } }
```
`tool: xray` adalah alat lama yang tidak dipakai frontend. Responsnya
`{file_id, tool, inspected, is_threat, payload_status}`.
`tool: hash` mengembalikan `{file_id, tool, inspected, sha256}`. Untuk kasus yang punya `workspace`, kode itu tidak ikut di data file awal.
`tool: sumber` mengembalikan `{file_id, tool, inspected, source}`: asal file, tanpa vonis.
**Error:** `400` tool tidak valid, `404` sesi / file tidak ditemukan.

### 4.2a `POST /api/session/<sid>/download`
Khusus kasus dengan `workspace.jenis: "browser"`. Request `{ "file_id": "bt1_f1" }`;
file ditandai diunduh dan operasi dapat diulang. Respons `200` `{ "file_id", "downloaded": true }`.
File tidak ada atau bukan dari kasus browser → `404`; kasus ditinggalkan, jebakan dibuka,
semua file diputuskan, atau kasus sudah berlangganan → `409`.

### 4.2b `POST /api/session/<sid>/subscribe`
Khusus kasus browser. Request `{ "scenario_id": "browser_tutorial_01" }` mencatat pilihan
berlangganan (tanpa pembayaran); operasi dapat diulang. Respons `200`
`{ "scenario_id", "subscribed": true }`. Bukan kasus browser / skenario tidak ada → `404`;
kasus ditinggalkan, jebakan sudah dibuka, atau semua file sudah diputuskan → `409`. Setelah berlangganan, `inspect`,
`download`, dan `decide` untuk file kasus itu ditolak `409`; `/leave` tetap tersedia.

### 4.2c `POST /api/session/<sid>/ask`
**Request** `{ "scenario_id": "chat_undangan_01", "person_id": "rina", "choice": 0 }`. `choice` hanya untuk chat (urutan `pilihan` dari `/start`).
**Respons `200`** `{ question, replies: [...], checked_file, sent_file, repeated, new_choices }`.
`repeated` bawaan `false`; `new_choices` bawaan `null`. Saat Rina ditanya tentang file penipu,
`new_choices` memuat `{ person_id, choices: [{ choice, text }] }` dari `fakta.setelahKonfirmasi`;
nomor dimulai setelah pilihan lama kontak pengirim file. Pilihan tambahan hanya valid setelah
Rina ditanya, selain itu pilihan di luar daftar menjawab `404`. Pertanyaan Rina yang sama diulang
mengirim balasan `rinaTeleponLagi`, `repeated: true`, dan `checked_file` serta `sent_file` bernilai
`null`; pilihan tambahan tetap dikirim. Kalau `checked_file` terisi, server mencatat aturan `sumber`.
`sent_file` = file yang dikirim orang itu sebagai balasan, atau `null`. **Error:** `404` sesi / pertanyaan tidak ada.

### 4.2d `POST /api/session/<sid>/preview`
**Request** `{ "file_id": "cu1_f1" }` → `{ file_id, needs_install }`. Tidak dihitung sebagai pemeriksaan atau keputusan.

### 4.2e `POST /api/session/<sid>/report`
**Request** `{ "file_id": "ek1_f4" }` untuk melaporkan lampiran ke IT.
**Respons `200`** `{ "file_id", "reported": true, "inspected": true, "reply" }`. `reply` berisi
`fakta.balasanIT` untuk file itu, atau string kosong jika tidak tersedia; laporan yang diulang
mengirim balasan yang sama. Laporan dicatat server
sebagai pemeriksaan sumber, tidak mengunci keputusan `open` atau `delete`, dan dapat diulang dengan aman.
File yang sudah diputuskan menghasilkan `409`; sesi/file tidak ditemukan menghasilkan `404`.

### 4.2f `POST /api/session/<sid>/leave`
**Request** `{ "scenario_id": "email_kantor_01" }` menutup workspace aktif.
**Respons `200`** memuat `{ "scenario_id", "left": true, "undecided_files", "interrupted_files",
 "unused_files", "subscribed", "no_choice", "signs",
"ending_type", "ending", "lesson_title", "lesson_body", "real_life_tip", "real_case", "filemate" }`.
Pembahasan ini memakai bentuk yang sama dengan respons `/decide` saat `scenario_done: true`.
Operasi ini idempoten. Interaksi berikutnya pada skenario yang ditinggalkan menghasilkan `409`.
Membuka file jebakan (malware) langsung mengakhiri kasus: sisa file yang belum diputuskan dihitung sebagai
`interrupted`, bukan `undecided`; kasus itu tidak lagi menerima keputusan. File yang sudah dilaporkan tetap
berstatus `reported`. Tanpa jebakan yang dibuka, file tanpa keputusan tetap dihitung sebagai `undecided`.
Pada kasus browser, status `unused` diberikan pada file tanpa keputusan jika sudah berlangganan,
atau jika file itu belum diunduh dan ada file lain yang sudah diputuskan. File `unused` tidak
dihitung `undecided` dan tidak mengurangi skor; jika belum ada keputusan dan belum berlangganan,
semua file tetap `undecided`.
`no_choice` bernilai `true` hanya untuk kasus browser tanpa langganan dan tanpa keputusan.

### 4.3 `POST /api/session/<sid>/decide`
**Request** `{ "file_id": "bt1_f1", "action": "delete" }` — `action` ∈ `open` | `delete`.
Keputusan untuk file yang belum pernah di-`/inspect` dihitung sebagai keputusan impulsif.
Pada kasus browser, keputusan juga menandai file sebagai diunduh; keputusan sebelum berlangganan
tetap dinilai dengan penalti normal.

**Respons `200`**
```json
{
  "status": "ok",
  "data": {
    "file_id": "bt1_f1", "action": "delete", "correct": true, "is_malware": true,
    "outcome": "safe", "payload_status": "Pencuri password",
    "current_score": 100, "scenario_done": false
  }
}
```
Untuk `action: "open"`, respons juga menyertakan `real_name` dari data asli file di server.
Field ini tidak dikirim untuk `action: "delete"`.
Membuka file jebakan (malware) juga mengakhiri kasus dan membuat `scenario_done: true`.
Jika `scenario_done: true`, ditambah `ending_type` (`good`/`bad`), `ending`, `lesson_title`,
`lesson_body`, `real_life_tip`, `signs` (lihat 4.5), dan `real_case` (`{teks, sumber, url}` atau `null`).
Untuk skenario dengan file utama workspace, respons akhir juga menyertakan `filemate`:
`{ file, risk_score, risk_category, checks: [{ rule, weight, status, reason }] }`.
Data ini baru dikirim setelah semua file dalam skenario diputuskan. File yang dianalisis adalah
jebakan yang dibuka pemain, atau file dengan skor risiko tertinggi kalau tidak ada jebakan yang dibuka
(file pertama pada seri);
`isMalware` dan kunci jawaban lainnya tidak ditambahkan ke objek tersebut.
Untuk file terkait yang sudah diputuskan, respons juga dapat memuat `after_decision` dari
`workspace.setelahKeputusan`; teks itu tidak ada pada respons `/start`.

| `outcome` | Arti |
|-----------|------|
| `safe` | Keputusan benar |
| `malware_opened` | Membuka file berbahaya (−20) |
| `false_alarm` | Menghapus file aman (−5) |

**Error:** `400` aksi tidak valid, `404` sesi/file tidak ada, `409` keputusan sudah dikunci.
Pada kasus browser, `decide` setelah berlangganan menjawab `409`.

### 4.4 `POST /api/session/<sid>/hint`
**Request** `{ "scenario_id": "browser_tutorial_01" }` — penalti −5 **sekali per skenario**.
**Respons `200`** `{ "scenario_id", "hint_author", "hint_text", "hints_used", "current_score" }`.

### 4.1a `GET /api/session/next-participant`
Pratinjau nomor peserta untuk form registrasi `{ "participant_code": "peserta-002" }` (`null` bila kuota 999 habis).
Belum memesan nomor; nomor baru dipesan saat `/start`.

### 4.1b `POST /api/session/<sid>/cancel`
Pemain keluar/refresh/tutup tab sebelum `/finish` (dikirim `game.js` saat `pagehide`).
Sesi dihapus dan nomor pesertanya kosong lagi. **Respons `200`** `{ "cancelled": true }`
(`false` bila sesi sudah selesai/tidak ada; nomor sesi yang sudah selesai tidak dilepas).

### 4.5 `POST /api/session/<sid>/finish`
Menghitung skor akhir dari file yang benar-benar diputuskan. File tanpa keputusan tidak dianggap `open`,
tidak menambah penalti keputusan, dan dilaporkan pada `undecided_files` di hasil keseluruhan serta tiap skenario.
Sisa file dalam kasus yang diakhiri jebakan dihitung pada `interrupted_files` dan tidak menahan `/save`.
**Belum** menyimpan ke leaderboard.
`participant_code` = nomor yang dipesan saat `/start`.
**Respons `200`** `{ score, risk_category, time, seconds, malware_opened, false_alarm, hints_used,
undecided_files, interrupted_files, counts, mistakes: {SPOOFING, HASH, FATIGUE, IMPULSIVE}, history: [...], scenarios: [...], weakest_rule, participant_code }`.

Tiap isi `scenarios` juga punya `unused_files`, `subscribed`, dan `no_choice`, serta
`files_total`, `high_risk_files` (file berkategori risiko TINGGI), dan
`signs` = `{sumber, jenis, checksum}` yang masing-masing berisi `{found, total}`: tanda bahaya yang sempat dicek pemain dari
jumlah file yang memilikinya. `total` 0 berarti tanda itu tidak berlaku di kasus tersebut. Desakan/`konteks` tidak dihitung.
`signs` yang sama dikirim `/decide` saat `scenario_done` bernilai `true`.
`counts` adalah `{reported, deleted, opened, interrupted, unused, undecided}` di tingkat hasil dan di tiap skenario.
Kategori tersebut saling eksklusif: keputusan `open`/`delete` menjadi status akhir meskipun sebelumnya
file pernah dilaporkan; `reported` hanya menghitung file yang dilaporkan tetapi belum diputuskan.
File tersisa yang tidak dilaporkan di kasus yang diakhiri jebakan berstatus `interrupted`; file yang dilaporkan
tetap `reported`. Pada kasus tanpa jebakan, `undecided_files` menghitung semua file tanpa keputusan, termasuk
file yang dilaporkan; pada kasus terputus, sisa file itu tidak menambah `undecided_files`.
`interrupted_files` merinci jumlah file berstatus `interrupted` per kasus dan total. Jumlah
keenam kategori `counts` selalu sama dengan jumlah file. Tanda pada file `unused` yang belum pernah
diperiksa tidak dihitung dalam `signs` atau sebagai terlewat; tanda yang sempat diperiksa tetap dihitung.
Tanda pada file tersisa yang terputus tidak dihitung sebagai terlewat
di `signs` atau `weakest_rule`. Tiap skenario juga memiliki `filemate` (hasil analisis
file utama workspace dengan bentuk yang sama seperti respons akhir `/decide`, atau `null`). Data `filemate`
ini tidak dikirim pada `/start`; data dikirim bersama respons `/decide` terakhir pada skenario dan
disertakan kembali pada `/result` dan `/leave`.
`weakest_rule` = `sumber` | `jenis` | `checksum` yang paling sering terlewat, atau `null` kalau tidak ada.

### 4.6 `GET /api/session/<sid>/result`
Hasil `/finish` + `saved`, `masked_name`, `participant_code`, `feedback_sent`. Kedaluwarsa 1 jam setelah selesai (`404`).

### 4.7 `POST /api/session/<sid>/save`
**Request** `{ "username": "Rohit" }` → simpan **1x** ke tabel `scores` dengan skor dari server.
Yang disimpan: `kode_peserta` (`peserta-001`) + `nama_anonim` pseudo (`R****T`); nama asli tidak disimpan.
**Respons `201`** `{ participant_code, masked_name, score, time, risk_category }`; kedua kali `409`.
Jika masih ada file yang belum diputuskan (`undecided_files > 0`, tidak termasuk file `unused` atau
sisa kasus yang diakhiri jebakan),
skor tidak disimpan dan server menjawab
`400 "Masih ada file yang belum kamu putuskan, jadi skor ini tidak masuk papan peringkat."`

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
    "file": "Daftar_Berkas_Rapat.pdf",
    "mime_linux": "application/pdf",
    "permission_linux": "-rw-r--r--",
    "bisa_dieksekusi": false,
    "ukuran_bytes": 70,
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
**SHA-256(password)**, bukan password asli; `.env` server hanya berisi PBKDF2-SHA256 (200.000 iterasi + salt)
di `ADMIN_PASSWORD_HASH`. Web hanya bisa login: membuat, mengganti, dan lupa password hanya lewat
`python backend/atur_password_admin.py` di server. Login berhasil → cookie sesi `is_admin` (`HttpOnly`, `SameSite=Strict`),
berakhir setelah 30 menit tidak aktif atau 8 jam sejak login.

Halaman admin hanya tersedia di `/<ADMIN_PATH>/`, bersama `admin.js` dan `admin.css`. `ADMIN_PATH`
kosong menonaktifkan halaman; nilai harus 12–64 karakter berupa huruf, angka, `-` atau `_`.
Semua request `POST`, `PUT`, `PATCH`, dan `DELETE` ke `/api/admin/` (kecuali login) memerlukan
header `X-CSRF-Token` yang cocok dengan sesi. Login mengembalikan `data.csrf_token`, dan status
hanya mengembalikannya saat sesi admin masih berlaku. Request tulis memeriksa penundaan `429`,
kemudian login (`401`), lalu token (`403`); logout tanpa sesi aktif tetap berhasil.

Selama penundaan aktif, **semua** `/api/admin/*` menjawab `429` (+ header `Retry-After`).

| Endpoint | Request | Respons utama |
|----------|---------|---------------|
| `GET /status` | – | `200 { has_password, retry_after, blocked, failed_attempts, lock_scope }`; `csrf_token` hanya saat sesi admin aktif |
| `POST /login` | `{ password_hash }` | `200 { logged_in: true, csrf_token }`; `401` salah; `429` ditunda; `423` IP diblokir; `503` password belum diatur di server |
| `POST /logout` | `X-CSRF-Token` bila sesi aktif | `200 { logged_in: false }`; tanpa sesi aktif tetap berhasil |
| `GET /feedback?limit=100` | – | `200 [ { kode_responden, inisial_anonim, skor, waktu_input, pesan } ]` (terbaru dulu, limit 1–1000) |
| `GET /scores?limit=100` | – | `200 [ { id, participant_code, masked_name, score, time, risk, created_at } ]`; default 100, maks. 999, urutan sama dengan leaderboard publik |
| `GET /summary` | – | `200 { total, rata_rata_skor, median_skor, rata_rata_detik, detik_tercepat, sebaran_risiko, aturan_terlewat, jebakan_dibuka, cek_reputasi_30_hari }` |
| `GET /system` | – | `200 [ { id, nama, status, nilai, keterangan } ]`; setiap pemeriksaan terpisah, status `aman`, `waspada`, atau `mati` |
| `GET /logs?jenis=&cari=&halaman=&per_halaman=` | – | `200 { items, total, halaman, jumlah_halaman }`; jenis tidak dikenal atau cari >100 karakter `400` |
| `DELETE /scores/<id>` | `X-CSRF-Token` | `200 { deleted: true, id }`; sesi tanpa login `401`, CSRF tidak cocok `403`, id tidak ada `404` |
| `GET /export/<scores\|feedback\|logs>` | – | file CSV UTF-8 + BOM; jenis lain `404` |
| `POST /clear/<scores\|feedback>` | `X-CSRF-Token` | `200 { cleared, deleted }` (`scores` juga mereset nomor peserta ke `peserta-001`); jenis lain `404` |

Tanpa login, `feedback` / `scores` / `summary` / `system` / `logs` / `export` / `clear` / hapus skor →
`401 "Sesi admin berakhir atau belum login. Silakan login lagi."`
Token CSRF yang kosong atau tidak cocok pada request tulis terautentikasi → `403`.
`summary` memakai `null` untuk statistik yang belum memiliki data valid dan daftar kosong bila tidak ada
aturan terlewat atau jebakan dibuka. Durasi yang bukan format `mm:ss` dilewati. Persen jebakan adalah
persentase peserta dengan `jebakan_dibuka` bukan `NULL` yang membuka file tersebut; id yang tidak ada
lagi di `skenario.json` tetap dikembalikan, dengan id sebagai nama dan judul.
`cek_reputasi_30_hari` adalah jumlah kejadian cek reputasi file dalam 30 hari terakhir. Log diurutkan
terbaru dulu; `per_halaman` default 8 dan maksimal 100, sedangkan `halaman` dimulai dari 1.
Pencarian maksimal 100 karakter dan mencocokkan `ringkas` serta `peserta`; `%` dan `_` diperlakukan
sebagai teks biasa. Respons `items` berisi `{ id, created_at, jenis, level, ringkas, peserta }`.
`aturan_terlewat` berisi `{ aturan, jumlah }`; `jebakan_dibuka` berisi `{ id, nama_file, judul_kasus, jumlah, persen }`.
Metadata `aturan_terlewat` dan `jebakan_dibuka` hanya disimpan server saat `/save`; metadata ini tidak
ditambahkan ke respons `/finish`, `/result`, atau `/save`. `/api/leaderboard` publik tetap tidak memuat id.

`GET /system` hanya untuk admin dan mengembalikan array bagian `aplikasi`, `clamav`, `virustotal`,
`daftar_phishing`, `disk`, dan `database`. Setiap bagian berisi `id`, `nama`, `status`, `nilai`, dan `keterangan`;
`waspada` ditampilkan sebagai “Perlu dicek”. Kegagalan satu pemeriksaan menghasilkan bagian berstatus
`mati` tanpa menggagalkan bagian lain. Pemeriksaan ClamAV mengirim `zPING` dan `zVERSION` melalui
koneksi terpisah dengan timeout 2 detik per koneksi, lalu memakai cache proses selama 15 detik;
database signature berumur lebih dari 3 hari menjadi `waspada`. VirusTotal hanya menampilkan jumlah
lookup 24 jam dan batas harian dari counter proses, tanpa request ke VirusTotal; mulai 80% menjadi
`waspada`. Disk menjadi `waspada` saat terpakai minimal 85%. Database menampilkan ukuran file dan
jumlah skor, masukan, serta log; di Linux, hak baca group/pengguna lain menjadi `waspada`.
Respons tidak menyertakan path, host, port, API key, atau pesan error mentah.

| Ekspor | Nama file (waktu ekspor, WIB) | Kolom |
|--------|-------------------------------|-------|
| `scores` | `hasil_2026-12-01_14-30-05.csv` | `kode_peserta, nama_anonim, skor, durasi_main, kategori_risiko, jam_simpan, tanggal_simpan` |
| `feedback` | `feedback_user_2026-12-01_14-30-05.csv` | `kode_responden, inisial_anonim, skor, jam_input, tanggal_input, saran_dan_masukan` |
| `logs` | `log_kejadian_2026-12-01_14-30-05.csv` | `id, created_at, jenis, level, ringkas, peserta` |

---

## 7. Contoh Pemakaian di Frontend

```js
// tampilan/js/api.js
//   apiFetchJSON(url)        -> GET, mengembalikan JSON atau null bila gagal
//   apiKirimJSON(url, data)  -> POST JSON, mengembalikan {ok, status, body}
const mulai = await apiKirimJSON('/api/session/start', { username: 'Rohit' });
const sid = mulai.body.data.session_id;
await apiKirimJSON(`/api/session/${sid}/inspect`, { file_id: 'bt1_f1', tool: 'properti' });
await apiKirimJSON(`/api/session/${sid}/decide`, { file_id: 'bt1_f1', action: 'delete' });
await apiKirimJSON(`/api/session/${sid}/finish`, {});
await apiKirimJSON(`/api/session/${sid}/save`, { username: 'Rohit' });
const lb = await apiFetchJSON('/api/leaderboard');  // array
```

---

## 8. VirusTotal Hash Reputation Lookup

Endpoint ini menerima **hanya SHA-256**, bukan file atau konten file. API key disimpan server-side
di `VIRUSTOTAL_API_KEY`; server mengirimkannya pada header `x-apikey` ke endpoint resmi
[`GET /api/v3/files/{id}`](https://docs.virustotal.com/reference/file-info). API key tidak pernah
dimasukkan ke URL, respons API, atau frontend. Redirect upstream tidak diikuti agar header rahasia
tidak diteruskan ke host lain.

### `POST /api/virustotal/lookup`

Request JSON harus berisi tepat satu field:

```json
{ "sha256": "64 digit hexadecimal" }
```

Hexadecimal huruf besar/kecil diterima dan dinormalisasi. Field tambahan (termasuk `file`), hash
non-string, atau hash yang bukan tepat 64 karakter heksadesimal → `400`. Body tetap tunduk pada
batas global 16 KB.

**Respons `200` — tersedia**

```json
{
  "status": "ok",
  "data": {
    "provider": "virustotal",
    "status": "available",
    "verdict": "suspicious",
    "counts": { "malicious": 0, "suspicious": 1, "harmless": 20, "undetected": 5 },
    "checkedAt": "2026-12-22T09:00:00Z",
    "reportUrl": "https://www.virustotal.com/gui/file/<sha256>"
  }
}
```

`verdict` bernilai `malicious` bila `malicious > 0`; jika tidak, `suspicious` bila `suspicious > 0`;
jika keduanya nol, `no_detections`. Nilai `no_detections` bukan bukti file aman.

Hash tanpa laporan mendapat HTTP `200` dengan `data.status: "not_found"`, `verdict: "unknown"`,
`counts: null`, dan `reportUrl: null`. Kunci yang belum dikonfigurasi, provider timeout/429/5xx,
respons malformed, atau laporan tidak lengkap mendapat HTTP `200` dengan
`data.status: "unavailable"`, `verdict: "unknown"`, `counts: null`, dan `errorCode` yang aman.
Untuk rate limit upstream 429, `retryAfterSeconds` disertakan bila header `Retry-After` berupa angka.
Status provider ini dipisahkan dari hasil analyzer lokal.

Contoh respons hash belum ditemukan:

```json
{
  "status": "ok",
  "data": {
    "provider": "virustotal",
    "status": "not_found",
    "verdict": "unknown",
    "counts": null,
    "checkedAt": "2026-12-22T09:00:00Z",
    "reportUrl": null
  }
}
```

Contoh respons tanpa konfigurasi API key:

```json
{
  "status": "ok",
  "data": {
    "provider": "virustotal",
    "status": "unavailable",
    "verdict": "unknown",
    "counts": null,
    "checkedAt": "2026-12-22T09:00:00Z",
    "reportUrl": null,
    "errorCode": "not_configured"
  }
}
```

`errorCode` yang dapat dikembalikan: `not_configured`, `upstream_rate_limited`,
`upstream_authentication_failed`, `upstream_http_error`,
`upstream_timeout_or_network_error`, `upstream_invalid_response`,
`report_fields_unavailable`, dan `upstream_response_too_large`. Detail mentah provider, API key,
dan isi respons upstream tidak dikirim ke klien. Input tidak valid menghasilkan HTTP `400`;
rate limit lokal menghasilkan HTTP `429` dengan envelope gagal standar.

Request endpoint lokal dibatasi **4 kali per IP per 60 detik** (nilai bawaan), termasuk cache hit;
pelanggaran menghasilkan HTTP `429`. Batas per-IP dapat diatur lewat `VIRUSTOTAL_LOOKUP_BATAS_PER_IP`
dan `VIRUSTOTAL_LOOKUP_JENDELA_DETIK`. Cache miss yang diteruskan ke provider juga dibatasi secara
global per proses: bawaan **4 per menit dan 100 per 24 jam**, dapat diatur melalui
`VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT` dan `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI`.
Pelanggaran salah satu batas menghasilkan HTTP `429`; cache hit tidak menghabiskan batas global.
Hasil `available` dan `not_found` dicache selama 900 detik (15 menit), maksimal 1.000 entri;
status unavailable tidak dicache. Cache dan limiter berada di memori masing-masing proses, sehingga
produksi multi-worker tetap memerlukan pembatas tambahan di reverse proxy.

Timeout upstream 5 detik (`VIRUSTOTAL_REQUEST_TIMEOUT_DETIK`); respons upstream dibatasi 1 MiB.
Tanpa API key, endpoint tidak melakukan request eksternal dan mengembalikan `not_configured`.
Semua variabel dan nilai default tercantum di [PANDUAN_KONFIGURASI.md](PANDUAN_KONFIGURASI.md).

### `POST /api/cek/reputasi-file` — adapter FileMate Check

Request sama-sama hanya menerima satu field SHA-256 dengan format tepat 64 karakter heksadesimal.
Adapter memanggil `service.lookup_hash()` sehingga memakai cache dan batas lookup VirusTotal yang
sama dengan `/api/virustotal/lookup`; hash tidak disimpan ke database atau dicatat di log.

Respons `200` untuk laporan tersedia atau hash belum ditemukan memiliki bentuk:

```json
{
  "status": "ok",
  "data": {
    "terdeteksi": false,
    "dikenalResmi": false,
    "sumber": [
      {
        "nama": "VirusTotal",
        "hasil": "4 mesin menandai malware. Belum memenuhi ambang 5 deteksi.",
        "status": "belum"
      }
    ]
  }
}
```

`terdeteksi` hanya `true` bila `counts.malicious >= 5`; jumlah 1–4 tetap ditampilkan di `hasil`
tetapi `terdeteksi` tetap `false`. Laporan tanpa deteksi juga tidak dianggap bukti aman.
Hash yang tidak ditemukan menghasilkan `sumber[0].status: "belum"` (bukan `"aman"`).
`dikenalResmi` selalu `false` karena integrasi CIRCL belum tersedia; sumber yang aktif hanya
VirusTotal. Hash salah format atau field tambahan menghasilkan `400`. Layanan tidak tersedia,
termasuk API key kosong, menghasilkan `503` agar inspector menampilkan kendala reputasi. Batas
lokal maupun global yang terlampaui tetap menghasilkan `429`.

Lookup dari frontend hanya dijalankan setelah pengguna menekan tombol cek reputasi:

```js
const reputasi = await cekLanjut('reputasi-file', { sha256 });  // api.js, ke /api/cek/reputasi-file
```

Frontend hanya mengirim nilai hash, tidak mengirim `File`, `Blob`, atau byte file. Hasil lookup
disimpan terpisah dari findings lokal; kegagalan request tidak menghapus hasil scanner. API key
tidak boleh ditambahkan ke `api.js`, HTML, atau JavaScript browser.

Konfigurasi dan default variabel tanpa nilai rahasia ada di
[PANDUAN_KONFIGURASI.md](PANDUAN_KONFIGURASI.md) dan [.env.example](../.env.example). Cakupan format
dan limit analyzer browser dijelaskan di [SCANNER.md](SCANNER.md).

### `POST /api/cek/pindai` — pindai ClamAV

Endpoint menerima `multipart/form-data` dengan 1–50 file pada field berulang `bagian`. Konten harus
tidak kosong dan jumlah byte seluruh bagian paling banyak 20 MiB; request dibatasi 21 MiB untuk
overhead multipart. Host ClamAV dikonfigurasi di `CLAMAV_HOST` (kosong berarti layanan mati),
port bawaan 3310, dan timeout bawaan 60 detik untuk keseluruhan bagian dalam satu request. Setiap
bagian dikirim ke `clamd` melalui `zINSTREAM`, diproses dari memori, dan tidak pernah dijalankan atau
ditulis ke disk. Setelah batas waktu total habis, bagian yang belum dipindai dihitung gagal.

Hanya nama field yang tetap `bagian`; browser mengirim nama file generik `bagian-1`, `bagian-2`, dan
seterusnya, bukan nama asli. Nama file, isi, ukuran, dan hash tidak dicatat. Batasnya 5 permintaan per
IP per 60 detik dan 2 request pindai berjalan bersamaan. Hasil `stream: OK` berarti “Tidak
terdeteksi”, bukan bukti aman; setiap signature `FOUND` dianggap deteksi, dengan nama yang hanya
mempertahankan huruf, angka, titik, garis bawah, dan tanda hubung (maksimal 100 karakter, atau
`Tanpa nama` jika kosong setelah sanitasi). YARA belum dipakai.

Respons `200` dibungkus format standar:

```json
{
  "status": "ok",
  "data": {
    "terdeteksi": false,
    "dihapus": true,
    "hasil": [{"nama": "ClamAV", "hasil": "Tidak terdeteksi.", "status": "belum"}]
  }
}
```

Format/field tidak valid atau bagian kosong menghasilkan `400`; batas ukuran menghasilkan `413`;
rate limit menghasilkan `429`; pemindai sibuk menghasilkan `503` dengan pesan `Pemindai sedang sibuk`.
Host kosong, kegagalan ClamAV, atau hasil yang tidak valid menghasilkan `503` dengan pesan
`Layanan pindai belum tersedia.` Kegagalan pada salah satu bagian tidak pernah dianggap aman:
tanpa deteksi positif, hasil parsial menjadi `503`. Bila bagian lain sudah terdeteksi, respons sukses
tetap memuat temuan itu dan menyatakan bagian lain yang gagal.

## 9. Kontrak Risk Assessment frontend

> `risk_assessment.js` saat ini tidak dimuat halaman mana pun dan hanya dipakai tes. Tingkat risiko yang
> dilihat pengguna (Rendah, Sedang, Tinggi) dihitung `inspector.js`; lihat [SCANNER.md](SCANNER.md).

`assessFileRisk()` di `tampilan/js/risk_assessment.js` membuat keputusan lokal di browser; endpoint
VirusTotal hanya mengembalikan objek reputasi dan tidak mengembalikan keputusan risiko gabungan.
Masukan dan keluarannya menyimpan ketiga sumber secara terpisah:

```json
{
  "local": {
    "status": "completed | partial | unsupported | error",
    "findings": [],
    "evidenceScore": 0,
    "evidenceGroups": []
  },
  "reputation": {
    "provider": "virustotal",
    "status": "not_requested | pending | available | not_found | unavailable | error",
    "verdict": "malicious | suspicious | no_detections | unknown",
    "counts": null
  },
  "decision": {
    "category": "safe | suspicious | malicious | unknown",
    "reasons": []
  }
}
```

Kategori `safe` berarti analyzer lokal yang relevan selesai tanpa finding; itu bukan bukti aman
secara mutlak. `unknown` dipakai untuk cakupan tidak lengkap atau bukti lokal yang belum mencapai
ambang. Temuan lokal berbobot `severity × confidence`; severity `low/medium/high/critical` bernilai
`1/2/3/4`, confidence `low/medium/high` bernilai `0.5/0.75/1`, dan hanya nilai tertinggi per
`correlationGroup` dijumlahkan. Ambang lokal suspicious adalah `1.5`. VirusTotal `malicious` dengan
sedikitnya 5 deteksi menjadi `malicious`; 1–4 deteksi atau laporan `suspicious` menjadi setidaknya
`suspicious`. `no_detections` dan kegagalan lookup tidak menurunkan temuan atau cakupan lokal.
