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
8. [Ringkasan statistik dashboard](#8-ringkasan-statistik-dashboard)
9. [Simulasi di browser (game.js)](#9-simulasi-di-browser-gamejs)
10. [Halaman evaluasi akhir (result.js)](#10-halaman-evaluasi-akhir-resultjs)
11. [Sesi simulasi di server](#11-sesi-simulasi-di-server)
12. [Pemeriksa file lokal (inspector.js)](#12-pemeriksa-file-lokal-inspectorjs)
13. [Utilitas Linux: sha256sum, file, ls](#13-utilitas-linux-sha256sum-file-ls)
14. [Batas kiriman per IP](#14-batas-kiriman-per-ip)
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

Sumber: [backend/wsgi.py](../backend/wsgi.py), [backend/app/__init__.py](../backend/app/__init__.py) `create_app()`, [backend/app/config.py](../backend/app/config.py)

```text
PROGRAM FileMate                                   // python backend/wsgi.py
    MUAT konfigurasi dari .env (SECRET_KEY, batas kiriman, PROXY_COUNT, ...)   // config.py
    BUAT server Flask di http://127.0.0.1:5000
    SIAPKAN database SQLite data/filemate.db       // buat tabel scores & feedback bila belum ada
    JIKA PROXY_COUNT > 0 MAKA
        PASANG ProxyFix                            // baca IP asli di balik Nginx/Cloudflare
    AKHIR JIKA
    PASANG header keamanan pada setiap respons
        (X-Frame-Options = DENY, X-Content-Type-Options = nosniff, dll.)

    DAFTARKAN rute halaman statis
        "/"            -> arahkan ke /page/dashboard.html
        "/page/*"      -> file HTML
        "/tampilan/*"  -> file CSS & JavaScript
        "/image/*"     -> gambar

    DAFTARKAN rute API (blueprint)
        simulation/  : /api/session/start, /inspect, /decide, /hint, /finish,
                       /result, /save, /feedback, /api/inspect, /api/hash
        leaderboard/ : /api/leaderboard, /api/dashboard-stats
<<<<<<< HEAD
        admin/       : /api/admin/status, /setup, /login, /recovery, /reset, /logout,
=======
        admin/       : /api/admin/status, /login, /logout,
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
                       /feedback, /export/<jenis>, /clear/<jenis>

    JALANKAN server
AKHIR PROGRAM
```

Alur pengguna dari awal sampai akhir:

```text
1. Pengguna membuka dashboard dan memilih "Mulai Simulasi".
2. Pengguna mengisi nama agen (nama langsung ditampilkan dalam bentuk tersensor).
3. Server memilih 3 kasus acak: 1 SPOOFING, 1 HASH, 1 FATIGUE, dan mengirimnya
   ke browser TANPA kunci jawaban.
4. UNTUK SETIAP kasus:
       Tampilkan cerita, folder, dan daftar file.
       UNTUK SETIAP file:
           Pengguna memeriksa file (X-Ray Inspect / Cek SHA-256), opsional memakai hint.
           Pengguna memutuskan: BUKA atau HAPUS.
           Server menilai keputusan dan mengirim skor terbaru.
       Tampilkan ending (baik/buruk) dan pembahasan kasus dari server.
5. Server menghitung skor akhir. Tampilkan evaluasi: skor, kategori risiko, diagnosis, riwayat.
6. Simpan skor hitungan server ke leaderboard dengan nama tersensor (1x per sesi).
7. Pengguna boleh mengirim saran/masukan (1x per sesi).

Prinsipnya: browser hanya mengirim PILIHAN pemain ("file X dihapus"), tidak pernah
mengirim HASIL ("skor saya 100"). Kunci jawaban dan skor hanya ada di server.
```

---

## 3. Memilih dan mengacak skenario

Sumber: [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `muat_bank()`, `pilih_skenario()`, `versi_publik()`

```text
FUNGSI muat_bank() -> kamus
    KEMBALIKAN BACA JSON dari "data/skenario.json"
AKHIR FUNGSI


FUNGSI pilih_skenario() -> daftar
    bank <- muat_bank()

    terpilih <- daftar kosong
    UNTUK SETIAP kategori DALAM KATEGORI_SKENARIO:
        JIKA bank[kategori] tidak kosong MAKA
            soal <- PILIH ACAK satu elemen dari bank[kategori]
            TAMBAHKAN salinan(soal) ke terpilih   // salinan: bank asli tidak ikut berubah
        AKHIR JIKA
    AKHIR UNTUK

    ACAK urutan terpilih                       // urutan kasus tidak selalu sama
    UNTUK SETIAP sken DALAM terpilih:
        ACAK urutan sken.files                 // urutan file juga diacak
    AKHIR UNTUK

    KEMBALIKAN terpilih                        // 3 kasus: 1 SPOOFING, 1 HASH, 1 FATIGUE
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

Sumber: [backend/app/scoring/calculator.py](../backend/app/scoring/calculator.py) `nilai()`, `kategori_risiko()`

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

Sumber: [backend/app/common/sanitize.py](../backend/app/common/sanitize.py) `sensor_nama()`, `sanitasi_teks_csv()`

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

Sumber: [backend/app/leaderboard/repository.py](../backend/app/leaderboard/repository.py) `simpan_skor()`, `top_skor()`, [backend/app/leaderboard/routes.py](../backend/app/leaderboard/routes.py)

Data disimpan di tabel `scores` pada database SQLite `data/filemate.db`. Semua query memakai
parameter `?`, sehingga isi variabel tidak pernah dianggap sebagai perintah SQL.

```text
PROSEDUR simpan_skor(nama_anonim, skor, waktu, kategori)
    // nama_anonim sudah disensor oleh simpan_hasil() di bagian 11
    skor <- BATASI skor ke rentang 0..100

    JIKA kategori ∉ KATEGORI_RISIKO MAKA
        kategori <- kategori_risiko(skor)       // daftar putih: jangan percaya input
    AKHIR JIKA

    SIMPAN ke tabel scores:
        (nama_anonim, skor, waktu, kategori, cap_waktu())   // cap_waktu() = waktu WIB saat ini
AKHIR PROSEDUR


FUNGSI top_skor(limit = 6) -> daftar
    limit <- BATASI limit ke rentang 1..100

    baris <- AMBIL dari tabel scores
             URUT skor MENURUN,                 // skor tertinggi di atas
                  lalu waktu MENAIK,            // skor sama: yang lebih cepat lebih tinggi
                  lalu id MENAIK                // waktu sama: yang lebih dulu masuk
             BATAS limit baris

    hasil <- daftar kosong
    UNTUK SETIAP r DALAM baris:
        TAMBAHKAN {name: r.nama_anonim, score: r.skor,
                   time: r.waktu, risk: r.kategori_risiko} ke hasil
    AKHIR UNTUK
    KEMBALIKAN hasil
AKHIR FUNGSI


// Rute GET /api/leaderboard?limit=n (leaderboard/routes.py)
//     limit <- ke_int(n, bawaan 6, minimum 1, maksimum 50)   // "abc" -> 6
//     KEMBALIKAN top_skor(limit)                             // array JSON langsung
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
    pesan <- sanitasi_teks_csv(message, 300)          // bagian 5
    JIKA pesan kosong MAKA
        KEMBALIKAN 400 "Pesan masukan tidak boleh kosong."
    AKHIR JIKA

    ambil_hasil(sid)                     // sesi tidak ada -> 404, jatah kiriman tidak terpakai
    cek_batas_kiriman("feedback")        // bagian 14 (anti-spam) -> 429
    data <- ambil_data_feedback(sid)     // inisial & skor dari server; kedua kali -> 409

    COBA
        kode <- simpan_feedback(sanitasi_teks_csv(data.user, 10), data.score, pesan)
    JIKA GAGAL
        batalkan_feedback(sid)           // pemain boleh mencoba lagi
        LEMPAR ulang error
    AKHIR COBA

    KEMBALIKAN 201 {saved: BENAR, kode_responden: kode}
AKHIR FUNGSI
```

---

## 8. Ringkasan statistik dashboard

Sumber: [backend/app/leaderboard/routes.py](../backend/app/leaderboard/routes.py) `dashboard_stats()`, [backend/app/simulation/scenario.py](../backend/app/simulation/scenario.py) `ringkasan_bank()`, [backend/app/leaderboard/repository.py](../backend/app/leaderboard/repository.py) `statistik_skor()`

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

## 9. Simulasi di browser (game.js)

Sumber: [tampilan/js/game.js](../tampilan/js/game.js)

Browser tidak tahu file mana yang berbahaya. Setiap aksi dikirim ke server (bagian 11), lalu browser hanya menampilkan jawabannya.

### 9.1 Memulai sesi

```text
PROSEDUR initSandboxSession()
    // Cegah sesi hilang tanpa sengaja
    SAAT pengguna menekan F5 / Ctrl+R ATAU mengklik menu navbar:
        TAMPILKAN konfirmasi "Mulai ulang simulasi?"
    SAAT pengguna menutup tab tanpa menyelesaikan simulasi:
        TAMPILKAN peringatan browser

    MINTA nama agen (pratinjau nama tersensor ditampilkan langsung)
AKHIR PROSEDUR


PROSEDUR confirmStartAgentSession()
    nama <- isi input nama, atau "Anonim"
    SIMPAN nama di localStorage              // hanya untuk mengisi form & menyimpan skor

    respons <- KIRIM POST /api/session/start {username: nama}
    JIKA gagal MAKA
        TAMPILKAN pesan error di form ; KELUAR
    AKHIR JIKA

    sessionId <- respons.session_id
    SIMPAN sessionId di localStorage "filemate_session_id"
    UNTUK SETIAP (indeks, sken) DALAM respons.scenarios:   // tanpa isMalware, hint, ending
        sessionScenarios[indeks + 1] <- sken
    AKHIR UNTUK
    setScore(respons.current_score)                       // 100
    switchScenario(1)
    MULAI timer tampilan
AKHIR PROSEDUR
```

### 9.2 Memeriksa file

```text
PROSEDUR openXrayAnimated(idx)
    f <- file ke-idx pada kasus aktif
    JIKA bukti X-Ray file ini belum pernah diterima MAKA
        respons <- KIRIM POST /api/session/<sid>/inspect {file_id: f.id, tool: "xray"}
        f.isMalware     <- respons.is_threat
        f.payloadStatus <- respons.payload_status
    AKHIR JIKA
    f.inspected <- BENAR
    TAMPILKAN nama asli (realName), magic bytes, MIME, permission, dan cap
        "THREAT DETECTED" / "VERIFIED AUTHENTIC" sesuai bukti dari server
AKHIR PROSEDUR

PROSEDUR openHashAnimated(idx)
    f <- file ke-idx pada kasus aktif
    KIRIM POST /api/session/<sid>/inspect {file_id: f.id, tool: "hash"}   // hanya dicatat
    f.inspected <- BENAR
    TAMPILKAN hash file (f.hash) di samping hash resmi (f.expectedHash)
    JIKA ada hash resmi MAKA TAMPILKAN animasi segel cocok / tidak cocok
AKHIR PROSEDUR
```

### 9.3 Mengambil keputusan (inti permainan)

```text
PROSEDUR takeAction(idx, aksi)        // aksi ∈ {"OPEN", "QUARANTINE"}
    c <- kasus aktif
    f <- c.files[idx]
    JIKA f sudah diputuskan MAKA KELUAR

    // Prinsip Zero Trust: tidak boleh memutuskan tanpa memeriksa
    JIKA f.inspected = SALAH MAKA
        GOYANGKAN panel & TAMPILKAN pesan "Wajib inspeksi file dulu!"
        KELUAR dari prosedur              // keputusan tidak dikirim
    AKHIR JIKA

    respons <- KIRIM POST /api/session/<sid>/decide
                   {file_id: f.id, action: "open" jika OPEN, "delete" jika QUARANTINE}
    JIKA gagal MAKA TAMPILKAN pesan error ; KELUAR

    f.isMalware <- respons.is_malware
    setScore(respons.current_score)
    JIKA respons.scenario_done MAKA
        c.ending <- {teks ending, judul & isi pembahasan, tips} dari respons
    AKHIR JIKA

    JIKA respons.outcome = "malware_opened" MAKA
        f.status <- "INFECTED"            ; TAMPILKAN efek layar terinfeksi (-15 Pts)
    SELAIN JIKA respons.outcome = "false_alarm" MAKA
        f.status <- "FALSE_ALARM"         ; TAMPILKAN peringatan (-5 Pts)
    SELAIN JIKA aksi = "OPEN" MAKA
        f.status <- "OPENED_SAFE"
    SELAIN ITU
        f.status <- "QUARANTINED_CORRECT"
    AKHIR JIKA

    renderFiles()      // tombol file ini dikunci; jika semua file selesai -> tampilkan ending
AKHIR PROSEDUR
```

Tabel keputusan (dinilai server, lihat `hasil_keputusan()` di bagian 11):

| File sebenarnya | Aksi pengguna | Status | Penalti |
|-----------------|---------------|--------|---------|
| Malware | Buka | `INFECTED` | −15 |
| Aman | Buka | `OPENED_SAFE` | 0 |
| Malware | Hapus | `QUARANTINED_CORRECT` | 0 |
| Aman | Hapus | `FALSE_ALARM` | −5 |

Jenis ending yang ditampilkan: **buruk** jika ada malware dibuka, **peringatan** jika tidak ada malware dibuka tetapi ada file aman terhapus, **baik** jika semua keputusan benar.

### 9.4 Hint, skor, dan pindah kasus

```text
PROSEDUR showHint()
    c <- kasus aktif
    JIKA hint kasus ini belum pernah diminta MAKA
        respons <- KIRIM POST /api/session/<sid>/hint {scenario_id: c.id}
        c.hint  <- {author: respons.hint_author, text: respons.hint_text}
        setScore(respons.current_score)    // penalti -5 dihitung server, 1x per kasus
    AKHIR JIKA
    TAMPILKAN pesan hint dari c.hint.author
AKHIR PROSEDUR

PROSEDUR setScore(nilai)
    currentScore <- nilai                  // selalu dari server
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
        KIRIM POST /api/session/<sid>/finish     // server menghitung skor akhir
        ARAHKAN ke result.html
    AKHIR JIKA
AKHIR PROSEDUR
```

Jika server menjawab "sesi tidak ditemukan" (lebih dari 1 jam, atau server dinyalakan ulang), game menampilkan pesan dan tombol untuk memulai sesi baru.

---

## 10. Halaman evaluasi akhir (result.js)

Sumber: [tampilan/js/result.js](../tampilan/js/result.js)

```text
PROSEDUR initResultPage()
    sid <- BACA localStorage "filemate_session_id"
    JIKA sid kosong MAKA
        TAMPILKAN "Belum ada hasil simulasi" ; KELUAR
    AKHIR JIKA

    r <- KIRIM GET /api/session/<sid>/result         // dihitung server saat /finish
    JIKA gagal MAKA
        TAMPILKAN "Hasil tidak ditemukan atau kedaluwarsa, silakan main lagi" ; KELUAR
    AKHIR JIKA

    TAMPILKAN r.score + " / 100", r.risk_category (berwarna), dan r.time

    // Diagnosis: kelemahan yang paling utama ditampilkan
    JIKA r.mistakes.SPOOFING > 0 MAKA
        diagnosis <- "Masih rentan terkecoh penyamaran ekstensi ganda / header program."
    SELAIN JIKA r.mistakes.HASH > 0 MAKA
        diagnosis <- "Kurang teliti mencocokkan SHA-256 dengan checksum resmi."
    SELAIN JIKA r.mistakes.FATIGUE > 0 MAKA
        diagnosis <- "Ketelitian menurun saat memeriksa banyak file (Awareness Fatigue)."
    SELAIN ITU
        diagnosis <- "Luar biasa! Selalu memeriksa ekstensi, magic bytes, dan SHA-256."
    AKHIR JIKA
    TAMPILKAN diagnosis

    UNTUK SETIAP h DALAM r.history:
        TAMPILKAN "Kasus h.stage: h.file — h.note" (hijau jika benar, merah jika salah)
    AKHIR UNTUK

    JIKA r.saved MAKA
        TAMPILKAN "Skor telah tercatat di Papan Peringkat"
    SELAIN ITU
        saveScoreToLeaderboard()
    AKHIR JIKA
AKHIR PROSEDUR


PROSEDUR saveScoreToLeaderboard()
    respons <- KIRIM POST /api/session/<sid>/save {username: nama dari localStorage}
    JIKA berhasil ATAU kode 409 (sudah tersimpan) MAKA
        TAMPILKAN "Skor Agen <nama tersensor> telah tercatat"
    SELAIN ITU
        TAMPILKAN pesan error dari server (mis. batas kiriman per IP)
    AKHIR JIKA
AKHIR PROSEDUR


PROSEDUR submitUserFeedback()
    pesan <- isi textarea, buang < dan >
    JIKA pesan kosong MAKA ARAHKAN ke index.html ; KELUAR

    respons <- KIRIM POST /api/session/<sid>/feedback {message: pesan}
    // inisial & skor TIDAK dikirim browser: server mengambilnya dari sesi
    JIKA berhasil MAKA
        ARAHKAN ke index.html
    SELAIN ITU
        TAMPILKAN pesan error, form tetap terbuka agar pesan tidak hilang
    AKHIR JIKA
AKHIR PROSEDUR
```

---

## 11. Sesi simulasi di server

Sumber: [backend/app/simulation/service.py](../backend/app/simulation/service.py)

Bagian ini dipanggil oleh game.js (bagian 9) dan result.js (bagian 10). Kunci jawaban dan skor hanya ada di server, sehingga tidak bisa dicontek atau diubah lewat DevTools.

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
                       urutan_keputusan: [], diperiksa: himpunan kosong,
                       impulsif: 0, hint: himpunan kosong}
    AKHIR KUNCI

    KEMBALIKAN {session_id: sid, current_score: 100,
                scenarios: versi_publik(setiap skenario)}
AKHIR FUNGSI


FUNGSI periksa(sid, file_id, alat) -> kamus      // alat ∈ {"xray", "hash"}
    JIKA alat ∉ {"xray", "hash"} MAKA LEMPAR Error("Alat tidak valid", 400)
    KUNCI sesi
        data <- _sesi[sid]          (LEMPAR Error 404 jika tidak ada)
        info <- data.file[file_id]  (LEMPAR Error 404 jika tidak ada)
        TAMBAHKAN file_id ke data.diperiksa      // dicatat server, bukan kata browser
    AKHIR KUNCI

    hasil <- {file_id, tool: alat, inspected: BENAR}
    JIKA alat = "xray" MAKA
        // bukti forensik hanya untuk file YANG DIPERIKSA, bukan semua file di awal
        TAMBAHKAN {is_threat: info.isMalware, payload_status: info.payloadStatus} ke hasil
    AKHIR JIKA
    KEMBALIKAN hasil
AKHIR FUNGSI


FUNGSI putuskan(sid, file_id, aksi) -> kamus
    JIKA aksi ∉ {"open", "delete"} MAKA LEMPAR Error("Aksi tidak valid", 400)

    KUNCI sesi
        data <- _sesi[sid]          (LEMPAR Error 404 jika tidak ada)
        info <- data.file[file_id]  (LEMPAR Error 404 jika tidak ada)
        JIKA file_id sudah ada di data.keputusan MAKA
            LEMPAR Error("Keputusan sudah dikunci", 409)
        AKHIR JIKA

        data.keputusan[file_id] <- aksi
        TAMBAHKAN file_id ke data.urutan_keputusan
        JIKA file_id ∉ data.diperiksa MAKA data.impulsif <- data.impulsif + 1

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

// Rute POST /api/session/<sid>/save (simulation/routes.py):
//     ambil_hasil(sid)                    // sesi tidak ada -> 404
//     cek_batas_kiriman("skor")           // bagian 14 (anti-spam)
//     hasil <- simpan_hasil(sid, username)
//     simpan_skor(hasil.masked_name, hasil.score, hasil.time, hasil.risk_category)   // bagian 6
//
// Rute POST /api/session/<sid>/feedback: lihat feedback_sesi() di bagian 7.
```

---

## 12. Pemeriksa file lokal (inspector.js)

Sumber: [tampilan/js/inspector.js](../tampilan/js/inspector.js)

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
        engine <- "Python hashlib (fallback NON-Linux)"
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

Skor tidak bisa dipalsukan karena dihitung server (bagian 11). Batas ini mencegah bot memainkan sesi berulang-ulang untuk membanjiri leaderboard atau feedback. Dipanggil oleh `POST /api/session/<sid>/save` (jenis `"skor"`) dan `POST /api/session/<sid>/feedback` (jenis `"feedback"`).

```text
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

Endpoint lama `/api/submit-score` dan `/api/submit-feedback`, yang menerima skor dari browser, sudah dihapus.

---

## 15. Login admin dan penundaan percobaan

Sumber: [backend/app/admin/auth.py](../backend/app/admin/auth.py) (logika), [backend/app/admin/routes.py](../backend/app/admin/routes.py) (rute)

<<<<<<< HEAD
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
=======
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
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
    hasil <- PBKDF2_SHA256(client_hash, data.salt, data.iterasi)
    KEMBALIKAN BANDINGKAN_WAKTU_KONSTAN(hasil, data.hash)   // cegah timing attack
AKHIR FUNGSI
```

Aturan penundaan login:

| Lapis | Salah ke- | Akibat |
|-------|-----------|--------|
| Per IP | 5 / 15 / 25 | Ditunda 30 detik / 5 menit / 1 jam |
<<<<<<< HEAD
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
=======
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
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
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
<<<<<<< HEAD
        LAKUKAN hal yang sama untuk hitungan global (tahap 50, 100)
=======
        global.gagal <- global.gagal + 1
        JIKA global.gagal kelipatan 50 MAKA
            global.terkunci_sampai <- WAKTU_SEKARANG + (5 menit JIKA global.gagal = 50, SELAIN ITU 1 jam)
        AKHIR JIKA
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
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
<<<<<<< HEAD


FUNGSI rute_reset(ip, recovery_hash, hash_baru) -> (body, kode_http)
    JIKA ADMIN_RECOVERY_HASH belum diatur di .env MAKA KEMBALIKAN (pesan, 503)
    JIKA IP ini salah password cadangan ≥ 5x dalam 5 menit
       ATAU total salah ≥ 20x dalam 24 jam MAKA
        KEMBALIKAN ("Terlalu banyak percobaan", 429)
    AKHIR JIKA
    JIKA format hash tidak valid MAKA KEMBALIKAN ("Format hash tidak valid", 400)

    JIKA PBKDF2(recovery_hash, salt_env) ≠ hash di ADMIN_RECOVERY_HASH (perbandingan waktu konstan) MAKA
        catat_gagal_cadangan(ip)
        KEMBALIKAN ("Password cadangan salah", 401)
    AKHIR JIKA

    SIMPAN password baru dengan salt baru
    HAPUS semua hitungan salah & penundaan
    KEMBALIKAN ({logged_in: BENAR}, 200)
AKHIR FUNGSI
=======
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
```

Setelah login, admin dapat membaca feedback, mengunduh CSV (`scores` atau `feedback`), dan mengosongkan data. Ketiga rute itu memeriksa `cek_sesi_admin()` lebih dulu dan menjawab `401` jika sesi sudah berakhir.
