# Pseudocode FileMate — Safe Download Advisor

Tim Satgas Salah Download · Kelompok 6 RKS · Politeknik Negeri Batam

Dokumen ini menjelaskan alur logika FileMate dalam bentuk pseudocode. Setiap bagian menyebutkan file kode yang menjadi sumbernya, sehingga pseudocode dapat dicocokkan langsung dengan implementasinya.

# Daftar isi

1. [Konvensi penulisan](#1-konvensi-penulisan)
2. [Alur utama program](#2-alur-utama-program)
3. [Memilih dan mengacak skenario](#3-memilih-dan-mengacak-skenario)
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

| Kata kunci | Arti |
|------------|------|
| `FUNGSI nama(param) -> tipe` | Subprogram yang mengembalikan nilai |
| `PROSEDUR nama(param)` | Subprogram tanpa nilai kembali |
| `JIKA ... MAKA ... SELAIN ITU ... AKHIR JIKA` | Percabangan |
| `UNTUK SETIAP x DALAM daftar ... AKHIR UNTUK` | Perulangan atas koleksi |
| `SELAMA kondisi ... AKHIR SELAMA` | Perulangan bersyarat |
| `<-` | Penugasan nilai |
| `KEMBALIKAN` | Mengembalikan hasil fungsi |
| `LEMPAR Error(pesan, kode)` | Menghentikan proses dan mengirim pesan error ke pemanggil |
| `KUNCI ... AKHIR KUNCI` | Bagian yang hanya boleh dijalankan satu thread pada satu waktu |
| `JALANKAN TANPA MENUNGGU` | Proses berjalan di latar, pemain tetap bisa bertindak |

Konstanta yang dipakai di seluruh dokumen:

```text
KONSTANTA
    // Skor pemain (backend/app/scoring/calculator.py)
    SKOR_AWAL           <- 100
    PENALTI_MALWARE     <- 20     // membuka atau memasang file jebakan
    PENALTI_FALSE_ALARM <- 5      // menghapus file aman
    PENALTI_HINT        <- 5      // memakai petunjuk, 1x per kasus
    KATEGORI_SKENARIO   <- ["FATIGUE", "SPOOFING", "HASH"]   // urutan tetap
    KATEGORI_RISIKO     <- ["RENDAH", "SEDANG", "TINGGI"]

    // Risiko file (calculator.py dan inspector.js)
    BOBOT_ATURAN        <- {sumber: 2, jenis: 4, checksum: 4, konteks: 1}
    BATAS_RISIKO_SEDANG <- 2
    BATAS_RISIKO_TINGGI <- 4

    // Sesi (backend/app/config.py)
    SESSION_TTL_DETIK   <- 3600   // sesi dan hasil kedaluwarsa setelah 1 jam
    MAKS_SESI_AKTIF     <- 500
```

Label yang dilihat pemain untuk kategori skor: `RENDAH` = **Baik**, `SEDANG` = **Perlu latihan**, `TINGGI` = **Rawan** (`LABEL_KEBIASAAN_AMAN` di [tampilan/js/common.js](../tampilan/js/common.js)).

---

## 2. Alur utama program

Sumber: [backend/wsgi.py](../backend/wsgi.py), [backend/app/__init__.py](../backend/app/__init__.py) `create_app()`, [backend/app/config.py](../backend/app/config.py)

```text
PROGRAM FileMate                                   // python backend/wsgi.py
    MUAT konfigurasi dari .env (SECRET_KEY, batas kiriman, PROXY_COUNT, ...)   // config.py
    BUAT server Flask di http://127.0.0.1:5000
    SIAPKAN database SQLite (DB_PATH, bawaan data/filemate.db)
    DAFTARKAN blueprint: simulation, leaderboard, admin, virustotal, cek
    JIKA PROXY_COUNT > 0 MAKA
        PASANG ProxyFix                            // baca IP asli di balik Nginx/Cloudflare
    AKHIR JIKA
    PASANG header keamanan pada setiap respons
        (X-Frame-Options = DENY, X-Content-Type-Options = nosniff, dll.)
    PASANG penangan error: rute /api/* menjawab JSON, log menyamarkan data rahasia

    JIKA SERVE_STATIC MAKA                         // mode pengembangan; di produksi diganti Nginx
        "/"            -> arahkan ke /page/dashboard.html   // halaman itu langsung pindah ke index.html
        "/page/*"      -> file HTML (index, play, result, guide)
        "/tampilan/*"  -> CSS, JavaScript, dan aset (gambar peta, logo, suara di /tampilan/aset/)
        // folder data/ tidak pernah disajikan
    AKHIR JIKA

    DAFTARKAN rute API
        simulation/  : /api/simulation/texts, /api/session/start, /next-participant,
                       /<sid>/cancel, /inspect, /ask, /preview, /report, /leave,
                       /decide, /hint, /finish, /result, /save, /feedback,
                       /api/inspect, /api/hash
        leaderboard/ : /api/leaderboard, /api/dashboard-stats
        virustotal/  : /api/virustotal/lookup, /api/cek/reputasi-file
        admin/       : /api/admin/status, /login, /logout,
                       /feedback, /export/<jenis>, /clear/<jenis>

    JALANKAN server
AKHIR PROGRAM
```

Alur pengguna dari awal sampai akhir:

```text
1. Pengguna membuka Beranda (index.html) dan memilih Lab Simulasi (play.html).
2. Pengguna mengisi nama panggilan. Server memesan nomor peserta (peserta-001, dst.).
3. Server memilih 3 kasus dengan urutan tetap: email kantor (FATIGUE, pagi),
   chat undangan (SPOOFING, sore), tutorial aplikasi (HASH, malam).
   Kasus dikirim ke browser TANPA kunci jawaban.
4. Prolog pagi diputar (boleh dilewati).
5. UNTUK SETIAP tempat (Kantor, Halte, Kamar):
       Tampilkan peta tempat. Pemain membuka perangkat (laptop atau HP).
       Pemain memeriksa file, bertanya, melapor, lalu memutuskan Buka atau Hapus.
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

## 3. Memilih dan mengacak skenario

Sumber: [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `muat_bank()`, `pilih_skenario()`, `versi_publik()`

Bank skenario ada di [data/skenario.json](../data/skenario.json). Teks umum (prolog, dialog, label) ada di [data/teks_umum.json](../data/teks_umum.json) dan dikirim lewat `GET /api/simulation/texts`.

```text
FUNGSI muat_bank() -> kamus
    KEMBALIKAN BACA JSON dari SKENARIO_PATH          // data/skenario.json
AKHIR FUNGSI


FUNGSI pilih_skenario() -> daftar
    bank <- muat_bank()

    terpilih <- daftar kosong
    UNTUK SETIAP kategori DALAM KATEGORI_SKENARIO:    // FATIGUE, SPOOFING, HASH
        JIKA bank[kategori] tidak kosong MAKA
            TAMBAHKAN salinan(PILIH ACAK satu dari bank[kategori]) ke terpilih
        AKHIR JIKA
    AKHIR UNTUK
    // urutan kasus TIDAK diacak: pagi kantor, sore halte, malam kamar

    UNTUK SETIAP sken DALAM terpilih:
        ACAK urutan sken.files
        w <- sken.workspace

        JIKA w.email ada MAKA                        // kasus email kantor
            lama     <- email yang sudah dibaca      // tetap di tempatnya
            kemudian <- email yang punya datangSetelah   // datang setelah beberapa keputusan
            bebas    <- email lainnya
            jam      <- daftar jam milik bebas (urutan asli)
            ACAK urutan bebas
            PASANGKAN lagi jam ke bebas sesuai urutan baru   // jam tetap berurutan
            w.email  <- lama + bebas + kemudian
        AKHIR JIKA

        JIKA w.kontak ada MAKA                       // kasus chat
            pengirim <- kontak yang mengirim file    // tetap di atas
            lainnya  <- kontak sisanya
            ACAK urutan lainnya
            w.kontak <- pengirim + lainnya
        AKHIR JIKA
    AKHIR UNTUK

    KEMBALIKAN terpilih
AKHIR FUNGSI
```

Kunci jawaban tidak boleh sampai ke browser. Sebelum dikirim, skenario dibersihkan:

```text
FUNGSI versi_publik(sken) -> kamus
    FIELD_RAHASIA_SKENARIO  <- ["hintText", "goodEnding", "badEnding",
                                "lessonTitle", "lessonBody", "realLifeTip"]
    FIELD_RAHASIA_FILE      <- ["isMalware", "payloadStatus", "fakta"]
    FIELD_BUKTI_FILE        <- ["realName", "realExt", "fakeExt", "mime", "jenis",
                                "magicBytes", "perm", "hash", "expectedHash"]
    FIELD_RAHASIA_WORKSPACE <- ["filePenipu", "fileAsli", "kasusNyata", "setelahKeputusan"]

    publik <- salinan sken TANPA FIELD_RAHASIA_SKENARIO
    UNTUK SETIAP f DALAM sken.files:
        // bukti file baru dikirim saat pemain memeriksanya (bagian 11)
        TAMBAHKAN salinan f TANPA FIELD_RAHASIA_FILE dan FIELD_BUKTI_FILE ke publik.files
    AKHIR UNTUK

    publik.workspace <- salinan workspace TANPA FIELD_RAHASIA_WORKSPACE, dengan:
        kontak.pilihan -> hanya teks pilihan (balasan dikirim setelah ditanya)
        email.tanya    -> hanya {ke, lewat} (pertanyaan dan jawaban disembunyikan)
        unduhan        -> hanya id file
    KEMBALIKAN publik
AKHIR FUNGSI
```

---

## 4. Menghitung skor dan kategori risiko

Sumber: [backend/app/scoring/calculator.py](../backend/app/scoring/calculator.py)

Ada dua hitungan yang terpisah:

- **Skor pemain** (4.1): seberapa baik keputusan pemain. Mulai 100 lalu turun.
- **Risiko file** (4.2): seberapa banyak tanda bahaya pada satu file. Mulai 0 lalu naik.

### 4.1 Skor pemain

```text
FUNGSI nilai(jumlah_malware_dibuka, jumlah_salah_hapus, jumlah_hint) -> (bilangan, teks)
    penalti <- (jumlah_malware_dibuka × PENALTI_MALWARE)        // 20 per jebakan dibuka
             + (jumlah_salah_hapus    × PENALTI_FALSE_ALARM)    // 5 per file aman dihapus
             + (jumlah_hint           × PENALTI_HINT)           // 5 per kasus
    skor_akhir <- MAKS(0, SKOR_AWAL - penalti)                  // skor tidak pernah negatif
    KEMBALIKAN (skor_akhir, kategori_risiko(skor_akhir))
AKHIR FUNGSI


FUNGSI kategori_risiko(skor) -> teks
    JIKA skor <= 50 MAKA KEMBALIKAN "TINGGI"        // label: Rawan
    JIKA skor <= 80 MAKA KEMBALIKAN "SEDANG"        // label: Perlu latihan
    KEMBALIKAN "RENDAH"                             // label: Baik
AKHIR FUNGSI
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
FUNGSI nilai_risiko_file(file) -> kamus
    fakta <- file.fakta                               // data rahasia, tidak dikirim di awal sesi

    sumber   <- cek_sumber(fakta.sumber, fakta.sumberResmi)
    jenis    <- cek_jenis(fakta.jenisDiaku, jenis_asli(file.realExt))
    checksum <- cek_checksum(file.hash, file.expectedHash)
    konteks  <- cek_konteks(fakta.konteks)

    skor <- 0
    UNTUK SETIAP aturan DALAM [sumber, jenis, checksum, konteks]:
        JIKA aturan.status = "cocok" MAKA
            skor <- skor + BOBOT_ATURAN[aturan.nama]  // 2, 4, 4, 1
        AKHIR JIKA
    AKHIR UNTUK

    KEMBALIKAN {skor, kategori: kategori_risiko_file(skor), aturan: keempat hasil cek}
AKHIR FUNGSI


FUNGSI cek_sumber(sumber, resmi) -> (status, alasan)
    // huruf besar/kecil dan spasi berlebih diabaikan saat membandingkan
    JIKA sumber kosong ATAU resmi kosong MAKA KEMBALIKAN "belum_bisa_dibuktikan"
    JIKA sumber ≠ resmi MAKA KEMBALIKAN ("cocok", "Dikirim dari <sumber>, bukan dari <resmi>.")
    KEMBALIKAN "tidak"
AKHIR FUNGSI

FUNGSI jenis_asli(realExt) -> teks
    JIKA realExt kosong MAKA KEMBALIKAN ""
    JIKA realExt ∈ {.apk, .exe, .msi, .bat, .cmd, .com, .scr, .vbs, .ps1, .sh, .jar} MAKA
        KEMBALIKAN "Aplikasi"
    KEMBALIKAN "Dokumen"
AKHIR FUNGSI

FUNGSI cek_jenis(diaku, asli) -> (status, alasan)
    JIKA diaku kosong ATAU asli kosong MAKA KEMBALIKAN "belum_bisa_dibuktikan"
    JIKA diaku ≠ asli MAKA KEMBALIKAN ("cocok", "Mengaku <diaku>, padahal aslinya <asli>.")
    KEMBALIKAN "tidak"
AKHIR FUNGSI

FUNGSI cek_checksum(hash_file, hash_resmi) -> (status, alasan)
    JIKA hash_file kosong ATAU hash_resmi kosong MAKA
        KEMBALIKAN ("belum_bisa_dibuktikan", "Tidak ada kode resmi untuk dibandingkan.")
    JIKA hash_file ≠ hash_resmi MAKA KEMBALIKAN ("cocok", "Kode file berbeda dengan kode resmi.")
    KEMBALIKAN "tidak"
AKHIR FUNGSI

FUNGSI cek_konteks(daftar_desakan) -> (status, alasan)
    // berapa pun jumlah desakannya, bobot konteks tetap 1
    JIKA ada desakan yang tidak kosong MAKA KEMBALIKAN ("cocok", "Ada desakan: ...")
    KEMBALIKAN "tidak"
AKHIR FUNGSI


FUNGSI kategori_risiko_file(skor) -> teks
    JIKA skor >= BATAS_RISIKO_TINGGI MAKA KEMBALIKAN "TINGGI"   // 4 ke atas
    JIKA skor >= BATAS_RISIKO_SEDANG MAKA KEMBALIKAN "SEDANG"   // 2-3
    KEMBALIKAN "RENDAH"                                         // 0-1
AKHIR FUNGSI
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
FUNGSI sensor_nama(nama_input) -> teks
    // 1. Buang karakter berbahaya (anti-XSS & anti-CSV injection)
    bersih <- HAPUS karakter < > " ' & = + - @ dari nama_input
    bersih <- POTONG spasi di awal/akhir bersih
    bersih <- AMBIL maksimal 20 karakter pertama

    // 2. Edge case: nama kosong
    JIKA bersih kosong MAKA
        bersih <- "Anonim"
    AKHIR JIKA

    // 3. Nama yang sudah tersensor tidak disensor dua kali (idempoten)
    JIKA bersih berpola "X****Y" atau "X****" MAKA
        KEMBALIKAN HURUF_BESAR(bersih)
    AKHIR JIKA

    // 4. Pseudonimisasi: sisakan huruf pertama & terakhir
    JIKA panjang(bersih) > 1 MAKA
        KEMBALIKAN HURUF_BESAR(bersih[pertama]) + "****" + HURUF_BESAR(bersih[terakhir])
    SELAIN ITU
        KEMBALIKAN HURUF_BESAR(bersih) + "****"
    AKHIR JIKA
AKHIR FUNGSI
```

Contoh: `Rohit` → `R****T`, input kosong → `A****M`, `<script>` → `S****T`. Papan peringkat menampilkan nomor peserta (`peserta-001`), bukan nama ini. Nama tersensor hanya dipakai untuk data lama tanpa nomor peserta dan inisial feedback.

```text
// Saat menerima feedback: hanya dipotong panjangnya, karakter tidak diubah
FUNGSI bersihkan_masukan(teks, max_len = 300) -> teks
    KEMBALIKAN AMBIL maksimal max_len karakter dari teks
AKHIR FUNGSI

// Saat ekspor CSV: database tetap asli, sanitasi dilakukan di sini
FUNGSI sanitasi_teks_csv(teks, max_len = 300) -> teks
    bersih <- GANTI TAB, CR, LF dengan spasi
    bersih <- HAPUS karakter kontrol (Cc) dan karakter format (Cf, mis. zero-width, bidi)
    bersih <- AMBIL maksimal max_len karakter

    // Anti CSV Formula Injection: Excel menjalankan sel yang diawali = + - @ |
    pertama <- karakter pertama setelah spasi, dari bersih yang dinormalisasi NFKC
    JIKA pertama ∈ {"=", "+", "-", "@", "|"} MAKA
        bersih <- "'" + bersih
    AKHIR JIKA

    KEMBALIKAN bersih
AKHIR FUNGSI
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
FUNGSI nomor_kosong_terkecil(terpakai) -> bilangan
    // terpakai = nomor di tabel scores + nomor yang dipesan sesi aktif / hasil belum disimpan
    UNTUK nomor DARI 1 SAMPAI 999:
        JIKA nomor ∉ terpakai MAKA KEMBALIKAN nomor   // nomor sesi yang batal dipakai ulang
    AKHIR UNTUK
    LEMPAR PesertaPenuhError("Peserta sudah maksimal 999, harap reset jumlah peserta.")
AKHIR FUNGSI


PROSEDUR simpan_skor(nama_anonim, skor, waktu, kategori, kode_peserta)
    skor <- BATASI skor ke rentang 0..100
    JIKA kategori ∉ KATEGORI_RISIKO MAKA
        kategori <- kategori_risiko(skor)           // daftar putih: jangan percaya input
    AKHIR JIKA
    SIMPAN ke tabel scores:
        (kode_peserta, nama_anonim, skor, waktu, kategori, cap_waktu())   // cap_waktu() = WIB
AKHIR PROSEDUR


FUNGSI top_skor(limit = 15) -> daftar
    limit <- BATASI limit ke rentang 1..15
    baris <- AMBIL dari tabel scores
             URUT skor MENURUN, lalu waktu MENAIK, lalu id MENAIK
             BATAS limit baris

    hasil <- daftar kosong
    UNTUK SETIAP r DALAM baris:
        nama <- r.kode_peserta, atau r.nama_anonim untuk data lama tanpa nomor
        TAMBAHKAN {name: nama, score: r.skor, time: r.waktu, risk: r.kategori_risiko} ke hasil
    AKHIR UNTUK
    KEMBALIKAN hasil
AKHIR FUNGSI


// Rute GET /api/leaderboard?limit=n (leaderboard/routes.py)
//     limit <- ke_int(n, bawaan 15, minimum 1, maksimum 15)   // "abc" -> 15
//     KEMBALIKAN top_skor(limit)                              // array JSON langsung
```

---

## 7. Menyimpan feedback responden

Sumber: [backend/app/feedback/repository.py](../backend/app/feedback/repository.py) `simpan_feedback()`, [backend/app/simulation/routes.py](../backend/app/simulation/routes.py) `feedback_sesi()`

```text
FUNGSI simpan_feedback(inisial, skor, pesan) -> teks
    id_baru <- SIMPAN ke tabel feedback: (inisial, skor, pesan, cap_waktu())
    KEMBALIKAN "P" + FORMAT_2_DIGIT(id_baru)          // P01, P02, ...
AKHIR FUNGSI


// Rute POST /api/session/<sid>/feedback  {message}
FUNGSI feedback_sesi(sid, message) -> respons
    pesan <- bersihkan_masukan(message, 300)          // bagian 5, disimpan apa adanya
    JIKA pesan kosong (setelah spasi dibuang) MAKA
        KEMBALIKAN 400 "Pesan masukan tidak boleh kosong."
    AKHIR JIKA

    ambil_hasil(sid)                     // sesi tidak ada -> 404, jatah kiriman tidak terpakai
    cek_batas_kiriman("feedback")        // bagian 14 (anti-spam) -> 429
    data <- ambil_data_feedback(sid)     // inisial tersensor & skor dari server; kedua kali -> 409

    COBA
        kode <- simpan_feedback(data.user, data.score, pesan)
    JIKA GAGAL
        batalkan_feedback(sid)           // pemain boleh mencoba lagi
        LEMPAR ulang error
    AKHIR COBA

    KEMBALIKAN 201 {saved: BENAR, kode_responden: kode}
AKHIR FUNGSI
```

Feedback boleh dikirim walaupun skor tidak masuk papan peringkat. Kalau skor belum disimpan, inisialnya `A****M`.

---

## 8. Statistik untuk halaman admin

Sumber: [backend/app/leaderboard/routes.py](../backend/app/leaderboard/routes.py) `dashboard_stats()`, [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `ringkasan_bank()`, [backend/app/leaderboard/repository.py](../backend/app/leaderboard/repository.py) `statistik_skor()`

Halaman dashboard lama sudah diganti Beranda (`page/dashboard.html` hanya mengalihkan ke `index.html`). Endpoint `/api/dashboard-stats` sekarang dipakai halaman admin ([admin/admin.js](../admin/admin.js)).

```text
FUNGSI ringkasan_bank() -> (kategori, total)          // scenario.py
    kategori <- kamus kosong
    total    <- {skenario: 0, file: 0, malware: 0}

    COBA
        bank <- muat_bank()
    JIKA GAGAL
        bank <- kamus kosong                          // file tidak ada / rusak -> semua 0
    AKHIR COBA

    UNTUK SETIAP (nama_kat, daftar_soal) DALAM bank:
        jml_file    <- JUMLAH banyak file di setiap soal
        jml_malware <- JUMLAH file yang isMalware = BENAR
        kategori[nama_kat] <- {skenario: panjang(daftar_soal),
                               file: jml_file, malware: jml_malware}
        total.skenario <- total.skenario + panjang(daftar_soal)
        total.file     <- total.file + jml_file
        total.malware  <- total.malware + jml_malware
    AKHIR UNTUK

    KEMBALIKAN (kategori, total)
AKHIR FUNGSI


FUNGSI statistik_skor() -> kamus                      // leaderboard/repository.py
    (jumlah, rata) <- HITUNG banyak baris dan rata-rata skor di tabel scores

    sebaran <- {RENDAH: 0, SEDANG: 0, TINGGI: 0}
    UNTUK SETIAP (kat, n) DALAM KELOMPOKKAN tabel scores per kategori_risiko:
        JIKA kat ∈ sebaran MAKA sebaran[kat] <- n
    AKHIR UNTUK

    JIKA rata ada MAKA rata <- BULATKAN(rata) SELAIN ITU rata <- 0
    KEMBALIKAN {total_sesi: jumlah, rata_rata_skor: rata, sebaran_risiko: sebaran}
AKHIR FUNGSI


// Rute GET /api/dashboard-stats (leaderboard/routes.py)
FUNGSI dashboard_stats() -> kamus
    (kategori, total) <- ringkasan_bank()
    stat <- statistik_skor()
    KEMBALIKAN {total_skenario: total.skenario, total_file: total.file,
                total_malware: total.malware, total_aman: total.file - total.malware,
                kategori} + stat
AKHIR FUNGSI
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
PROSEDUR muatTeksUmum()
    teksUmum <- KIRIM GET /api/simulation/texts      // prolog, dialog, label
    JIKA gagal MAKA TAMPILKAN "Teks simulasi gagal dimuat" ; KELUAR
    initSandboxSession()
AKHIR PROSEDUR


PROSEDUR initSandboxSession()
    SAAT pengguna menekan F5 / Ctrl+R:
        TAMPILKAN dialog "Mulai ulang?"
    SAAT halaman ditinggalkan (pagehide) DAN sesi belum selesai:
        KIRIM POST /api/session/<sid>/cancel         // nomor peserta dilepas lagi
    SAAT tab akan ditutup DAN sesi aktif DAN belum selesai:
        TAMPILKAN peringatan browser
    tampilkanLayarNama()                             // pratinjau nomor dari /next-participant
AKHIR PROSEDUR


PROSEDUR confirmStartAgentSession()
    nama <- isi input nama, buang < > " ' &
    JIKA nama tidak berisi satu huruf pun MAKA
        TAMPILKAN pesan nama kosong ; KELUAR
    AKHIR JIKA
    SIMPAN nama di localStorage                     // dipakai saat menyimpan skor

    respons <- KIRIM POST /api/session/start {username: nama}
    JIKA respons 409 MAKA TAMPILKAN popup "Kuota peserta penuh" ; KELUAR
    JIKA gagal MAKA TAMPILKAN pesan error di form ; KELUAR

    sessionId <- respons.session_id
    SIMPAN sessionId di localStorage "filemate_session_id"
    UNTUK SETIAP (indeks, sken) DALAM respons.scenarios:   // tanpa kunci jawaban
        UNTUK SETIAP f DALAM sken.files: f.status <- KOSONG
        sessionScenarios[indeks + 1] <- sken
    AKHIR UNTUK
    setScore(respons.current_score)                       // 100
    MULAI timer tampilan
    mulaiProlog(lalu: switchScenario(1))
AKHIR PROSEDUR


PROSEDUR mulaiProlog(selesai)
    // 6 adegan: kamar gelap, alarm, kamar terang, jadwal hari, jembatan waktu, notifikasi email
    UNTUK SETIAP adegan DALAM teksUmum.prolog:
        TAMPILKAN adegan, ketik narasinya huruf demi huruf
            (langsung utuh kalau prefers-reduced-motion)
        TUNGGU klik, tombol, atau jeda otomatis
    AKHIR UNTUK
    // tombol "Lewati prolog" dan klik notifikasi email langsung memanggil selesai()
    selesai()
AKHIR PROSEDUR
```

### 9.2 Peta tiga tempat

```text
PROSEDUR switchScenario(nomor)
    activeStage <- nomor
    c  <- sessionScenarios[nomor]
    ws <- workspace sesuai c.workspace.jenis    // email, chat, atau browser
    KOSONGKAN layar workspace dan teks pembaca layar
    Peta.tampilkan(c, nomor, lalu: ws.mulai(c, nomor, 3))
    FOKUSKAN tombol perangkat yang terlihat
AKHIR PROSEDUR


PROSEDUR Peta.tampilkan(kasus, nomor, semua, bukaWorkspace)
    ATUR HUD: nama tempat, jam, dan penanda Pagi · Sore · Malam
    TAMPILKAN gambar tempat dengan hotspot benda (notes, poster, amplop, ...)
    TAMPILKAN hotspot perangkat "ada notifikasi baru"
    // layar sempit: daftar tempat (Selesai / sekarang / Nanti) dan tombol benda
    SAAT benda diklik: TAMPILKAN gelembung isi benda   // tidak memengaruhi skor
    SAAT perangkat diklik: animasi masuk, lalu bukaWorkspace()
AKHIR PROSEDUR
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
| Kamar | Properti installer | `properti`, lalu `sumber` | jenis, sumber |
| Kamar | Bandingkan kode atau Cek lewat Terminal | `hash` | checksum |

```text
FUNGSI periksa(idFile, alat) -> data         // sama di ketiga workspace
    data <- KIRIM POST /api/session/<sid>/inspect {file_id: idFile, tool: alat}
    JIKA data ada MAKA file(idFile).inspected <- BENAR
    KEMBALIKAN data                          // fakta saja: nama asli, jenis, izin, kode, sumber
AKHIR FUNGSI
```

Pemeriksaan tidak wajib. Pemain boleh langsung memutuskan. Keputusan tanpa pemeriksaan hanya dicatat sebagai `IMPULSIVE` di hasil, tanpa pengurangan skor.

### 9.4 Mengambil keputusan (inti permainan)

```text
FUNGSI putuskan(idFile, aksi) -> data        // aksi ∈ {"open", "delete"}; sama di ketiga workspace
    f <- file(idFile)
    JIKA f.status sudah terisi MAKA KEMBALIKAN KOSONG

    data <- KIRIM POST /api/session/<sid>/decide {file_id: idFile, action: aksi}
    JIKA gagal MAKA KEMBALIKAN KOSONG        // pesan error sudah ditampilkan

    f.jebakan <- data.is_malware             // baru diketahui setelah diputuskan
    JIKA data.outcome = "malware_opened" MAKA f.status <- "INFECTED"
    SELAIN JIKA data.outcome = "false_alarm" MAKA f.status <- "FALSE_ALARM"
    SELAIN JIKA aksi = "open" MAKA f.status <- "OPENED_SAFE"
    SELAIN ITU f.status <- "QUARANTINED_CORRECT"
    AKHIR JIKA

    setScore(data.current_score)
    JIKA data.scenario_done MAKA
        k.akhir <- data                      // pembahasan untuk kartu penutup
    AKHIR JIKA
    GAMBAR ulang layar
    KEMBALIKAN data
AKHIR FUNGSI


PROSEDUR buka(idFile)                        // Kantor dan Kamar
    data <- putuskan(idFile, "open")
    JIKA data.outcome = "malware_opened" MAKA
        JALANKAN TANPA MENUNGGU adeganAkibat(file, data.real_name)   // bagian 9.5
    SELAIN ITU
        TAMPILKAN isi dokumen / "Aplikasi terpasang"
    AKHIR JIKA
AKHIR PROSEDUR


PROSEDUR buka(idFile)                        // Halte: membuka APK belum memasang apa pun
    cek <- KIRIM POST /api/session/<sid>/preview {file_id}
    JIKA cek.needs_install MAKA
        TAMPILKAN dialog "Pasang aplikasi ini?" [Batal] [Pasang]
        SAAT Pasang: data <- putuskan(idFile, "open")
                     JIKA data.outcome = "malware_opened" MAKA
                         JALANKAN TANPA MENUNGGU adeganAkibat()
    SELAIN ITU
        putuskan(idFile, "open") ; TAMPILKAN undangan
    AKHIR JIKA
AKHIR PROSEDUR
```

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
PROSEDUR adeganAkibat(f, nama_asli)          // dijalankan tanpa ditunggu
    k.akibat <- {nama: nama_asli, pesan: []}
    KUNCI semua aplikasi di perangkat (tombol aplikasi nonaktif)
    TAMPILKAN banner "<nama_asli> sudah dijalankan"
    UNTUK SETIAP pesan DALAM w.akibat.pesan:  // orang lain ikut kena
        TUNGGU sebentar
        JIKA kasus sudah ditinggalkan MAKA KELUAR
        TAMPILKAN pesan
    AKHIR UNTUK
AKHIR PROSEDUR
```

Di server, kasus itu masuk `skenario_terputus`. Pemeriksaan, keputusan, petunjuk, dan laporan lain untuk kasus itu ditolak (409). File yang belum diputuskan dihitung **tidak sempat diputuskan** (`interrupted`), bukan belum diputuskan. Respons `/decide` langsung membawa `scenario_done: BENAR` dan pembahasan lengkap. Tombol keluar tetap aktif dan langsung jalan tanpa dialog.

### 9.6 Laporkan file

```text
PROSEDUR lapor(idFile)                       // Kantor: "Laporkan ke IT"
    JIKA f sudah diputuskan ATAU sudah dilaporkan MAKA KELUAR
    KIRIM POST /api/session/<sid>/report {file_id}
    f.dilaporkan <- BENAR ; f.inspected <- BENAR
    TAMPILKAN balasan IT
    // file tetap harus diputuskan; laporan tidak mengubah skor
AKHIR PROSEDUR


PROSEDUR blokir()                            // Halte: "Blokir & laporkan" pada nomor tak dikenal
    JIKA kontak ini pengirim file DAN file belum diputuskan MAKA
        KIRIM POST /api/session/<sid>/report {file_id}
        putuskan(file, "delete")             // file ikut dihapus dari chat
    AKHIR JIKA
    TANDAI kontak diblokir
AKHIR PROSEDUR
```

Di Kamar, tombol "Langganan" menghapus installer dari luar situs resmi (`/decide delete`) tanpa laporan.

### 9.7 Keluar dan kartu penutup kasus

Ketiga workspace memakai pola yang sama (`keRuangRapat()`, `masukinHp()`, `tutupLaptop()`):

```text
PROSEDUR keluar()
    belum <- file di kasus ini yang f.status masih kosong
    JIKA belum tidak kosong DAN k.akibat kosong MAKA   // tidak kena jebakan
        ya <- tanyaDialog("Masih ada ... yang belum kamu putuskan",
                          "Kalau keluar sekarang, skormu nggak masuk papan peringkat.")
        JIKA BUKAN ya MAKA KELUAR
    AKHIR JIKA

    hasilKeluar <- KIRIM POST /api/session/<sid>/leave {scenario_id}
    JIKA gagal MAKA KELUAR
    k.selesai <- BENAR ; batalkan pesan atau animasi yang tertunda
    UNTUK SETIAP f DALAM belum: f.status <- "BELUM_DIPUTUSKAN"   // nextScenario() mengecek f.status
    TAMPILKAN adegan keluar (ruang rapat / bus datang / lampu dimatikan)
    penutup(hasilKeluar)
AKHIR PROSEDUR


PROSEDUR penutup(hasilKeluar)
    // pembahasan dari /decide dipakai dulu; kalau belum ada, ambil dari /leave
    a <- k.akhir, atau hasilKeluar jika berisi lesson_title
    jumlahBelum <- hasilKeluar.undecided_files
    bahaya <- ada file berstatus "INFECTED"

    JIKA bahaya MAKA
        judul <- w.penutup.bahaya ; teks <- a.ending
    SELAIN JIKA a ada MAKA
        judul <- a.lesson_title ; teks <- a.lesson_body
        JIKA jumlahBelum > 0 MAKA
            catatan <- w.penutup.awal + jumlahBelum + w.penutup.belum
        AKHIR JIKA
    SELAIN ITU
        judul <- w.penutup.awal ; teks <- jumlahBelum + w.penutup.belum
    AKHIR JIKA

    tampilkanPenutupHari(judul, teks, catatan, bahaya,
                         signs: a.signs atau hasilKeluar.signs,
                         berita: a.real_case, filemate: a.filemate)
AKHIR PROSEDUR


PROSEDUR tampilkanPenutupHari(...)           // game.js
    TAMPILKAN judul, teks, catatan
    TAMPILKAN "Tanda yang kamu cek": sumber, jenis file, kode file
        (Sudah / Sebagian / Terlewat / Tidak berlaku, "dicek di X dari Y file")
    JIKA filemate ada MAKA TAMPILKAN kotak "Hasil cek FileMate" (bagian 4.2)
    JIKA berita.url diawali "https://" MAKA TAMPILKAN kartu "Ini pernah terjadi"
    TOMBOL "Lanjut ke sore / malam" atau "Lihat hasil" -> nextScenario()
AKHIR PROSEDUR
```

Semua teks dari data lewat `escapeHTML()` sebelum ditampilkan.

### 9.8 Petunjuk, skor, dan pindah kasus

```text
PROSEDUR showHint()
    c <- kasus aktif
    JIKA petunjuk kasus ini belum pernah diminta MAKA
        respons <- KIRIM POST /api/session/<sid>/hint {scenario_id: c.id}
        c.hint  <- {author: respons.hint_author, text: respons.hint_text}
        setScore(respons.current_score)    // −5 dihitung server, 1x per kasus
    AKHIR JIKA
    TAMPILKAN petunjuk dari c.hint.author
AKHIR PROSEDUR

PROSEDUR setScore(nilai)
    currentScore <- MAKS(0, nilai)         // selalu dari server
    TAMPILKAN "Skor " + currentScore
AKHIR PROSEDUR

PROSEDUR nextScenario()
    JIKA ada file di kasus aktif yang f.status kosong MAKA
        TAMPILKAN "Masih ada file yang belum diputuskan" ; KELUAR
        // dalam alur normal tidak terjadi: keluar() sudah mengisi semua status
    AKHIR JIKA

    JIKA activeStage < 3 MAKA
        transisiHari(lalu: switchScenario(activeStage + 1))
    SELAIN ITU
        KIRIM POST /api/session/<sid>/finish     // server menghitung hasil akhir
        sessionFinished <- BENAR
        TAMPILKAN "Hari selesai" sebentar
        ARAHKAN ke result.html
    AKHIR JIKA
AKHIR PROSEDUR
```

Jika server menjawab "sesi tidak ditemukan" (lebih dari 1 jam, atau server dinyalakan ulang), game menampilkan pesan dan tombol untuk memulai sesi baru.

---

## 10. Halaman hasil (result.js)

Sumber: [tampilan/js/result.js](../tampilan/js/result.js)

```text
PROSEDUR initResultPage()
    sid <- BACA localStorage "filemate_session_id"
    JIKA sid kosong MAKA TAMPILKAN "Belum ada hasil simulasi" ; KELUAR

    r <- KIRIM GET /api/session/<sid>/result      // dihitung server saat /finish
    JIKA gagal MAKA
        TAMPILKAN pesan sesuai penyebab (404 kedaluwarsa, server mati, JSON rusak) ; KELUAR
    AKHIR JIKA

    TAMPILKAN r.score + " / 100" dan waktu bermain
    belum <- r.undecided_files
    JIKA belum > 0 MAKA
        label <- "Belum selesai" (warna netral)
        TAMPILKAN "Simulasinya belum selesai karena <belum> file belum kamu putuskan.
                   Skormu dihitung dari keputusan yang sudah kamu ambil."
    SELAIN ITU
        label <- "Kebiasaan amanmu: " + LABEL_KEBIASAAN_AMAN[r.risk_category]   // Baik / Perlu latihan / Rawan
    AKHIR JIKA

    JIKA r.weakest_rule dan tanda tiap kasus tersedia MAKA
        lemah <- kebiasaan untuk r.weakest_rule, atau "Periksa dulu sebelum memutuskan"
                 jika ada keputusan IMPULSIVE
        JIKA lemah ada MAKA TAMPILKAN "Kebiasaan yang perlu dilatih" + lemah + tautan Panduan
        SELAIN ITU TAMPILKAN "Kebiasaan yang perlu dipertahankan"
        TAMPILKAN tabel tanda: tiap kasus × (sumber, jenis file, kode file)
        UNTUK SETIAP kasus: TAMPILKAN hitunganKasus(kasus) dan daftar keputusan dari r.history
    AKHIR JIKA

    JIKA r.saved MAKA
        TAMPILKAN "Tercatat sebagai <kode peserta>"
    SELAIN JIKA belum > 0 MAKA
        // server pasti menolak, jadi /save tidak dipanggil
        TAMPILKAN "Skor ini tidak masuk papan peringkat karena <belum> file belum kamu putuskan."
    SELAIN ITU
        saveScoreToLeaderboard()
    AKHIR JIKA
AKHIR PROSEDUR


FUNGSI hitunganKasus(s) -> teks
    bagian <- [s.counts.deleted + " dihapus", s.counts.opened + " dibuka"]
    terputus <- s.interrupted_files
    JIKA terputus > 0 MAKA TAMBAHKAN terputus + " nggak sempat diputuskan"
    JIKA s.undecided_files > 0 MAKA
        TAMBAHKAN s.undecided_files + " belum diputuskan"
                  (+ ", M di antaranya sudah dilaporkan" jika counts.reported > 0)
    SELAIN JIKA counts.reported > 0 MAKA TAMBAHKAN counts.reported + " dilaporkan"
    SELAIN JIKA terputus = 0 MAKA TAMBAHKAN "0 belum diputuskan"
    AKHIR JIKA
    KEMBALIKAN GABUNG bagian dengan " · "
AKHIR FUNGSI


PROSEDUR saveScoreToLeaderboard()
    respons <- KIRIM POST /api/session/<sid>/save {username: nama dari localStorage}
    JIKA berhasil ATAU kode 409 (sudah tersimpan) MAKA
        TAMPILKAN "Tercatat sebagai <kode peserta>"
    SELAIN ITU
        TAMPILKAN pesan error dari server (mis. batas kiriman per IP)
    AKHIR JIKA
AKHIR PROSEDUR


PROSEDUR submitUserFeedback()
    pesan <- isi textarea (maksimal 300 karakter), buang < dan >
    JIKA pesan kosong MAKA KELUAR             // tombol Kirim juga nonaktif

    respons <- KIRIM POST /api/session/<sid>/feedback {message: pesan}
    // inisial & skor TIDAK dikirim browser: server mengambilnya dari sesi
    JIKA berhasil ATAU kode 409 MAKA
        TANDAI "Masukan terkirim", tutup modal
    SELAIN ITU
        TAMPILKAN pesan error, modal tetap terbuka agar pesan tidak hilang
    AKHIR JIKA
AKHIR PROSEDUR
```

---

## 11. Sesi simulasi di server

Sumber: [backend/app/simulation/service.py](../backend/app/simulation/service.py), [backend/app/simulation/routes.py](../backend/app/simulation/routes.py)

Bagian ini dipanggil oleh game.js dan workspace (bagian 9) serta result.js (bagian 10). Kunci jawaban dan skor hanya ada di server, sehingga tidak bisa dicontek atau diubah lewat DevTools. Semua state sesi disimpan di memori, jadi server memakai satu worker.

```text
FUNGSI _hasil_keputusan(is_malware, aksi) -> teks
    JIKA is_malware DAN aksi = "open"         MAKA KEMBALIKAN "malware_opened"
    JIKA BUKAN is_malware DAN aksi = "delete" MAKA KEMBALIKAN "false_alarm"
    KEMBALIKAN "safe"
AKHIR FUNGSI


PROSEDUR _pastikan_skenario_aktif(data, scenario_id)
    JIKA scenario_id ∈ data.skenario_ditinggalkan ATAU ∈ data.skenario_terputus MAKA
        LEMPAR Error("Skenario ini sudah ditinggalkan.", 409)
    AKHIR JIKA
AKHIR PROSEDUR


FUNGSI mulai_sesi(username) -> kamus
    skenario <- pilih_skenario()                 // bagian 3
    sid      <- TOKEN_ACAK(16)

    KUNCI sesi
        HAPUS sesi dan hasil yang umurnya > 1 jam
        JIKA jumlah sesi aktif >= 500 MAKA LEMPAR Error("Server sedang penuh", 503)
        kode <- "peserta-" + nomor_kosong_terkecil(...)   // bagian 6; penuh -> 409
        _sesi[sid] <- {nama: sensor_nama(username), kode_peserta: kode,
                       mulai: WAKTU_SEKARANG, skenario, urutan,
                       file: kunci jawaban tiap file,
                       keputusan: {}, urutan_keputusan: [],
                       diperiksa: {}, aturan_dicek: {}, laporan: {},
                       skenario_ditinggalkan: {}, skenario_terputus: {},
                       impulsif: 0, hint: {}}
    AKHIR KUNCI

    KEMBALIKAN {session_id: sid, participant_code: kode, current_score: 100,
                scenarios: versi_publik(setiap skenario)}
AKHIR FUNGSI


FUNGSI periksa(sid, file_id, alat) -> kamus      // alat ∈ {xray, hash, properti, sumber}
    ATURAN_ALAT <- {sumber: "sumber", properti: "jenis", xray: "jenis", hash: "checksum"}
    KUNCI sesi
        data <- _sesi[sid]          (LEMPAR 404 jika tidak ada)
        info <- data.file[file_id]  (LEMPAR 404 jika tidak ada)
        _pastikan_skenario_aktif(data, info.scenario_id)
        TAMBAHKAN file_id ke data.diperiksa
        JIKA file belum diputuskan MAKA
            TAMBAHKAN ATURAN_ALAT[alat] ke data.aturan_dicek[file_id]
        AKHIR JIKA
    AKHIR KUNCI

    // bukti hanya untuk file YANG DIPERIKSA, tanpa vonis aman atau berbahaya
    JIKA alat = "properti" MAKA KEMBALIKAN nama asli, jenis, ukuran, MIME, magic bytes, izin, SHA-256
    JIKA alat = "hash"     MAKA KEMBALIKAN SHA-256 file
    JIKA alat = "sumber"   MAKA KEMBALIKAN sumber file
    JIKA alat = "xray"     MAKA KEMBALIKAN is_threat, payload_status   // alat lama
AKHIR FUNGSI


FUNGSI tanya(sid, scenario_id, id_orang, pilihan) -> kamus
    jawaban <- jawaban_orang(sken, id_orang, pilihan)   // scenario.py; tidak ada -> 404
    _pastikan_skenario_aktif(data, scenario_id)
    JIKA jawaban.checked_file ada MAKA catat aturan "sumber" untuk file itu
    KEMBALIKAN {question, replies, checked_file, sent_file}
    // sent_file: di kasus chat, Rina mengirim undangan asli setelah ditanya
AKHIR FUNGSI


FUNGSI coba_buka(sid, file_id) -> kamus           // POST /preview
    _pastikan_skenario_aktif(...)
    KEMBALIKAN {file_id, needs_install: realExt = ".apk"}   // bukan pemeriksaan, bukan keputusan
AKHIR FUNGSI


FUNGSI laporkan(sid, file_id) -> kamus            // POST /report
    KUNCI sesi
        JIKA file_id sudah dilaporkan MAKA KEMBALIKAN {reported: BENAR}
        _pastikan_skenario_aktif(...)
        JIKA file_id sudah diputuskan MAKA LEMPAR Error("File ini sudah diputuskan.", 409)
        TAMBAHKAN file_id ke data.laporan
        catat aturan "sumber" untuk file_id
    AKHIR KUNCI
    KEMBALIKAN {file_id, reported: BENAR, inspected: BENAR}
AKHIR FUNGSI


FUNGSI putuskan(sid, file_id, aksi) -> kamus     // POST /decide
    JIKA aksi ∉ {"open", "delete"} MAKA LEMPAR Error("Aksi tidak valid", 400)

    KUNCI sesi
        data <- _sesi[sid] ; info <- data.file[file_id]     (404 jika tidak ada)
        _pastikan_skenario_aktif(data, info.scenario_id)
        JIKA file_id ∈ data.keputusan MAKA LEMPAR Error("Keputusan sudah dikunci", 409)

        data.keputusan[file_id] <- aksi
        TAMBAHKAN file_id ke data.urutan_keputusan
        JIKA file_id ∉ data.diperiksa MAKA data.impulsif <- data.impulsif + 1

        JIKA aksi = "open" DAN info.isMalware MAKA
            TAMBAHKAN info.scenario_id ke data.skenario_terputus    // jebakan mengakhiri kasus
        AKHIR JIKA
        selesai <- kasus terputus ATAU semua file di kasus sudah diputuskan
        skor    <- skor_saat_ini(data)          // nilai() dari keputusan sejauh ini
        JIKA selesai MAKA
            pembahasan <- _pembahasan_skenario + signs + real_case + filemate
        AKHIR JIKA
    AKHIR KUNCI

    hasil <- {file_id, action, correct, is_malware, outcome: _hasil_keputusan(...),
              payload_status, current_score: skor, scenario_done: selesai}
    JIKA aksi = "open" MAKA hasil.real_name <- nama asli file
    JIKA ada teks setelahKeputusan untuk file ini MAKA hasil.after_decision <- teks itu
    JIKA selesai MAKA TAMBAHKAN pembahasan ke hasil
    KEMBALIKAN hasil
AKHIR FUNGSI


FUNGSI tinggalkan_skenario(sid, scenario_id) -> kamus   // POST /leave
    // sengaja tidak memanggil _pastikan_skenario_aktif: tetap bisa dipanggil setelah jebakan
    KUNCI sesi
        TAMBAHKAN scenario_id ke data.skenario_ditinggalkan
        counts <- _hitung_status_file(data, sken)
    AKHIR KUNCI
    KEMBALIKAN {scenario_id, left: BENAR,
                undecided_files: _jumlah_belum_diputuskan(data, sken),
                interrupted_files: counts.interrupted,
                signs, ending_type, ending, lesson_title, lesson_body, real_life_tip,
                real_case, filemate}
AKHIR FUNGSI


FUNGSI _hitung_status_file(data, sken) -> kamus
    counts <- {reported: 0, deleted: 0, opened: 0, interrupted: 0, undecided: 0}
    UNTUK SETIAP f DALAM sken.files:            // setiap file masuk tepat satu status
        JIKA keputusan f = "delete"                MAKA counts.deleted++
        SELAIN JIKA keputusan f = "open"           MAKA counts.opened++
        SELAIN JIKA f ∈ data.laporan               MAKA counts.reported++
        SELAIN JIKA sken ∈ data.skenario_terputus  MAKA counts.interrupted++
        SELAIN ITU                                 counts.undecided++
    AKHIR UNTUK
    KEMBALIKAN counts
AKHIR FUNGSI

FUNGSI _jumlah_belum_diputuskan(data, sken) -> bilangan
    JIKA sken ∈ data.skenario_terputus MAKA KEMBALIKAN 0
    KEMBALIKAN banyak file di sken yang belum ada di data.keputusan   // termasuk yang dilaporkan
AKHIR FUNGSI


FUNGSI _temuan_skenario(data, sken) -> (temuan, terlewat)
    signs <- {sumber, jenis, checksum}: {found: 0, total: 0}
    UNTUK SETIAP f DALAM sken.files:
        risiko <- nilai_risiko_file(f)                    // bagian 4.2
        JIKA kasus terputus DAN f belum diputuskan MAKA LANJUTKAN
        UNTUK SETIAP aturan DALAM risiko.aturan yang status "cocok", kecuali konteks:
            signs[aturan].total++
            JIKA aturan ∈ data.aturan_dicek[f] MAKA signs[aturan].found++
            SELAIN ITU TAMBAHKAN aturan ke terlewat
        AKHIR UNTUK
    AKHIR UNTUK
    KEMBALIKAN ({files_total, high_risk_files, signs}, terlewat)
AKHIR FUNGSI


FUNGSI _hasil_filemate(sken, data) -> kamus atau KOSONG
    // isi kotak "Hasil cek FileMate"; hanya dikirim bersama pembahasan
    // (/decide saat kasus selesai, /leave, /finish)
    JIKA sken tidak punya workspace ATAU sken.files kosong MAKA KEMBALIKAN KOSONG

    // 1. jebakan yang dibuka pemain
    file <- file PERTAMA di sken.files yang isMalware DAN data.keputusan[f] = "open"
    // 2. kalau tidak ada: file dengan skor risiko tertinggi (bagian 4.2)
    JIKA file KOSONG MAKA
        file <- file di sken.files dengan nilai_risiko_file(f).skor terbesar
                // skor sama: yang lebih dulu di sken.files
    AKHIR JIKA

    analisis <- nilai_risiko_file(file)
    KEMBALIKAN {file: file.realName (atau file.id),
                risk_score: analisis.skor, risk_category: analisis.kategori,
                checks: UNTUK SETIAP aturan DALAM analisis.aturan:
                            {rule: nama, weight: bobot, status, reason: alasan}}
AKHIR FUNGSI


FUNGSI minta_hint(sid, scenario_id) -> kamus
    KUNCI sesi
        _pastikan_skenario_aktif(data, scenario_id)
        TAMBAHKAN scenario_id ke data.hint      // himpunan: penalti 1x per kasus
        skor <- skor_saat_ini(data)
    AKHIR KUNCI
    KEMBALIKAN {hint_author, hint_text, hints_used, current_score: skor}
AKHIR FUNGSI


FUNGSI selesaikan(sid) -> kamus                 // POST /finish
    KUNCI sesi
        data <- _sesi[sid] ; HAPUS _sesi[sid]   // sesi tidak bisa dimainkan lagi
    AKHIR KUNCI

    UNTUK SETIAP sken DALAM data.urutan:
        hitung jebakan dibuka dan file aman dihapus    // file tanpa keputusan: netral
        kesalahan[sken.type] <- banyak keputusan salah di kasus ini
        (temuan, terlewat) <- _temuan_skenario(data, sken)
        ringkasan += {scenario_id, type, title, mistakes, counts,
                      undecided_files, interrupted_files, signs, pembahasan, filemate}
    AKHIR UNTUK

    (skor, kategori) <- nilai(jebakan_dibuka, salah_hapus, panjang(data.hint))
    hasil <- {score, risk_category, time "MM:SS", seconds,
              malware_opened, false_alarm,
              undecided_files: JUMLAH per kasus, interrupted_files: JUMLAH per kasus,
              counts, hints_used,
              mistakes: {SPOOFING, HASH, FATIGUE, IMPULSIVE: data.impulsif},
              history, scenarios: ringkasan,
              weakest_rule: aturan paling sering terlewat (seri -> bobot terbesar),
              participant_code}
    SIMPAN hasil di _hasil[sid] dengan nama = KOSONG, feedback = SALAH
    KEMBALIKAN hasil
AKHIR FUNGSI


FUNGSI simpan_hasil(sid, username) -> kamus
    KUNCI sesi
        data <- _hasil[sid]                                     (404 jika tidak ada)
        JIKA data.nama sudah terisi MAKA
            LEMPAR Error("Skor sesi ini sudah disimpan", 409)  // cegah simpan ganda
        AKHIR JIKA
        JIKA data.hasil.undecided_files > 0 MAKA
            LEMPAR Error("Masih ada file yang belum kamu putuskan, ...", 400)
        AKHIR JIKA
        data.nama <- sensor_nama(username)
    AKHIR KUNCI
    KEMBALIKAN {participant_code, masked_name: data.nama, score, time,
                risk_category: kategori_risiko(score)}
AKHIR FUNGSI

// Rute POST /api/session/<sid>/save (simulation/routes.py):
//     ambil_hasil(sid)                    // sesi tidak ada -> 404
//     cek_batas_kiriman("skor")           // bagian 14 (anti-spam)
//     hasil <- simpan_hasil(sid, username)
//     simpan_skor(hasil.masked_name, hasil.score, hasil.time, hasil.risk_category,
//                 kode_peserta = hasil.participant_code)                       // bagian 6
//
// Rute POST /api/session/<sid>/cancel: pemain keluar sebelum selesai -> sesi dan
//     nomor pesertanya dihapus, nomor itu dipakai peserta berikutnya.
// Rute POST /api/session/<sid>/feedback: lihat feedback_sesi() di bagian 7.
```

---

## 12. Pemeriksa file dan link

Sumber: [tampilan/js/inspector.js](../tampilan/js/inspector.js), `cekLanjut()` di [tampilan/js/api.js](../tampilan/js/api.js), [backend/app/virustotal/routes.py](../backend/app/virustotal/routes.py). Tampilannya ada di tab "Cek file" dan "Cek link" pada [page/index.html](../page/index.html).

Cek file (12.1–12.3):

| Tahap | Tempat berjalan | Yang dikirim | Hasil |
|-------|-----------------|--------------|-------|
| 1 · Lokal | Browser | Tidak ada | Fakta file dan skor risiko (bobot bagian 4.2) |
| 2 · Reputasi | Server → VirusTotal | Kode SHA-256 saja | Terdeteksi atau belum |
| 3 · Pindai mendalam | Server | Bagian berisiko saja (program, makro), setelah pemain setuju | Terdeteksi atau tidak |

### 12.1 Tahap 1: analisis lokal

```text
PROSEDUR handleLiveFile(file)
    JIKA file kosong (0 byte) ATAU gagal dibaca MAKA TAMPILKAN kendala ; KELUAR
    a <- analisisFile(file)
    TAMPILKAN nama, ukuran, jenis asli, dan pertanyaan langkah 2
    JALANKAN TANPA MENUNGGU analyzer tambahan (PE, tanda tangan digital, metadata,
                                               format lanjutan, indikator statis)
    JIKA ukuran file <= 200 MB MAKA
        c.sha <- SHA256(seluruh isi file)     // crypto.subtle, tidak diunggah
    SELAIN ITU
        TAMPILKAN "Terlalu besar untuk dihitung di browser"
    AKHIR JIKA
AKHIR PROSEDUR


FUNGSI analisisFile(file) -> analisis
    b <- 8 byte pertama file                  // magic bytes
    JIKA b diawali 4D 5A              MAKA program Windows (EXE/MSI)
    SELAIN JIKA b diawali 7F 45 4C 46 MAKA program Linux (ELF)
    SELAIN JIKA b diawali 25 50 44 46 MAKA PDF -> cari perintah /JavaScript atau /Launch
    SELAIN JIKA b diawali D0 CF 11 E0 MAKA Office format lama (atau MSI)
    SELAIN JIKA b diawali 50 4B 03 04 MAKA baca daftar isi ZIP:
        ada AndroidManifest.xml + .dex -> aplikasi Android (APK)
        ada [Content_Types].xml        -> dokumen Office, bermakro jika ada vbaProject.bin
        ada program atau skrip di dalam -> arsip berisi program
        selain itu                      -> arsip biasa
    SELAIN JIKA RAR, 7z, JPEG, PNG, GIF, MP4, MKV, MP3, atau diawali #! MAKA jenis itu
    SELAIN ITU "Belum dikenali dari isinya"
    AKHIR JIKA

    a.nama <- cekNama(file.name)    // karakter pembalik arah, akhiran ganda (.pdf.exe),
                                    // spasi panjang sebelum akhiran, akhiran titik/spasi
    a.bahayaKode <- jenis ∈ {program, skrip, arsip berisi program, dokumen bermakro}
    a.bagian <- bagian yang boleh dipindai di tahap 3 (program itu sendiri,
                program di dalam arsip, atau kode makro), atau KOSONG
    KEMBALIKAN a
AKHIR FUNGSI


PROSEDUR lihatHasilFile()                    // setelah pemain menjawab langkah 2
    jawaban <- {dugaan: "Kamu kira file ini apa?", asal: "Dapat dari mana?",
                desakan: daftar desakan, sha: kode resmi yang ditempel (boleh kosong)}
    c.tahap1 <- nilaiRisikoFile(jawaban, a, c.sha)
    TAMPILKAN level, meter risiko, temuan dalam bahasa awam, langkah aman,
              dan "Skor teknis X dari 11" di Detail teknis
AKHIR PROSEDUR


FUNGSI nilaiRisikoFile(f) -> {skor, level, tanda}
    // bobot sama dengan server (bagian 4.2); status: bahaya / aman / belum
    sumber   <- belum   jika asal belum dipilih
                aman    jika asal = "Situs resmi pembuatnya"
                bahaya  selain itu
    jenis    <- belum   jika isi tidak dikenali atau dugaan "Nggak tahu"
                aman    jika jenis isi cocok dengan dugaan
                bahaya  selain itu
    checksum <- aman    jika tahap 2 menyebut file dikenal resmi
                belum   jika kode resmi kosong, bukan 64 digit heksadesimal,
                        atau SHA file tidak bisa dihitung
                aman    jika SHA file = kode resmi
                bahaya  selain itu
    konteks  <- bahaya  jika ada desakan selain "Nggak ada", SELAIN ITU aman

    skor <- JUMLAH bobot tanda yang berstatus bahaya
    level <- tinggi jika skor >= 4, sedang jika skor >= 2, rendah selain itu
    KEMBALIKAN {skor, level, tanda}
AKHIR FUNGSI


FUNGSI gabungKategori(c) -> level
    JIKA tahap 3 terdeteksi MAKA KEMBALIKAN "tinggi"   // terdeteksi antivirus
    JIKA tahap 2 terdeteksi MAKA KEMBALIKAN "tinggi"   // dikenal sebagai malware
    KEMBALIKAN c.tahap1.level
AKHIR FUNGSI
```

### 12.2 Tahap 2: cek reputasi

```text
PROSEDUR jalankanReputasiFile()              // pilihan pemain, tidak otomatis
    jawab <- cekLanjut("reputasi-file", {sha256: c.sha})   // POST /api/cek/reputasi-file
    JIKA gagal MAKA TAMPILKAN kendala ; KELUAR
    c.reputasi <- jawab.data
    hitung ulang tahap 1                     // dikenalResmi bisa mengubah status checksum
AKHIR PROSEDUR


// Server (virustotal/routes.py)
FUNGSI reputasi_file(sha256) -> kamus
    cek_batas_kiriman("virustotal", batas 4, jendela 60 detik)   // bagian 14
    JIKA body bukan tepat {sha256} ATAU bukan 64 digit heksadesimal MAKA 400
    hasil <- lookup_hash(sha256)             // hanya hash yang dikirim ke VirusTotal, ada cache
    JIKA hasil "unavailable" MAKA 503 "Layanan reputasi belum tersedia."
    JIKA hasil "not_found" MAKA KEMBALIKAN {terdeteksi: SALAH, "Hash belum ditemukan"}
    terdeteksi <- jumlah mesin "malicious" >= 5
    KEMBALIKAN {terdeteksi, dikenalResmi: SALAH, sumber: [hasil VirusTotal]}
AKHIR FUNGSI
```

"Belum terdeteksi" selalu ditampilkan dengan catatan bahwa itu bukan jaminan aman.

### 12.3 Tahap 3: pindai mendalam

```text
PROSEDUR bukaPersetujuan()
    JIKA a.bagian kosong MAKA tahap 3 tidak ditawarkan    // PDF, gambar, dokumen tanpa makro
    JIKA ukuran bagian > 20 MB MAKA TAMPILKAN "Tahap 3 nggak tersedia" ; KELUAR
    TAMPILKAN "Yang dikirim" dan "Tetap di perangkatmu"
    TOMBOL "Kirim dan pindai" aktif setelah kotak persetujuan dicentang
AKHIR PROSEDUR

PROSEDUR jalankanPindai()
    bagian <- pisahkan program atau makro dari file (ZIP dibuka tanpa library)
    JIKA gagal dipisah MAKA TAMPILKAN kendala ; KELUAR
    jawab <- cekLanjut("pindai", {bagian})   // POST /api/cek/pindai
    JIKA gagal MAKA TAMPILKAN kendala SELAIN ITU c.pindai <- jawab.data
AKHIR PROSEDUR
```

Rute `/api/cek/pindai` belum ada di backend saat dokumen ini ditulis, jadi tahap 3 selalu berakhir dengan pesan kendala.

### 12.4 Cek link

Link tidak pernah dibuka di browser pemain atau di server FileMate. Yang dinilai hanya alamatnya.

| Tahap | Tempat berjalan | Yang dikirim | Hasil |
|-------|-----------------|--------------|-------|
| 1 · Ciri link | Browser | Tidak ada | Mirip merek, ciri teknis, desakan |
| 2 · Reputasi | Server | Host dan path, tanpa query string | Pernah dilaporkan, umur domain |
| 3 · Sandbox | Server → urlscan.io | Host dan path, tanpa query string | Screenshot halaman |

Bobot tanda link:

```text
KONSTANTA
    BOBOT_LINK <- {mirip_merek: 4, pernah_dilaporkan: 4, umur_domain_baru: 2,
                   ciri_teknis: 2, desakan: 1}
    SKOR_MAKS_LINK <- 13
    // batas level sama dengan file: rendah 0-1, sedang 2-3, tinggi 4 ke atas
    DAFTAR_MEREK  <- domain resmi fiktif (mitraniaga.example, editvideo.example, ...)
    PEMENDEK_LINK <- [bit.ly, s.id, tinyurl.com, t.co, goo.gl, cutt.ly, shorturl.at, rb.gy, is.gd, ow.ly]
```

```text
FUNGSI rapikanLink(teks) -> kamus atau KOSONG
    JIKA teks tidak diawali skema "xxx://" MAKA teks <- "https://" + teks
    url <- URAI teks sebagai URL ; JIKA gagal MAKA KEMBALIKAN KOSONG
    JIKA url.protocol ∉ {"http:", "https:"} MAKA KEMBALIKAN KOSONG

    host <- HURUF_KECIL(url.hostname), buang titik di akhir
    JIKA host tidak berisi "." DAN bukan alamat IPv6 "[...]" MAKA KEMBALIKAN KOSONG
    path <- url.pathname, atau "" jika hanya "/"

    // query string dan #... dibuang di sini, sebelum alamat dipakai atau dikirim
    KEMBALIKAN {host, path, tampil: host + path,
                https: url.protocol = "https:",
                adaAt: ada username atau password di URL,     // tanda @ sebelum host
                dibuang: ada query string atau #,
                query: query string + #}
AKHIR FUNGSI


FUNGSI domainUtama(host) -> teks
    label <- PISAH host dengan "."
    SLD <- [co, ac, go, or, web, my, sch, net, com]
    JIKA panjang(label) >= 3 DAN label kedua dari akhir ∈ SLD
         DAN label terakhir 2 huruf MAKA
        KEMBALIKAN 3 label terakhir          // mis. bank.co.id
    AKHIR JIKA
    KEMBALIKAN 2 label terakhir              // mis. mitraniaga.example
AKHIR FUNGSI


FUNGSI cekMirip(host) -> kamus atau KOSONG
    utama <- domainUtama(host)

    // domain resmi dicek LEBIH DULU, jadi domain resmi tidak pernah dianggap tiruan
    JIKA utama ∈ DAFTAR_MEREK MAKA KEMBALIKAN {resmi: utama}

    UNTUK SETIAP merek DALAM DAFTAR_MEREK:
        nama_merek <- label pertama merek            // "mitraniaga"
        nama_host  <- label pertama utama            // "mitranlaga"
        JIKA jarak_edit(nama_host, nama_merek) <= 2 MAKA
            KEMBALIKAN {mirip: merek, alasan: "Beda tipis dengan <merek> ..."}
        JIKA nama_host mengandung nama_merek MAKA
            KEMBALIKAN {mirip: merek, alasan: "Memakai nama <merek> dengan tambahan kata ..."}
        JIKA nama_merek ada sebagai subdomain di depan host MAKA
            KEMBALIKAN {mirip: merek, alasan: "Nama <merek> cuma ada di depan alamat ..."}
    AKHIR UNTUK
    KEMBALIKAN KOSONG
AKHIR FUNGSI


FUNGSI ciriTeknis(r) -> daftar
    ciri <- daftar kosong
    JIKA r.host berupa IPv4 atau IPv6 MAKA TAMBAHKAN "alamatnya berupa angka IP"
    JIKA r.adaAt MAKA TAMBAHKAN "ada tanda @ yang bisa menyamarkan tujuan"
    JIKA r.host ∈ PEMENDEK_LINK MAKA TAMBAHKAN "memakai pemendek link"
    JIKA host punya 5 label atau lebih MAKA TAMBAHKAN "subdomainnya berlapis-lapis"
    JIKA BUKAN r.https MAKA TAMBAHKAN "bukan HTTPS"
    JIKA ada label diawali "xn--" MAKA TAMBAHKAN "memakai huruf non-Latin (punycode)"
    KEMBALIKAN ciri
AKHIR FUNGSI


FUNGSI nilaiRisikoLink(r, jawaban) -> hasil        // tahap 1, di browser
    mirip   <- cekMirip(r.host)
    ciri    <- ciriTeknis(r)
    desakan <- jawaban.desakan tanpa "Nggak ada"

    tanda <- [
        Mirip merek       (4): bahaya JIKA mirip.mirip ada, SELAIN ITU aman,
        Pernah dilaporkan (4): belum  // "Dicek di tahap 2."
        Umur domain       (2): belum  // "Dicek di tahap 2 lewat RDAP."
        Ciri teknis       (2): bahaya JIKA ciri tidak kosong, SELAIN ITU aman,
        Desakan           (1): bahaya JIKA desakan tidak kosong, SELAIN ITU aman
    ]
    langkah <- saran keras ("Jangan isi login, OTP, atau data apa pun") JIKA jawaban.minta
               berisi login, OTP, bayar, atau data pribadi; SELAIN ITU saran umum
    KEMBALIKAN {judul: r.host, tanda, langkah, yang dicek: r.tampil, ...}
AKHIR FUNGSI


FUNGSI terapkanReputasiLink(dasar, rep) -> hasil    // setelah tahap 2 berhasil
    h <- salinan dasar

    JIKA rep.dilaporkan MAKA
        tanda "Pernah dilaporkan" <- bahaya    // tercatat di daftar phishing atau malware
    SELAIN ITU
        tanda "Pernah dilaporkan" <- belum     // belum tercatat bukan tanda aman
    AKHIR JIKA

    JIKA rep.umurHari tidak diketahui MAKA
        tanda "Umur domain" <- belum           // tidak menambah risiko
    SELAIN JIKA rep.umurHari < 30 MAKA
        tanda "Umur domain" <- bahaya          // "Baru dibuat N hari lalu."
    SELAIN ITU
        tanda "Umur domain" <- aman
    AKHIR JIKA
    h.umurDomain <- umur dalam hari atau tahun, untuk ditampilkan
    KEMBALIKAN h
AKHIR FUNGSI


FUNGSI hitungLevelLink(h) -> hasil
    h.skor  <- JUMLAH bobot tanda yang berstatus bahaya
    h.level <- levelDariSkor(h.skor)           // >= 4 tinggi, >= 2 sedang, selain itu rendah
    KEMBALIKAN h
AKHIR FUNGSI


PROSEDUR lihatHasilLink()                       // urutan pemanggilan di tahap 1
    r <- rapikanLink(isi kolom link)
    JIKA r KOSONG MAKA TAMPILKAN "Alamatnya belum lengkap." ; KELUAR
    JIKA pemain memakai contoh dan host-nya sama MAKA
        dasar <- hasil contoh yang sudah disiapkan
    SELAIN ITU
        dasar <- nilaiRisikoLink(r, jawaban)
    AKHIR JIKA
    TAMPILKAN hitungLevelLink(dasar)
    // tahap 2: rep <- cekLanjut("reputasi-link", {host, path})
    //          TAMPILKAN hitungLevelLink(terapkanReputasiLink(dasar, rep))
AKHIR PROSEDUR
```

Status `belum` tidak menambah skor. Karena itu umur domain yang tidak diketahui, atau link yang belum tercatat di daftar laporan, tidak menaikkan risiko.

Tahap 2 memanggil `POST /api/cek/reputasi-link` dan tahap 3 memanggil `POST /api/cek/sandbox`. Kedua rute itu belum ada di backend saat dokumen ini ditulis, jadi keduanya selalu berakhir dengan pesan kendala.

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
FUNGSI validasi_path_aman(nama_file) -> (path_lengkap, nama)
    // Tolak, jangan dibersihkan diam-diam (cegah path traversal)
    JIKA nama_file bukan teks
       ATAU kosong ATAU panjang > 255 byte
       ATAU nama_file ∈ {".", ".."}
       ATAU mengandung "/", "\", NUL, karakter kontrol (mis. \n, \r)
            atau karakter Unicode pembalik arah (RLO) MAKA
        CATAT peringatan di log (dengan repr, aman dari log palsu)
        LEMPAR ValueError("Nama file tidak valid")
    AKHIR JIKA

    root     <- PATH_ASLI("data/dummy_files")
    kandidat <- root + nama_file
    JIKA kandidat tidak ada MAKA
        LEMPAR FileNotFoundError("File tidak ditemukan")
    AKHIR JIKA
    JIKA kandidat adalah symlink ATAU bukan file biasa (folder, FIFO, device) MAKA
        LEMPAR ValueError("Nama file tidak valid")
    AKHIR JIKA

    full <- PATH_ASLI(kandidat)
    JIKA full tidak berada di dalam root MAKA       // cek ganda dengan commonpath
        LEMPAR ValueError("Nama file tidak valid")
    AKHIR JIKA
    JIKA ukuran file > 50 MB MAKA                   // anti-DoS saat hashing
        LEMPAR UtilitasLinuxError("Ukuran file melebihi batas yang diizinkan")
    AKHIR JIKA

    KEMBALIKAN (full, nama_file)
AKHIR FUNGSI


FUNGSI jalankan_sha256sum_linux(nama_file) -> kamus
    (path, nama) <- validasi_path_aman(nama_file)

    JIKA sistem operasi = Linux MAKA
        PASTIKAN perintah "sha256sum" tersedia
        keluaran <- JALANKAN ["sha256sum", "--", path]   // tanpa shell, timeout 3 detik
        hash <- kata pertama dari keluaran
        JIKA hash bukan 64 karakter heksadesimal MAKA
            LEMPAR UtilitasLinuxError("Keluaran sha256sum tidak valid")
        AKHIR JIKA
        engine <- "Linux CLI (sha256sum)"
    SELAIN ITU
        hash   <- SHA256 dari isi file, dibaca per blok 8192 byte
        engine <- "Python hashlib (fallback NON-Linux, hanya untuk pengembangan)"
    AKHIR JIKA

    KEMBALIKAN {file: nama, sha256: hash, engine}
AKHIR FUNGSI


FUNGSI jalankan_inspeksi_linux(nama_file) -> kamus
    (path, nama) <- validasi_path_aman(nama_file)

    JIKA sistem operasi = Linux MAKA
        mime   <- JALANKAN ["file", "-b", "--mime-type", "--", path]
        perm   <- 10 karakter pertama dari JALANKAN ["ls", "-l", "--", path]
        ukuran <- JALANKAN ["stat", "-c", "%s", "--", path]
        JIKA mime, perm, atau ukuran tidak sesuai pola yang diharapkan MAKA
            LEMPAR UtilitasLinuxError("Keluaran inspeksi tidak valid")
        AKHIR JIKA
    SELAIN ITU
        perm   <- mode file dari os.stat
        ukuran <- ukuran file dari os.stat
        mime   <- KOSONG                        // tidak dikarang
    AKHIR JIKA

    // Bisa dieksekusi jika ada huruf x/s/t pada posisi izin eksekusi
    bisa_eksekusi <- perm[3] ∈ {x, s} ATAU perm[6] ∈ {x, s} ATAU perm[9] ∈ {x, t}

    KEMBALIKAN {file: nama, mime_linux: mime, permission_linux: perm,
                bisa_dieksekusi: bisa_eksekusi, ukuran_bytes: ukuran, engine}
AKHIR FUNGSI
```

Setiap `JALANKAN` memakai `shell=False`, argumen `--`, environment bersih (tanpa `SECRET_KEY`),
dan timeout 3 detik. Jika perintah Linux gagal, timeout, atau tidak tersedia, fungsi melempar
`UtilitasLinuxError` dan API menjawab `503` dengan pesan umum. Nama file yang ditolak atau tidak
ditemukan dijawab `400`.

---

## 14. Batas kiriman per IP

Sumber: [backend/app/common/kiriman.py](../backend/app/common/kiriman.py)

Skor tidak bisa dipalsukan karena dihitung server (bagian 11). Batas ini mencegah bot memainkan sesi berulang-ulang untuk membanjiri leaderboard atau feedback, dan membatasi lookup VirusTotal.

| Jenis | Dipanggil oleh | Batas bawaan |
|-------|----------------|--------------|
| `"skor"` | `POST /api/session/<sid>/save` | 5 kiriman per 600 detik |
| `"feedback"` | `POST /api/session/<sid>/feedback` | 5 kiriman per 600 detik |
| `"virustotal"` | `POST /api/virustotal/lookup`, `POST /api/cek/reputasi-file` | 4 permintaan per 60 detik |

```text
PROSEDUR cek_batas_kiriman(jenis, batas = KOSONG, jendela = KOSONG)
    batas   <- batas,   atau SUBMIT_BATAS_PER_IP  (bawaan 5)
    jendela <- jendela, atau SUBMIT_JENDELA_DETIK (bawaan 600 detik)
    kunci   <- (jenis, IP pengirim)

    KUNCI riwayat
        jejak <- waktu kiriman dari kunci yang umurnya < jendela
        JIKA panjang(jejak) < batas MAKA
            TAMBAHKAN WAKTU_SEKARANG ke jejak
            boleh <- BENAR
        SELAIN ITU
            boleh <- SALAH
        AKHIR JIKA
        riwayat[kunci] <- jejak
        JIKA jumlah kunci > 5000 MAKA buang jejak yang sudah kedaluwarsa
    AKHIR KUNCI

    JIKA BUKAN boleh MAKA
        LEMPAR KirimanError("Terlalu banyak kiriman ... Coba lagi nanti.", 429)
    AKHIR JIKA
AKHIR PROSEDUR
```

Endpoint lama `/api/submit-score` dan `/api/submit-feedback`, yang menerima skor dari browser, sudah dihapus.

---

## 15. Login admin dan penundaan percobaan

Sumber: [backend/app/admin/auth.py](../backend/app/admin/auth.py) (logika), [backend/app/admin/routes.py](../backend/app/admin/routes.py) (rute)

Browser hanya mengirim `SHA-256(password)`. Hash password admin disimpan di `.env` (`ADMIN_PASSWORD_HASH`) sebagai PBKDF2-SHA256 dari hash itu dengan salt acak, bukan password aslinya. Web hanya menyediakan form login. Membuat, mengganti, dan lupa password dilakukan tim backend di server dengan `python backend/atur_password_admin.py`.

```text
PROSEDUR atur_password_admin()                    // skrip di server, bukan di web
    password <- KETIK tersembunyi, dua kali (minimal 8 karakter)
    client_hash <- SHA256(password)               // sama dengan yang dikirim admin.js
    salt <- 16 byte acak (heksadesimal)
    hash <- PBKDF2_SHA256(client_hash, salt, 200000 iterasi)
    TULIS "ADMIN_PASSWORD_HASH=pbkdf2_sha256$200000$" + salt + "$" + hash ke .env
    HAPUS "data/admin_lock.json"                  // semua penundaan & blokir dibuka
    // server di-restart; .env yang sama disalin ke setiap server
AKHIR PROSEDUR


FUNGSI cek_password(client_hash) -> boolean
    data <- URAI ADMIN_PASSWORD_HASH dari .env
    JIKA data tidak ada / formatnya salah MAKA KEMBALIKAN SALAH
    hasil <- PBKDF2_SHA256(client_hash, data.salt, data.iterasi)
    KEMBALIKAN BANDINGKAN_WAKTU_KONSTAN(hasil, data.hash)   // cegah timing attack
AKHIR FUNGSI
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
FUNGSI rute_login(ip, password_hash) -> (body, kode_http)
    JIKA ADMIN_PASSWORD_HASH belum diatur MAKA
        KEMBALIKAN ("Password admin belum diatur di server", 503)
    AKHIR JIKA

    st <- status_kunci(ip)
    JIKA st.diblokir MAKA
        KEMBALIKAN ("Akses dari IP ini diblokir. Hubungi tim backend", 423)
    AKHIR JIKA

    JIKA BUKAN cek_password(password_hash) MAKA
        st <- catat_gagal_login(ip)               // naikkan hitungan IP & global
        JIKA st.diblokir MAKA
            KEMBALIKAN ("Akses dari IP ini diblokir. Hubungi tim backend", 423)
        SELAIN JIKA st.sisa_detik > 0 MAKA
            KEMBALIKAN ("Password salah. Akses ditunda " + durasi, 429)
        SELAIN ITU
            KEMBALIKAN ("Password salah", 401)
        AKHIR JIKA
    AKHIR JIKA

    bersihkan_ip(ip)                              // hitungan salah IP ini dihapus
    mulai_sesi_admin()                            // cookie sesi admin
    KEMBALIKAN ({logged_in: BENAR}, 200)
AKHIR FUNGSI


PROSEDUR catat_gagal_login(ip)
    KUNCI file lock
        e_ip <- data.ip[ip]
        e_ip.gagal <- e_ip.gagal + 1
        JIKA e_ip.gagal ∈ {5, 15, 25} MAKA
            e_ip.terkunci_sampai <- WAKTU_SEKARANG + durasi tahap
        AKHIR JIKA
        global.gagal <- global.gagal + 1
        JIKA global.gagal kelipatan 50 MAKA
            global.terkunci_sampai <- WAKTU_SEKARANG + (5 menit JIKA global.gagal = 50, SELAIN ITU 1 jam)
        AKHIR JIKA
        SIMPAN ke "data/admin_lock.json"
    AKHIR KUNCI
AKHIR PROSEDUR


FUNGSI cek_sesi_admin(sesi) -> boolean
    JIKA BUKAN sesi.is_admin MAKA KEMBALIKAN SALAH
    JIKA (sekarang - sesi.admin_aktif) > 30 menit
       ATAU (sekarang - sesi.admin_mulai) > 8 jam MAKA
        HAPUS sesi
        KEMBALIKAN SALAH
    AKHIR JIKA
    sesi.admin_aktif <- sekarang                  // perpanjang masa aktif
    KEMBALIKAN BENAR
AKHIR FUNGSI
```

Setelah login, admin dapat membaca feedback, mengunduh CSV (`scores` atau `feedback`), dan mengosongkan data. Ketiga rute itu memeriksa `cek_sesi_admin()` lebih dulu dan menjawab `401` jika sesi sudah berakhir.

---

## 16. CLI sprint_logic

Sumber: [sprint_logic/Logika_Python.py](../sprint_logic/Logika_Python.py), [sprint_logic/algoritma.py](../sprint_logic/algoritma.py)

Versi terminal FileMate. Program ini membaca `data/skenario.json` yang sama dengan versi web, tetapi kunci jawaban dan skor dihitung langsung di komputer pemain, bukan di server. Jalankan dari root proyek dengan `python sprint_logic/Logika_Python.py`.

### 16.1 Alur menu

```text
PROSEDUR main()
    SELAMA BENAR
        pilihan <- pilih_menu()                    // tampilkan banner, lalu minta angka 0-4
        JIKA pilihan = "0" MAKA
            TAMPILKAN "Sampai jumpa"
            BERHENTI
        SELAIN JIKA pilihan = "1" MAKA
            cek_file()                             // SHA-256, magic bytes, jenis, MIME, izin file nyata
        SELAIN JIKA pilihan = "2" MAKA
            cek_link()                             // menilai alamat link, tanpa internet
        SELAIN JIKA pilihan = "3" MAKA
            mulai_simulasi()
        SELAIN JIKA pilihan = "4" MAKA
            tampilkan_panduan()
        AKHIR JIKA
    AKHIR SELAMA
    // Ctrl+C atau EOF menghentikan program dengan pesan penutup, tanpa traceback
AKHIR PROSEDUR


PROSEDUR tampilkan_panduan()
    TAMPILKAN cara memakai Cek File, lalu Cek Link dan batasannya
    TAMPILKAN urutan kasus: FATIGUE, SPOOFING, HASH
    TAMPILKAN opsi A, B, C, P, L beserta potongannya:
        A -> -PENALTI_MALWARE kalau jebakan, dan kasus langsung berakhir
        B -> -PENALTI_SALAH_HAPUS kalau file aman
        C -> submenu periksa (1 pengirim, 2 jenis file, 3 kode file, 0 kembali), tanpa potongan
        P -> -PENALTI_PETUNJUK, dihitung sekali per kasus
        L -> hanya di kasus HASH, tanpa potongan, kasus langsung selesai
    TAMPILKAN SKOR_AWAL, batas kategori risiko, dan lokasi log "sprint_logic/log/"
    // angka penalti dibaca dari konstanta algoritma.py, tidak ditulis manual
AKHIR PROSEDUR
```

### 16.2 Alur satu kasus

```text
PROSEDUR mulai_simulasi()
    daftar <- validasi_soal(baca_skenario("data/skenario.json"))
    JIKA daftar kosong MAKA
        TAMPILKAN "Skenario belum tersedia"
        KEMBALIKAN
    AKHIR JIKA

    kode <- buat_kode_peserta()                    // P01-P99, nama tidak ditanyakan
    daftar_hasil <- [], aturan_terlewat <- []
    ringkasan <- {petunjuk: 0, aturan_terlemah: KOSONG, kasus: []}

    UNTUK SETIAP sken DALAM pilih_3_skenario(daftar)   // 1 per kategori, urutan file diacak
        TAMPILKAN judul, lokasi, cerita, dan daftar nama file yang terlihat
        status_kasus <- "selesai"
        petunjuk_dipakai <- SALAH

        UNTUK SETIAP file DALAM sken.files
            dicek <- himpunan kosong
            SELAMA BENAR
                huruf <- minta_pilihan(soal)           // selalu huruf besar
                JIKA huruf = "C" MAKA
                    dicek <- dicek ∪ tampilkan_bukti(file)   // "sumber", "jenis", "checksum"
                SELAIN JIKA huruf = "P" MAKA
                    TAMPILKAN sken.hintText
                    JIKA BUKAN petunjuk_dipakai MAKA
                        ringkasan.petunjuk <- ringkasan.petunjuk + 1
                        petunjuk_dipakai <- BENAR
                    AKHIR JIKA
                SELAIN ITU
                    BERHENTI                           // A, B, atau L
                AKHIR JIKA
            AKHIR SELAMA

            JIKA huruf = "L" MAKA                      // hanya muncul di kasus HASH
                status_kasus <- "langganan"
                BERHENTI                               // file sisa tidak dinilai
            AKHIR JIKA

            hasil <- periksa_jawaban(soal, A -> "aman", B -> "bahaya")
            TAMBAHKAN hasil ke daftar_hasil
            TAMBAHKAN aturan_terlewat(file, dicek) ke aturan_terlewat
            feedback_step(soal, hasil)
            catat_log_pilihan(...)                     // sprint_logic/log/log_pilihan.csv

            JIKA hasil.status = "malware_dibuka" MAKA
                status_kasus <- "jebakan_dibuka"
                BERHENTI                               // file sisa tidak sempat diputuskan
            AKHIR JIKA
            JIKA sken.type = "HASH" DAN huruf = "A" DAN file aman MAKA
                BERHENTI                               // cukup satu aplikasi terpasang
            AKHIR JIKA
        AKHIR UNTUK

        tutup_kasus(sken, status_kasus)
        TAMBAHKAN {sken, status, keputusan, diperiksa} ke ringkasan.kasus
    AKHIR UNTUK

    skor <- hitung_skor(daftar_hasil, ringkasan.petunjuk)
    kategori <- kategori_risiko(skor)
    kelemahan <- cari_kelemahan(daftar_hasil)
    ringkasan.aturan_terlemah <- aturan_terlemah(aturan_terlewat)
    feedback_akhir(kode, skor, kategori, kelemahan, daftar_hasil, ringkasan)
    catat_log_hasil(...)                           // sprint_logic/log/hasil.csv
AKHIR PROSEDUR


FUNGSI buat_kode_peserta() -> teks
    SELAMA BENAR
        kode <- input pemain, dijadikan huruf besar
        JIKA kode cocok dengan P01 sampai P99 MAKA KEMBALIKAN kode
        JIKA kode tidak kosong MAKA
            TAMPILKAN "Kode peserta tidak valid"       // P00, P1, P100, dan nama ditolak
        SELAIN ITU
            terpakai <- semua kode di sprint_logic/log/hasil.csv
            UNTUK SETIAP nomor DARI 1 SAMPAI 99
                JIKA kode nomor itu tidak ada di terpakai MAKA KEMBALIKAN kode nomor itu
            AKHIR UNTUK
            TAMPILKAN "Kode P01-P99 sudah terpakai semua"
        AKHIR JIKA
    AKHIR SELAMA
AKHIR FUNGSI


FUNGSI tampilkan_bukti(file) -> himpunan
    dicek <- himpunan kosong
    SELAMA BENAR
        pilih <- input angka 0-3
        JIKA pilih = "0" MAKA KEMBALIKAN dicek
        JIKA pilih = "1" MAKA
            TAMPILKAN pengirim dan alamat/kontak yang dikenal ; TAMBAHKAN "sumber" ke dicek
        SELAIN JIKA pilih = "2" MAKA
            TAMPILKAN nama asli, jenis file, magic bytes, tipe MIME   // dari skenario.json
            TAMBAHKAN "jenis" ke dicek
        SELAIN JIKA pilih = "3" MAKA
            kode_file <- SHA-256 dari baca_bukti_sistem()   // file.hash kalau isinya tidak terbaca
            TAMPILKAN kode_file, sumber perhitungan, dan SAMA / BEDA dengan kode resmi (kalau ada)
            TAMBAHKAN "checksum" ke dicek
        AKHIR JIKA
    AKHIR SELAMA
AKHIR FUNGSI


PROSEDUR cek_file()                                // menu 1
    path <- input lokasi file, diulang sampai filenya ada (kosong = kembali ke menu)
    bukti <- baca_bukti_sistem(path)               // perintah Linux, atau Python sebagai cadangan
    TAMPILKAN nama, lokasi, ukuran, SHA-256, magic bytes, jenis asli
    JIKA bukti.mime ada MAKA TAMPILKAN tipe MIME   // KOSONG pada mode cadangan Python
    TAMPILKAN izin file dan ekstensi asli
    TAMPILKAN kesimpulan: MENCURIGAKAN beserta alasannya, atau tidak ada tanda penyamaran
AKHIR PROSEDUR


FUNGSI baca_merek() -> daftar atau KOSONG
    COBA baca data/uji/merek.json
    JIKA berkas hilang, rusak, atau bukan daftar teks MAKA
        TAMPILKAN peringatan ; KEMBALIKAN KOSONG
    AKHIR JIKA
    KEMBALIKAN daftar merek
AKHIR FUNGSI


PROSEDUR cek_link()                                // menu 2
    SELAMA BENAR
        teks <- input link ; JIKA kosong MAKA KELUAR
        link <- rapikan_link(teks)                 // buang query, #, dan kredensial
        JIKA link ada MAKA BERHENTI
        TAMPILKAN "Link tidak valid"
    AKHIR SELAMA
    ULANGI jawaban <- input "Ada desakan? (y/t)" SAMPAI jawaban = "y" ATAU "t"

    hasil <- nilai_risiko_link(link, baca_merek(), jawaban = "y")
        // mirip merek 4, ciri teknis 2, desakan 1; batas kategori sama dengan bagian 4.2
        // daftar merek KOSONG -> mirip merek "belum bisa dicek", tidak menambah skor
    TAMPILKAN alamat, skor dari 7, kategori, alasan tiap tanda, langkah aman sesuai kategori
    TAMPILKAN "Laporan phishing dan umur domain hanya dicek di versi web"
    TAMPILKAN "Risiko rendah bukan jaminan aman"
    // link tidak dibuka dan tidak ditulis ke log
AKHIR PROSEDUR


PROSEDUR tulis_log(nama_file, header, baris)       // dipakai catat_log_pilihan() dan catat_log_hasil()
    BUAT folder log (izin 700 di Linux)
    JIKA berkas sudah ada DAN baris pertamanya bukan header MAKA
        GANTI NAMA berkas menjadi <nama>_lama.csv      // _lama_2, _lama_3 kalau sudah ada
    AKHIR JIKA
    JIKA berkas belum ada atau kosong MAKA TULIS header
    TAMBAHKAN baris
    ATUR izin berkas 600 (di Linux)
AKHIR PROSEDUR
// log_pilihan.csv : waktu, kode, step, id_soal, jenis, nama_file, pilihan, status
// hasil.csv       : waktu, kode, skor, kategori, kelemahan


PROSEDUR tutup_kasus(sken, status_kasus)
    JIKA status_kasus = "jebakan_dibuka" MAKA
        TAMPILKAN sken.badEnding
    SELAIN ITU
        TAMPILKAN sken.goodEnding
    AKHIR JIKA
    JIKA status_kasus = "langganan" DAN sken.workspace.langganan ada MAKA
        TAMPILKAN sken.workspace.langganan
    AKHIR JIKA
    TAMPILKAN lessonTitle, lessonBody, realLifeTip (yang ada saja)

    file_tertinggi <- file dengan nilai_risiko_file(file).skor terbesar
    TAMPILKAN nama asli, skor risiko file dari jumlah BOBOT_ATURAN, dan kategorinya
    UNTUK SETIAP aturan DALAM nilai_risiko_file(file_tertinggi).aturan
        JIKA aturan.status = "cocok" MAKA TAMPILKAN aturan.alasan
    AKHIR UNTUK
AKHIR PROSEDUR


PROSEDUR feedback_akhir(kode, skor, kategori, kelemahan, daftar_hasil, ringkasan = KOSONG)
    ringkasan <- ringkasan JIKA berupa dictionary, SELAIN ITU {}
    TAMPILKAN skor, kategori risiko (nilai kebiasaan pemain), dan jumlah petunjuk
    belum_diputuskan <- 0
    UNTUK SETIAP kasus DALAM ringkasan.kasus
        sisa <- jumlah file kasus yang tidak ada di kasus.keputusan
        TAMPILKAN status kasus dalam teks biasa
        JIKA kasus.sken.type = "HASH" DAN status = "selesai" MAKA
            JIKA sisa > 0 MAKA TAMPILKAN sisa + " file tidak dipakai"   // satu aplikasi aman sudah terpasang
        SELAIN JIKA status ≠ "langganan" MAKA
            belum_diputuskan <- belum_diputuskan + sisa
            JIKA sisa > 0 MAKA TAMPILKAN sisa + " file tidak diputuskan"
        AKHIR JIKA
    AKHIR UNTUK
    TAMPILKAN aturan terlemah: sumber = mengecek pengirim, jenis = mengecek jenis file,
              checksum = mencocokkan kode file
    JIKA kelemahan = "-" MAKA
        JIKA belum_diputuskan > 0 MAKA
            TAMPILKAN "Semua file yang kamu putuskan sudah tepat" + belum_diputuskan
        SELAIN ITU
            TAMPILKAN "Semua keputusanmu tepat"
        AKHIR JIKA
    SELAIN ITU
        TAMPILKAN file yang salah di kategori kelemahan
              (malware_dibuka -> "jebakan dibuka", salah_hapus -> "file aman terhapus")
    AKHIR JIKA
    TAMPILKAN saran dari SARAN_KELEMAHAN[kelemahan]
AKHIR PROSEDUR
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
