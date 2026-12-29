# DATA SCHEMA — FileMate

Dokumen ini menjelaskan semua data yang dipakai FileMate *(diperbarui 29/12/2026)*:

1. **`data/skenario.json`** — bank soal dan isi kasus (dibaca saja, dikelola tim).
2. **`data/teks_umum.json`** — teks umum UI, dikirim lewat `GET /api/simulation/texts`.
3. **`data/filemate.db`** — database SQLite untuk skor, feedback, dan log kejadian.
4. **State di memori** — sesi simulasi & batas kiriman per IP.
5. **Data admin dan feed** — file JSON penundaan login serta daftar phishing.
6. **CSV ekspor** — dibuat saat admin mengunduh data.

---

## 1. `skenario.json`

Lokasi: `data/skenario.json` (`Config.SKENARIO_PATH`). Dibaca oleh `backend/app/simulation/scenario.py`.

Bank soal **hanya ada di server**. Frontend tidak menyimpan salinan soal; tes
`test_kunci_jawaban_tidak_ada_di_frontend` memastikan isi kunci jawaban tidak muncul di `page/` & `tampilan/`.
Setelah mengubah soal, jalankan:

```bash
python data/buat_dummy.py                          # buat ulang file dummy + hash
python -m unittest tests.test_sinkron_frontend -v  # cek id unik, file dummy lengkap, kode hash
```

### 1.1 Struktur tingkat atas

```json
{
  "SPOOFING": [ <Skenario>, ... ],
  "HASH":     [ <Skenario>, ... ],
  "FATIGUE":  [ <Skenario>, ... ]
}
```
Isi saat ini 3 skenario, satu per kategori: 9 file, 4 di antaranya jebakan.

| Kategori | Skenario | File | Jebakan |
|----------|----------|------|---------|
| `FATIGUE` | `email_kantor_01` (Kantor) | 5 | 2 |
| `SPOOFING` | `chat_undangan_01` (Halte) | 2 | 1 |
| `HASH` | `browser_tutorial_01` (Kamar) | 2 | 1 |

Setiap sesi memuat ketiganya dengan urutan tetap di atas. Kategori yang kosong dilewati. Yang diacak hanya
urutan `files[]`, email `e1`–`e4` (jam mengikuti posisi), dan kontak `rina`, `keluarga`, `ibu`.
Rinciannya ada di [ATURAN-ACAK.md](ATURAN-ACAK.md).

### 1.2 Objek Skenario

| Field         | Tipe     | Wajib | Publik* | Keterangan |
|---------------|----------|-------|---------|------------|
| `id`          | string   | ✔     | ✔       | Unik di seluruh bank, mis. `browser_tutorial_01` |
| `type`        | string   | ✔     | ✔       | `SPOOFING` \| `HASH` \| `FATIGUE` |
| `title`       | string   | ✔     | ✔       | Judul kasus |
| `story`       | string   | ✔     | ✔       | Narasi kasus |
| `path`        | string   | ✔     | ✔       | Lokasi yang ditampilkan, mis. `~/Downloads/` atau `Kotak masuk` |
| `hintAuthor`  | string   |       | ✔       | Nama pemberi hint |
| `hintText`    | string   |       | ✘       | Isi hint — hanya lewat `/hint` (penalti) |
| `goodEnding`  | string (HTML) |  | ✘       | Ditampilkan jika tidak ada malware yang dibuka |
| `badEnding`   | string (HTML) |  | ✘       | Ditampilkan jika ada malware yang dibuka |
| `lessonTitle` | string   |       | ✘       | Judul pelajaran — dikirim lewat `/decide` saat skenario selesai |
| `lessonBody`  | string (HTML) |  | ✘       | Isi pelajaran — idem |
| `realLifeTip` | string (HTML) |  | ✘       | Tips dunia nyata — idem |
| `files`       | File[]   | ✔     | ✔       | Daftar file dalam skenario; urutannya diacak tiap sesi |
| `workspace`   | object   |       | sebagian | Isi layar kasus (lihat 1.4). Ketiga skenario saat ini memilikinya |

\* **Publik** = ikut dikirim ke browser oleh `versi_publik()` saat `/api/session/start`.

### 1.3 Objek File

Kolom **Publik** berlaku untuk skenario yang punya `workspace`, yaitu ketiga skenario saat ini. Field bertanda
"saat dicek" dikirim lewat `/inspect`, satu file per permintaan, bukan di `/api/session/start`.

| Field           | Tipe          | Wajib | Publik | Keterangan |
|-----------------|---------------|-------|--------|------------|
| `id`            | string        | ✔     | ✔      | Unik di seluruh bank, mis. `bt1_f1` |
| `shownName`     | string        | ✔     | ✔      | Nama yang terlihat pengguna (bisa menyamar) |
| `realName`      | string        | ✔     | saat dicek | Nama file fisik di `data/dummy_files/` |
| `fakeExt`       | string\|null  |       | ✘      | Ekstensi palsu (mis. `.pdf` pada `.pdf.exe`) |
| `realExt`       | string        | ✔     | ✘      | Ekstensi asli |
| `jenis`         | string        |       | saat dicek | Jenis file dengan bahasa sehari-hari, mis. `Program Windows` |
| `mime`          | string        | ✔     | saat dicek | MIME type asli |
| `magicBytes`    | string        | ✔     | saat dicek | Deskripsi header, mis. `"50 4B 03 04 (Arsip ZIP)"` |
| `payloadStatus` | string        |       | ✘      | Isi sebenarnya dari file (membocorkan jawaban) — dikirim lewat `/decide`, dan `/inspect` dengan alat lama `xray` yang tidak dipakai frontend |
| `perm`          | string        | ✔     | saat dicek | Permission gaya `ls -l`, mis. `-rwxr-xr-x` |
| `size`          | string        |       | ✔      | Ukuran tampilan, mis. `"84 MB"` |
| `hash`          | string (64 hex)| ✔    | saat dicek | SHA-256 **asli** file dummy, ditulis oleh `buat_dummy.py` (sama dengan hasil `/api/hash`) |
| `expectedHash`  | string\|null  |       | ✘      | SHA-256 "resmi developer". File aman: sama dengan `hash`. Malware: sengaja berbeda 8 karakter. `null` = tidak ada kode resmi untuk dicocokkan |
| `isi`           | string[]      |       | ✔      | Isi dokumen yang ditampilkan saat file dibuka; pada kasus Kantor wajib ada untuk semua file, termasuk jebakan |
| `fakta`         | object        |       | ✘      | Bahan penilaian risiko: `sumber`, `sumberResmi`, `jenisDiaku`, `konteks`, serta balasan IT/konfirmasi. `sumber` dikirim lewat `/inspect` (`tool: sumber`) |
| `isMalware`     | boolean       | ✔     | ✘      | **Kunci jawaban** — hanya di server |

### 1.4 Workspace

`workspace` menyimpan isi kasus yang diperlukan UI dan dikirim publik saat `/api/session/start`.
`tempat` berisi nama, tugas, dan `benda[]`; setiap `benda.id` dicocokkan UI dengan koordinat di JavaScript.
Field per kasus seperti `bukuKontak`, `pesanKantor`, `telepon`, `balasanLapor`, `akibat`, dan `penutup`
juga publik. Isi dokumen `files[].isi` tetap publik untuk semua file agar isi tidak membocorkan mana yang jebakan.
Semua teks yang spesifik pada kasus/workspace harus berada di objek ini; `tampilan_config.js` hanya
menyimpan geometri adegan dan teks UI umum yang tidak bergantung pada skenario.

`filePenipu`, `fileAsli`, `kasusNyata`, dan `setelahKeputusan` bersifat rahasia dan dibuang oleh
`versi_publik()`. Beberapa field lain dipangkas: `kontak[].pilihan` hanya berisi teks pilihan tanpa balasannya,
`email[].tanya` hanya berisi `ke` dan `lewat`, dan `unduhan` hanya berisi id file. Untuk `setelahKeputusan`,
server hanya mengirim kontennya sebagai `after_decision` pada respons `decide` untuk file yang terkait.

Teks umum (layar nama, prolog, dialog, dan petunjuk peta) berada di `data/teks_umum.json`, bukan di
bank skenario. UI mengambilnya lewat `GET /api/simulation/texts`.

### 1.5 Contoh

```json
{
  "id": "browser_tutorial_01",
  "type": "HASH",
  "title": "Tutorial aplikasi edit video gratis",
  "story": "...",
  "path": "~/Downloads/",
  "hintAuthor": "FileMate",
  "hintText": "Bandingkan kode file dengan kode di situs resmi aplikasinya.",
  "goodEnding": "Aplikasi bajakan itu tidak jadi terpasang, dan akunmu tetap aman.",
  "badEnding": "...",
  "lessonTitle": "Tutorialnya boleh diikuti, link-nya jangan.",
  "lessonBody": "File bajakan sudah diubah orang lain, jadi kodenya berbeda dari versi resmi.",
  "realLifeTip": "...",
  "workspace": { "jenis": "browser", "...": "..." },
  "files": [
    {
      "id": "bt1_f1",
      "shownName": "Setup_EditVideo_Pro.exe",
      "realName": "Setup_EditVideo_Pro.exe",
      "fakeExt": null,
      "realExt": ".exe",
      "mime": "application/x-msdownload",
      "jenis": "Program Windows",
      "magicBytes": "4D 5A (Program Windows)",
      "payloadStatus": "Pencuri password",
      "perm": "-rwxr-xr-x",
      "size": "84 MB",
      "hash": "d911d4ca7bf903bac184c56655de633e4a6db4f2ec1cb1eceffef9661df1c63e",
      "expectedHash": "d911d4ca7bf903bac184c566000000004a6db4f2ec1cb1eceffef9661df1c63e",
      "fakta": {
        "sumber": "unduh-gratis.example",
        "sumberResmi": "editvideo.example",
        "jenisDiaku": "Aplikasi",
        "konteks": ["diminta mematikan antivirus"]
      },
      "isMalware": true
    }
  ]
}
```

### 1.6 Aturan penulisan skenario
- `id` skenario dan `id` file **harus unik** di seluruh bank (state sesi memakai `id` sebagai kunci).
- `realName` harus ada sebagai file di `data/dummy_files/` agar `/api/inspect` & `/api/hash` berhasil.
- `python data/buat_dummy.py` menghapus isi `data/dummy_files/`, membuat ulang file dummy aman berisi
  header sesuai `magicBytes` (`%PDF`, `FF D8 FF`, `89 50 4E 47`, `50 4B 03 04`, `#!/bin/sh`, `4D 5A`,
  lainnya teks), mengatur `chmod 755`/`644` sesuai `perm`, lalu **menulis ulang** `hash` dan
  `expectedHash` di `skenario.json`.
- Field HTML (`goodEnding`, `badEnding`, `lessonBody`, `realLifeTip`) hanya boleh memakai tag sederhana
  (`<strong>`, `<em>`, `<br>`, `<code>`) dan **tidak boleh** berisi masukan pengguna.
- File dummy **tidak boleh** berisi kode berbahaya sungguhan — hanya header (magic bytes) simulasi.

---

## 2. Database SQLite

Lokasi: `data/filemate.db` (bisa diganti lewat env `DB_PATH`). Skema ada di `SKEMA` pada
`backend/app/db.py`; tabel dibuat otomatis saat server pertama kali dijalankan. Query ada di
`leaderboard/repository.py`, `feedback/repository.py`, dan `log_kejadian/`, semuanya memakai parameter `?`.

### 2.1 Tabel `scores`

```sql
CREATE TABLE IF NOT EXISTS scores (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_peserta     TEXT,
    nama_anonim      TEXT    NOT NULL,
    skor             INTEGER NOT NULL CHECK (skor BETWEEN 0 AND 100),
    waktu            TEXT    NOT NULL,
    kategori_risiko  TEXT    NOT NULL CHECK (kategori_risiko IN ('RENDAH','SEDANG','TINGGI')),
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    aturan_terlewat  TEXT,
    jebakan_dibuka   TEXT
);

CREATE INDEX IF NOT EXISTS idx_scores_skor ON scores (skor DESC, waktu ASC);
```

| Kolom             | Contoh                | Keterangan |
|-------------------|-----------------------|------------|
| `kode_peserta`    | `peserta-001`         | Nomor peserta yang dipesan saat mulai simulasi (nomor terkecil yang kosong, maks. 999; nomor peserta yang batal dipakai ulang); ditampilkan di leaderboard. Database lama ditambah kolom ini otomatis (`db._migrasi`) |
| `nama_anonim`     | `R****T`              | Hasil `sensor_nama()` — nama asli **tidak pernah** disimpan |
| `skor`            | `85`                  | 0–100 |
| `waktu`           | `01:45`               | Durasi bermain `mm:ss` |
| `kategori_risiko` | `RENDAH`              | `>80` RENDAH, `51–80` SEDANG, `≤50` TINGGI |
| `created_at`      | `2026-12-01 14:30:05` | Cap waktu simpan (WIB), diisi `common/waktu.cap_waktu()` |
| `aturan_terlewat` | `sumber`              | Weakest rule (`sumber`, `jenis`, `checksum`); `NULL` jika tidak ada atau baris berasal dari database lama |
| `jebakan_dibuka`  | `["ek1_f4"]`           | JSON array ID file jebakan yang dibuka; skor baru menyimpan `[]` bila tidak ada, data lama dapat `NULL` |

`db._migrasi()` menambahkan kedua kolom baru sebagai `TEXT` nullable pada database yang sudah ada,
tanpa mengubah baris lama. Metadata dihitung server saat `/finish`, disimpan di `_hasil` di luar objek
`hasil`, lalu ditulis ke tabel saat skor disimpan. Nama asli peserta tidak dipakai; bentuk kolom CSV
skor tetap sama karena ekspor hanya memilih kolom CSV yang sudah ada.

### 2.1b Tabel `pengaturan` (penghitung peserta)

```sql
CREATE TABLE IF NOT EXISTS pengaturan (kunci TEXT PRIMARY KEY, nilai INTEGER NOT NULL);
```

Baris `jumlah_peserta` adalah penghitung versi lama dan **tidak dipakai lagi** (hanya dihapus saat reset).
Nomor peserta kini dihitung dari `scores.kode_peserta` + nomor yang sedang dipesan sesi berjalan (di memori),
sehingga nomor peserta yang batal dipakai ulang. Nomor 1–999 terpakai semua → sesi baru ditolak sampai admin mengosongkan data skor di halaman admin, yang
menghapus semua baris `scores` sehingga nomor berikutnya kembali `peserta-001`.

### 2.2 Tabel `feedback`

```sql
CREATE TABLE IF NOT EXISTS feedback (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    inisial_anonim   TEXT    NOT NULL,
    skor             INTEGER NOT NULL,
    pesan            TEXT    NOT NULL,
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
```

| Kolom            | Contoh                     | Keterangan |
|------------------|----------------------------|------------|
| `inisial_anonim` | `R****T`                   | Maks 10 karakter |
| `skor`           | `80`                       | Skor pengguna saat memberi feedback |
| `pesan`          | `Simulasinya membantu!`    | Disimpan apa adanya (hanya dipotong maks 300 karakter); sanitasi dilakukan saat ekspor |
| `created_at`     | `2026-12-01 14:30:05`      | Cap waktu simpan (WIB) |

Kode responden **tidak disimpan**, tetapi dibentuk dari `id`: `P{id:02d}` → `P01`, `P02`, …
Setelah admin mengosongkan tabel, nomor mulai lagi dari `P01`.

### 2.3 Tabel `log_kejadian`

```sql
CREATE TABLE IF NOT EXISTS log_kejadian (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at       TEXT    NOT NULL,
    jenis            TEXT    NOT NULL CHECK (jenis IN ('sesi','keputusan','cek','error','login','aksi')),
    level            TEXT    NOT NULL CHECK (level IN ('info','peringatan','error')),
    ringkas          TEXT    NOT NULL,
    peserta          TEXT
);

CREATE INDEX IF NOT EXISTS idx_log_kejadian_created_at ON log_kejadian (created_at);
```

`created_at` memakai `common/waktu.cap_waktu()`. Log tidak memuat nama pemain, isi masukan,
session id, kredensial, hash file, nama file yang dicek pengunjung, traceback, atau IP lengkap.
Jika IP login dicatat, hanya dua bagian pertama yang terlihat; IPv6 juga disamarkan. `peserta`
hanya berisi kode seperti `peserta-003` atau `NULL`. Pencatatan memakai koneksi SQLite singkat
sendiri dan tidak mengubah transaksi tabel lain. Baris lebih dari 30 hari dibersihkan paling sering
sekali per jam; jumlah dibatasi 20.000 dengan membuang baris tertua lebih dulu.

Jenis log: `sesi`, `keputusan`, `cek`, `error`, `login`, `aksi`; level: `info`, `peringatan`, `error`.
Log dapat dilihat dan diekspor admin lewat `/api/admin/logs` dan `/api/admin/export/logs`.
Ekspor memakai sanitasi CSV yang sama dengan skor/feedback.

### 2.4 Diagram

```
┌────────────────────────┐      ┌────────────────────────┐      ┌────────────────────────┐
│ scores                 │      │ feedback               │      │ log_kejadian           │
├────────────────────────┤      ├────────────────────────┤      ├────────────────────────┤
│ id  PK                 │      │ id  PK                 │      │ id  PK                 │
│ nama_anonim            │      │ inisial_anonim         │      │ created_at             │
│ skor        0..100     │      │ skor                   │      │ jenis, level           │
│ waktu       mm:ss      │      │ pesan       ≤300 char  │      │ ringkas, peserta       │
│ kategori_risiko        │      │ created_at             │      └────────────────────────┘
│ aturan_terlewat        │      └────────────────────────┘
│ jebakan_dibuka         │
│ created_at             │
└────────────────────────┘
```
Ketiga tabel sengaja **tidak berelasi** — feedback bersifat anonim dan tidak ditautkan ke skor.
Tabel `pengaturan` (2.1b) tidak digambar karena tidak dipakai lagi.

> Database yang dibuat versi lama mungkin masih punya tabel `meta` (penanda impor CSV). Tabel itu
> tidak dipakai lagi dan aman dibiarkan. Penyimpanan CSV (`data/hasil.csv`, `data/feedback_user.csv`)
> sudah dihapus pada 01/12/2026.

---

## 3. State di Memori

### 3.1 Sesi simulasi
Disimpan di dict `_sesi` dan `_hasil` pada `backend/app/simulation/service.py`, dilindungi
`threading.Lock`. **Tidak** disimpan ke database.

```python
_sesi[session_id] = {
    "nama":      "R****T",
    "kode_peserta": "peserta-001",              # dipesan saat /start
    "mulai":     1763100000.0,                  # time.time()
    "skenario":  {scenario_id: <Skenario lengkap>},
    "urutan":    [scenario_id, ...],            # urutan tampilan
    "file":      {file_id: {"scenario_id": ..., "isMalware": bool,
                            "payloadStatus": "...", "realName": "..."}},
    "keputusan": {file_id: "open" | "delete"},
    "urutan_keputusan": [file_id, ...],         # untuk riwayat di halaman hasil
    "diperiksa": {file_id, ...},                # set: file yang sudah di-/inspect
    "laporan": {file_id, ...},                  # set: file yang dilaporkan ke IT
    "skenario_ditinggalkan": {scenario_id, ...},
    "skenario_terputus": {scenario_id, ...},    # kasus yang berakhir karena jebakan dibuka
    "aturan_dicek": {file_id: {"sumber", "jenis", "checksum"}},  # yang dicek sebelum diputuskan
    "impulsif":  0,                             # keputusan tanpa inspeksi
    "hint":      {scenario_id, ...},            # set
    "diunduh":   {file_id, ...},                # set: kasus Kamar
    "langganan": {scenario_id, ...},            # set: kasus Kamar yang memilih berlangganan
    "ditanya":   {...},                         # set: orang yang sudah ditanya
}

_hasil[session_id] = {                          # setelah /finish, menunggu /save & /feedback
    "selesai":  1763100300.0,
    "hasil":    {score, risk_category, time, mistakes, history, scenarios, ...},
    "aturan_terlewat": None | "sumber" | "jenis" | "checksum",
    "jebakan_dibuka":  [file_id, ...],           # ID file jebakan yang dibuka
    "nama":     None | "R****T",                # terisi setelah /save (1x)
    "kode_peserta": "peserta-001",
    "feedback": False | True,                   # True setelah /feedback (1x)
}
```
- `session_id`: `secrets.token_urlsafe(16)`.
- `_sesi` & `_hasil` kedaluwarsa setelah `SESSION_TTL_DETIK` (3600 detik); dibersihkan setiap kali sesi baru dibuat.
- Maksimal `MAKS_SESI_AKTIF` (500) sesi.
- `/finish` memindahkan sesi dari `_sesi` ke `_hasil`.

### 3.2 Batas kiriman per IP
`backend/app/common/kiriman.py` menyimpan `_riwayat[(jenis, ip)] = [timestamp, ...]` dan
`_jendela_por_kunci[(jenis, ip)] = window_seconds` untuk menjaga retensi timestamp saat cleanup
menghapus key melewati ambang ukuran tabel. Batas skor, feedback, VirusTotal, cek link, dan pindai berlaku terpisah.
Rate limit per-IP VirusTotal memakai mekanisme yang sama. Cache miss VirusTotal juga memiliki
batas global per proses (default 4 per menit dan 100 per 24 jam); hitungan ini disimpan di memori
service VirusTotal. Seluruh limit berbasis memori hilang saat restart dan tidak dibagi antar-worker.

---

## 4. Data Admin dan Feed (tidak boleh di-commit)

Penundaan login dikelola `backend/app/admin/auth.py`. Lokasi bisa diganti lewat env `ADMIN_LOCK_PATH` (dipakai tes).
Hash password admin tidak disimpan di `data/`, melainkan di `ADMIN_PASSWORD_HASH` (`.env`), diatur lewat `python backend/atur_password_admin.py`.

| File | Isi |
|------|-----|
| `data/admin_lock.json` | hitungan password salah per IP & global, waktu tunda (IP dengan ≥ 35 salah = diblokir) |
| `data/feed/urlhaus.csv`, `data/feed/openphish.txt` | daftar phishing yang diunduh `python backend/perbarui_daftar_phishing.py` |
| `data/feed/terakhir.json` | waktu pembaruan tiap daftar, dibaca `/api/admin/system` |

---

## 5. Ekspor CSV

Dibuat oleh `backend/app/admin/export.py` lewat `GET /api/admin/export/<scores|feedback|logs>` (halaman admin).
CSV tidak disimpan di server; isinya dibuat dari database saat diunduh. Setiap sel teks disanitasi ulang
dengan `sanitasi_teks_csv()`: karakter kontrol dibuang, dan teks yang karakter bermaknanya pertama adalah `= + - @ |` diberi awalan `'`. Database tidak diubah. diawali BOM UTF-8 agar terbaca benar di Excel.

| Jenis      | Nama file (waktu ekspor, WIB)          | Header |
|------------|----------------------------------------|--------|
| `scores`   | `hasil_2026-12-01_14-30-05.csv`         | `kode_peserta,nama_anonim,skor,durasi_main,kategori_risiko,jam_simpan,tanggal_simpan` |
| `feedback` | `feedback_user_2026-12-01_14-30-05.csv` | `kode_responden,inisial_anonim,skor,jam_input,tanggal_input,saran_dan_masukan` |
| `logs`     | `log_kejadian_2026-12-01_14-30-05.csv`  | `id,created_at,jenis,level,ringkas,peserta` |

- `jam_*` = `jam:menit:detik` (`14:30:05`), `tanggal_*` = `tanggal-bulan-tahun` (`01-12-2026`).
- `durasi_main` = lama bermain `mm:ss` (kolom `waktu` di tabel `scores`).
- Baris tanpa cap waktu yang valid → `jam_*` dan `tanggal_*` kosong.

---

## 6. Aturan Skor (referensi)

Dari `backend/app/scoring/calculator.py`:

| Komponen                     | Nilai |
|------------------------------|-------|
| Skor awal                    | 100   |
| Membuka malware              | −20 per file |
| Menghapus file aman          | −5 per file |
| Memakai hint                 | −5 per skenario (sekali per kasus) |
| File yang belum diputuskan saat `/finish` | tidak dianggap dibuka; dihitung sebagai belum diputuskan |
| Batas bawah                  | 0     |

| Skor   | Kategori risiko |
|--------|-----------------|
| 81–100 | RENDAH          |
| 51–80  | SEDANG          |
| 0–50   | TINGGI          |
