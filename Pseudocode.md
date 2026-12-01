# Pseudocode FileMate — Safe Download Advisor

Tim Satgas Salah Download · Kelompok 6 RKS · Politeknik Negeri Batam

Dokumen ini menjelaskan alur logika FileMate dalam bentuk pseudocode. Setiap bagian menyebutkan file kode yang menjadi sumbernya, sehingga pseudocode dapat dicocokkan langsung dengan implementasinya.

## Daftar isi

1. [Konvensi penulisan](#1-konvensi-penulisan)
2. [Alur utama program](#2-alur-utama-program)
3. [Memilih dan mengacak skenario](#3-memilih-dan-mengacak-skenario)
4. [Menghitung skor dan kategori risiko](#4-menghitung-skor-dan-kategori-risiko)
5. [Sensor nama dan sanitasi teks](#5-sensor-nama-dan-sanitasi-teks)
6. [Menyimpan dan membaca leaderboard](#6-menyimpan-dan-membaca-leaderboard)
7. [Menyimpan feedback responden](#7-menyimpan-feedback-responden)
8. [Ringkasan statistik dashboard](#8-ringkasan-statistik-dashboard)
9. [Simulasi di browser (game.js)](#9-simulasi-di-browser-gamejs)
10. [Halaman evaluasi akhir (result.js)](#10-halaman-evaluasi-akhir-resultjs)
11. [Sesi simulasi di server](#11-sesi-simulasi-di-server)
12. [Pemeriksa file lokal (inspector.js)](#12-pemeriksa-file-lokal-inspectorjs)
13. [Utilitas Linux: sha256sum, file, ls](#13-utilitas-linux-sha256sum-file-ls)
14. [Validasi kiriman dan batas per IP](#14-validasi-kiriman-dan-batas-per-ip)
15. [Login admin dan penundaan percobaan](#15-login-admin-dan-penundaan-percobaan)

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

Konstanta yang dipakai di seluruh dokumen:

```text
KONSTANTA
    SKOR_AWAL           <- 100
    PENALTI_MALWARE     <- 15     // membuka file berbahaya
    PENALTI_FALSE_ALARM <- 5      // menghapus file aman
    PENALTI_HINT        <- 5      // memakai petunjuk analis
    KATEGORI_SKENARIO   <- ["SPOOFING", "HASH", "FATIGUE"]
    KATEGORI_RISIKO     <- ["RENDAH", "SEDANG", "TINGGI"]
```

---

## 2. Alur utama program

Sumber: [app.py](app.py)

```text
PROGRAM FileMate
    MUAT konfigurasi dari .env (SECRET_KEY, batas kiriman, PROXY_COUNT)
    BUAT server Flask di http://127.0.0.1:5000
    PASANG header keamanan pada setiap respons
        (X-Frame-Options = DENY, X-Content-Type-Options = nosniff, dll.)

    DAFTARKAN rute halaman statis
        "/"            -> arahkan ke /page/dashboard.html
        "/page/*"      -> file HTML
        "/tampilan/*"  -> file CSS & JavaScript
        "/image/*"     -> gambar

    DAFTARKAN rute API
        Sesi simulasi : /api/session/start, /decide, /hint, /finish, /result, /save, /feedback
        Data publik   : /api/leaderboard, /api/dashboard-stats
        Utilitas Linux: /api/inspect, /api/hash
        Kiriman       : /api/submit-score, /api/submit-feedback
        Admin         : /api/admin/status, /setup, /login, /recovery, /reset, /logout,
                        /feedback, /export/<jenis>, /clear/<jenis>

    JALANKAN server
AKHIR PROGRAM
```

Alur pengguna dari awal sampai akhir:

```text
1. Pengguna membuka dashboard dan memilih "Mulai Simulasi".
2. Pengguna mengisi nama agen (nama langsung ditampilkan dalam bentuk tersensor).
3. Sistem memilih 3 kasus acak: 1 SPOOFING, 1 HASH, 1 FATIGUE.
4. UNTUK SETIAP kasus:
       Tampilkan cerita, folder, dan daftar file.
       UNTUK SETIAP file:
           Pengguna memeriksa file (X-Ray Inspect / Cek SHA-256), opsional memakai hint.
           Pengguna memutuskan: BUKA atau HAPUS.
           Sistem menilai keputusan dan memperbarui skor.
       Tampilkan ending (baik/buruk) dan pembahasan kasus.
5. Tampilkan evaluasi akhir: skor, kategori risiko, diagnosis, riwayat keputusan.
6. Simpan skor ke leaderboard dengan nama tersensor.
7. Pengguna boleh mengirim saran/masukan.
```

---

## 3. Memilih dan mengacak skenario

Sumber: [core/algorithms.py](core/algorithms.py) `baca_skenario()`, [backend/app/simulation/scenario.py](backend/app/simulation/scenario.py)

```text
FUNGSI baca_skenario() -> kamus
    bank <- BACA JSON dari "data/skenario.json"

    terpilih <- daftar kosong
    UNTUK SETIAP kategori DALAM KATEGORI_SKENARIO:
        JIKA bank[kategori] tidak kosong MAKA
            soal <- PILIH ACAK satu elemen dari bank[kategori]
            TAMBAHKAN salinan(soal) ke terpilih
        AKHIR JIKA
    AKHIR UNTUK

    ACAK urutan terpilih                       // urutan kasus tidak selalu sama

    sesi_skenario <- kamus kosong
    nomor <- 1
    UNTUK SETIAP sken DALAM terpilih:
        ACAK urutan sken.files                 // urutan file juga diacak
        sesi_skenario[nomor] <- sken
        nomor <- nomor + 1
    AKHIR UNTUK

    KEMBALIKAN sesi_skenario
AKHIR FUNGSI
```

Kunci jawaban tidak boleh sampai ke browser. Sebelum dikirim, skenario dibersihkan:

```text
FUNGSI versi_publik(sken) -> kamus
    FIELD_RAHASIA_SKENARIO <- ["hintText", "goodEnding", "badEnding",
                               "lessonTitle", "lessonBody", "realLifeTip"]
    FIELD_RAHASIA_FILE     <- ["isMalware", "payloadStatus"]

    publik <- salinan sken TANPA semua field di FIELD_RAHASIA_SKENARIO
    publik.files <- daftar kosong
    UNTUK SETIAP f DALAM sken.files:
        TAMBAHKAN salinan f TANPA field di FIELD_RAHASIA_FILE ke publik.files
    AKHIR UNTUK
    KEMBALIKAN publik
AKHIR FUNGSI
```

---

## 4. Menghitung skor dan kategori risiko

Sumber: [core/algorithms.py](core/algorithms.py) `nilai()`, `kategori_risiko()`, [backend/app/scoring/calculator.py](backend/app/scoring/calculator.py)

```text
FUNGSI nilai(jumlah_malware_dibuka, jumlah_salah_hapus, jumlah_hint) -> (bilangan, teks)
    penalti <- (jumlah_malware_dibuka × PENALTI_MALWARE)
             + (jumlah_salah_hapus    × PENALTI_FALSE_ALARM)
             + (jumlah_hint           × PENALTI_HINT)

    skor_akhir <- SKOR_AWAL - penalti
    JIKA skor_akhir < 0 MAKA
        skor_akhir <- 0                        // edge case: skor tidak boleh negatif
    AKHIR JIKA

    KEMBALIKAN (skor_akhir, kategori_risiko(skor_akhir))
AKHIR FUNGSI


FUNGSI kategori_risiko(skor) -> teks
    JIKA skor <= 50 MAKA
        KEMBALIKAN "TINGGI"
    SELAIN JIKA skor <= 80 MAKA
        KEMBALIKAN "SEDANG"
    SELAIN ITU
        KEMBALIKAN "RENDAH"
    AKHIR JIKA
AKHIR FUNGSI
```

Contoh: membuka 1 malware, salah hapus 1 file aman, memakai 1 hint.
`100 − (15 + 5 + 5) = 75` → kategori **SEDANG**.

---

## 5. Sensor nama dan sanitasi teks

Sumber: [core/algorithms.py](core/algorithms.py) `sensor_nama()`, `sanitasi_teks_csv()`, [backend/app/common/sanitize.py](backend/app/common/sanitize.py)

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

Contoh: `Rohit` → `R****T`, input kosong → `A****M`, `<script>` → `S****T`.

```text
FUNGSI sanitasi_teks_csv(teks, max_len = 300) -> teks
    bersih <- HAPUS karakter < dan > dari teks
    bersih <- POTONG spasi, lalu AMBIL maksimal max_len karakter

    // Anti CSV Formula Injection: Excel menjalankan sel yang diawali = + - @
    JIKA bersih tidak kosong DAN karakter pertama ∈ {"=", "+", "-", "@", TAB, CR} MAKA
        bersih <- "'" + bersih
    AKHIR JIKA

    KEMBALIKAN bersih
AKHIR FUNGSI
```

---

## 6. Menyimpan dan membaca leaderboard

Sumber: [core/algorithms.py](core/algorithms.py) `tulis_log()`, `baca_leaderboard()`

```text
FUNGSI tulis_log(nama_input, skor, waktu_str, kategori) -> teks
    nama_aman  <- sensor_nama(nama_input)
    skor_aman  <- BATASI skor ke rentang 0..100
    waktu_aman <- sanitasi_teks_csv(waktu_str, 10)

    JIKA kategori ∈ KATEGORI_RISIKO MAKA
        kategori_aman <- kategori
    SELAIN ITU
        kategori_aman <- kategori_risiko(skor_aman)   // hitung ulang di server
    AKHIR JIKA

    KUNCI file CSV                                    // cegah tabrakan antar thread
        JIKA "data/hasil.csv" belum ada MAKA
            TULIS baris header [nama_anonim, skor, waktu, kategori_risiko]
        AKHIR JIKA
        TAMBAHKAN baris [nama_aman, skor_aman, waktu_aman, kategori_aman]
    AKHIR KUNCI

    KEMBALIKAN nama_aman
AKHIR FUNGSI


FUNGSI baca_leaderboard(limit = 6) -> daftar
    JIKA "data/hasil.csv" tidak ada MAKA
        KEMBALIKAN daftar kosong
    AKHIR JIKA

    baris_valid <- daftar kosong
    UNTUK SETIAP r DALAM BACA CSV "data/hasil.csv":
        COBA
            TAMBAHKAN {name: r.nama_anonim, score: BILANGAN(r.skor),
                       time: r.waktu, risk: r.kategori_risiko} ke baris_valid
        JIKA GAGAL
            LEWATI baris ini                          // baris rusak diabaikan
        AKHIR COBA
    AKHIR UNTUK

    URUTKAN baris_valid berdasarkan skor MENURUN,
        jika skor sama berdasarkan waktu MENAIK      // lebih cepat = lebih tinggi
    KEMBALIKAN limit elemen pertama baris_valid
AKHIR FUNGSI
```

---

## 7. Menyimpan feedback responden

Sumber: [core/algorithms.py](core/algorithms.py) `tulis_feedback()`

```text
FUNGSI tulis_feedback(inisial_user, skor, pesan_saran) -> teks atau KOSONG
    pesan_aman <- sanitasi_teks_csv(pesan_saran, 300)
    JIKA pesan_aman kosong MAKA
        KEMBALIKAN KOSONG
    AKHIR JIKA

    KUNCI file CSV
        jumlah_baris <- 0
        JIKA "data/feedback_user.csv" ada MAKA
            jumlah_baris <- HITUNG jumlah baris data CSV (bukan baris teks)
        AKHIR JIKA

        kode_resp  <- "P" + FORMAT_2_DIGIT(jumlah_baris + 1)   // P01, P02, ...
        waktu_skrg <- WAKTU_SEKARANG("YYYY-MM-DD HH:MM:SS")

        JIKA file belum ada MAKA
            TULIS header [kode_responden, inisial_anonim, skor, waktu_input, saran_dan_masukan]
        AKHIR JIKA
        TAMBAHKAN baris [kode_resp, sanitasi_teks_csv(inisial_user, 10),
                         skor, waktu_skrg, pesan_aman]
    AKHIR KUNCI

    KEMBALIKAN kode_resp
AKHIR FUNGSI
```

---

## 8. Ringkasan statistik dashboard

Sumber: [core/algorithms.py](core/algorithms.py) `ringkasan_dashboard()`

```text
FUNGSI ringkasan_dashboard() -> kamus
    kategori <- kamus kosong
    total_skenario, total_file, total_malware <- 0, 0, 0

    COBA
        bank <- BACA JSON "data/skenario.json"
        UNTUK SETIAP (nama_kat, daftar_soal) DALAM bank:
            jml_file    <- JUMLAH banyak file di setiap soal
            jml_malware <- JUMLAH file yang isMalware = BENAR
            kategori[nama_kat] <- {skenario: panjang(daftar_soal),
                                   file: jml_file, malware: jml_malware}
            total_skenario <- total_skenario + panjang(daftar_soal)
            total_file     <- total_file + jml_file
            total_malware  <- total_malware + jml_malware
        AKHIR UNTUK
    JIKA GAGAL
        // file tidak ada / rusak -> semua nilai tetap 0
    AKHIR COBA

    daftar_skor <- daftar kosong
    sebaran     <- {RENDAH: 0, SEDANG: 0, TINGGI: 0}
    UNTUK SETIAP r DALAM BACA CSV "data/hasil.csv" (jika ada):
        TAMBAHKAN BILANGAN(r.skor) ke daftar_skor   (lewati jika tidak valid)
        JIKA r.kategori_risiko ∈ sebaran MAKA
            sebaran[r.kategori_risiko] <- sebaran[r.kategori_risiko] + 1
        AKHIR JIKA
    AKHIR UNTUK

    JIKA daftar_skor tidak kosong MAKA
        rata_rata <- BULATKAN(JUMLAH(daftar_skor) / panjang(daftar_skor))
    SELAIN ITU
        rata_rata <- 0
    AKHIR JIKA

    KEMBALIKAN {total_skenario, total_file, total_malware,
                total_aman: total_file - total_malware, kategori,
                total_sesi: panjang(daftar_skor), rata_rata_skor: rata_rata,
                sebaran_risiko: sebaran}
AKHIR FUNGSI
```

---

## 9. Simulasi di browser (game.js)

Sumber: [tampilan/js/game.js](tampilan/js/game.js)

### 9.1 Memulai sesi

```text
PROSEDUR initSandboxSession()
    terpilih <- [ACAK_SATU(SPOOFING), ACAK_SATU(HASH), ACAK_SATU(FATIGUE)]
    ACAK urutan terpilih
    UNTUK SETIAP (indeks, sken) DALAM terpilih:
        ACAK urutan sken.files
        sessionScenarios[indeks + 1] <- sken
    AKHIR UNTUK

    // Cegah sesi hilang tanpa sengaja
    SAAT pengguna menekan F5 / Ctrl+R ATAU mengklik menu navbar:
        TAMPILKAN konfirmasi "Mulai ulang simulasi?"
    SAAT pengguna menutup tab tanpa menyelesaikan simulasi:
        TAMPILKAN peringatan browser

    currentScore   <- 100
    mistakeTracker <- {SPOOFING: 0, HASH: 0, FATIGUE: 0, IMPULSIVE: 0}
    actionHistoryLog <- daftar kosong

    switchScenario(1)
    MINTA nama agen -> simpan nama asli & nama tersensor
    MULAI timer (secondsElapsed bertambah 1 tiap detik)
AKHIR PROSEDUR
```

### 9.2 Memeriksa file

```text
PROSEDUR openXrayAnimated(idx)
    f <- file ke-idx pada kasus aktif
    TAMPILKAN nama asli (realName), isi sebenarnya, magic bytes, dan permission
    f.inspected <- BENAR
AKHIR PROSEDUR

PROSEDUR openHashAnimated(idx)
    f <- file ke-idx pada kasus aktif
    TAMPILKAN animasi menghitung SHA-256
    TAMPILKAN hash file (actualHash) di samping hash resmi (expectedHash)
    f.inspected <- BENAR
AKHIR PROSEDUR
```

### 9.3 Mengambil keputusan (inti permainan)

```text
PROSEDUR takeAction(idx, aksi)        // aksi ∈ {"OPEN", "QUARANTINE"}
    c <- kasus aktif
    f <- c.files[idx]

    // Prinsip Zero Trust: tidak boleh memutuskan tanpa memeriksa
    JIKA f.inspected = SALAH MAKA
        mistakeTracker.IMPULSIVE <- mistakeTracker.IMPULSIVE + 1
        GOYANGKAN panel & TAMPILKAN pesan "Wajib inspeksi file dulu!"
        KELUAR dari prosedur              // keputusan tidak dicatat
    AKHIR JIKA

    JIKA aksi = "OPEN" DAN f.isMalware MAKA
        f.status <- "INFECTED"
        mistakeTracker[c.type] <- mistakeTracker[c.type] + 1
        updateScore(-15)
        CATAT riwayat (Dibuka, salah, "Malware Terpicu (-15 Pts)")
        TAMPILKAN efek layar terinfeksi

    SELAIN JIKA aksi = "OPEN" DAN BUKAN f.isMalware MAKA
        f.status <- "OPENED_SAFE"
        CATAT riwayat (Dibuka, benar, "Tepat (File Aman)")

    SELAIN JIKA aksi = "QUARANTINE" DAN f.isMalware MAKA
        f.status <- "QUARANTINED_CORRECT"
        CATAT riwayat (Hapus, benar, "Tepat (Ancaman Dihapus)")

    SELAIN JIKA aksi = "QUARANTINE" DAN BUKAN f.isMalware MAKA
        f.status <- "FALSE_ALARM"
        mistakeTracker[c.type] <- mistakeTracker[c.type] + 1
        updateScore(-5)
        CATAT riwayat (Hapus, salah, "Salah Hapus File Aman (-5 Pts)")
    AKHIR JIKA

    renderFiles()                         // tombol file ini dikunci
AKHIR PROSEDUR
```

Tabel keputusan dari prosedur di atas:

| File sebenarnya | Aksi pengguna | Status | Penalti |
|-----------------|---------------|--------|---------|
| Malware | Buka | `INFECTED` | −15 |
| Aman | Buka | `OPENED_SAFE` | 0 |
| Malware | Hapus | `QUARANTINED_CORRECT` | 0 |
| Aman | Hapus | `FALSE_ALARM` | −5 |

### 9.4 Hint, skor, dan pindah kasus

```text
PROSEDUR showHint()
    updateScore(-5)
    TAMPILKAN pesan hint dari hintAuthor pada kasus aktif
AKHIR PROSEDUR

PROSEDUR updateScore(delta)
    currentScore <- MAKS(0, currentScore + delta)
    TAMPILKAN currentScore di indikator skor
AKHIR PROSEDUR

PROSEDUR nextScenario()
    JIKA masih ada file di kasus aktif yang belum diputuskan MAKA
        TAMPILKAN "Selesaikan keputusan seluruh file sebelum lanjut!"
        KELUAR
    AKHIR JIKA

    JIKA activeStage < 3 MAKA
        switchScenario(activeStage + 1)
    SELAIN ITU
        SIMPAN ke localStorage: skor akhir, durasi, mistakeTracker, riwayat
        ARAHKAN ke result.html
    AKHIR JIKA
AKHIR PROSEDUR
```

---

## 10. Halaman evaluasi akhir (result.js)

Sumber: [tampilan/js/result.js](tampilan/js/result.js)

```text
PROSEDUR initResultPage()
    skor      <- BACA localStorage "filemate_final_score"   (bawaan 100)
    detik     <- BACA localStorage "filemate_seconds"
    kesalahan <- BACA localStorage "filemate_mistakes"
    riwayat   <- BACA localStorage "filemate_history"

    TAMPILKAN skor + " / 100"
    kategori <- kategori_risiko(skor)
    TAMPILKAN kategori dengan warna (TINGGI = merah, SEDANG = kuning, RENDAH = hijau)

    // Diagnosis: kelemahan yang paling utama ditampilkan
    JIKA kesalahan.SPOOFING > 0 MAKA
        diagnosis <- "Masih rentan terkecoh penyamaran ekstensi ganda / header program."
    SELAIN JIKA kesalahan.HASH > 0 MAKA
        diagnosis <- "Kurang teliti mencocokkan SHA-256 dengan checksum resmi."
    SELAIN JIKA kesalahan.FATIGUE > 0 MAKA
        diagnosis <- "Ketelitian menurun saat memeriksa banyak file (Awareness Fatigue)."
    SELAIN ITU
        diagnosis <- "Luar biasa! Selalu memeriksa ekstensi, magic bytes, dan SHA-256."
    AKHIR JIKA
    TAMPILKAN diagnosis

    UNTUK SETIAP h DALAM riwayat:
        TAMPILKAN "Kasus h.stage: h.file — h.note" (hijau jika benar, merah jika salah)
    AKHIR UNTUK

    autoRecordAgentScore()
AKHIR PROSEDUR


PROSEDUR autoRecordAgentScore()
    JIKA sesi ini sudah disimpan MAKA KELUAR AKHIR JIKA
    waktu <- FORMAT "MM:SS" dari detik
    KIRIM POST /api/submit-score {username, score, time}
    TANDAI sesi sudah disimpan
AKHIR PROSEDUR


PROSEDUR submitUserFeedback()
    pesan <- isi textarea, buang < dan >
    JIKA pesan tidak kosong MAKA
        KIRIM POST /api/submit-feedback {user: nama tersensor, score, message: pesan}
    AKHIR JIKA
    ARAHKAN ke index.html
AKHIR PROSEDUR
```

---

## 11. Sesi simulasi di server

Sumber: [backend/app/simulation/service.py](backend/app/simulation/service.py)

Alur ini adalah versi yang lebih aman dari bagian 9: kunci jawaban dan skor hanya ada di server, sehingga tidak bisa dicontek atau diubah lewat DevTools.

```text
FUNGSI hasil_keputusan(is_malware, aksi) -> teks
    JIKA is_malware DAN aksi = "open"         MAKA KEMBALIKAN "malware_opened"
    JIKA BUKAN is_malware DAN aksi = "delete" MAKA KEMBALIKAN "false_alarm"
    KEMBALIKAN "safe"
AKHIR FUNGSI


FUNGSI mulai_sesi() -> kamus
    skenario <- pilih_skenario()                 // bagian 3
    sid      <- TOKEN_ACAK(16)

    KUNCI sesi
        HAPUS sesi yang umurnya > 1 jam
        JIKA jumlah sesi aktif >= 500 MAKA
            LEMPAR Error("Server sedang penuh", 503)
        AKHIR JIKA
        _sesi[sid] <- {mulai: WAKTU_SEKARANG, skenario, urutan,
                       file: kunci jawaban tiap file, keputusan: {},
                       urutan_keputusan: [], impulsif: 0, hint: himpunan kosong}
    AKHIR KUNCI

    KEMBALIKAN {session_id: sid, current_score: 100,
                scenarios: versi_publik(setiap skenario)}
AKHIR FUNGSI


FUNGSI putuskan(sid, file_id, aksi, diperiksa) -> kamus
    JIKA aksi ∉ {"open", "delete"} MAKA LEMPAR Error("Aksi tidak valid", 400)

    KUNCI sesi
        data <- _sesi[sid]          (LEMPAR Error 404 jika tidak ada)
        info <- data.file[file_id]  (LEMPAR Error 404 jika tidak ada)
        JIKA file_id sudah ada di data.keputusan MAKA
            LEMPAR Error("Keputusan sudah dikunci", 409)
        AKHIR JIKA

        data.keputusan[file_id] <- aksi
        TAMBAHKAN file_id ke data.urutan_keputusan
        JIKA BUKAN diperiksa MAKA data.impulsif <- data.impulsif + 1

        sken    <- skenario milik file ini
        selesai <- SEMUA file di sken sudah diputuskan
        skor    <- skor_saat_ini(data)
    AKHIR KUNCI

    hasil <- {file_id, action: aksi, correct: (aksi = "delete") = info.isMalware,
              outcome: hasil_keputusan(info.isMalware, aksi),
              payload_status, current_score: skor, scenario_done: selesai}
    JIKA selesai MAKA
        TAMBAHKAN ending (good/bad) dan pembahasan kasus ke hasil
    AKHIR JIKA
    KEMBALIKAN hasil
AKHIR FUNGSI


FUNGSI minta_hint(sid, scenario_id) -> kamus
    KUNCI sesi
        data <- _sesi[sid]
        TAMBAHKAN scenario_id ke data.hint      // himpunan: penalti 1x per kasus
        skor <- skor_saat_ini(data)
    AKHIR KUNCI
    KEMBALIKAN {hint_author, hint_text, hints_used: panjang(data.hint), current_score: skor}
AKHIR FUNGSI


FUNGSI selesaikan(sid) -> kamus
    KUNCI sesi
        data <- _sesi[sid]
        HAPUS _sesi[sid]                        // sesi tidak bisa dimainkan lagi
    AKHIR KUNCI

    malware_dibuka, salah_hapus <- 0, 0
    kesalahan <- {SPOOFING: 0, HASH: 0, FATIGUE: 0, IMPULSIVE: data.impulsif}

    UNTUK SETIAP sken DALAM data.urutan:
        salah <- 0
        UNTUK SETIAP f DALAM sken.files:
            aksi    <- data.keputusan[f.id], atau "open" jika belum diputuskan
            outcome <- hasil_keputusan(f.isMalware, aksi)
            JIKA outcome = "malware_opened" MAKA
                malware_dibuka <- malware_dibuka + 1 ; salah <- salah + 1
            SELAIN JIKA outcome = "false_alarm" MAKA
                salah_hapus <- salah_hapus + 1 ; salah <- salah + 1
            AKHIR JIKA
        AKHIR UNTUK
        kesalahan[sken.type] <- kesalahan[sken.type] + salah
    AKHIR UNTUK

    (skor, kategori) <- nilai(malware_dibuka, salah_hapus, panjang(data.hint))
    durasi <- WAKTU_SEKARANG - data.mulai
    hasil  <- {score: skor, risk_category: kategori, time: FORMAT "MM:SS"(durasi),
               malware_opened, false_alarm, hints_used, mistakes: kesalahan,
               history, scenarios}

    SIMPAN hasil di _hasil[sid] dengan nama = KOSONG, feedback = SALAH
    KEMBALIKAN hasil
AKHIR FUNGSI


FUNGSI simpan_hasil(sid, username) -> kamus
    KUNCI sesi
        data <- _hasil[sid]
        JIKA data.nama sudah terisi MAKA
            LEMPAR Error("Skor sesi ini sudah disimpan", 409)   // cegah simpan ganda
        AKHIR JIKA
        data.nama <- sensor_nama(username)
    AKHIR KUNCI
    KEMBALIKAN {masked_name: data.nama, score, time, risk_category}
AKHIR FUNGSI

// Rute POST /api/session/<sid>/save di app.py:
//     hasil <- simpan_hasil(sid, username)
//     tulis_log(username, hasil.score, hasil.time, hasil.risk_category)   // bagian 6
```

---

## 12. Pemeriksa file lokal (inspector.js)

Sumber: [tampilan/js/inspector.js](tampilan/js/inspector.js)

Semua pemeriksaan berjalan di browser. Isi file tidak diunggah ke server.

```text
PROSEDUR handleLiveFile(file)
    TAMPILKAN ukuran file (KB atau MB)

    // 1. Baca magic bytes (8 byte pertama)
    b <- 8 byte pertama file
    tanda_tangan <- "Dokumen Teks / Data Umum"
    JIKA b diawali 4D 5A          MAKA tanda_tangan <- "Program Windows (MZ)";  isMZ  <- BENAR
    SELAIN JIKA b diawali 7F 45 4C 46 MAKA tanda_tangan <- "Program Linux (ELF)"; isELF <- BENAR
    SELAIN JIKA b diawali FF D8 FF    MAKA tanda_tangan <- "Gambar JPEG"
    SELAIN JIKA b diawali 89 50 4E 47 MAKA tanda_tangan <- "Gambar PNG"
    SELAIN JIKA b diawali 25 50 44 46 MAKA tanda_tangan <- "Dokumen PDF"
    SELAIN JIKA b diawali 50 4B 03 04 MAKA tanda_tangan <- "Arsip ZIP / Office"
    ... (GIF, RAR, MP4, MKV, MP3)
    AKHIR JIKA

    // 2. Periksa ekstensi
    bagian       <- PISAH nama file berdasarkan "."
    ext_akhir    <- bagian terakhir (huruf kecil)
    ext_kedua    <- bagian kedua dari akhir (jika ada)
    EXT_PROGRAM  <- [exe, msi, bat, vbs, scr, sh, cmd, ps1, com, pif]
    EXT_UMPAN    <- [pdf, doc, docx, xls, xlsx, ppt, pptx, txt, jpg, png, mp4, zip, ...]

    is_ext_program  <- ext_akhir ∈ EXT_PROGRAM
    ekstensi_ganda  <- panjang(bagian) > 2 DAN is_ext_program DAN ext_kedua ∈ EXT_UMPAN
    program_tersembunyi <- (isMZ ATAU isELF) DAN BUKAN is_ext_program

    // 3. Tentukan status
    JIKA ekstensi_ganda ATAU program_tersembunyi MAKA
        status <- "BAHAYA"       // file menyamar, jangan dibuka
    SELAIN JIKA is_ext_program ATAU isMZ ATAU isELF MAKA
        status <- "PERHATIAN"    // installer jujur, pastikan dari situs resmi
    SELAIN ITU
        status <- "AMAN"         // isi cocok dengan ekstensi
    AKHIR JIKA
    TAMPILKAN status dan penjelasannya

    // 4. Hitung sidik jari SHA-256
    hash_file <- SHA256(seluruh isi file) dalam heksadesimal
    TAMPILKAN hash_file
    ATUR tautan VirusTotal ke "https://www.virustotal.com/gui/search/" + hash_file

    JIKA kolom hash resmi sudah diisi MAKA checkManualHashMatch()
AKHIR PROSEDUR


PROSEDUR checkManualHashMatch()
    hash_resmi <- HURUF_KECIL(POTONG(input pengguna))
    JIKA hash_resmi kosong MAKA KOSONGKAN hasil ; KELUAR
    JIKA belum ada file dipindai MAKA TAMPILKAN "Pilih berkas dulu" ; KELUAR

    JIKA hash_resmi = hash_file MAKA
        TAMPILKAN "COCOK 100% — file asli"
    SELAIN ITU
        TAMPILKAN "TIDAK COCOK — file kemungkinan rusak atau dimodifikasi"
    AKHIR JIKA
AKHIR PROSEDUR
```

---

## 13. Utilitas Linux: sha256sum, file, ls

Sumber: [core/linux_utils.py](core/linux_utils.py)

```text
FUNGSI validasi_path_aman(nama_file) -> (path_lengkap, nama)
    // Tolak, jangan dibersihkan diam-diam (cegah path traversal)
    JIKA nama_file bukan teks
       ATAU kosong ATAU panjang > 255
       ATAU nama_file ∈ {".", ".."}
       ATAU mengandung "/", "\" atau karakter NUL MAKA
        CATAT peringatan di log
        LEMPAR ValueError("Nama file tidak valid")
    AKHIR JIKA

    root <- PATH_ASLI("data/dummy_files")
    full <- PATH_ASLI(root + nama_file)         // symlink ikut di-resolve
    JIKA full tidak berada di dalam root MAKA
        LEMPAR ValueError("Nama file tidak valid")
    AKHIR JIKA
    JIKA full bukan file MAKA
        LEMPAR FileNotFoundError("File tidak ditemukan")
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
        engine <- "Python hashlib (fallback NON-Linux)"
    AKHIR JIKA

    KEMBALIKAN {file: nama, sha256: hash, engine}
AKHIR FUNGSI


FUNGSI jalankan_inspeksi_linux(nama_file) -> kamus
    (path, nama) <- validasi_path_aman(nama_file)

    JIKA sistem operasi = Linux MAKA
        mime <- JALANKAN ["file", "-b", "--mime-type", "--", path]
        perm <- 10 karakter pertama dari JALANKAN ["ls", "-l", "--", path]
    SELAIN ITU
        perm <- mode file dari os.stat
        mime <- KOSONG                          // tidak dikarang
    AKHIR JIKA

    // Bisa dieksekusi jika ada huruf x/s/t pada posisi izin eksekusi
    bisa_eksekusi <- perm[3] ∈ {x, s} ATAU perm[6] ∈ {x, s} ATAU perm[9] ∈ {x, t}

    KEMBALIKAN {file: nama, mime_linux: mime, permission_linux: perm,
                bisa_dieksekusi: bisa_eksekusi, engine}
AKHIR FUNGSI
```

Jika perintah Linux gagal, timeout, atau tidak tersedia, fungsi melempar `UtilitasLinuxError` dan API menjawab `503`. Nama file yang ditolak dijawab `400`.

---

## 14. Validasi kiriman dan batas per IP

Sumber: [backend/app/common/kiriman.py](backend/app/common/kiriman.py)

Skor dari `/api/submit-score` berasal dari browser, jadi server tidak langsung mempercayainya.

```text
FUNGSI validasi_skor(body) -> kamus
    skor <- body.score
    JIKA skor bukan bilangan bulat
       ATAU skor < 0 ATAU skor > 100
       ATAU skor MOD 5 ≠ 0 MAKA                // semua penalti kelipatan 5
        LEMPAR KirimanError("Skor tidak valid", 400)
    AKHIR JIKA

    waktu <- body.time
    JIKA waktu tidak berpola "M:SS" sampai "MMM:SS" MAKA
        LEMPAR KirimanError("Format waktu harus MM:SS", 400)
    AKHIR JIKA

    KEMBALIKAN {masked_name: sensor_nama(body.username), score: skor,
                time: waktu, risk_category: kategori_risiko(skor)}
AKHIR FUNGSI


FUNGSI validasi_feedback(body) -> kamus
    skor  <- validasi angka skor seperti di atas
    pesan <- sanitasi_teks_csv(body.message, 300)
    JIKA pesan kosong MAKA LEMPAR KirimanError("Pesan tidak boleh kosong", 400)
    KEMBALIKAN {user: sensor_nama(body.user), score: skor, message: pesan}
AKHIR FUNGSI


PROSEDUR cek_batas_kiriman(jenis)          // jenis ∈ {"skor", "feedback"}
    batas   <- SUBMIT_BATAS_PER_IP    (bawaan 5)
    jendela <- SUBMIT_JENDELA_DETIK   (bawaan 600 detik)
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
    AKHIR KUNCI

    JIKA BUKAN boleh MAKA
        LEMPAR KirimanError("Terlalu banyak kiriman. Coba lagi nanti.", 429)
    AKHIR JIKA
AKHIR PROSEDUR
```

---

## 15. Login admin dan penundaan percobaan

Sumber: [core/admin_auth.py](core/admin_auth.py)

Browser hanya mengirim `SHA-256(password)`. Server menyimpan hasil PBKDF2-SHA256 dari hash itu dengan salt acak, bukan password aslinya.

```text
FUNGSI buat_password_pertama(client_hash) -> boolean
    JIKA password sudah pernah dibuat MAKA KEMBALIKAN SALAH
    salt <- 16 byte acak (heksadesimal)
    hash <- PBKDF2_SHA256(client_hash, salt, 200000 iterasi)
    SIMPAN {salt, hash, iterasi} ke "data/admin_password.json" (penulisan atomik)
    KEMBALIKAN BENAR
AKHIR FUNGSI


FUNGSI cek_password(client_hash) -> boolean
    data <- BACA "data/admin_password.json"
    JIKA data tidak ada MAKA KEMBALIKAN SALAH
    hasil <- PBKDF2_SHA256(client_hash, data.salt, data.iterasi)
    KEMBALIKAN BANDINGKAN_WAKTU_KONSTAN(hasil, data.hash)   // cegah timing attack
AKHIR FUNGSI
```

Aturan penundaan login:

| Lapis | Salah ke- | Akibat |
|-------|-----------|--------|
| Per IP | 5 / 15 / 25 | Ditunda 30 detik / 5 menit / 1 jam |
| Per IP | 35 | IP itu wajib memakai password cadangan |
| Global | 50 / 100 | Semua IP ditunda 5 menit / 1 jam |
| Global | 150 | Login password ditutup untuk semua orang |

Hitungan kembali ke 0 setelah 24 jam tanpa percobaan salah, kecuali sudah mencapai batas "wajib password cadangan".

```text
FUNGSI rute_login(ip, password_hash) -> (body, kode_http)
    JIKA password belum pernah dibuat MAKA
        KEMBALIKAN ("Password admin belum dibuat", 409)
    AKHIR JIKA

    st <- status_kunci(ip)
    JIKA st.wajib_cadangan MAKA
        KEMBALIKAN ("Login ditutup. Gunakan password cadangan", 423)
    AKHIR JIKA

    JIKA password_hash bukan 64 heksadesimal ATAU BUKAN cek_password(password_hash) MAKA
        st <- catat_gagal_login(ip)               // naikkan hitungan IP & global
        JIKA st.wajib_cadangan MAKA
            KEMBALIKAN ("Login ditutup. Gunakan password cadangan", 423)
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
        LAKUKAN hal yang sama untuk hitungan global (tahap 50, 100)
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


FUNGSI rute_reset(ip, recovery_hash, hash_baru) -> (body, kode_http)
    JIKA ADMIN_RECOVERY_HASH belum diatur di .env MAKA KEMBALIKAN (pesan, 503)
    JIKA IP ini salah password cadangan ≥ 5x dalam 5 menit
       ATAU total salah ≥ 20x dalam 24 jam MAKA
        KEMBALIKAN ("Terlalu banyak percobaan", 429)
    AKHIR JIKA
    JIKA format hash tidak valid MAKA KEMBALIKAN ("Format hash tidak valid", 400)

    JIKA recovery_hash ≠ ADMIN_RECOVERY_HASH (perbandingan waktu konstan) MAKA
        catat_gagal_cadangan(ip)
        KEMBALIKAN ("Password cadangan salah", 401)
    AKHIR JIKA

    SIMPAN password baru dengan salt baru
    HAPUS semua hitungan salah & penundaan
    KEMBALIKAN ({logged_in: BENAR}, 200)
AKHIR FUNGSI
```

Setelah login, admin dapat membaca feedback, mengunduh CSV (`scores` atau `feedback`), dan mengosongkan data. Ketiga rute itu memeriksa `cek_sesi_admin()` lebih dulu dan menjawab `401` jika sesi sudah berakhir.
