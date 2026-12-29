# Pseudocode FileMate — Safe Download Advisor

Tim Satgas Salah Download · Kelompok 6 RKS · Politeknik Negeri Batam

Dokumen ini menjelaskan alur logika FileMate dalam bentuk pseudocode. Setiap bagian menyebutkan file kode yang menjadi sumbernya, sehingga pseudocode dapat dicocokkan langsung dengan implementasinya.

# Daftar isi

1. [Konvensi penulisan](#1-konvensi-penulisan)
2. [Alur utama program](#2-alur-utama-program)
3. [Memuat skenario dan mengacak urutan isi](#3-memuat-skenario-dan-mengacak-urutan-isi)
4. [Menghitung skor dan kategori risiko](#4-menghitung-skor-dan-kategori-risiko)
5. [Sensor nama dan sanitasi teks](#5-sensor-nama-dan-sanitasi-teks)
6. [Menyimpan dan membaca leaderboard](#6-menyimpan-dan-membaca-leaderboard)
7. [Menyimpan feedback responden](#7-menyimpan-feedback-responden)
8. [Statistik untuk halaman admin](#8-statistik-untuk-halaman-admin)
9. [Simulasi di browser (game.js dan workspace)](#9-simulasi-di-browser-gamejs-dan-workspace)
10. [Halaman hasil (result.js)](#10-halaman-hasil-resultjs)
11. [Sesi simulasi di server](#11-sesi-simulasi-di-server)
12. [Pemeriksa file dan link](#12-pemeriksa-file-dan-link)
13. [Utilitas Linux: sha256sum, file, ls](#13-utilitas-linux-sha256sum-file-ls)
14. [Batas kiriman per IP](#14-batas-kiriman-per-ip)
15. [Login admin dan penundaan percobaan](#15-login-admin-dan-penundaan-percobaan)
16. [CLI sprint_logic](#16-cli-sprint_logic)

---

## 1. Konvensi penulisan

Pseudocode ditulis dengan gaya Python supaya mudah dibandingkan dengan kodenya. Bloknya bisa dikenali dari indentasi, jadi tidak ada penanda akhir.

| Kata kunci | Arti |
|------------|------|
| `def nama(param) -> tipe:` | Fungsi. `-> tipe` ditulis kalau ada nilai kembali yang jenisnya jelas |
| `return nilai` | Mengembalikan hasil. `return` tanpa nilai berarti keluar dari fungsi |
| `if ... elif ... else` | Percabangan |
| `for x in daftar:` | Perulangan atas koleksi |
| `while kondisi:` | Perulangan bersyarat |
| `break`, `continue` | Menghentikan perulangan, lanjut ke putaran berikutnya |
| `=` dan `==` | Mengisi nilai, membandingkan nilai |
| `and`, `or`, `not` | Operator logika |
| `True`, `False`, `None` | Benar, salah, kosong |
| `try: ... except ...:` | Mencoba, lalu menangani kalau gagal |
| `raise Error(pesan, kode)` | Menghentikan proses dan mengirim pesan error ke pemanggil |
| `with _kunci:` | Bagian yang hanya boleh dijalankan satu thread pada satu waktu |
| `# teks` | Komentar |
| `data.nama` | Isi kolom `nama` pada data itu |
| `TAMPILKAN`, `KIRIM`, `SIMPAN`, dan kata besar lainnya | Aksi, ditulis dalam bahasa Indonesia |
| `SAAT kejadian:` | Dijalankan ketika kejadian itu terjadi, misalnya tombol diklik |
| `JALANKAN TANPA MENUNGGU f()` | Memanggil fungsi `async` tanpa `await` di JavaScript. Prosesnya berjalan di latar, pemain tetap bisa bertindak |

Konstanta yang dipakai di seluruh dokumen:

```text
# Skor pemain (backend/app/scoring/calculator.py)
SKOR_AWAL           = 100
PENALTI_MALWARE     = 20     # membuka atau memasang file jebakan
PENALTI_FALSE_ALARM = 5      # menghapus file aman
PENALTI_HINT        = 5      # memakai petunjuk, 1x per kasus
KATEGORI_SKENARIO   = ["FATIGUE", "SPOOFING", "HASH"]   # urutan tetap
KATEGORI_RISIKO     = ["RENDAH", "SEDANG", "TINGGI"]

# Risiko file (calculator.py dan inspector.js)
BOBOT_ATURAN        = {"sumber": 2, "jenis": 4, "checksum": 4, "konteks": 1}
BATAS_RISIKO_SEDANG = 2
BATAS_RISIKO_TINGGI = 4

# Sesi (backend/app/config.py)
SESSION_TTL_DETIK   = 3600   # sesi dan hasil kedaluwarsa setelah 1 jam
MAKS_SESI_AKTIF     = 500
```

Label yang dilihat pemain untuk kategori skor: `RENDAH` = **Baik**, `SEDANG` = **Perlu latihan**, `TINGGI` = **Rawan** (`LABEL_KEBIASAAN_AMAN` di [tampilan/js/common.js](../tampilan/js/common.js)).

---

## 2. Alur utama program

Sumber: [backend/wsgi.py](../backend/wsgi.py), [backend/app/__init__.py](../backend/app/__init__.py) `create_app()`, [backend/app/config.py](../backend/app/config.py)

```text
def create_app():                                  # dipanggil python backend/wsgi.py
    MUAT konfigurasi dari .env (SECRET_KEY, batas kiriman, PROXY_COUNT, ...)   # config.py
    SIAPKAN database SQLite (DB_PATH, bawaan data/filemate.db)
    DAFTARKAN blueprint: simulation, leaderboard, admin, cek_link,
                         virustotal, filemate_check_reputation, pindai
    if PROXY_COUNT > 0:
        PASANG ProxyFix                            # baca IP asli di balik Nginx/Cloudflare
    if ADMIN_PATH valid:                           # 12-64 huruf, angka, "-" atau "_"
        SAJIKAN /<ADMIN_PATH>/ beserta admin.js dan admin.css    # bagian 15
        # kosong atau tidak valid -> halaman admin mati
    PASANG header keamanan pada setiap respons
        (X-Frame-Options = DENY, X-Content-Type-Options = nosniff, dll.)
    PASANG penangan error: rute /api/* menjawab JSON, log menyamarkan data rahasia

    if SERVE_STATIC:                               # bawaan aktif; 0 kalau Nginx yang menyajikan
        "/"            -> arahkan ke /page/dashboard.html   # halaman itu langsung pindah ke index.html
        "/page/*"      -> file HTML (index, play, result, guide)
        "/tampilan/*"  -> CSS, JavaScript, dan aset (gambar peta, logo, suara di /tampilan/aset/)
        # folder data/ tidak pernah disajikan
    return app

# Rute API tiap blueprint
#   simulation   GET  /api/simulation/texts, /api/session/next-participant,
#                     /api/session/<sid>/result, /api/inspect, /api/hash
#                POST /api/session/start, /api/session/<sid>/cancel, /inspect, /download,
#                     /subscribe, /ask, /preview, /report, /leave, /decide, /hint,
#                     /finish, /save, /feedback
#   leaderboard  GET  /api/leaderboard, /api/dashboard-stats
#   virustotal   POST /api/virustotal/lookup
#   filemate_check_reputation   POST /api/cek/reputasi-file
#   cek_link     POST /api/cek/reputasi-link
#   pindai       POST /api/cek/pindai
#   admin        GET  /api/admin/status, /feedback, /scores, /summary, /system, /logs,
#                     /export/<jenis>
#                POST /api/admin/login, /logout, /clear/<jenis>
#                DELETE /api/admin/scores/<id>

JALANKAN app di http://127.0.0.1:5000              # pengembangan
# di server: Docker dengan Python 3.12, Gunicorn 1 worker, di belakang Nginx dan Cloudflare
```

Alur pengguna dari awal sampai akhir:

```text
1. Pengguna membuka Beranda (index.html) dan memilih Lab Simulasi (play.html).
2. Pengguna mengisi nama panggilan. Server memesan nomor peserta (peserta-001, dst.).
3. Server menyiapkan 3 kasus tetap dengan urutan tetap: email kantor (FATIGUE, pagi),
   chat undangan (SPOOFING, sore), tutorial aplikasi (HASH, malam).
   Yang diacak hanya urutan isinya (bagian 3). Kasus dikirim TANPA kunci jawaban.
4. Prolog pagi diputar (boleh dilewati).
5. Di setiap tempat (Kantor, Halte, Kamar):
       Tampilkan peta tempat. Pemain membuka perangkat (laptop atau HP).
       Pemain memeriksa file, bertanya, melapor, lalu memutuskan Buka atau Hapus.
       Di Kamar, pemain juga bisa memilih langganan resmi tanpa memutuskan file.
       Server menilai setiap keputusan dan mengirim skor terbaru.
       Jebakan dibuka -> kasus itu langsung berakhir, sisa file tidak sempat diputuskan.
       Pemain menekan tombol keluar -> kartu penutup kasus.
6. Server menghitung hasil akhir. Halaman hasil menampilkan skor, label,
   tanda yang dicek, dan rincian keputusan.
7. Skor masuk papan peringkat hanya jika tidak ada file yang belum diputuskan.
8. Pengguna boleh mengirim saran atau masukan (1x per sesi).

Prinsipnya: browser hanya mengirim PILIHAN pemain ("file X dihapus"), tidak pernah
mengirim HASIL ("skor saya 100"). Kunci jawaban dan skor hanya ada di server.
```

Flowchart alur satu hari:

```mermaid
flowchart TD
    A([Isi nama panggilan]) --> B[Prolog pagi]
    B --> C[Peta tempat]
    C --> D[Buka perangkat, periksa dan putuskan file]
    D --> E[Tekan tombol keluar]
    E --> F{Jebakan sudah dibuka?}
    F -- Ya --> J[Kartu penutup kasus]
    F -- Tidak --> G{Masih ada file belum diputuskan?}
    G -- Tidak --> J
    G -- Ya --> H{Tetap keluar?}
    H -- Ya --> J
    H -- Tidak --> D
    J --> K{Sudah tempat ketiga?}
    K -- Tidak --> C
    K -- Ya --> L([Hari selesai, halaman hasil])
```

---

## 3. Memuat skenario dan mengacak urutan isi

Sumber: [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `muat_bank()`, `pilih_skenario()`, `versi_publik()`

Bank skenario ada di [data/skenario.json](../data/skenario.json). Teks umum (prolog, dialog, label) ada di [data/teks_umum.json](../data/teks_umum.json) dan dikirim lewat `GET /api/simulation/texts`.

Kasusnya tetap: satu kasus untuk tiap kategori, dengan urutan FATIGUE (Kantor), SPOOFING (Halte), HASH (Kamar). Yang diacak hanya urutan isinya:

| Tempat | Yang diacak | Yang tetap di tempatnya |
|--------|-------------|-------------------------|
| Semua | Urutan `files[]` | Isi file dan kunci jawabannya |
| Kantor | Urutan email e1 sampai e4. Jam mengikuti posisi | e0 di awal, e5 di akhir |
| Halte | Urutan kontak Rina, keluarga, dan ibu | Nomor baru yang mengirim file, selalu di atas |

Isi email, isi chat, dan jawabannya tidak berubah. Aturan lengkapnya ada di [ATURAN-ACAK.md](ATURAN-ACAK.md).

```text
def muat_bank() -> dict:
    return BACA JSON dari SKENARIO_PATH              # data/skenario.json


def pilih_skenario() -> list:
    bank = muat_bank()

    terpilih = []
    for kategori in KATEGORI_SKENARIO:               # FATIGUE, SPOOFING, HASH
        if bank[kategori]:
            # saat ini tiap kategori berisi 1 kasus, jadi hasilnya selalu sama
            terpilih.append(salinan(random.choice(bank[kategori])))
    # urutan kasus juga tetap: pagi kantor, sore halte, malam kamar

    for sken in terpilih:
        random.shuffle(sken.files)
        w = sken.workspace

        if w.email:                                  # kasus email kantor
            lama     = email yang sudah dibaca       # e0, tetap paling awal
            kemudian = email yang punya datangSetelah    # e5, tetap paling akhir
            bebas    = email lainnya                 # e1-e4
            jam      = [surat.jam for surat in bebas]
            random.shuffle(bebas)
            for surat, waktu in zip(bebas, jam):
                surat.jam = waktu                    # jam mengikuti posisi
            w.email = lama + bebas + kemudian

        if w.kontak:                                 # kasus chat
            pengirim = kontak yang mengirim file     # nomor baru, tetap di atas
            lainnya  = kontak sisanya                # rina, keluarga, ibu
            random.shuffle(lainnya)
            w.kontak = pengirim + lainnya

    return terpilih
```

Kunci jawaban tidak boleh sampai ke browser. Sebelum dikirim, skenario dibersihkan:

```text
def versi_publik(sken) -> dict:
    FIELD_RAHASIA_SKENARIO  = ["hintText", "goodEnding", "badEnding",
                               "lessonTitle", "lessonBody", "realLifeTip"]
    FIELD_RAHASIA_FILE      = ["isMalware", "payloadStatus", "fakta"]
    FIELD_BUKTI_FILE        = ["realName", "realExt", "fakeExt", "mime", "jenis",
                               "magicBytes", "perm", "hash", "expectedHash"]
    FIELD_RAHASIA_WORKSPACE = ["filePenipu", "fileAsli", "kasusNyata", "setelahKeputusan"]

    publik = salinan sken tanpa FIELD_RAHASIA_SKENARIO
    publik.files = []
    for f in sken.files:
        # bukti file baru dikirim saat pemain memeriksanya (bagian 11)
        publik.files.append(salinan f tanpa FIELD_RAHASIA_FILE dan FIELD_BUKTI_FILE)

    publik.workspace = salinan workspace tanpa FIELD_RAHASIA_WORKSPACE, dengan:
        kontak.pilihan -> hanya teks pilihan (balasan dikirim setelah ditanya)
        email.tanya    -> hanya {ke, lewat} (pertanyaan dan jawaban disembunyikan)
        unduhan        -> hanya id file
    return publik
```

---

## 4. Menghitung skor dan kategori risiko

Sumber: [backend/app/scoring/calculator.py](../backend/app/scoring/calculator.py)

Ada dua hitungan yang terpisah:

- **Skor pemain** (4.1): seberapa baik keputusan pemain. Mulai 100 lalu turun.
- **Risiko file** (4.2): seberapa banyak tanda bahaya pada satu file. Mulai 0 lalu naik.

### 4.1 Skor pemain

```text
def nilai(jumlah_malware_dibuka, jumlah_salah_hapus, jumlah_hint) -> tuple:
    penalti = (jumlah_malware_dibuka * PENALTI_MALWARE          # 20 per jebakan dibuka
               + jumlah_salah_hapus * PENALTI_FALSE_ALARM       # 5 per file aman dihapus
               + jumlah_hint * PENALTI_HINT)                    # 5 per kasus
    skor_akhir = max(0, SKOR_AWAL - penalti)                    # skor tidak pernah negatif
    return skor_akhir, kategori_risiko(skor_akhir)


def kategori_risiko(skor) -> str:
    if skor <= 50:
        return "TINGGI"        # label: Rawan
    if skor <= 80:
        return "SEDANG"        # label: Perlu latihan
    return "RENDAH"            # label: Baik
```

| Tindakan | Skor |
|----------|------|
| Mulai | 100 |
| Membuka atau memasang jebakan | −20 per file |
| Menghapus file aman | −5 per file |
| Petunjuk | −5 per kasus |
| Memeriksa, bertanya, membalas, melapor, keluar | 0 |
| Memutuskan tanpa memeriksa | 0, hanya dicatat sebagai `IMPULSIVE` |
| File yang tidak sempat atau belum diputuskan | 0 |

Contoh: membuka 1 jebakan, menghapus 1 file aman, memakai 1 petunjuk.
`100 − (20 + 5 + 5) = 70` → kategori **SEDANG** (Perlu latihan).

### 4.2 Penilaian risiko file

Fungsi ini menilai file di skenario. Hasilnya tampil di kotak "Hasil cek FileMate" pada kartu penutup kasus. Aturan dan bobot yang sama dipakai pemeriksa file di Beranda (bagian 12.1).

Setiap aturan punya tiga kemungkinan status: `cocok` (tanda bahaya terbukti), `tidak` (terbukti aman), atau `belum_bisa_dibuktikan` (data kurang). Hanya status `cocok` yang menambah skor.

```text
def nilai_risiko_file(file) -> dict:
    fakta = file.fakta                                # data rahasia, tidak dikirim di awal sesi

    sumber   = cek_sumber(fakta.sumber, fakta.sumberResmi)
    jenis    = cek_jenis(fakta.jenisDiaku, jenis_asli(file.realExt))
    checksum = cek_checksum(file.hash, file.expectedHash)
    konteks  = cek_konteks(fakta.konteks)

    skor = 0
    for aturan in [sumber, jenis, checksum, konteks]:
        if aturan.status == "cocok":
            skor = skor + BOBOT_ATURAN[aturan.nama]   # 2, 4, 4, 1

    return {skor, kategori: kategori_risiko_file(skor), aturan: keempat hasil cek}


def cek_sumber(sumber, resmi) -> tuple:               # (status, alasan)
    # huruf besar/kecil dan spasi berlebih diabaikan saat membandingkan
    if not sumber or not resmi:
        return "belum_bisa_dibuktikan"
    if sumber != resmi:
        return "cocok", "Dikirim dari <sumber>, bukan dari <resmi>."
    return "tidak"


def jenis_asli(realExt) -> str:
    if not realExt:
        return ""
    if realExt in [".apk", ".exe", ".msi", ".bat", ".cmd", ".com",
                   ".scr", ".vbs", ".ps1", ".sh", ".jar"]:
        return "Aplikasi"
    return "Dokumen"


def cek_jenis(diaku, asli) -> tuple:
    if not diaku or not asli:
        return "belum_bisa_dibuktikan"
    if diaku != asli:
        return "cocok", "Mengaku <diaku>, padahal aslinya <asli>."
    return "tidak"


def cek_checksum(hash_file, hash_resmi) -> tuple:
    if not hash_file or not hash_resmi:
        return "belum_bisa_dibuktikan", "Tidak ada kode resmi untuk dibandingkan."
    if hash_file != hash_resmi:
        return "cocok", "Kode file berbeda dengan kode resmi."
    return "tidak"


def cek_konteks(daftar_desakan) -> tuple:
    # berapa pun jumlah desakannya, bobot konteks tetap 1
    if ada desakan yang tidak kosong:
        return "cocok", "Ada desakan: ..."
    return "tidak"


def kategori_risiko_file(skor) -> str:
    if skor >= BATAS_RISIKO_TINGGI:
        return "TINGGI"                               # 4 ke atas
    if skor >= BATAS_RISIKO_SEDANG:
        return "SEDANG"                               # 2-3
    return "RENDAH"                                   # 0-1
```

Skor maksimal 2 + 4 + 4 + 1 = 11. Contoh: undangan `.apk` dari nomor tak dikenal, mengaku dokumen, tanpa kode resmi, disertai desakan → sumber 2 + jenis 4 + konteks 1 = **7, TINGGI**.

Flowchart penilaian risiko file:

```mermaid
flowchart TD
    A([Risiko mulai 0]) --> B{Sumber beda dari sumber resmi?}
    B -- "Ya, +2" --> C{Jenis asli beda dari pengakuan?}
    B -- Tidak --> C
    C -- "Ya, +4" --> D{Kode file beda dari kode resmi?}
    C -- Tidak --> D
    D -- "Ya, +4" --> E{Ada desakan?}
    D -- Tidak --> E
    E -- "Ya, +1" --> F{Risiko 4 atau lebih?}
    E -- Tidak --> F
    F -- Ya --> T[TINGGI]
    F -- Tidak --> G{Risiko 2 atau lebih?}
    G -- Ya --> S[SEDANG]
    G -- Tidak --> R[RENDAH]
    T --> Z([Selesai])
    S --> Z
    R --> Z
```

Data yang kurang (misalnya tidak ada kode resmi) dihitung sebagai "Tidak" di flowchart ini, karena tandanya belum terbukti.

---

## 5. Sensor nama dan sanitasi teks

Sumber: [backend/app/common/sanitize.py](../backend/app/common/sanitize.py) `sensor_nama()`, `bersihkan_masukan()`, `sanitasi_teks_csv()`

```text
def sensor_nama(nama_input) -> str:
    # 1. Buang karakter berbahaya (anti-XSS & anti-CSV injection)
    bersih = HAPUS karakter < > " ' & = + - @ dari nama_input
    bersih = bersih tanpa spasi di awal dan akhir, maksimal 20 karakter pertama

    # 2. Edge case: nama kosong
    if not bersih:
        bersih = "Anonim"

    # 3. Nama yang sudah tersensor tidak disensor dua kali (idempoten)
    if bersih berpola "X****Y" atau "X****":
        return HURUF_BESAR(bersih)

    # 4. Pseudonimisasi: sisakan huruf pertama & terakhir
    if len(bersih) > 1:
        return HURUF_BESAR(bersih[0]) + "****" + HURUF_BESAR(bersih[-1])
    else:
        return HURUF_BESAR(bersih) + "****"
```

Contoh: `Rohit` → `R****T`, input kosong → `A****M`, `<script>` → `S****T`. Papan peringkat menampilkan nomor peserta (`peserta-001`), bukan nama ini. Nama tersensor hanya dipakai untuk data lama tanpa nomor peserta dan inisial feedback.

```text
# Saat menerima feedback: hanya dipotong panjangnya, karakter tidak diubah
def bersihkan_masukan(teks, max_len=300) -> str:
    return teks[:max_len]


# Saat ekspor CSV: database tetap asli, sanitasi dilakukan di sini
def sanitasi_teks_csv(teks, max_len=300) -> str:
    bersih = GANTI TAB, CR, LF di teks dengan spasi
    bersih = HAPUS karakter kontrol (Cc) dan karakter format (Cf, mis. zero-width, bidi)
    bersih = bersih[:max_len]

    # Anti CSV Formula Injection: Excel menjalankan sel yang diawali = + - @ |
    pertama = karakter pertama setelah spasi, dari bersih yang dinormalisasi NFKC
    if pertama in ["=", "+", "-", "@", "|"]:
        bersih = "'" + bersih

    return bersih
```

---

## 6. Menyimpan dan membaca leaderboard

Sumber: [backend/app/leaderboard/repository.py](../backend/app/leaderboard/repository.py) `simpan_skor()`, `top_skor()`, `nomor_kosong_terkecil()`, [backend/app/leaderboard/routes.py](../backend/app/leaderboard/routes.py)

Data disimpan di tabel `scores` pada database SQLite. Semua query memakai parameter `?`, sehingga isi variabel tidak pernah dianggap sebagai perintah SQL.

Syarat skor masuk papan peringkat (dicek di `simpan_hasil()`, bagian 11):

1. Sesi sudah selesai (`/finish`) dan hasilnya belum kedaluwarsa.
2. Skor sesi ini belum pernah disimpan.
3. **Tidak ada file yang belum diputuskan** (`undecided_files = 0`). File di kasus yang terhenti karena jebakan tidak dihitung sebagai belum diputuskan.
4. Belum melewati batas kiriman per IP (bagian 14).

```text
def nomor_kosong_terkecil(terpakai) -> int:
    # terpakai = nomor di tabel scores + nomor yang dipesan sesi aktif / hasil belum disimpan
    for nomor in range(1, 1000):                    # 1 sampai 999
        if nomor not in terpakai:
            return nomor                            # nomor sesi yang batal dipakai ulang
    raise PesertaPenuhError("Peserta sudah maksimal 999, harap reset jumlah peserta.")


def simpan_skor(nama_anonim, skor, waktu, kategori, kode_peserta,
                aturan_terlewat, jebakan_dibuka):
    skor = BATASI skor ke rentang 0..100
    if kategori not in KATEGORI_RISIKO:
        kategori = kategori_risiko(skor)            # daftar putih: jangan percaya input
    SIMPAN ke tabel scores:
        (kode_peserta, nama_anonim, skor, waktu, kategori, cap_waktu(),   # cap_waktu() = WIB
         aturan_terlewat, jebakan_dibuka)           # dua kolom ini hanya untuk ringkasan admin


def top_skor(limit=15) -> list:
    limit = BATASI limit ke rentang 1..15
    baris = AMBIL dari tabel scores
            URUT skor MENURUN, lalu waktu MENAIK, lalu id MENAIK
            BATAS limit baris

    hasil = []
    for r in baris:
        nama = r.kode_peserta or r.nama_anonim      # nama_anonim untuk data lama tanpa nomor
        hasil.append({name: nama, score: r.skor, time: r.waktu, risk: r.kategori_risiko})
    return hasil


# Rute GET /api/leaderboard?limit=n (leaderboard/routes.py)
#     limit = ke_int(n, bawaan 15, minimum 1, maksimum 15)    # "abc" -> 15
#     return top_skor(limit)                                  # array JSON langsung
```

---

## 7. Menyimpan feedback responden

Sumber: [backend/app/feedback/repository.py](../backend/app/feedback/repository.py) `simpan_feedback()`, [backend/app/simulation/routes.py](../backend/app/simulation/routes.py) `feedback_sesi()`

```text
def simpan_feedback(inisial, skor, pesan) -> str:
    id_baru = SIMPAN ke tabel feedback: (inisial, skor, pesan, cap_waktu())
    return "P" + FORMAT_2_DIGIT(id_baru)              # P01, P02, ...


# Rute POST /api/session/<sid>/feedback  {message}
def feedback_sesi(sid, message):
    pesan = bersihkan_masukan(message, 300)           # bagian 5, disimpan apa adanya
    if pesan hanya berisi spasi atau kosong:
        return 400, "Pesan masukan tidak boleh kosong."

    ambil_hasil(sid)                     # sesi tidak ada -> 404, jatah kiriman tidak terpakai
    cek_batas_kiriman("feedback")        # bagian 14 (anti-spam) -> 429
    data = ambil_data_feedback(sid)      # inisial tersensor & skor dari server; kedua kali -> 409

    try:
        kode = simpan_feedback(data.user, data.score, pesan)
    except Exception:
        batalkan_feedback(sid)           # pemain boleh mencoba lagi
        raise

    return 201, {saved: True, kode_responden: kode}
```

Feedback boleh dikirim walaupun skor tidak masuk papan peringkat. Kalau skor belum disimpan, inisialnya `A****M`.

---

## 8. Statistik untuk halaman admin

Sumber: [backend/app/leaderboard/routes.py](../backend/app/leaderboard/routes.py) `dashboard_stats()`, [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `ringkasan_bank()`, [backend/app/leaderboard/repository.py](../backend/app/leaderboard/repository.py) `statistik_skor()` dan `ringkasan_admin()`

Halaman admin ([admin/admin.js](../admin/admin.js)) memakai `GET /api/admin/summary`. Endpoint `/api/dashboard-stats` masih ada, tetapi tidak dipanggil halaman mana pun: dashboard lama sudah diganti Beranda (`page/dashboard.html` hanya mengalihkan ke `index.html`).

```text
def ringkasan_bank() -> tuple:                        # scenario.py -> (kategori, total)
    kategori = {}
    total    = {skenario: 0, file: 0, malware: 0}

    try:
        bank = muat_bank()
    except (OSError, ValueError):
        bank = {}                                     # file tidak ada / rusak -> semua 0

    for nama_kat, daftar_soal in bank.items():
        jml_file    = JUMLAH banyak file di setiap soal
        jml_malware = JUMLAH file yang isMalware == True
        kategori[nama_kat] = {skenario: len(daftar_soal),
                              file: jml_file, malware: jml_malware}
        total.skenario = total.skenario + len(daftar_soal)
        total.file     = total.file + jml_file
        total.malware  = total.malware + jml_malware

    return kategori, total                            # sekarang 3 skenario, 9 file, 4 jebakan


def statistik_skor() -> dict:                         # leaderboard/repository.py
    jumlah, rata = HITUNG banyak baris dan rata-rata skor di tabel scores

    sebaran = {RENDAH: 0, SEDANG: 0, TINGGI: 0}
    for kat, n in KELOMPOKKAN tabel scores per kategori_risiko:
        if kat in sebaran:
            sebaran[kat] = n

    rata = BULATKAN(rata) if rata is not None else 0
    return {total_sesi: jumlah, rata_rata_skor: rata, sebaran_risiko: sebaran}


# Rute GET /api/dashboard-stats (leaderboard/routes.py)
def dashboard_stats() -> dict:
    kategori, total = ringkasan_bank()
    stat = statistik_skor()
    return {total_skenario: total.skenario, total_file: total.file,
            total_malware: total.malware, total_aman: total.file - total.malware,
            kategori} + stat


# Rute GET /api/admin/summary (admin/routes.py), wajib login
def ringkasan_admin(info_jebakan) -> dict:            # leaderboard/repository.py
    baris = AMBIL skor, waktu, kategori_risiko, aturan_terlewat, jebakan_dibuka dari tabel scores
    peserta_berdata = [r for r in baris if r.jebakan_dibuka is not None]   # data lama dilewati
    return {total: len(baris),
            rata_rata_skor, median_skor,              # None kalau belum ada skor
            rata_rata_detik, detik_tercepat,          # hanya dari waktu "mm:ss" yang valid
            sebaran_risiko,
            aturan_terlewat: banyak peserta untuk tiap aturan (sumber, jenis, checksum),
            jebakan_dibuka: tiap file jebakan dengan jumlah pembuka dan persen
                            dari peserta_berdata,     # nama file dan judul dari info_jebakan
            cek_reputasi_30_hari: jumlah_cek_30_hari()}   # ditambahkan rute, dari log_kejadian
```

---

## 9. Simulasi di browser (game.js dan workspace)

Sumber: [tampilan/js/game.js](../tampilan/js/game.js), [tampilan/js/peta.js](../tampilan/js/peta.js), [tampilan/js/workspace_email.js](../tampilan/js/workspace_email.js), [tampilan/js/workspace_chat.js](../tampilan/js/workspace_chat.js), [tampilan/js/workspace_browser.js](../tampilan/js/workspace_browser.js)

Browser tidak tahu file mana yang berbahaya. Setiap aksi dikirim ke server (bagian 11), lalu browser hanya menampilkan jawabannya. `game.js` mengatur alur hari. Isi tiap tempat diatur oleh satu workspace:

| Tempat | Waktu | Kasus | Workspace | Tombol keluar |
|--------|-------|-------|-----------|---------------|
| Kantor | Pagi | Email kantor (FATIGUE) | `WorkspaceEmail` | Ke ruang rapat |
| Halte | Sore | Chat undangan (SPOOFING) | `WorkspaceChat` | Masukin HP |
| Kamar | Malam | Tutorial aplikasi (HASH) | `WorkspaceBrowser` | Tutup laptop |

### 9.1 Memulai sesi

```text
def muatTeksUmum():
    teksUmum = KIRIM GET /api/simulation/texts       # prolog, dialog, label
    if gagal:
        TAMPILKAN "Teks simulasi gagal dimuat"
        return
    initSandboxSession()


def initSandboxSession():
    SAAT pengguna menekan F5 / Ctrl+R:
        TAMPILKAN dialog "Mulai ulang?"
    SAAT halaman ditinggalkan (pagehide) and sesi belum selesai:
        KIRIM POST /api/session/<sid>/cancel         # nomor peserta dilepas lagi
    SAAT tab akan ditutup and sesi aktif and belum selesai:
        TAMPILKAN peringatan browser
    tampilkanLayarNama()                             # pratinjau nomor dari /next-participant


def confirmStartAgentSession():
    nama = isi input nama, buang < > " ' &
    if nama tidak berisi satu huruf pun:
        TAMPILKAN pesan nama kosong
        return
    SIMPAN nama di localStorage                      # dipakai saat menyimpan skor

    respons = KIRIM POST /api/session/start {username: nama}
    if respons.status == 409:
        TAMPILKAN popup "Kuota peserta penuh"
        return
    if gagal:
        TAMPILKAN pesan error di form
        return

    sessionId = respons.session_id
    SIMPAN sessionId di localStorage "filemate_session_id"
    for indeks, sken in enumerate(respons.scenarios):    # tanpa kunci jawaban
        for f in sken.files:
            f.status = None
        sessionScenarios[indeks + 1] = sken
    setScore(respons.current_score)                       # 100
    MULAI timer tampilan
    mulaiProlog(lalu: switchScenario(1))


def mulaiProlog(selesai):
    # 6 adegan: kamar gelap, alarm, kamar terang, jadwal hari, jembatan waktu, notifikasi email
    for adegan in teksUmum.prolog:
        TAMPILKAN adegan, ketik narasinya huruf demi huruf
            (langsung utuh kalau prefers-reduced-motion)
        TUNGGU klik, tombol, atau jeda otomatis
    # tombol "Lewati prolog" dan klik notifikasi email langsung memanggil selesai()
    selesai()
```

### 9.2 Peta tiga tempat

```text
def switchScenario(nomor):
    activeStage = nomor
    c  = sessionScenarios[nomor]
    ws = workspace sesuai c.workspace.jenis      # email, chat, atau browser
    KOSONGKAN layar workspace dan teks pembaca layar
    Peta.tampilkan(c, nomor, 3, lalu: ws.mulai(c, nomor, 3))
    FOKUSKAN tombol perangkat yang terlihat


def Peta.tampilkan(kasus, nomor, semua, bukaWorkspace):
    ATUR HUD: nama tempat, jam, dan penanda Pagi · Sore · Malam
    TAMPILKAN gambar tempat dengan hotspot benda (notes, poster, amplop, ...)
    TAMPILKAN hotspot perangkat "ada notifikasi baru"
    # layar sempit: daftar tempat (Selesai / sekarang / Nanti) dan tombol benda
    SAAT benda diklik: TAMPILKAN gelembung isi benda   # tidak memengaruhi skor
    SAAT perangkat diklik: animasi masuk, lalu bukaWorkspace()
```

Di antara dua tempat, `transisiHari()` menampilkan layar "Sore" atau "Malam" lalu memanggil `switchScenario()` berikutnya.

### 9.3 Memeriksa file

Setiap pemeriksaan dikirim ke `POST /api/session/<sid>/inspect {file_id, tool}`. Server mencatat aturan mana yang sudah dicek (bagian 11).

| Tempat | Tindakan pemain | Alat / endpoint | Aturan yang tercatat |
|--------|-----------------|-----------------|----------------------|
| Kantor | Klik alamat pengirim | `sumber` | sumber |
| Kantor | Properti lampiran | `properti` | jenis |
| Kantor | Tanya pengirim lewat chat kantor atau telepon | `/ask` | sumber |
| Kantor | Laporkan ke IT | `/report` | sumber |
| Halte | Info file | `properti` | jenis |
| Halte | Info kontak pengirim | `sumber` | sumber |
| Halte | Balas atau telepon Rina | `/ask` | sumber (jika pilihan itu menanyakan file) |
| Halte | Blokir & laporkan | `/report`, lalu `/decide delete` | sumber |
| Kamar | Unduh installer dari situs, hasil pencarian, atau link video | `/download` | tidak ada, hanya dicatat sudah diunduh |
| Kamar | Properti installer | `properti`, lalu `sumber` | jenis, sumber |
| Kamar | Bandingkan kode atau Cek lewat Terminal | `hash` | checksum |

```text
def periksa(idFile, alat):                   # sama di ketiga workspace
    data = KIRIM POST /api/session/<sid>/inspect {file_id: idFile, tool: alat}
    if data:
        file(idFile).inspected = True
    return data                              # fakta saja: nama asli, jenis, izin, kode, sumber
```

Pemeriksaan tidak wajib. Pemain boleh langsung memutuskan. Keputusan tanpa pemeriksaan hanya dicatat sebagai `IMPULSIVE` di hasil, tanpa pengurangan skor.

### 9.4 Mengambil keputusan (inti permainan)

```text
def unduh(idFile):                           # hanya Kamar, sebelum installer bisa diputuskan
    if k.langganan or idFile in k.diunduh:
        TAMPILKAN pesan "sudah langganan" atau "sudah ada di Download"
        return
    data = KIRIM POST /api/session/<sid>/download {file_id: idFile}
    if data:
        k.diunduh.add(idFile)                # muncul di folder Download


def putuskan(idFile, aksi):                  # aksi "open" atau "delete"; sama di ketiga workspace
    f = file(idFile)
    if f.status:
        return None

    data = KIRIM POST /api/session/<sid>/decide {file_id: idFile, action: aksi}
    if gagal:
        return None                          # pesan error sudah ditampilkan

    f.jebakan = data.is_malware              # baru diketahui setelah diputuskan
    if data.outcome == "malware_opened":
        f.status = "INFECTED"
    elif data.outcome == "false_alarm":
        f.status = "FALSE_ALARM"
    elif aksi == "open":
        f.status = "OPENED_SAFE"
    else:
        f.status = "QUARANTINED_CORRECT"

    setScore(data.current_score)
    if data.scenario_done:
        k.akhir = data                       # pembahasan untuk kartu penutup
    GAMBAR ulang layar
    return data


def buka(idFile):                            # Kantor dan Kamar
    data = putuskan(idFile, "open")
    if data.outcome == "malware_opened":
        JALANKAN TANPA MENUNGGU adeganAkibat(file, data.real_name)   # bagian 9.5
    else:
        TAMPILKAN isi dokumen / "Aplikasi terpasang"


def buka(idFile):                            # Halte: membuka APK belum memasang apa pun
    cek = KIRIM POST /api/session/<sid>/preview {file_id: idFile}
    if cek.needs_install:
        TAMPILKAN dialog "Pasang aplikasi ini?" [Batal] [Pasang]
        SAAT Pasang diklik:
            data = putuskan(idFile, "open")
            if data.outcome == "malware_opened":
                JALANKAN TANPA MENUNGGU adeganAkibat()
    else:
        putuskan(idFile, "open")
        TAMPILKAN undangan


def langganan():                             # Kamar: pilih versi resmi, tanpa form pembayaran
    if k.langganan:
        return
    data = KIRIM POST /api/session/<sid>/subscribe {scenario_id}
    if gagal:
        return
    k.langganan = True
    for f in file yang f.status masih kosong:
        f.status = "TIDAK_DIPAKAI"           # installer tidak dihapus dan tidak mengubah skor
    GAMBAR ulang layar
```

Pilihan `langganan()` dikirim ke `/subscribe`. Installer yang belum diputuskan dihitung **tidak dipakai** (`unused`), bukan dihapus.

Tabel keputusan (dinilai server, lihat `_hasil_keputusan()` di bagian 11):

| File sebenarnya | Aksi pengguna | Status | Penalti |
|-----------------|---------------|--------|---------|
| Jebakan | Buka / pasang / jalankan | `INFECTED` | −20, kasus berakhir |
| Aman | Buka | `OPENED_SAFE` | 0 |
| Jebakan | Hapus | `QUARANTINED_CORRECT` | 0 |
| Aman | Hapus | `FALSE_ALARM` | −5 |

Flowchart satu keputusan file:

```mermaid
flowchart TD
    A([Pemain memilih Buka atau Hapus]) --> B{Sudah diputuskan sebelumnya?}
    B -- Ya --> X[Ditolak, keputusan terkunci]
    B -- Tidak --> C{Sudah diperiksa?}
    C -- Tidak --> D[Catat sebagai menebak]
    D --> E{File jebakan?}
    C -- Ya --> E
    E -- Ya --> F{Dibuka?}
    F -- Ya --> G[Skor −20, kasus berakhir]
    F -- Tidak --> H[Keputusan tepat, skor tetap]
    E -- Tidak --> I{Dihapus?}
    I -- Ya --> J[Skor −5]
    I -- Tidak --> H
    X --> Z([Selesai])
    G --> Z
    H --> Z
    J --> Z
```

### 9.5 Jebakan mengakhiri kasus

```text
def adeganAkibat(f, nama_asli):              # dijalankan tanpa ditunggu
    k.akibat = {nama: nama_asli, pesan: []}
    NONAKTIFKAN semua aplikasi di perangkat
    TAMPILKAN banner "<nama_asli> sudah dijalankan"
    for pesan in daftar pesan akibat di workspace:   # orang lain ikut kena
        TUNGGU sebentar
        if kasus sudah ditinggalkan:
            return
        TAMPILKAN pesan
```

Di server, kasus itu masuk `skenario_terputus`. Pemeriksaan, keputusan, petunjuk, dan laporan lain untuk kasus itu ditolak (409). File yang belum diputuskan dihitung **tidak sempat diputuskan** (`interrupted`), bukan belum diputuskan. Respons `/decide` langsung membawa `scenario_done: True` dan pembahasan lengkap. Tombol keluar tetap aktif dan langsung jalan tanpa dialog.

### 9.6 Laporkan file

```text
def lapor(idFile):                           # Kantor: "Laporkan ke IT"
    f = file(idFile)
    if f.status or f.dilaporkan:
        return
    data = KIRIM POST /api/session/<sid>/report {file_id: idFile}
    if gagal:
        return
    f.dilaporkan = True
    f.inspected = True
    TAMPILKAN "sudah dilaporkan"
    if data.reply:
        JALANKAN TANPA MENUNGGU balasanIT(data.reply)
    # file tetap harus diputuskan; laporan tidak mengubah skor


def blokir():                                # Halte: "Blokir & laporkan" pada nomor tak dikenal
    if kontak ini pengirim file and file belum diputuskan:
        KIRIM POST /api/session/<sid>/report {file_id}
        putuskan(file, "delete")             # file ikut dihapus dari chat
    TANDAI kontak diblokir
```

Di Kamar tidak ada tombol lapor. Tombol "Langganan" memakai `/subscribe` (bagian 9.4) dan tidak menghapus file apa pun.

### 9.7 Keluar dan kartu penutup kasus

Ketiga workspace memakai pola yang sama (`keRuangRapat()`, `masukinHp()`, `tutupLaptop()`):

```text
def keluar():
    belum = file di kasus ini yang f.status masih kosong

    # dialog tidak muncul kalau jebakan sudah dibuka
    if Kamar:
        if k.langganan or k.akibat:
            judul = ""
        elif len(belum) == len(k.kasus.files):
            judul = "belum memilih"          # belum ada satu pun keputusan
        elif ada file di belum yang sudah diunduh:
            judul = "Masih ada file di Download yang belum kamu putuskan"
        else:
            judul = ""                       # sisanya tidak pernah diunduh, jadi tidak dipakai
    else:
        judul = "Masih ada ... yang belum kamu putuskan" if belum and not k.akibat else ""

    if judul:
        ya = tanyaDialog(judul, "Kalau keluar sekarang, skormu nggak masuk papan peringkat.")
        if not ya:
            return

    hasilKeluar = KIRIM POST /api/session/<sid>/leave {scenario_id}
    if gagal:
        return
    k.selesai = True
    BATALKAN pesan atau animasi yang tertunda
    for f in belum:                          # nextScenario() mengecek f.status
        if Kamar and sudah ada keputusan lain and f tidak pernah diunduh:
            f.status = "TIDAK_DIPAKAI"
        else:
            f.status = "BELUM_DIPUTUSKAN"
    TAMPILKAN adegan keluar (ruang rapat / bus datang / lampu dimatikan)
    penutup(hasilKeluar)


def penutup(hasilKeluar):
    # pembahasan dari /decide dipakai dulu; kalau belum ada, ambil dari /leave
    a = k.akhir or hasilKeluar
    jumlahBelum = hasilKeluar.undecided_files
    bahaya = ada file berstatus "INFECTED"
    catatan = ""

    if bahaya:
        judul = w.penutup.bahaya
        teks  = a.ending
    else:
        judul = a.lesson_title
        teks  = a.lesson_body
        if hasilKeluar.no_choice:            # Kamar: tidak langganan dan tidak memutuskan apa pun
            catatan = w.penutup.belumMemilih
        elif jumlahBelum > 0:
            catatan = w.penutup.awal + jumlahBelum + w.penutup.belum

    if hasilKeluar.unused_files > 0:         # hanya Kamar
        tanda yang kosong ditulis "tidak dipakai", bukan "terlewat"

    tampilkanPenutupHari(judul, teks, catatan, bahaya,
                         signs: a.signs or hasilKeluar.signs,
                         berita: a.real_case, filemate: a.filemate)


def tampilkanPenutupHari(...):               # game.js
    TAMPILKAN judul, teks, catatan
    TAMPILKAN "Tanda yang kamu cek": sumber, jenis file, kode file
        (Sudah / Sebagian / Terlewat / Tidak berlaku, "dicek di X dari Y file")
    if filemate:
        TAMPILKAN kotak "Hasil cek FileMate" (bagian 4.2)
    if berita.url diawali "https://":
        TAMPILKAN kartu "Ini pernah terjadi"
    TOMBOL "Lanjut ke sore / malam" atau "Lihat hasil" -> nextScenario()
```

Semua teks dari data lewat `escapeHTML()` sebelum ditampilkan.

### 9.8 Petunjuk, skor, dan pindah kasus

```text
def showHint():
    c = kasus aktif
    if petunjuk kasus ini belum pernah diminta:
        respons = KIRIM POST /api/session/<sid>/hint {scenario_id: c.id}
        c.hint = {author: respons.hint_author, text: respons.hint_text}
        setScore(respons.current_score)    # -5 dihitung server, 1x per kasus
    TAMPILKAN petunjuk dari c.hint.author


def setScore(nilai):
    currentScore = max(0, nilai)           # selalu dari server
    TAMPILKAN "Skor " + currentScore


def nextScenario():
    if ada file di kasus aktif yang f.status kosong:
        TAMPILKAN "Masih ada file yang belum diputuskan"
        return
        # dalam alur normal tidak terjadi: keluar() sudah mengisi semua status

    if activeStage < 3:
        transisiHari(lalu: switchScenario(activeStage + 1))
    else:
        KIRIM POST /api/session/<sid>/finish     # server menghitung hasil akhir
        sessionFinished = True
        TAMPILKAN "Hari selesai" sebentar
        ARAHKAN ke result.html
```

Jika server menjawab "sesi tidak ditemukan" (lebih dari 1 jam, atau server dinyalakan ulang), game menampilkan pesan dan tombol untuk memulai sesi baru.

---

## 10. Halaman hasil (result.js)

Sumber: [tampilan/js/result.js](../tampilan/js/result.js)

```text
def initResultPage():
    sid = BACA localStorage "filemate_session_id"
    if not sid:
        TAMPILKAN "Belum ada hasil simulasi"
        return

    r = KIRIM GET /api/session/<sid>/result       # dihitung server saat /finish
    if gagal:
        TAMPILKAN pesan sesuai penyebab (404 kedaluwarsa, server mati, JSON rusak)
        return

    belum = r.undecided_files
    if belum > 0:
        TAMPILKAN "Belum lengkap" di tempat skor, label "<belum> file belum diputuskan"
        TAMPILKAN "Skormu belum ditampilkan karena <belum> file belum kamu putuskan."
    else:
        TAMPILKAN r.score + " / 100"
        label = "Kebiasaan amanmu: " + LABEL_KEBIASAAN_AMAN[r.risk_category]
                                                  # Baik / Perlu latihan / Rawan
    TAMPILKAN waktu bermain

    if r.weakest_rule dan tanda tiap kasus tersedia:
        lemah = kebiasaan untuk r.weakest_rule, atau "Periksa dulu sebelum memutuskan"
                kalau ada keputusan IMPULSIVE
        if lemah:
            TAMPILKAN "Kebiasaan yang perlu dilatih" + lemah + tautan Panduan
        else:
            TAMPILKAN "Kebiasaan yang perlu dipertahankan"
        TAMPILKAN tabel tanda: tiap kasus x (sumber, jenis file, kode file)
            # sel tanpa tanda ditulis "Tidak dipakai" kalau counts.unused > 0,
            # selain itu "Tidak berlaku"
        for kasus in r.scenarios:
            TAMPILKAN hitunganKasus(kasus) dan daftar keputusan dari r.history
        TAMPILKAN "Petunjuk dipakai N kali" kalau r.hints_used > 0

    if r.saved:
        TAMPILKAN "Tercatat sebagai <kode peserta>"
    elif belum > 0:
        # server pasti menolak, jadi /save tidak dipanggil
        TAMPILKAN "Hasil ini tidak masuk papan peringkat."
    else:
        saveScoreToLeaderboard()


def hitunganKasus(s) -> str:
    c = s.counts
    bagian = [c.deleted + " dihapus", c.opened + " dibuka"]
    if s.subscribed and c.unused > 0:
        bagian.append("kamu memilih langganan resmi")
    if c.unused > 0:
        bagian.append(c.unused + " tidak dipakai")
    if s.interrupted_files > 0:
        bagian.append(s.interrupted_files + " nggak sempat diputuskan")

    if s.undecided_files > 0:
        teks = s.undecided_files + " belum diputuskan"
        if c.reported > 0:
            teks = teks + ", " + c.reported + " di antaranya sudah dilaporkan"
        bagian.append(teks)
    elif c.reported > 0:
        bagian.append(c.reported + " dilaporkan")
    elif s.interrupted_files == 0 and c.unused == 0:
        bagian.append("0 belum diputuskan")
    return " · ".join(bagian)


def saveScoreToLeaderboard():
    respons = KIRIM POST /api/session/<sid>/save {username: nama dari localStorage}
    if berhasil or respons.status == 409:         # 409 = sudah tersimpan
        TAMPILKAN "Tercatat sebagai <kode peserta>"
    else:
        TAMPILKAN pesan error dari server (mis. batas kiriman per IP)


def submitUserFeedback():
    pesan = isi textarea (maksimal 300 karakter), buang < dan >
    if not pesan:
        return                                    # tombol Kirim juga nonaktif

    respons = KIRIM POST /api/session/<sid>/feedback {message: pesan}
    # inisial & skor TIDAK dikirim browser: server mengambilnya dari sesi
    if berhasil or respons.status == 409:
        TANDAI "Masukan terkirim", tutup modal
    else:
        TAMPILKAN pesan error, modal tetap terbuka agar pesan tidak hilang
```

---

## 11. Sesi simulasi di server

Sumber: [backend/app/simulation/service.py](../backend/app/simulation/service.py), [backend/app/simulation/routes.py](../backend/app/simulation/routes.py)

Bagian ini dipanggil oleh game.js dan workspace (bagian 9) serta result.js (bagian 10). Kunci jawaban dan skor hanya ada di server, sehingga tidak bisa dicontek atau diubah lewat DevTools. Semua state sesi disimpan di memori, jadi server memakai satu worker.

```text
def _hasil_keputusan(is_malware, aksi) -> str:
    if is_malware and aksi == "open":
        return "malware_opened"
    if not is_malware and aksi == "delete":
        return "false_alarm"
    return "safe"


def _pastikan_skenario_aktif(data, scenario_id):
    if scenario_id in data.skenario_ditinggalkan or scenario_id in data.skenario_terputus:
        raise SesiError("Skenario ini sudah ditinggalkan.", 409)


def mulai_sesi(username) -> dict:
    skenario = pilih_skenario()                  # bagian 3
    sid      = TOKEN_ACAK(16)

    with _kunci:
        HAPUS sesi dan hasil yang umurnya > 1 jam
        if jumlah sesi aktif >= 500:
            raise SesiError("Server sedang penuh", 503)
        kode = "peserta-" + nomor_kosong_terkecil(...)    # bagian 6; penuh -> 409
        _sesi[sid] = {nama: sensor_nama(username), kode_peserta: kode,
                      mulai: WAKTU_SEKARANG, skenario, urutan,
                      file: kunci jawaban tiap file,
                      keputusan: {}, urutan_keputusan: [],
                      diperiksa: set(), aturan_dicek: {}, laporan: set(),
                      skenario_ditinggalkan: set(), skenario_terputus: set(),
                      impulsif: 0, hint: set(),
                      diunduh: set(), langganan: set(), ditanya: set()}

    return {session_id: sid, participant_code: kode, current_score: 100,
            scenarios: [versi_publik(s) for s in skenario]}


def periksa(sid, file_id, alat) -> dict:         # POST /inspect
    ATURAN_ALAT = {sumber: "sumber", properti: "jenis", xray: "jenis", hash: "checksum"}
    if alat not in ATURAN_ALAT:
        raise SesiError("Alat pemeriksa harus salah satu dari: ...", 400)
    with _kunci:
        data = _sesi[sid]                        # tidak ada -> 404
        info = data.file[file_id]                # tidak ada -> 404
        _pastikan_skenario_aktif(data, info.scenario_id)
        if kasus browser:
            if info.scenario_id in data.langganan:
                raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
            data.diunduh.add(file_id)            # diperiksa berarti sudah diunduh
        _catat_periksa(data, file_id, ATURAN_ALAT[alat])

    # bukti hanya untuk file YANG DIPERIKSA, tanpa vonis aman atau berbahaya
    if alat == "properti":
        return nama asli, jenis, ukuran, MIME, magic bytes, izin, SHA-256
    if alat == "hash":
        return SHA-256 file
    if alat == "sumber":
        return sumber file
    return is_threat, payload_status             # xray, alat lama yang tidak dipakai frontend


def _catat_periksa(data, file_id, aturan):
    data.diperiksa.add(file_id)
    if file_id not in data.keputusan:            # cek setelah diputuskan tidak dihitung
        data.aturan_dicek[file_id].add(aturan)


def unduh(sid, file_id) -> dict:                 # POST /download, khusus kasus browser
    with _kunci:
        sken = kasus pemilik file_id
        if file tidak ada or sken bukan kasus browser:
            raise SesiError(..., 404)
        _pastikan_skenario_aktif(data, sken.id)
        if sken.id in data.langganan:
            raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
        if semua file di sken sudah diputuskan:
            raise SesiError("Kasus ini sudah selesai.", 409)
        data.diunduh.add(file_id)
    return {file_id, downloaded: True}


def berlangganan(sid, scenario_id) -> dict:      # POST /subscribe, khusus kasus browser
    with _kunci:
        if kasus tidak ada or bukan kasus browser:
            raise SesiError("Kasus browser tidak ditemukan.", 404)
        _pastikan_skenario_aktif(data, scenario_id)
        if scenario_id not in data.langganan and semua file di sken sudah diputuskan:
            raise SesiError("Kasus ini sudah selesai.", 409)
        data.langganan.add(scenario_id)          # tidak menghapus file, tidak mengubah skor
    return {scenario_id, subscribed: True}


def tanya(sid, scenario_id, id_orang, pilihan) -> dict:     # POST /ask
    with _kunci:
        # pertanyaan ke Rina tentang file dari nomor baru; None kalau kasusnya tidak punya
        konfirmasi     = pertanyaan_konfirmasi(sken)
        mengonfirmasi  = konfirmasi is not None and (id_orang, pilihan) == konfirmasi
        sudah_ditanya  = konfirmasi is not None and (sken.id, konfirmasi) in data.ditanya

        # setelah Rina ditanya, ada pilihan tambahan ke nomor baru
        jawaban = jawaban_orang(sken, id_orang, pilihan,    # scenario.py
                                setelah_konfirmasi = sudah_ditanya,
                                diulang = sudah_ditanya and mengonfirmasi)
        if jawaban is None:
            raise SesiError("Pertanyaan tidak ada di sesi ini.", 404)
        _pastikan_skenario_aktif(data, scenario_id)

        if mengonfirmasi:
            data.ditanya.add((sken.id, konfirmasi))
        if jawaban.checked_file:
            _catat_periksa(data, jawaban.checked_file, "sumber")
        jawaban.repeated    = mengonfirmasi and sudah_ditanya
        jawaban.new_choices = pilihan_setelah_konfirmasi(sken) if mengonfirmasi else None
    return jawaban    # {question, replies, checked_file, sent_file, repeated, new_choices}
    # sent_file: di kasus chat, Rina mengirim undangan asli setelah ditanya


def coba_buka(sid, file_id) -> dict:             # POST /preview
    _pastikan_skenario_aktif(...)
    return {file_id, needs_install: realExt == ".apk"}   # bukan pemeriksaan, bukan keputusan


def laporkan(sid, file_id) -> dict:              # POST /report
    with _kunci:
        reply = fakta.balasanIT milik file itu, atau ""
        if file_id not in data.laporan:          # laporan ulang langsung dijawab sama
            _pastikan_skenario_aktif(...)
            if file_id in data.keputusan:
                raise SesiError("File ini sudah diputuskan.", 409)
            data.laporan.add(file_id)
            _catat_periksa(data, file_id, "sumber")
    return {file_id, reported: True, inspected: True, reply}


def putuskan(sid, file_id, aksi) -> dict:        # POST /decide
    if aksi not in ["open", "delete"]:
        raise SesiError("Aksi harus 'open' atau 'delete'.", 400)

    with _kunci:
        data = _sesi[sid]                        # tidak ada -> 404
        info = data.file[file_id]                # tidak ada -> 404
        _pastikan_skenario_aktif(data, info.scenario_id)
        if file_id in data.keputusan:
            raise SesiError("Keputusan untuk file ini sudah dikunci.", 409)
        if kasus browser:
            if info.scenario_id in data.langganan:
                raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
            data.diunduh.add(file_id)

        data.keputusan[file_id] = aksi
        data.urutan_keputusan.append(file_id)
        if file_id not in data.diperiksa:
            data.impulsif = data.impulsif + 1

        if aksi == "open" and info.isMalware:
            data.skenario_terputus.add(info.scenario_id)    # jebakan mengakhiri kasus
        selesai = kasus terputus or semua file di kasus sudah diputuskan
        skor    = _skor_saat_ini(data)           # nilai() dari keputusan sejauh ini
        if selesai:
            pembahasan = _pembahasan_skenario + signs + real_case + filemate

    hasil = {file_id, action, correct, is_malware, outcome: _hasil_keputusan(...),
             payload_status, current_score: skor, scenario_done: selesai}
    if aksi == "open":
        hasil.real_name = nama asli file
    if ada teks setelahKeputusan untuk file ini:
        hasil.after_decision = teks itu
    if selesai:
        TAMBAHKAN pembahasan ke hasil
    return hasil


def tinggalkan_skenario(sid, scenario_id) -> dict:   # POST /leave
    # sengaja tidak memanggil _pastikan_skenario_aktif: tetap bisa dipanggil setelah jebakan
    with _kunci:
        data.skenario_ditinggalkan.add(scenario_id)
        counts = _hitung_status_file(data, sken)
    return {scenario_id, left: True,
            undecided_files: _jumlah_belum_diputuskan(data, sken),
            interrupted_files: counts.interrupted,
            unused_files, subscribed, no_choice,       # _info_kasus()
            signs, ending_type, ending, lesson_title, lesson_body, real_life_tip,
            real_case, filemate}


def _file_tidak_dipakai(data, sken, f) -> bool:
    if sken bukan kasus browser or f in data.keputusan or sken.id in data.skenario_terputus:
        return False
    if sken.id in data.langganan:
        return True
    return f not in data.diunduh and ada file lain di sken yang sudah diputuskan


def _info_kasus(data, sken, counts) -> dict:
    subscribed = sken.id in data.langganan
    no_choice  = sken kasus browser and not subscribed and belum ada keputusan di sken
    return {unused_files: counts.unused, subscribed, no_choice}


def _hitung_status_file(data, sken) -> dict:
    counts = {reported: 0, deleted: 0, opened: 0, interrupted: 0, unused: 0, undecided: 0}
    for f in sken.files:                         # setiap file masuk tepat satu status
        if data.keputusan[f] == "delete":
            counts.deleted += 1
        elif data.keputusan[f] == "open":
            counts.opened += 1
        elif _file_tidak_dipakai(data, sken, f):
            counts.unused += 1
        elif f in data.laporan:
            counts.reported += 1
        elif sken.id in data.skenario_terputus:
            counts.interrupted += 1
        else:
            counts.undecided += 1
    return counts


def _jumlah_belum_diputuskan(data, sken) -> int:
    if sken.id in data.skenario_terputus:
        return 0
    return banyak file yang belum diputuskan dan bukan unused   # termasuk yang dilaporkan


def _temuan_skenario(data, sken) -> tuple:       # (temuan, terlewat)
    signs = {sumber, jenis, checksum}: masing-masing {found: 0, total: 0}
    terlewat = []
    for f in sken.files:
        risiko = nilai_risiko_file(f)                     # bagian 4.2
        if kasus terputus and f belum diputuskan:
            continue
        for aturan in risiko.aturan:
            if aturan.status != "cocok" or aturan.nama == "konteks":
                continue
            dicek = aturan.nama in data.aturan_dicek[f]
            if _file_tidak_dipakai(data, sken, f) and not dicek:
                continue                                  # file tidak dipakai bukan terlewat
            signs[aturan.nama].total += 1
            if dicek:
                signs[aturan.nama].found += 1
            else:
                terlewat.append(aturan.nama)
    return {files_total, high_risk_files, signs}, terlewat


def _hasil_filemate(sken, data):                 # dict atau None
    # isi kotak "Hasil cek FileMate"; hanya dikirim bersama pembahasan
    # (/decide saat kasus selesai, /leave, /finish)
    if sken tidak punya workspace or not sken.files:
        return None

    # 1. jebakan yang dibuka pemain
    file = file pertama di sken.files yang isMalware and data.keputusan[f] == "open"
    # 2. kalau tidak ada: file dengan skor risiko tertinggi (bagian 4.2)
    if file is None:
        file = max(sken.files, key: nilai_risiko_file(f).skor)
               # skor sama: yang lebih dulu di sken.files

    analisis = nilai_risiko_file(file)
    return {file: file.realName,
            risk_score: analisis.skor, risk_category: analisis.kategori,
            checks: [{rule: a.nama, weight: a.bobot, status: a.status, reason: a.alasan}
                     for a in analisis.aturan]}


def minta_hint(sid, scenario_id) -> dict:        # POST /hint
    with _kunci:
        _pastikan_skenario_aktif(data, scenario_id)
        data.hint.add(scenario_id)               # himpunan: penalti 1x per kasus
        skor = _skor_saat_ini(data)
    return {scenario_id, hint_author, hint_text, hints_used, current_score: skor}


def selesaikan(sid) -> dict:                     # POST /finish
    with _kunci:
        data = _sesi[sid]
        HAPUS _sesi[sid]                         # sesi tidak bisa dimainkan lagi

    ringkasan = []
    for sken in data.urutan:
        HITUNG jebakan dibuka dan file aman dihapus    # file tanpa keputusan: netral
        kesalahan[sken.type] = banyak keputusan salah di kasus ini
        temuan, terlewat = _temuan_skenario(data, sken)
        ringkasan.append({scenario_id, type, title, mistakes, counts,
                          undecided_files, interrupted_files,
                          unused_files, subscribed, no_choice,
                          files_total, high_risk_files, signs, pembahasan, filemate})

    skor, kategori = nilai(jebakan_dibuka, salah_hapus, len(data.hint))
    hasil = {score, risk_category, time "MM:SS", seconds,
             malware_opened, false_alarm,
             undecided_files: JUMLAH per kasus, interrupted_files: JUMLAH per kasus,
             counts: JUMLAH per kasus, termasuk unused,
             hints_used,
             mistakes: {SPOOFING, HASH, FATIGUE, IMPULSIVE: data.impulsif},
             history, scenarios: ringkasan,
             weakest_rule: aturan paling sering terlewat (seri -> bobot terbesar),
             participant_code}
    SIMPAN hasil di _hasil[sid] dengan nama = None, feedback = False,
        serta aturan_terlewat dan jebakan_dibuka untuk ringkasan admin
    return hasil


def simpan_hasil(sid, username) -> dict:
    with _kunci:
        data = _hasil[sid]                       # tidak ada -> 404
        if data.nama is not None:
            raise SesiError("Skor sesi ini sudah disimpan ke leaderboard.", 409)
        if data.hasil.undecided_files > 0:
            raise SesiError("Masih ada file yang belum kamu putuskan, ...", 400)
        data.nama = sensor_nama(username)
    return {participant_code, masked_name: data.nama, score, time,
            risk_category: kategori_risiko(score)}

# Rute POST /api/session/<sid>/save (simulation/routes.py):
#     ambil_hasil(sid)                    # sesi tidak ada -> 404
#     cek_batas_kiriman("skor")           # bagian 14 (anti-spam)
#     metadata = metadata_skor(sid)       # aturan_terlewat dan jebakan_dibuka, tidak ikut dijawab
#     hasil    = simpan_hasil(sid, username)
#     simpan_skor(hasil.masked_name, hasil.score, hasil.time, hasil.risk_category,
#                 hasil.participant_code, metadata)                          # bagian 6
#
# Rute POST /api/session/<sid>/cancel: pemain keluar sebelum selesai -> sesi dan
#     nomor pesertanya dihapus, nomor itu dipakai peserta berikutnya.
# Rute POST /api/session/<sid>/feedback: lihat feedback_sesi() di bagian 7.
```

---

## 12. Pemeriksa file dan link

Sumber: [tampilan/js/inspector.js](../tampilan/js/inspector.js), `cekLanjut()` di [tampilan/js/api.js](../tampilan/js/api.js), [backend/app/virustotal/routes.py](../backend/app/virustotal/routes.py), [backend/app/pindai/routes.py](../backend/app/pindai/routes.py), [backend/app/cek_link/routes.py](../backend/app/cek_link/routes.py). Tampilannya ada di tab "Cek file" dan "Cek link" pada [page/index.html](../page/index.html).

Cek file (12.1–12.3):

| Tahap | Tempat berjalan | Yang dikirim | Hasil |
|-------|-----------------|--------------|-------|
| 1 · Lokal | Browser | Tidak ada | Fakta file dan skor risiko (bobot bagian 4.2) |
| 2 · Reputasi | Server → VirusTotal | Kode SHA-256 saja | Terdeteksi atau belum |
| 3 · Pindai mendalam | Server → ClamAV | Bagian berisiko saja (program, makro), setelah pemain setuju | Terdeteksi atau tidak |

### 12.1 Tahap 1: analisis lokal

```text
def handleLiveFile(file):
    if file kosong (0 byte) or gagal dibaca:
        TAMPILKAN kendala
        return
    a = analisisFile(file)
    TAMPILKAN nama, ukuran, jenis asli, dan pertanyaan langkah 2
    JALANKAN TANPA MENUNGGU analyzer tambahan (PE, tanda tangan digital, metadata,
                                               format lanjutan, indikator statis)
    JALANKAN TANPA MENUNGGU c.sha = hitungSha256(file)       # hasilnya tampil begitu selesai


def hitungSha256(file) -> str:                # semuanya di browser, file tidak diunggah
    if file.size <= 200 MB:
        return crypto.subtle.digest("SHA-256", seluruh isi file)
    elif file.size <= 2 GB:
        state = SHA256 kosong
        for potongan in file per 1 MB:
            if pemain sudah memilih file lain:
                return ""                     # hitungan lama dibatalkan
            PERBARUI state dengan potongan
            TAMPILKAN "Menghitung... N%"
        return hasil state
    else:
        TAMPILKAN "Nggak dihitung, file lebih dari 2 GB"
        return ""                             # tahap 1 tetap jalan, tahap 2 butuh kode


def analisisFile(file):
    b = 8 byte pertama file                   # magic bytes
    if b diawali 4D 5A:
        jenis = program Windows (EXE/MSI)
    elif b diawali 7F 45 4C 46:
        jenis = program Linux (ELF)
    elif b diawali 25 50 44 46:
        jenis = PDF, lalu cari perintah /JavaScript atau /Launch
    elif b diawali D0 CF 11 E0:
        jenis = Office format lama (atau MSI)
    elif b diawali 50 4B 03 04:               # ZIP, baca daftar isinya
        ada AndroidManifest.xml + .dex -> aplikasi Android (APK)
        ada [Content_Types].xml        -> dokumen Office, bermakro jika ada vbaProject.bin
        ada program atau skrip di dalam -> arsip berisi program
        selain itu                      -> arsip biasa
    elif b cocok dengan RAR, 7z, JPEG, PNG, GIF, MP4, MKV, MP3, atau diawali "#!":
        jenis = jenis itu
    elif akhiran nama termasuk skrip (.js, .vbs, .bat, .ps1, ...):
        jenis = skrip
    else:
        jenis = "Belum dikenali dari isinya"

    a.nama       = cekNama(file.name)
    a.bahayaKode = jenis in [program, skrip, arsip berisi program, dokumen bermakro]
    a.bagian     = bagian yang boleh dipindai di tahap 3 (program itu sendiri,
                   program di dalam arsip, atau kode makro), atau None
    return a


def cekNama(nama) -> dict:
    bersih = nama tanpa karakter tersembunyi
    return {bersih,
            tersembunyi: ada karakter pembalik arah atau zero-width,
            ganda: akhiran dokumen/gambar/video/audio diikuti akhiran program/skrip,   # .pdf.exe
            spasi: ada 3 spasi atau lebih sebelum akhiran,
            akhirTitikSpasi: nama berakhir titik atau spasi}


def pesanNamaMenyamar(a) -> str:
    # hanya kalau ISINYA program atau skrip; nama aneh saja belum cukup
    if a.kelompok not in ["program", "skrip"]:
        return ""
    if a.nama.ganda:
        return "Namanya mengaku <dokumen/gambar/...>, padahal isinya <jenis asli>."
    if a.nama.tersembunyi:
        return "Nama file memakai karakter pembalik, padahal isinya <jenis asli>."
    if a.nama.spasi:
        return "Nama file memakai spasi panjang sebelum akhiran, padahal isinya <jenis asli>."
    if akhiran nama termasuk dokumen, gambar, video, atau audio:
        return "Namanya mengaku <dokumen/gambar/...>, padahal isinya <jenis asli>."
    return ""


def lihatHasilFile():                        # setelah pemain menjawab langkah 2
    TUNGGU hitungSha256 selesai              # tombol nonaktif, "Menunggu kode SHA-256 selesai dihitung..."
    jawaban = {dugaan: "Kamu kira file ini apa?", asal: "Dapat dari mana?",
               desakan: daftar desakan, sha: kode resmi yang ditempel (boleh kosong)}
    c.tahap1 = nilaiRisikoFile(jawaban, a, c.sha)
    TAMPILKAN level (Rendah / Sedang / Tinggi), meter risiko, temuan dalam bahasa awam,
              langkah aman, dan "Skor teknis X dari 11" di Detail teknis


def nilaiRisikoFile(f) -> dict:
    # bobot sama dengan server (bagian 4.2); status: bahaya / aman / belum
    if asal belum dipilih:
        sumber = "belum"
    elif asal == "Situs resmi pembuatnya":
        sumber = "aman"
    else:
        sumber = "bahaya"

    if pesanNamaMenyamar(a):                  # dicek lebih dulu, bobot jenis tetap dihitung sekali
        jenis = "bahaya"
    elif isi tidak dikenali or dugaan kosong or dugaan == "Nggak tahu":
        jenis = "belum"
    elif jenis isi cocok dengan dugaan:
        jenis = "aman"
    else:
        jenis = "bahaya"

    if tahap 2 menyebut file dikenal resmi:
        checksum = "aman"
    elif kode resmi kosong or bukan 64 digit heksadesimal or SHA file tidak ada:
        checksum = "belum"
    elif SHA file == kode resmi:
        checksum = "aman"
    else:
        checksum = "bahaya"

    konteks = "bahaya" if ada desakan selain "Nggak ada" else "aman"

    skor  = JUMLAH bobot tanda yang berstatus "bahaya"
    level = levelDariSkor(skor)               # >= 4 tinggi, >= 2 sedang, selain itu rendah
    return {skor, level, tanda}


def gabungKategori(c) -> str:
    if tahap 3 terdeteksi:
        return "tinggi"                       # terdeteksi antivirus
    if tahap 2 terdeteksi:
        return "tinggi"                       # dikenal sebagai malware
    return c.tahap1.level
```

### 12.2 Tahap 2: cek reputasi

```text
def jalankanReputasiFile():                  # pilihan pemain, tidak otomatis
    jawab = cekLanjut("reputasi-file", {sha256: c.sha})    # POST /api/cek/reputasi-file
    if not jawab.ok:
        TAMPILKAN kendala
        return
    c.reputasi = jawab.data
    HITUNG ulang tahap 1                     # dikenalResmi bisa mengubah status checksum


# Server (virustotal/routes.py)
def reputasi_file(sha256) -> dict:
    cek_batas_kiriman("virustotal", batas=4, jendela=60)      # bagian 14
    if body bukan tepat {sha256} or bukan 64 digit heksadesimal:
        return 400
    hasil = lookup_hash(sha256)              # hanya hash yang dikirim ke VirusTotal, ada cache
    if hasil.status == "unavailable":
        return 503, "Layanan reputasi belum tersedia."
    if hasil.status == "not_found":
        return {terdeteksi: False, sumber: "Hash belum ditemukan di VirusTotal."}
    terdeteksi = jumlah mesin "malicious" >= 5
    return {terdeteksi, dikenalResmi: False, sumber: [hasil VirusTotal]}
```

"Belum terdeteksi" selalu ditampilkan dengan catatan bahwa itu bukan jaminan aman.

### 12.3 Tahap 3: pindai mendalam

```text
def bukaPersetujuan():
    if a.bagian is None:
        tahap 3 tidak ditawarkan             # PDF, gambar, dokumen tanpa makro
    if ukuran bagian > 20 MB:
        TAMPILKAN "Tahap 3 nggak tersedia"
        return
    TAMPILKAN "Yang dikirim" dan "Tetap di perangkatmu"
    TOMBOL "Kirim dan pindai" aktif setelah kotak persetujuan dicentang


def jalankanPindai():
    try:
        bagian = PISAHKAN program atau makro dari file (ZIP dibuka tanpa library)
    except Exception:
        TAMPILKAN kendala
        return
    jawab = cekLanjut("pindai", {bagian})    # POST /api/cek/pindai, nama file dibuat generik
    if jawab.ok:
        c.pindai = jawab.data
    else:
        TAMPILKAN kendala


# Server (pindai/routes.py dan pindai/clamav.py)
def pindai_file(bagian) -> dict:
    if CLAMAV_HOST kosong:
        return 503, "Layanan pindai belum tersedia."
    cek_batas_kiriman("pindai", batas=5, jendela=60)
    if sudah ada 2 pindai yang berjalan:
        return 503, "Pemindai sedang sibuk"
    if jumlah bagian bukan 1-50 or ada bagian kosong:
        return 400
    if total isi > 20 MB:
        return 413

    temuan, gagal = [], 0
    for isi in bagian:                       # dibaca di memori, tidak ditulis ke disk
        try:
            nama = KIRIM isi ke ClamAV (zINSTREAM)     # tidak pernah dijalankan
            if nama:
                temuan.append(nama)
        except ClamAVError:                  # termasuk total waktu > CLAMAV_TIMEOUT_DETIK
            gagal = gagal + 1

    if not temuan and gagal > 0:
        return 503, "Layanan pindai belum tersedia."   # gagal tidak pernah dianggap aman
    return {terdeteksi: bool(temuan), dihapus: True, hasil: [hasil ClamAV]}
```

Hasil "Tidak terdeteksi" juga ditampilkan dengan catatan bahwa itu bukan jaminan aman. Nama file, isi, dan IP pengirim tidak dicatat di log.

### 12.4 Cek link

Cek link punya dua tahap. Link tidak pernah dibuka di browser pemain atau di server FileMate. Yang dinilai hanya alamatnya.

| Tahap | Tempat berjalan | Yang dikirim | Hasil |
|-------|-----------------|--------------|-------|
| 1 · Ciri link | Browser | Tidak ada | Mirip merek, ciri teknis, desakan |
| 2 · Reputasi | Server | Host dan path, tanpa query string | Pernah dilaporkan, umur domain |

Bobot tanda link:

```text
BOBOT_LINK = {"mirip_merek": 4, "pernah_dilaporkan": 4, "umur_domain_baru": 2,
              "ciri_teknis": 2, "desakan": 1}
SKOR_MAKS_LINK = 13
# batas level sama dengan file: rendah 0-1, sedang 2-3, tinggi 4 ke atas
DAFTAR_MEREK  = domain resmi fiktif (mitraniaga.example, editvideo.example, ...)
PEMENDEK_LINK = ["bit.ly", "s.id", "tinyurl.com", "t.co", "goo.gl", "cutt.ly",
                 "shorturl.at", "rb.gy", "is.gd", "ow.ly"]
```

```text
def rapikanLink(teks):                       # dict atau None
    if teks tidak diawali skema "xxx://":
        teks = "https://" + teks
    try:
        url = URAI teks sebagai URL
    except Exception:
        return None
    if url.protocol not in ["http:", "https:"]:
        return None

    host = HURUF_KECIL(url.hostname), buang titik di akhir
    if "." not in host and host bukan alamat IPv6 "[...]":
        return None
    path = "" if url.pathname == "/" else url.pathname

    # query string dan #... dibuang di sini, sebelum alamat dipakai atau dikirim
    return {host, path, tampil: host + path,
            https: url.protocol == "https:",
            adaAt: ada username atau password di URL,     # tanda @ sebelum host
            dibuang: ada query string atau #,
            query: query string + #}


def domainUtama(host) -> str:
    label = host.split(".")
    SLD = ["co", "ac", "go", "or", "web", "my", "sch", "net", "com"]
    if len(label) >= 3 and label[-2] in SLD and len(label[-1]) == 2:
        return 3 label terakhir              # mis. bank.co.id
    return 2 label terakhir                  # mis. mitraniaga.example


def cekMirip(host):                          # dict atau None
    utama = domainUtama(host)

    # domain resmi dicek LEBIH DULU, jadi domain resmi tidak pernah dianggap tiruan
    if utama in DAFTAR_MEREK:
        return {resmi: utama}

    for merek in DAFTAR_MEREK:
        nama_merek = label pertama merek     # "mitraniaga"
        nama_host  = label pertama utama     # "mitranlaga"
        if jarak_edit(nama_host, nama_merek) <= 2:
            return {mirip: merek, alasan: "Beda tipis dengan <merek> ..."}
        if nama_merek in nama_host:
            return {mirip: merek, alasan: "Memakai nama <merek> dengan tambahan kata ..."}
        if nama_merek ada sebagai subdomain di depan host:
            return {mirip: merek, alasan: "Nama <merek> cuma ada di depan alamat ..."}
    return None


def ciriTeknis(r) -> list:
    ciri = []
    if r.host berupa IPv4 atau IPv6:
        ciri.append("alamatnya berupa angka IP")
    if r.adaAt:
        ciri.append("ada tanda @ yang bisa menyamarkan tujuan")
    if r.host in PEMENDEK_LINK:
        ciri.append("memakai pemendek link")
    if host punya 5 label atau lebih:
        ciri.append("subdomainnya berlapis-lapis")
    if not r.https:
        ciri.append("bukan HTTPS")
    if ada label diawali "xn--":
        ciri.append("memakai huruf non-Latin (punycode)")
    return ciri


def nilaiRisikoLink(r, jawaban) -> dict:     # tahap 1, di browser
    mirip   = cekMirip(r.host)
    ciri    = ciriTeknis(r)
    desakan = jawaban.desakan tanpa "Nggak ada"

    tanda = [                                # (nama, bobot, status)
        ("Mirip merek",       4, "bahaya" if mirip.mirip ada else "aman"),
        ("Pernah dilaporkan", 4, "belum"),   # "Dicek di tahap 2."
        ("Umur domain",       2, "belum"),   # "Dicek di tahap 2 lewat RDAP."
        ("Ciri teknis",       2, "bahaya" if ciri else "aman"),
        ("Desakan",           1, "bahaya" if desakan else "aman"),
    ]
    if jawaban.minta berisi login, OTP, bayar, atau data pribadi:
        langkah = saran keras ("Jangan isi login, OTP, atau data apa pun")
    else:
        langkah = saran umum
    return {judul: r.host, tanda, langkah, yang dicek: r.tampil, ...}


def terapkanReputasiLink(dasar, rep) -> dict:    # setelah tahap 2 berhasil
    h = salinan dasar

    if rep.dilaporkan:
        tanda "Pernah dilaporkan" = "bahaya"     # tercatat di daftar phishing atau malware
    else:
        tanda "Pernah dilaporkan" = "belum"      # belum tercatat, atau daftarnya belum tersedia

    if rep.umurHari is None:
        tanda "Umur domain" = "belum"            # tidak menambah risiko
    elif rep.umurHari < 30:
        tanda "Umur domain" = "bahaya"           # "Baru dibuat N hari lalu."
    else:
        tanda "Umur domain" = "aman"
    h.umurDomain = umur dalam hari atau tahun, untuk ditampilkan
    return h


def hitungLevelLink(h) -> dict:
    h.skor  = JUMLAH bobot tanda yang berstatus "bahaya"
    h.level = levelDariSkor(h.skor)              # >= 4 tinggi, >= 2 sedang, selain itu rendah
    return h


def lihatHasilLink():                            # tahap 1
    r = rapikanLink(isi kolom link)
    if r is None:
        TAMPILKAN "Alamatnya belum lengkap."
        return
    if pemain memakai contoh and host-nya sama:
        dasar = hasil contoh yang sudah disiapkan
    else:
        dasar = nilaiRisikoLink(r, jawaban)
    TAMPILKAN hitungLevelLink(dasar)


def jalankanReputasiLink():                      # tahap 2, pilihan pemain
    jawab = cekLanjut("reputasi-link", {host, path})    # POST /api/cek/reputasi-link
    if not jawab.ok:
        TAMPILKAN kendala
        return
    TAMPILKAN hitungLevelLink(terapkanReputasiLink(dasar, jawab.data))


# Server (cek_link/routes.py)
def reputasi_link(host, path) -> dict:
    cek_batas_kiriman("reputasi_link", batas=10, jendela=60)
    if body bukan tepat {host, path} or host/path tidak valid:
        return 400

    # daftar URLhaus dan OpenPhish disimpan lokal di data/feed/, diunduh lewat
    # python backend/perbarui_daftar_phishing.py
    dilaporkan = cek_dilaporkan(host, path)      # True, False, atau None (daftar belum ada)
        # situs hosting besar (github.com, drive.google.com, ...) dicocokkan host dan path,
        # domain lain cukup host

    if sudah ada 2 pencarian umur yang berjalan:
        umur = None
    else:
        umur = cari_umur_domain(host)            # server RDAP resmi dari daftar IANA, cache 1 hari
        # None untuk IP, domain internal, .example, dan hosting bersama (github.io, web.app, ...)

    if dilaporkan is None and umur is None:
        return 503, "Layanan reputasi belum tersedia."
    return {dilaporkan: dilaporkan is True, umurHari, umurKet,
            sumber: [hasil daftar phishing, hasil RDAP]}
```

Status `belum` tidak menambah skor. Karena itu umur domain yang tidak diketahui, atau link yang belum tercatat di daftar laporan, tidak menaikkan risiko.

Flowchart penilaian risiko link:

```mermaid
flowchart TD
    A([Risiko mulai 0]) --> B{Domain resmi?}
    B -- Ya --> D{Ada ciri teknis?}
    B -- Tidak --> C{Mirip merek?}
    C -- "Ya, +4" --> D
    C -- Tidak --> D
    D -- "Ya, +2" --> E{Ada desakan?}
    D -- Tidak --> E
    E -- "Ya, +1" --> F{Tercatat dilaporkan?}
    E -- Tidak --> F
    F -- "Ya, +4" --> G{Domain di bawah 30 hari?}
    F -- Tidak --> G
    G -- "Ya, +2" --> H[Tentukan level dengan batas file]
    G -- Tidak --> H
    H --> Z([Selesai])
```

Dua pertanyaan terakhir baru terjawab setelah tahap 2. Umur domain yang tidak diketahui dihitung "Tidak".

---

## 13. Utilitas Linux: sha256sum, file, ls

Sumber: [backend/app/simulation/linux_utils.py](../backend/app/simulation/linux_utils.py), rute `_utilitas_linux()` di [backend/app/simulation/routes.py](../backend/app/simulation/routes.py)

```text
def validasi_path_aman(nama_file) -> tuple:           # (path_lengkap, nama)
    # Tolak, jangan dibersihkan diam-diam (cegah path traversal)
    if (nama_file bukan teks or nama_file kosong or panjang > 255 byte
            or nama_file in [".", ".."]
            or mengandung "/", "\", NUL, karakter kontrol (mis. \n, \r),
               atau karakter Unicode pembalik arah (RLO)):
        CATAT peringatan di log (dengan repr, aman dari log palsu)
        raise ValueError("Nama file tidak valid")

    root     = PATH_ASLI("data/dummy_files")
    kandidat = root + nama_file
    if kandidat tidak ada:
        raise FileNotFoundError("File tidak ditemukan")
    if kandidat adalah symlink or bukan file biasa (folder, FIFO, device):
        raise ValueError("Nama file tidak valid")

    full = PATH_ASLI(kandidat)
    if full tidak berada di dalam root:               # cek ganda dengan commonpath
        raise ValueError("Nama file tidak valid")
    if ukuran file > 50 MB:                           # anti-DoS saat hashing
        raise UtilitasLinuxError("Ukuran file melebihi batas yang diizinkan")

    return full, nama_file


def jalankan_sha256sum_linux(nama_file) -> dict:
    path, nama = validasi_path_aman(nama_file)

    if sistem operasi == "Linux":
        PASTIKAN perintah "sha256sum" tersedia
        keluaran = JALANKAN ["sha256sum", "--", path]    # tanpa shell, timeout 3 detik
        hash = kata pertama dari keluaran
        if hash bukan 64 karakter heksadesimal:
            raise UtilitasLinuxError("Keluaran sha256sum tidak valid")
        engine = "Linux CLI (sha256sum)"
    else:
        hash   = SHA256 dari isi file, dibaca per blok 8192 byte
        engine = "Python hashlib (fallback NON-Linux, hanya untuk pengembangan)"

    return {file: nama, sha256: hash, engine}


def jalankan_inspeksi_linux(nama_file) -> dict:
    path, nama = validasi_path_aman(nama_file)

    if sistem operasi == "Linux":
        mime   = JALANKAN ["file", "-b", "--mime-type", "--", path]
        perm   = 10 karakter pertama dari JALANKAN ["ls", "-l", "--", path]
        ukuran = JALANKAN ["stat", "-c", "%s", "--", path]
        if mime, perm, atau ukuran tidak sesuai pola yang diharapkan:
            raise UtilitasLinuxError("Keluaran inspeksi tidak valid")
    else:
        perm   = mode file dari os.stat
        ukuran = ukuran file dari os.stat
        mime   = None                                 # tidak dikarang

    # Bisa dieksekusi jika ada huruf x/s/t pada posisi izin eksekusi
    bisa_eksekusi = perm[3] in "xs" or perm[6] in "xs" or perm[9] in "xt"

    return {file: nama, mime_linux: mime, permission_linux: perm,
            bisa_dieksekusi: bisa_eksekusi, ukuran_bytes: ukuran, engine}
```

Setiap `JALANKAN` memakai `shell=False`, argumen `--`, environment bersih (tanpa `SECRET_KEY`),
dan timeout 3 detik. Jika perintah Linux gagal, timeout, atau tidak tersedia, fungsi melempar
`UtilitasLinuxError` dan API menjawab `503` dengan pesan umum. Nama file yang ditolak atau tidak
ditemukan dijawab `400`.

---

## 14. Batas kiriman per IP

Sumber: [backend/app/common/kiriman.py](../backend/app/common/kiriman.py)

Skor tidak bisa dipalsukan karena dihitung server (bagian 11). Batas ini mencegah bot memainkan sesi berulang-ulang untuk membanjiri leaderboard atau feedback, dan membatasi pemakaian layanan cek file serta cek link.

| Jenis | Dipanggil oleh | Batas bawaan |
|-------|----------------|--------------|
| `"skor"` | `POST /api/session/<sid>/save` | 5 kiriman per 600 detik |
| `"feedback"` | `POST /api/session/<sid>/feedback` | 5 kiriman per 600 detik |
| `"virustotal"` | `POST /api/virustotal/lookup`, `POST /api/cek/reputasi-file` | 4 permintaan per 60 detik |
| `"reputasi_link"` | `POST /api/cek/reputasi-link` | 10 permintaan per 60 detik |
| `"pindai"` | `POST /api/cek/pindai` | 5 permintaan per 60 detik |

```text
def cek_batas_kiriman(jenis, batas=None, jendela=None):
    batas   = batas   or SUBMIT_BATAS_PER_IP      # bawaan 5
    jendela = jendela or SUBMIT_JENDELA_DETIK     # bawaan 600 detik
    kunci   = (jenis, IP pengirim)

    with _kunci:
        jejak = [t for t in _riwayat[kunci] if WAKTU_SEKARANG - t < jendela]
        boleh = len(jejak) < batas
        if boleh:
            jejak.append(WAKTU_SEKARANG)
        _riwayat[kunci] = jejak
        if jumlah kunci > 5000:
            BUANG jejak yang sudah kedaluwarsa

    if not boleh:
        raise KirimanError("Terlalu banyak kiriman ... Coba lagi nanti.", 429)
```

Selain batas per IP, server hanya menjalankan 2 pindai dan 2 pencarian umur domain pada waktu yang sama.

Endpoint lama `/api/submit-score` dan `/api/submit-feedback`, yang menerima skor dari browser, sudah dihapus.

---

## 15. Login admin dan penundaan percobaan

Sumber: [backend/app/admin/auth.py](../backend/app/admin/auth.py) (logika), [backend/app/admin/routes.py](../backend/app/admin/routes.py) (rute), `_pasang_rute_admin()` di [backend/app/__init__.py](../backend/app/__init__.py)

Halaman admin hanya ada di `/<ADMIN_PATH>/`, bersama `admin.js` dan `admin.css`. `ADMIN_PATH` diatur di `.env`: 12 sampai 64 karakter berupa huruf, angka, `-`, atau `_`. Kalau kosong atau tidak valid, halaman admin mati.

Browser hanya mengirim `SHA-256(password)`. Hash password admin disimpan di `.env` (`ADMIN_PASSWORD_HASH`) sebagai PBKDF2-SHA256 dari hash itu dengan salt acak, bukan password aslinya. Web hanya menyediakan form login. Membuat, mengganti, dan lupa password dilakukan tim backend di server dengan `python backend/atur_password_admin.py`.

```text
def atur_password_admin():                        # skrip di server, bukan di web
    password = KETIK tersembunyi, dua kali (minimal 8 karakter)
    client_hash = SHA256(password)                # sama dengan yang dikirim admin.js
    salt = 16 byte acak (heksadesimal)
    hash = PBKDF2_SHA256(client_hash, salt, 200000 iterasi)
    TULIS "ADMIN_PASSWORD_HASH=pbkdf2_sha256$200000$" + salt + "$" + hash ke .env
    HAPUS "data/admin_lock.json"                  # semua penundaan & blokir dibuka
    # server di-restart; .env yang sama disalin ke setiap server


def cek_password(client_hash) -> bool:
    data = URAI ADMIN_PASSWORD_HASH dari .env
    if data tidak ada or formatnya salah:
        return False
    hasil = PBKDF2_SHA256(client_hash, data.salt, data.iterasi)
    return hmac.compare_digest(hasil, data.hash)  # waktu konstan, cegah timing attack
```

Aturan penundaan login:

| Lapis | Salah ke- | Akibat |
|-------|-----------|--------|
| Per IP | 5 / 15 / 25 | Ditunda 30 detik / 5 menit / 1 jam |
| Per IP | 35 | IP itu diblokir sampai `python backend/atur_password_admin.py --buka-kunci` dijalankan di server |
| Global | 50 | Semua IP ditunda 5 menit |
| Global | 100, 150, 200, … | Semua IP ditunda 1 jam, lalu dibuka lagi otomatis (tidak pernah permanen) |

Hitungan kembali ke 0 setelah 24 jam tanpa percobaan salah, kecuali IP yang sudah diblokir.

```text
def rute_login(ip, password_hash) -> tuple:       # (body, kode_http)
    if ADMIN_PASSWORD_HASH belum diatur:
        return "Password admin belum diatur di server", 503

    st = status_kunci(ip)
    if st.diblokir:
        return "Akses dari IP ini diblokir. Hubungi tim backend", 423

    if not cek_password(password_hash):
        st = catat_gagal_login(ip)                # naikkan hitungan IP & global
        if st.diblokir:
            return "Akses dari IP ini diblokir. Hubungi tim backend", 423
        elif st.sisa_detik > 0:
            return "Password salah. Akses ditunda " + durasi, 429
        else:
            return "Password salah", 401

    bersihkan_ip(ip)                              # hitungan salah IP ini dihapus
    mulai_sesi_admin()                            # cookie sesi admin dan token CSRF acak
    return {logged_in: True, csrf_token}, 200


def catat_gagal_login(ip):
    with _kunci:                                  # kunci file admin_lock.json
        e_ip = data.ip[ip]
        e_ip.gagal = e_ip.gagal + 1
        if e_ip.gagal in [5, 15, 25]:
            e_ip.terkunci_sampai = WAKTU_SEKARANG + durasi tahap
        global.gagal = global.gagal + 1
        if global.gagal % 50 == 0:
            durasi = 5 menit if global.gagal == 50 else 1 jam
            global.terkunci_sampai = WAKTU_SEKARANG + durasi
        SIMPAN ke "data/admin_lock.json"


def cek_sesi_admin(sesi) -> bool:
    if not sesi.is_admin:
        return False
    if sekarang - sesi.admin_aktif > 30 menit or sekarang - sesi.admin_mulai > 8 jam:
        HAPUS sesi
        return False
    sesi.admin_aktif = sekarang                   # perpanjang masa aktif
    return True


def tutup_saat_ditunda(request):                  # jalan sebelum setiap /api/admin/*
    if akses sedang ditunda:
        CABUT sesi admin
        return 429                                # header Retry-After
    if request.method not in ["POST", "PUT", "PATCH", "DELETE"]:
        return None                               # rute GET dicek wajib_admin
    if rute login, or rute logout tanpa sesi aktif:
        return None
    if not cek_sesi_admin(sesi):
        return 401
    if not hmac.compare_digest(sesi.csrf_token, header "X-CSRF-Token"):
        return 403                                # token kosong juga ditolak
    return None
```

Token CSRF dibuat acak saat login dan disimpan di sesi. Browser menerimanya dari `/login` atau `/status`, lalu mengirimnya lewat header `X-CSRF-Token` di setiap request tulis. Urutan pemeriksaannya: ditunda (`429`), belum login (`401`), token salah (`403`).

Rute yang wajib login, semuanya menjawab `401` jika sesi sudah berakhir:

| Rute | Kegunaan |
|------|----------|
| `GET /api/admin/summary` | Ringkasan skor, aturan yang terlewat, dan jebakan yang dibuka (bagian 8) |
| `GET /api/admin/scores` | Daftar skor beserta `id`-nya, maksimal 999 |
| `DELETE /api/admin/scores/<id>` | Menghapus satu skor. Wajib token CSRF, `id` tidak ada → `404` |
| `GET /api/admin/feedback` | Daftar masukan |
| `GET /api/admin/logs` | Log kejadian anonim, bisa disaring per jenis dan dicari |
| `GET /api/admin/system` | Status aplikasi, ClamAV, VirusTotal, daftar phishing, disk, dan database |
| `GET /api/admin/export/<jenis>` | CSV `scores`, `feedback`, atau `logs` |
| `POST /api/admin/clear/<jenis>` | Mengosongkan `scores` atau `feedback`. Wajib token CSRF |

---

## 16. CLI sprint_logic

Sumber: [sprint_logic/Logika_Python.py](../sprint_logic/Logika_Python.py), [sprint_logic/algoritma.py](../sprint_logic/algoritma.py)

Versi terminal FileMate. Program ini membaca `data/skenario.json` yang sama dengan versi web, tetapi kunci jawaban dan skor dihitung langsung di komputer pemain, bukan di server. Jalankan dari root proyek dengan `python sprint_logic/Logika_Python.py`.

### 16.1 Alur menu

```text
def main():
    while True:
        pilihan = pilih_menu()                     # tampilkan banner, lalu minta angka 0-4
        if pilihan == "0":
            TAMPILKAN "Sampai jumpa"
            break
        elif pilihan == "1":
            cek_file()                             # SHA-256, magic bytes, jenis, MIME, izin file nyata
        elif pilihan == "2":
            cek_link()                             # menilai alamat link, tanpa internet
        elif pilihan == "3":
            mulai_simulasi()
        elif pilihan == "4":
            tampilkan_panduan()
    # Ctrl+C atau EOF menghentikan program dengan pesan penutup, tanpa traceback


def tampilkan_panduan():
    TAMPILKAN cara memakai Cek File, lalu Cek Link dan batasannya
    TAMPILKAN urutan kasus: FATIGUE, SPOOFING, HASH
    TAMPILKAN opsi A, B, C, P, L beserta potongannya:
        A -> -PENALTI_MALWARE kalau jebakan, dan kasus langsung berakhir
        B -> -PENALTI_SALAH_HAPUS kalau file aman
        C -> submenu periksa (1 pengirim, 2 jenis file, 3 kode file, 0 kembali), tanpa potongan
        P -> -PENALTI_PETUNJUK, dihitung sekali per kasus
        L -> hanya di kasus HASH, tanpa potongan, kasus langsung selesai
    TAMPILKAN SKOR_AWAL, batas kategori risiko, dan lokasi log "sprint_logic/log/"
    # angka penalti dibaca dari konstanta algoritma.py, tidak ditulis manual
```

### 16.2 Alur satu kasus

```text
def mulai_simulasi():
    daftar = validasi_soal(baca_skenario("data/skenario.json"))
    if not daftar:
        TAMPILKAN "Skenario belum tersedia"
        return

    kode = buat_kode_peserta()                     # P01-P99, nama tidak ditanyakan
    daftar_hasil, daftar_terlewat = [], []
    ringkasan = {petunjuk: 0, aturan_terlemah: None, kasus: []}

    for sken in pilih_3_skenario(daftar):          # 1 kasus tetap per kategori, urutan file diacak
        TAMPILKAN judul, lokasi, cerita, dan daftar nama file yang terlihat
        status_kasus = "selesai"
        petunjuk_dipakai = False

        for file in sken.files:
            dicek = set()
            while True:
                huruf = minta_pilihan(soal)            # selalu huruf besar
                if huruf == "C":
                    dicek = dicek | tampilkan_bukti(file)    # "sumber", "jenis", "checksum"
                elif huruf == "P":
                    TAMPILKAN sken.hintText
                    if not petunjuk_dipakai:
                        ringkasan.petunjuk = ringkasan.petunjuk + 1
                        petunjuk_dipakai = True
                else:
                    break                              # A, B, atau L

            if huruf == "L":                           # hanya muncul di kasus HASH
                status_kasus = "langganan"
                break                                  # file sisa tidak dinilai

            hasil = periksa_jawaban(soal, A -> "aman", B -> "bahaya")
            daftar_hasil.append(hasil)
            daftar_terlewat.extend(aturan_terlewat(file, dicek))
            feedback_step(soal, hasil)
            catat_log_pilihan(...)                     # sprint_logic/log/log_pilihan.csv

            if hasil.status == "malware_dibuka":
                status_kasus = "jebakan_dibuka"
                break                                  # file sisa tidak sempat diputuskan
            if sken.type == "HASH" and huruf == "A" and file aman:
                break                                  # cukup satu aplikasi terpasang

        tutup_kasus(sken, status_kasus)
        ringkasan.kasus.append({sken, status, keputusan, diperiksa})

    skor = hitung_skor(daftar_hasil, ringkasan.petunjuk)
    kategori = kategori_risiko(skor)
    kelemahan = cari_kelemahan(daftar_hasil)
    ringkasan.aturan_terlemah = aturan_terlemah(daftar_terlewat)
    feedback_akhir(kode, skor, kategori, kelemahan, daftar_hasil, ringkasan)
    catat_log_hasil(...)                           # sprint_logic/log/hasil.csv


def buat_kode_peserta() -> str:
    while True:
        kode = input pemain, dijadikan huruf besar
        if kode cocok dengan P01 sampai P99:
            return kode
        if kode:
            TAMPILKAN "Kode peserta tidak valid"       # P00, P1, P100, dan nama ditolak
        else:
            terpakai = semua kode di sprint_logic/log/hasil.csv
            for nomor in range(1, 100):
                if kode nomor itu not in terpakai:
                    return kode nomor itu
            TAMPILKAN "Kode P01-P99 sudah terpakai semua"


def tampilkan_bukti(file) -> set:
    dicek = set()
    while True:
        pilih = input angka 0-3
        if pilih == "0":
            return dicek
        if pilih == "1":
            TAMPILKAN pengirim dan alamat/kontak yang dikenal
            dicek.add("sumber")
        elif pilih == "2":
            TAMPILKAN nama asli, jenis file, magic bytes, tipe MIME   # dari skenario.json
            dicek.add("jenis")
        elif pilih == "3":
            kode_file = SHA-256 dari baca_bukti_sistem()   # file.hash kalau isinya tidak terbaca
            TAMPILKAN kode_file, sumber perhitungan, dan SAMA / BEDA dengan kode resmi (kalau ada)
            dicek.add("checksum")


def cek_file():                                    # menu 1
    path = input lokasi file, diulang sampai filenya ada (kosong = kembali ke menu)
    bukti = baca_bukti_sistem(path)                # perintah Linux, atau Python sebagai cadangan
    TAMPILKAN nama, lokasi, ukuran, SHA-256, magic bytes, jenis asli
    if bukti.mime:
        TAMPILKAN tipe MIME                        # None pada mode cadangan Python
    TAMPILKAN izin file dan ekstensi asli
    TAMPILKAN kesimpulan: MENCURIGAKAN beserta alasannya, atau tidak ada tanda penyamaran


def baca_merek():                                  # list atau None
    try:
        return BACA data/uji/merek.json
    except berkas hilang, rusak, atau bukan daftar teks:
        TAMPILKAN peringatan
        return None


def cek_link():                                    # menu 2
    while True:
        teks = input link
        if not teks:
            return
        link = rapikan_link(teks)                  # buang query, #, dan kredensial
        if link:
            break
        TAMPILKAN "Link tidak valid"

    jawaban = ""
    while jawaban not in ["y", "t"]:
        jawaban = input "Ada desakan? (y/t)"

    hasil = nilai_risiko_link(link, baca_merek(), jawaban == "y")
        # mirip merek 4, ciri teknis 2, desakan 1; batas kategori sama dengan bagian 4.2
        # daftar merek None -> mirip merek "belum bisa dicek", tidak menambah skor
    TAMPILKAN alamat, skor dari 7, kategori, alasan tiap tanda, langkah aman sesuai kategori
    TAMPILKAN "Laporan phishing dan umur domain hanya dicek di versi web"
    TAMPILKAN "Risiko rendah bukan jaminan aman"
    # link tidak dibuka dan tidak ditulis ke log


def tulis_log(nama_file, header, baris):           # dipakai catat_log_pilihan() dan catat_log_hasil()
    BUAT folder log (izin 700 di Linux)
    if berkas sudah ada and baris pertamanya bukan header:
        GANTI NAMA berkas menjadi <nama>_lama.csv      # _lama_2, _lama_3 kalau sudah ada
    if berkas belum ada or kosong:
        TULIS header
    TAMBAHKAN baris
    ATUR izin berkas 600 (di Linux)
# log_pilihan.csv : waktu, kode, step, id_soal, jenis, nama_file, pilihan, status
# hasil.csv       : waktu, kode, skor, kategori, kelemahan


def tutup_kasus(sken, status_kasus):
    if status_kasus == "jebakan_dibuka":
        TAMPILKAN sken.badEnding
    else:
        TAMPILKAN sken.goodEnding
    if status_kasus == "langganan" and sken.workspace.langganan:
        TAMPILKAN sken.workspace.langganan
    TAMPILKAN lessonTitle, lessonBody, realLifeTip (yang ada saja)

    file_tertinggi = file dengan nilai_risiko_file(file).skor terbesar
    TAMPILKAN nama asli, skor risiko file dari jumlah BOBOT_ATURAN, dan kategorinya
    for aturan in nilai_risiko_file(file_tertinggi).aturan:
        if aturan.status == "cocok":
            TAMPILKAN aturan.alasan


def feedback_akhir(kode, skor, kategori, kelemahan, daftar_hasil, ringkasan=None):
    ringkasan = ringkasan if ringkasan berupa dictionary else {}
    TAMPILKAN skor, kategori risiko (nilai kebiasaan pemain), dan jumlah petunjuk
    belum_diputuskan = 0
    for kasus in ringkasan.kasus:
        sisa = jumlah file kasus yang tidak ada di kasus.keputusan
        TAMPILKAN status kasus dalam teks biasa
        if kasus.sken.type == "HASH" and kasus.status == "selesai":
            if sisa > 0:
                TAMPILKAN sisa + " file tidak dipakai"   # satu aplikasi aman sudah terpasang
        elif kasus.status != "langganan":
            belum_diputuskan = belum_diputuskan + sisa
            if sisa > 0:
                TAMPILKAN sisa + " file tidak diputuskan"

    TAMPILKAN aturan terlemah: sumber = mengecek pengirim, jenis = mengecek jenis file,
              checksum = mencocokkan kode file
    if kelemahan == "-":
        if belum_diputuskan > 0:
            TAMPILKAN "Semua file yang kamu putuskan sudah tepat" + belum_diputuskan
        else:
            TAMPILKAN "Semua keputusanmu tepat"
    else:
        TAMPILKAN file yang salah di kategori kelemahan
              (malware_dibuka -> "jebakan dibuka", salah_hapus -> "file aman terhapus")
    TAMPILKAN saran dari SARAN_KELEMAHAN[kelemahan]
```

Flowchart satu kasus di CLI. Nomor (1)-(9) sama dengan komentar di `mulai_simulasi()`:

```mermaid
flowchart TD
    A([Kasus dimulai]) --> B["(1) Tampilkan file"]
    B --> C{"(2) Pilihan pemain"}
    C -- C: Periksa --> D["(3) Bukti: 1 pengirim, 2 jenis, 3 kode file"] --> C
    C -- P: Petunjuk --> E["(3) Petunjuk, potongan sekali per kasus"] --> C
    C -- L: Langganan --> L["(4) Khusus HASH: status = langganan"]
    C -- A atau B --> F["(5) Nilai keputusan, feedback, log"]
    F --> G{"(6) Jebakan dibuka?"}
    G -- Ya --> J[status = jebakan_dibuka]
    G -- Tidak --> H{"(7) HASH dan file aman dibuka?"}
    H -- Ya --> S[status = selesai]
    H -- Tidak --> I{"(8) Masih ada file?"}
    I -- Ya --> B
    I -- Tidak --> S
    L --> T["(9) Tutup kasus"]
    J --> T
    S --> T
    T --> K([Kasus berikutnya atau feedback_akhir])
```

### 16.3 Skor

Rumusnya sama dengan bagian 4.1, memakai konstanta dari `algoritma.py`:

| Tindakan | Akibat ke skor |
|----------|----------------|
| Mulai | `SKOR_AWAL` = 100 |
| Membuka jebakan (`malware_dibuka`) | `-PENALTI_MALWARE` = -20, kasus langsung berakhir |
| Menghapus file aman (`salah_hapus`) | `-PENALTI_SALAH_HAPUS` = -5 |
| Petunjuk | `-PENALTI_PETUNJUK` = -5, sekali per kasus |
| Memeriksa (C) atau berlangganan (L) | 0 |
| File yang tidak sempat diputuskan | 0 |

Skor tidak pernah di bawah 0. Kategori risiko pemain: skor > 80 `RENDAH`, 51–80 `SEDANG`, ≤ 50 `TINGGI`.

Risiko file (`nilai_risiko_file()`) adalah nilai lain. Nilai ini menjumlahkan `BOBOT_ATURAN` untuk aturan yang statusnya `cocok`, dengan nilai maksimal 11, lalu memakai `BATAS_RISIKO_SEDANG` dan `BATAS_RISIKO_TINGGI` dari bagian 4.2. Di CLI, risiko file hanya muncul di penutup kasus. Kategori risiko pemain muncul di ringkasan akhir.
