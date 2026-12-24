# TODO data dan skenario untuk Rohit

Selama fase UI, Fardan menulis draf semua teks layar mengikuti Figma. Draf itu disimpan sementara di `tampilan/js/data_tampilan_sementara.js`, dengan tanda "SEMENTARA — pindah ke skenario.json".

Tugas Rohit:
- memfinalkan teks itu: cek alur cerita, gaya bahasa, dan kecocokan dengan skenario;
- memindahkannya ke data.

Kaysan yang menyiapkan sisi server (lihat [TODO-backend-kaysan.md](TODO-backend-kaysan.md) item 7, 8, 10). Fardan yang mengubah UI supaya membaca data baru.

Aturan data yang tetap berlaku:
- Semua dummy. Alamat memakai `.example`.
- Tidak ada password, OTP, token, data keuangan asli, atau nama orang sungguhan.
- Peserta disamarkan sebagai `peserta-001` dan seterusnya.
- ID file yang sudah ada jangan diganti, karena dipakai di tes, `service.py`, dan UI:

  | Kasus | ID file |
  | --- | --- |
  | Kantor (`email_kantor_01`) | `ek1_f1`–`ek1_f5` |
  | Halte (`chat_undangan_01`) | `cu1_f1`, `cu1_f2` |
  | Kamar (`browser_tutorial_01`) | `bt1_f1`, `bt1_f2` |

- Setelah `skenario.json` berubah, jalankan `python data/buat_dummy.py`, lalu `python -m unittest discover -s tests`.

| Item | Isi | Bareng siapa | Prioritas |
| --- | --- | --- | --- |
| 1 | Pindahkan teks tampilan ke `skenario.json` | Kaysan, Fardan | Tinggi (sepakati nama field dulu) |
| 7 | Data Kamar yang belum cocok dengan Figma | | Tinggi, cepat |
| 2 | Cek realisme skenario dan referensi kasus nyata | | Sedang |
| 3 | Dokumen skenario ancaman | | Sedang (bahan laporan) |
| 4 | File dummy untuk uji Linux | Yazid | Sedang |
| 5 | Contoh file dan link untuk FileMate Check | Fardan | Rendah |
| 6 | Format data uji pengguna | Semua | Sedang, sebelum uji pengguna |

## 1. Pindahkan teks tampilan ke `skenario.json`

**Kebutuhan:** semua teks cerita dan teks kasus di `data_tampilan_sementara.js` pindah ke data, supaya:
- Rohit bisa mengubah cerita tanpa menyentuh kode;
- teks yang bisa membocorkan jawaban disimpan di server.

**File:** `data/skenario.json`. Sumber drafnya: `tampilan/js/data_tampilan_sementara.js`.

**Usulan pembagian teks.** Tiga lapis, ditambah satu yang tetap di JS:

| Lapis | Isi | Disimpan di | Dikirim ke browser |
| --- | --- | --- | --- |
| A. Isi kasus | Tempat, benda di peta, kontak, isi dokumen, pesan akibat, teks penutup | `workspace` tiap skenario (field baru), dan `isi` di tiap file | Saat `start`, karena isinya sama untuk file aman maupun jebakan |
| B. Teks setelah keputusan | Teks yang hanya muncul setelah pemain memutuskan dan bisa membocorkan file mana yang jebakan | `workspace.setelahKeputusan` | Hanya lewat respons `decide` atau `leave`. Kaysan menambahkannya ke `FIELD_RAHASIA_WORKSPACE`. |
| C. Teks umum | Layar nama, prolog P1–P6, jadwal, petunjuk peta, dialog keluar dan mulai ulang, layar "7 Hari selesai" | Bagian `umum` (lihat catatan di bawah) | Saat halaman dimuat atau saat `start` |
| Tetap di JS | Koordinat (`kotak`, `titik`), nama file gambar, label tombol dan aplikasi, teks yang berupa fungsi (misalnya `` n => `Bus · ${n} menit lagi` ``) | `tampilan/js/` | Langsung |

**Catatan teks umum (lapis C).**
- `skenario.json` sekarang berbentuk `{"FATIGUE": [...], "SPOOFING": [...], "HASH": [...]}`.
- Kalau ditambah key `umum` di level atas, `ringkasan_bank()` di `scenario.py` dan tes di `test_sinkron_frontend.py` (baris sekitar 270 dan 316) akan error, karena semua key dianggap daftar skenario.
- Pilihan:
  - **(a, usulan)** Tetap di `skenario.json` dengan key `umum`. Kaysan mengubah `ringkasan_bank()` dan dua tes itu supaya cuma membaca key di `KATEGORI`. Datanya tetap satu file.
  - **(b)** File terpisah `data/teks_umum.json`. Tidak ada yang rusak, tapi file data jadi dua dan Kaysan tetap perlu cara mengirimnya ke browser.
- Keputusannya ada di tim.

**Usulan field per kasus.** Nama field memakai camelCase bahasa Indonesia, sama dengan field yang sudah ada (`filePenipu`, `kasusNyata`). Field yang **sudah ada** tidak diubah:

| Kasus | Field yang sudah ada |
| --- | --- |
| Kantor | `jenis`, `waktu`, `desakan`, `email`, `kasusNyata` |
| Halte | `jenis`, `waktu`, `kontak`, `filePenipu`, `fileAsli`, `kasusNyata` |
| Kamar | `jenis`, `waktu`, `video`, `situs`, `unduhan`, `desakan`, `kasusNyata` |

### Kantor (`email_kantor_01`)

```json
"workspace": {
  "jenis": "email",
  "waktu": "Senin, 08.10",
  "tempat": {
    "nama": "Kantor",
    "tugas": "Rapikan email sebelum rapat jam 10",
    "benda": [
      {"id": "catatan", "label": "Catatan di meja", "teks": "Email Bu Dewi: dewi@sinarjaya.example"},
      {"id": "sop", "label": "SOP di dinding", "teks": "Ragu sama lampiran? Telepon IT ekstensi 112"},
      {"id": "amplop", "label": "Amplop", "teks": "Amplop dari kurir: Tagihan bulan Oktober · PT Mitra Niaga"}
    ]
  },
  "bukuKontak": [
    {"nama": "Bu Dewi", "isi": "dewi@sinarjaya.example"},
    {"nama": "PT Mitra Niaga", "isi": "tagihan@mitraniaga.example"},
    {"nama": "Bagian IT", "isi": "Telepon ekst. 112"}
  ],
  "pesanKantor": ["Bu Dewi", "Andi", "HRD", "Bagian IT"],
  "telepon": [{"nama": "Bagian Keuangan", "ekst": "204"}],
  "balasanLapor": {"judul": "Dilaporkan ke Bagian IT", "teks": "\"Makasih, kami cek dulu ya.\""},
  "akibat": {
    "pesan": [
      {"dari": "Andi", "teks": "File laporan di folder bersama kok nggak bisa dibuka?"},
      {"dari": "HRD", "teks": "Semua file kami tiba-tiba berubah nama jadi .locked"},
      {"dari": "Bagian IT", "teks": "Jangan buka lampiran apa pun dulu. Kami cek semua komputer."}
    ]
  },
  "rapat": {"waktu": "Senin, 10.00"},
  "penutup": {
    "bahaya": "Lampiran itu sempat dibuka.",
    "awal": "Kamu ke ruang rapat lebih dulu."
  }
}
```

Isi dokumen dipindah dari `kantor.dokumen` (sekarang memakai `shownName` sebagai key) ke tiap file, dengan key ID file:

```json
{"id": "ek1_f4", "shownName": "Tagihan_Jatuh_Tempo.pdf", "isi": ["Tagihan PT Mitra Niaga", "Jatuh tempo hari ini"], "...": "field lain tetap"}
```

**Wajib:** kelima file punya `isi`, termasuk jebakan. Kalau cuma file aman yang punya isi, browser bisa menebak jawabannya.

Catatan Kantor:
- Koordinat benda (`kotak`, `titik`) tetap di JS, dicocokkan lewat `id` benda.
- Kalimat seperti "lampiran belum kamu putuskan…" menunggu keputusan tim soal skor keluar lebih awal (TODO Kaysan item 2).

### Halte (`chat_undangan_01`)

```json
"workspace": {
  "jenis": "chat",
  "waktu": "Senin, 16.10",
  "tempat": {
    "nama": "Halte",
    "tugas": "HP kamu bergetar.",
    "benda": [{"id": "jadwal_bus", "label": "Papan jadwal bus", "teks": "Jadwal: bus datang 5 menit lagi."}]
  },
  "busMenit": 3,
  "bukuKontak": [
    {"nama": "Ibu", "isi": "Tersimpan"},
    {"nama": "Rina", "isi": "+62 812-xxxx-2233 · 2 grup yang sama"},
    {"nama": "Grup Keluarga", "isi": "12 anggota"}
  ],
  "undangan": {"judul": "Undangan Pernikahan", "nama": "Rina & Dimas", "isi": "Sabtu, 10.00 · Gedung Serbaguna Melati"},
  "dialogPasang": {"judul": "Pasang aplikasi ini?", "teks": "Aplikasi ini berasal dari luar toko aplikasi resmi dan meminta izin membaca SMS dan kontak."},
  "tagih": "Undangannya udah dibuka belum? Dibuka sekarang ya",
  "akibat": {
    "kontak": "ibu",
    "banner": "Akun chat kamu masuk di perangkat lain",
    "pesan": [
      {"saya": true, "teks": "Ma, aku lagi butuh transfer 2 juta sekarang. Nanti aku ganti ya"},
      {"teks": "Nak, ini beneran kamu? Kok tumben"},
      {"teks": "Ibu telepon nggak diangkat"}
    ]
  },
  "setelahKeputusan": {
    "rinaPeringatan": ["Eh, ada yang pakai namaku buat nyebar undangan palsu. Jangan dibuka ya!", "Yang asli ini"],
    "rinaMakasih": "Makasih udah nanya dulu ya. Aku ingetin yang lain juga"
  },
  "penutup": {
    "bahaya": "Undangan itu sempat dipasang.",
    "awal": "Kamu naik bus lebih dulu."
  }
}
```

**Penting:** sekarang `rinaPeringatan` sudah ada di browser sejak halaman dimuat. Pemain yang membuka kode halaman bisa tahu undangan dari nomor baru itu palsu. Setelah pindah ke `setelahKeputusan`, teks ini hanya dikirim server setelah `cu1_f1` diputuskan.

### Kamar (`browser_tutorial_01`)

```json
"workspace": {
  "jenis": "browser",
  "waktu": "Senin, 22.40",
  "tempat": {
    "nama": "Kamar",
    "tugas": "Video liburan tinggal diekspor.",
    "benda": [
      {"id": "poster", "label": "Poster channel", "teks": "Channel kamu: 1.204 subscriber."},
      {"id": "catatan", "label": "Catatan di dinding", "teks": "Catatan di dinding: \"Upload video liburan sebelum Rabu!\""}
    ]
  },
  "editor": {"judul": "EditVideo Gratis · Video liburan.mp4", "terkunci": "Watermark tetap ada · fitur premium terkunci", "diekspor": "Video diekspor · watermark kecil di pojok"},
  "promo": {"judul": "Hapus watermark & buka fitur premium"},
  "pencarian": {
    "saran": ["aplikasi edit video gratis", "aplikasi edit video full version", "aplikasi edit video tanpa watermark"],
    "jumlah": "Sekitar 1.240.000 hasil",
    "resmi": {"judul": "EditVideo · Edit video liburan langsung dari laptop", "ket": "Unduh EditVideo Gratis atau Pro dari situs resmi."},
    "lain": {"alamat": "unduh-gratis.example", "judul": "EditVideo Pro full version gratis, tanpa watermark", "ket": "Unduh cepat, tanpa daftar."}
  },
  "terpasang": {"judul": "EditVideo Gratis terpasang", "teks": "Video bisa diekspor, watermark kecil tetap ada di pojok."},
  "akibat": {
    "notif": [
      {"dari": "NontonIn", "waktu": "2 menit lalu", "teks": "Kata sandi akun kamu baru saja diubah"},
      {"dari": "NontonIn", "waktu": "1 menit lalu", "teks": "Login baru dari perangkat yang nggak dikenal"},
      {"dari": "Channel kamu", "waktu": "baru saja", "teks": "Video baru diunggah: \"Cara pasang EditVideo Pro gratis, semua fitur kebuka\""}
    ]
  },
  "penutup": {
    "bahaya": "Pemasang itu sempat dijalankan.",
    "awal": "Kamu menutup laptop lebih dulu."
  }
}
```

Teks yang berupa fungsi tetap di JS: alamat pencarian, langkah video, teks banding kode, dan teks catat.

### Teks umum (lapis C)

```json
"umum": {
  "nama": {"judul": "...", "tombol": "Mulai hari", "kosong": "..."},
  "prolog": [
    {"id": "kamar", "teks": "..."},
    {"id": "alarm", "jam": "06.45", "pilihan": ["Tunda", "Matikan"]},
    {"id": "jadwal", "kartu": [{"jam": "08.10", "tempat": "Kantor"}, {"jam": "16.10", "tempat": "Halte"}, {"jam": "22.40", "tempat": "Kamar"}]},
    {"id": "jembatan", "dari": "06.50", "ke": "08.10"},
    {"id": "notifikasi", "teks": "..."}
  ],
  "petunjukAwal": {"judul": "Klik benda yang ada titiknya", "teks": "Petunjuk ini cuma muncul sekali."},
  "keluarKasus": {"judul": "...", "teks": "..."},
  "keluarSimulasi": {"judul": "...", "teks": "..."},
  "selesai": {"judul": "7 Hari selesai", "teks": "..."}
}
```

Isi `"..."` disalin dari `data_tampilan_sementara.js`, lalu difinalkan.

**Langkah kerja:**
1. Sepakati nama field dengan Kaysan dan Fardan. Tulis hasilnya di sini dan coret yang batal.
2. Kerjakan satu kasus dulu (usulan: Halte, karena paling kecil). Kaysan menyesuaikan field rahasia, Fardan menyesuaikan UI, lalu tes.
3. Lanjut ke Kantor, Kamar, dan teks umum.
4. Hapus teks dari `data_tampilan_sementara.js` hanya setelah UI sudah membaca dari server. Itu tugas Fardan.

**Layar:** semua layar simulasi, dari layar nama sampai "7 Hari selesai".

## 2. Cek realisme skenario dan referensi kasus nyata

**Kebutuhan:**
- Ketiga skenario harus masuk akal untuk orang awam.
- Kartu "Ini pernah terjadi" harus memakai berita yang benar-benar ada.

**File:** `data/skenario.json` (`workspace.kasusNyata`)

| Kasus | Sumber sekarang | Yang dicek |
| --- | --- | --- |
| Kantor | Gizmologi: kampanye email pajak, lebih dari 1.600 email, "awal 2026" | Tahun, angka, dan URL masih bisa dibuka |
| Halte | Metro TV: nasabah di Malang rugi sekitar Rp1,4 miliar karena undangan APK, Mei 2023 | Angka, bulan, dan URL |
| Kamar | CNN Indonesia 2021: malware pencuri password lewat video YouTube | URL dan ringkasan |

- [ ] Buka ketiga URL. Cocokkan tanggal, angka, dan kalimat ringkasan.
- [ ] Siapkan 1–2 referensi cadangan per kasus untuk laporan: berita nasional, rilis resmi bank atau BSSN, atau laporan vendor keamanan. Catat judul, media, tanggal, dan URL.
- [ ] Cek apakah alur tiap kasus wajar. Contoh: apakah email kantor biasanya memang datang dengan lampiran `.pdf.exe`, dan apakah undangan APK masih jadi modus umum.
- [ ] Catat usulan perubahan cerita di sini dulu sebelum mengubah `skenario.json`.

Contoh format referensi:

```json
"kasusNyata": {"teks": "...", "sumber": "Metro TV", "url": "https://...", "tanggal": "2023-05"}
```

`tanggal` adalah field baru yang opsional. Sepakati dulu dengan Kaysan, karena `kasusNyata` termasuk field rahasia.

## 3. Dokumen skenario ancaman

**Kebutuhan:** satu dokumen untuk laporan yang menjelaskan tiap kasus:
- tanda-tanda yang bisa dicek pemain;
- aturan mana yang cocok untuk tiap file.

**File:** dokumen baru `docs/SKENARIO-ANCAMAN.md`.

**Isi yang diusulkan:**
- Empat aturan dan bobotnya dari `calculator.py`. Hasilnya cocok, tidak, atau belum bisa dibuktikan. Kategori: sedang mulai skor 2, tinggi mulai skor 4.

  | Aturan | Bobot | Kapan cocok |
  | --- | --- | --- |
  | Sumber | 2 | Pengirim atau situs beda dengan sumber resmi |
  | Jenis file | 4 | File aplikasi (`.exe`, `.apk`, dan sejenisnya) yang mengaku dokumen |
  | Checksum | 4 | Kode SHA-256 beda dengan kode resmi. Kalau tidak ada kode resmi: belum bisa dibuktikan. |
  | Konteks | 1 | Ada desakan, misalnya "jatuh tempo hari ini" atau "matikan antivirus" |

- Tabel per file, hasil hitungan `nilai_risiko_file()` dari data sekarang:

  | File | Tampil sebagai | Sumber | Jenis | Checksum | Konteks | Skor | Kategori |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | `ek1_f1` | Daftar_Berkas_Rapat.pdf | tidak | tidak | belum bisa | cocok | 1 | Rendah |
  | `ek1_f2` | Formulir_Data_Karyawan.docx | tidak | tidak | belum bisa | tidak | 0 | Rendah |
  | `ek1_f3` | Laporan_Penjualan.xlsx | tidak | tidak | belum bisa | tidak | 0 | Rendah |
  | `ek1_f4` | Tagihan_Jatuh_Tempo.pdf | cocok (`mitranlaga` vs `mitraniaga`) | cocok | belum bisa | cocok | 7 | Tinggi |
  | `ek1_f5` | Revisi_Rapat.pdf | cocok (`suratku.example` vs `sinarjaya.example`) | cocok | belum bisa | cocok | 7 | Tinggi |
  | `cu1_f1` | Undangan…apk | cocok (nomor baru vs kontak Rina) | cocok | belum bisa | cocok | 7 | Tinggi |
  | `cu1_f2` | Undangan…pdf | tidak | tidak | belum bisa | tidak | 0 | Rendah |
  | `bt1_f1` | Setup_EditVideo_Pro.exe | cocok (`unduh-gratis.example`) | tidak | cocok | cocok | 7 | Tinggi |
  | `bt1_f2` | Setup_EditVideo_Gratis.exe | tidak | tidak | tidak | tidak | 0 | Rendah |

- Per kasus:
  - tanda yang terlihat di layar dan di mana letaknya (misalnya catatan di meja berisi alamat asli Bu Dewi);
  - pelajaran utama;
  - kasus nyata dari item 2.
- Batasan: ini simulasi. File dummy tidak berbahaya, dan aturan ini alat bantu, bukan antivirus.

Kalau isi `skenario.json` berubah, tabel di atas dihitung ulang. Tes `test_skor_tiap_file_di_skenario` ikut memeriksanya.

## 4. File dummy untuk uji Linux (bersama Yazid)

**Kebutuhan:** file contoh di server Linux supaya `GET /api/inspect?file=` dan `GET /api/hash?file=` bisa didemokan ke dosen. Hasil `file --mime-type`, izin, dan `sha256sum` harus sesuai data.

**File:** `data/dummy_files/` dan `data/buat_dummy.py`.

**Sekarang:** ada 9 file yang cocok dengan `realName` dan `hash` di `skenario.json`. `buat_dummy.py` membuat isinya dari `magicBytes`, mengatur izin 755 untuk file aplikasi dan 644 untuk dokumen, lalu menulis hash ke `skenario.json`.

- [ ] Di Linux, bareng Yazid:

  ```bash
  python3 data/buat_dummy.py
  cd data/dummy_files
  file --mime-type *
  ls -l
  sha256sum *
  ```

  Cocokkan hasilnya dengan `mime`, `perm`, dan `hash` di `skenario.json`.
- [ ] Kalau perlu file tambahan untuk demo, cuma pakai **file aman dengan ekstensi menipu**. Contoh:
  - `Foto_Liburan.jpg` yang isinya teks biasa;
  - `Laporan.pdf.exe` yang isinya cuma header PE tanpa kode jalan.
- [ ] **Jangan** memakai malware asli.
- [ ] File uji EICAR **boleh**, tapi khusus untuk uji tahap 3 (item 15) dan dengan aturan ketat:
  - selalu di dalam ZIP;
  - disimpan di luar repo, misalnya di server atau di folder laptop uji yang dikecualikan antivirus;
  - **tidak pernah di-commit** ke repo, karena antivirus di laptop tim akan menghapus atau mengunci repo.

  Di repo, demo arsip EICAR cukup memakai data contoh `Materi_Rapat.zip` di `inspector.js`.
- [ ] Nama file dengan karakter kontrol atau RTL override (U+202E) memang ditolak `validasi_path_aman()`. Kalau mau mendemokan penolakan itu, pakai tes yang sudah ada, jangan dengan menambah file.
- [ ] Perbarui perintah demo di `docs/PANDUAN_TIM.md`. Perintah lama masih memakai `Kupon_Belanja_Gratis.pdf.exe` dan `Aplikasi_Edit_Video_Pro.zip`, yang sudah dihapus.

Contoh tambahan di `skenario.json` kalau ada file demo baru di luar kasus:

```json
{"id": "demo_f1", "shownName": "Foto_Liburan.jpg", "realName": "Foto_Liburan.jpg", "realExt": ".jpg", "magicBytes": "teks biasa", "mime": "text/plain", "perm": "-rw-r--r--", "isMalware": false}
```

Tanya Kaysan dulu: file demo yang tidak ada di skenario mana pun mungkin cukup ditaruh di folder tanpa masuk `skenario.json`.

## 5. Contoh file dan link untuk FileMate Check

**Kebutuhan:** FileMate Check di Beranda punya data contoh yang bisa dicoba pengunjung. Data ini perlu dirapikan dan dibuat konsisten dengan skenario.

**File:**
- Datanya di `tampilan/js/inspector.js` (`CONTOH_FILE`, `CONTOH_LINK`). File ini milik Fardan, jadi Rohit menyiapkan isinya dan Fardan yang memasang.
- Kalau ada file contoh yang bisa diunduh untuk dicoba, taruh di folder baru, misalnya `data/contoh_cek/`. Sepakati dengan Yazid, karena folder `data/` tidak disajikan Nginx.

**Sekarang:**

| Jenis | Contoh yang ada |
| --- | --- |
| File | `materi` (Materi_Rapat.zip, berisi PDF dan program `.com`, demo EICAR), `undangan` (Undangan_Pernikahan.pdf, isinya APK), `editvideo` (79 MB, untuk pesan "terlalu besar") |
| Link | `mitranlaga.example` (beda satu huruf dengan `mitraniaga.example`), `editvideo.example` |
| Daftar merek untuk "mirip merek" | `MEREK_CONTOH` di `inspector.js`: `mitraniaga.example`, `editvideo.example`, `nontonin.example`, `sinarjaya.example` |

Setiap contoh sekarang punya tiga bagian: hasil tahap 1, jawaban tahap 2 (reputasi), dan jawaban tahap 3 (pindai atau sandbox). Bentuk jawabannya mengikuti contoh respons di daftar tugas Kaysan item 20 dan 21.

- [ ] Usulkan 3–5 contoh file dan 3–5 contoh link, yang aman dan yang mencurigakan. Semua alamat `.example`.
- [ ] Tiap contoh disertai fakta (jenis asli, kode, asal) dan alasan singkat. Jangan menulis vonis "aman" untuk file sungguhan.
- [ ] **Daftar merek final** pengganti `MEREK_CONTOH`: 10–20 domain `.example` yang mewakili merek di skenario (bank, kantor, toko, layanan video). Satu baris per domain, plus nama mereknya.
- [ ] Tiap contoh link disertai **hasil yang diharapkan** untuk tiap tahap:

  ```json
  {"link": "https://mitraniaga-promo.example/x?ref=1", "dicek": "mitraniaga-promo.example/x",
   "tahap1": {"miripMerek": "mitraniaga.example", "ciriTeknis": [], "level": "tinggi"},
   "tahap2": {"dilaporkan": false, "umurHari": null}}
  ```

Contoh usulan link:

```json
{"link": "https://editvideo.example/unduh", "asal": "Ketik sendiri", "catatan": "Situs resmi di skenario Kamar"}
{"link": "https://unduh-gratis.example/editvideo-pro", "asal": "Deskripsi video", "catatan": "Bukan situs pembuatnya, menawarkan versi Pro gratis"}
{"link": "https://bit.example/undangan-rina", "asal": "Chat dari nomor baru", "catatan": "Link pendek, tujuannya tidak kelihatan"}
```

## 6. Format data uji pengguna

**Kebutuhan:** hasil uji pengguna bisa dipakai di laporan tanpa data pribadi.

**File:** usulan `docs/uji-pengguna/ringkasan.csv`, hanya berisi data yang sudah disamarkan. Catatan mentah, rekaman, dan formulir persetujuan **tidak** masuk repo.

**Aturan:**
- Kode peserta `P01`, `P02`, dan seterusnya. Kode ini terpisah dari `peserta-001` di papan peringkat.
- Tanpa nama, nomor HP, email, atau foto.
- Umur dan latar belakang memakai rentang, bukan angka pasti.
- Persetujuan peserta dicatat di luar repo.

Contoh kolom:

```csv
kode,tanggal,perangkat,rentang_umur,kenal_istilah_teknis,skor,label,lama_main_menit,kasus_sulit,tanda_terlewat,kutipan,catatan_pengamat
P01,2027-01-05,HP Android,18-24,tidak,85,Baik,12,Kamar,checksum,"Aku kira kodenya cuma hiasan",Lama mencari menu Properti
```

- [ ] Sepakati kolomnya dengan tim sebelum uji pertama.
- [ ] Data `sprint_logic/hasil.csv` dan `log_pilihan.csv` di `main` memakai format lain (`P091`, `K***n`). Putuskan bersama apakah format lama itu dipakai lagi.

## 7. Data Kamar yang belum cocok dengan Figma

Sama dengan TODO Kaysan item 8 dan 10. Datanya cukup diganti di `skenario.json`, tanpa perubahan backend.

| Bagian | `skenario.json` sekarang | Figma dan UI |
| --- | --- | --- |
| `workspace.waktu` | Sabtu, 21.30 | Senin, 22.40 (peta di UI sudah memakai ini) |
| Domain video | `tontonan.example` | `nontonin.example` (aplikasinya NontonIn) |
| Harga EditVideo Pro | Rp99.000 per tahun | Rp99 rb/bulan |

Setelah diganti, jalankan `python data/buat_dummy.py` dan tes. Kalau ada tes yang menyebut nilai lama, kabari Kaysan.

---

# Logika inti v2: data masukan rule matching

Pembagian dan urutan kerja tim ada di [ALUR-INTEGRASI.md](ALUR-INTEGRASI.md), bagian "Logika inti v2". Item di bawah melanjutkan nomor sebelumnya.

Label:
- **SUDAH ADA**: cukup dicek atau dirapikan.
- **UBAH**: ada, tapi perlu diubah.
- **BARU**: belum ada.

| Item | Isi | Label | Dipakai siapa |
| --- | --- | --- | --- |
| 8 | Fakta tiap file dan jawaban yang diharapkan | SUDAH ADA, dicek dan dilengkapi | Kaysan, Yazid |
| 9 | Dataset uji risiko file (masukan → keluaran) | BARU | Kaysan, Yazid, Fardan |
| 10 | Dataset cek link (domain `.example`) | BARU (data contoh di `inspector.js` jadi titik awal) | Kaysan, Fardan |
| 11 | Acak urutan email, chat, dan file di dalam tiap kasus | UBAH | Kaysan (review kode) |
| 12 | Pindahkan teks dari `data_tampilan_sementara.js` | UBAH, sama dengan item 1 | Kaysan, Fardan |
| 13 | Bukti untuk video | BARU | |

**Urutan:** sepakati nama field di hari pertama, lalu selesaikan item 8, 9, dan 10 lebih dulu. Kaysan dan Yazid menunggu dataset ini. Sebelum itu, mereka memakai data yang sudah ada di `skenario.json`.

## 8. Fakta tiap file dan jawaban yang diharapkan

**Label:** SUDAH ADA. Kesembilan file sudah punya `fakta`, dan `isMalware` adalah jawabannya.

**Titik awal:** `data/skenario.json` (`files[].fakta`, `realExt`, `hash`, `expectedHash`, `isMalware`) dan `calculator.py` (`nilai_risiko_file()`, yang membaca field ini).

Bentuk sekarang:

```json
{
  "id": "ek1_f4",
  "shownName": "Tagihan_Jatuh_Tempo.pdf",
  "realName": "Tagihan_Jatuh_Tempo.pdf.exe",
  "realExt": ".exe",
  "expectedHash": null,
  "fakta": {
    "sumber": "tagihan@mitranlaga.example",
    "sumberResmi": "tagihan@mitraniaga.example",
    "jenisDiaku": "Dokumen",
    "konteks": ["jatuh tempo hari ini"]
  },
  "isMalware": true
}
```

| Fakta | Field | Catatan |
| --- | --- | --- |
| Sumber | `fakta.sumber` dan `fakta.sumberResmi` | Dibandingkan setelah huruf kecil dan spasi dirapikan |
| Jenis yang diakui dan jenis asli | `fakta.jenisDiaku` dan `realExt` | Jenis asli dihitung dari `realExt` dengan `EKSTENSI_APLIKASI` |
| Checksum resmi | `expectedHash` dan `hash` | `null` berarti belum bisa dibuktikan. `hash` ditulis `buat_dummy.py`. |
| Konteks atau desakan | `fakta.konteks[]` | Lebih dari satu tetap dihitung 1 |
| Jawaban yang diharapkan | `isMalware` | Tes `test_hasil_tinggi_sama_dengan_label_ismalware` memastikan risiko tinggi sama dengan `isMalware: true` |

- [ ] Cek ulang kesembilan file dengan cerita di layar. Contoh: apakah alamat di `fakta.sumber` sama dengan alamat yang tampil di email.
- [ ] Kalau ada file baru, isi semua field di atas. Field `fakta` termasuk rahasia dan tidak dikirim ke browser.
- [ ] Kalau Yazid item 6 jadi dipakai, sepakati field untuk fakta dari Linux (misalnya `mime`, `perm`), dan apakah nilai di data harus sama dengan hasil `file --mime-type`.

## 9. Dataset uji risiko file

**Label:** BARU.

**Kebutuhan:** daftar masukan dan keluaran yang diharapkan, supaya:
- Kaysan bisa mengetes rule matching tanpa bergantung pada skenario;
- Yazid bisa mencocokkan fakta Linux;
- Fardan bisa memastikan meter risiko di browser memberi angka yang sama.

**File:** usulan `data/uji/risiko_file.json`. Kaysan membuat tes yang membaca semua barisnya.

```json
[
  {
    "id": "RF01",
    "catatan": "Dokumen palsu dari alamat mirip, ada desakan",
    "masukan": {
      "realExt": ".exe",
      "hash": "aaaa…",
      "expectedHash": null,
      "fakta": {"sumber": "tagihan@mitranlaga.example", "sumberResmi": "tagihan@mitraniaga.example", "jenisDiaku": "Dokumen", "konteks": ["jatuh tempo hari ini"]}
    },
    "harapan": {
      "skor": 7,
      "kategori": "TINGGI",
      "status": {"sumber": "cocok", "jenis": "cocok", "checksum": "belum_bisa_dibuktikan", "konteks": "cocok"}
    }
  }
]
```

Minimal berisi:
- [ ] kesembilan file di skenario (salin dari tabel item 3);
- [ ] satu baris tepat di batas: skor 1 (rendah), 2 (sedang), dan 4 (tinggi);
- [ ] fakta kosong atau `null`;
- [ ] sumber beda huruf besar atau spasi saja (harus dianggap sama);
- [ ] alamat beda satu huruf (harus dianggap beda);
- [ ] konteks berisi lebih dari satu;
- [ ] `expectedHash` sama, beda, dan kosong;
- [ ] ekstensi aplikasi selain `.exe` (`.apk`, `.scr`, `.bat`).

Untuk Fardan, tambahkan juga file `data/uji/jenis_file.json` berisi masukan berupa nama file dan beberapa byte awal (hex), dengan keluaran jenis asli yang diharapkan:

```json
[
  {"id": "JF01", "nama": "Undangan.pdf", "awal": "50 4B 03 04", "isiZip": ["AndroidManifest.xml", "classes.dex"], "harapan": {"jenisAsli": "APK", "ekstensiGanda": false, "rtlo": false}},
  {"id": "JF02", "nama": "Tagihan.pdf.exe", "awal": "4D 5A", "harapan": {"jenisAsli": "EXE", "ekstensiGanda": true, "rtlo": false}},
  {"id": "JF03", "nama": "Foto\u202Egpj.exe", "awal": "4D 5A", "harapan": {"jenisAsli": "EXE", "ekstensiGanda": false, "rtlo": true}}
]
```

Cuma deskripsi byte, bukan file berbahaya.

## 10. Dataset cek link

**Label:** BARU. Titik awalnya `CONTOH_LINK` di `tampilan/js/inspector.js` (`mitranlaga.example`, `editvideo.example`), yang sudah memakai bobot di bawah. Ini juga melanjutkan item 5.

**File:** usulan `data/uji/cek_link.json`.

| Aturan | Bobot |
| --- | --- |
| Mirip merek | 4 |
| Pernah dilaporkan | 4 |
| Umur domain | 2 |
| Ciri teknis | 2 |
| Desakan | 1 |

```json
[
  {
    "id": "CL01",
    "link": "https://mitranlaga.example/tagihan/bayar?id=8812",
    "fakta": {"host": "mitranlaga.example", "miripDengan": "mitraniaga.example", "dilaporkan": false, "umurHari": 3, "https": true, "linkPendek": false, "alamatIp": false, "desakan": ["Ada batas waktu"]},
    "harapan": {"skor": 7, "kategori": "TINGGI", "status": {"mirip": "cocok", "dilaporkan": "tidak", "umur": "cocok", "teknis": "tidak", "desakan": "cocok"}}
  }
]
```

- [ ] Semua domain memakai `.example`. RDAP tidak bisa mencari domain `.example`, jadi `umurHari` ditulis langsung sebagai fakta di dataset. Data ini juga dipakai sebagai data palsu saat Yazid mengetes tanpa internet.
- [ ] Minimal 8 baris:
  - domain resmi;
  - mirip satu huruf;
  - mirip dengan tambahan kata (`mitraniaga-tagihan.example`);
  - link pendek;
  - alamat IP;
  - punycode;
  - umur tidak diketahui;
  - tanpa desakan.
- [ ] Batas kategori skor link belum diputuskan (usulan sama dengan file). Isi `harapan.kategori` setelah tim sepakat.

## 11. Acak urutan email, chat, dan file di dalam tiap kasus

**Label:** UBAH. Ini pengganti "pengacakan skenario" di proposal. Urutan pagi, sore, malam tetap.

**Titik awal:** `backend/app/simulation/scenario.py`, `pilih_skenario()`. Sekarang fungsi itu sudah mengacak `files[]` (`random.shuffle(sken["files"])`), tapi urutan `workspace.email` dan `workspace.kontak` belum. Tes `test_urutan_kasus_tetap` menjaga urutan kasus.

| Yang diacak | Label | Catatan |
| --- | --- | --- |
| Urutan kasus | Tidak diacak | FATIGUE, SPOOFING, HASH tetap |
| `files[]` | SUDAH ADA | Diacak tiap sesi |
| `workspace.email` di Kantor | BARU | Tiap email punya `jam` (misalnya "08.12"). Setelah diacak, `jam` perlu dibagi ulang supaya kotak masuk tetap urut waktu. Email lama (`e0`, "14 Okt", sudah dibaca) tetap di bawah. |
| `workspace.kontak` di Halte | BARU | Urutan kontak saja. Isi percakapan (`pesan[]`) jangan diacak, supaya ceritanya tidak rusak. |
| Unduhan di Kamar | Opsional | Urutan baris di folder Download |

- [ ] Usulkan aturan pengacakan di sini, termasuk bagian yang dikunci.
- [ ] Kodenya ada di `scenario.py`, jadi kerjakan bareng Kaysan.
- [ ] Tambahkan tes:
  - urutan kasus tetap;
  - semua email dan file tetap ada setelah diacak;
  - `jam` email tetap urut;
  - `desakan` ("setelah 1 email dibaca") tetap jalan.

## 12. Pindahkan teks dari `data_tampilan_sementara.js` ke `skenario.json`

**Label:** UBAH. Rinciannya ada di item 1 di atas. Item ini cuma pengingat bahwa pekerjaan itu juga bagian dari logika inti v2, karena teks yang bisa membocorkan jawaban (`rinaPeringatan`) harus pindah ke server.

## 13. Bukti untuk video

**Label:** BARU.
- [ ] Struktur data: satu file lengkap (seperti contoh di item 8) dengan penjelasan tiap field.
- [ ] Dataset uji: cuplikan `risiko_file.json` dan `cek_link.json`, plus jumlah barisnya.
- [ ] Tes Kaysan yang membaca dataset itu dan lulus.

# FileMate Check 3 tahap: data uji

Konsepnya ada di `docs/FILEMATE-CHECK-V2.md`. Tahap 1 jalan di browser, tahap 2 dan 3 di server (daftar tugas Kaysan item 20–22, Yazid item 11–13).

| Item | Isi | Label | Bareng siapa |
| --- | --- | --- | --- |
| 14 | Aturan YARA buatan sendiri | BARU | Yazid (dipasang di server), Fardan (kalau YARA di browser disetujui) |
| 15 | File uji tahap 3 dan hasil yang diharapkan | BARU | Yazid |

## 14. Aturan YARA buatan sendiri

**Kebutuhan:** tahap 3 memakai ClamAV dan aturan YARA. Aturannya dibuat sendiri supaya bisa dijelaskan di laporan, bukan menyalin kumpulan aturan dari internet.

- [ ] 3–6 aturan, masing-masing satu file `.yar` di folder baru `data/yara/`, dengan komentar singkat soal alasannya. Usulan awal:
  - program Windows (header `MZ`) di dalam arsip;
  - makro yang jalan otomatis (`AutoOpen`, `Document_Open`, `Workbook_Open`) di `vbaProject.bin`;
  - makro yang memanggil `Shell`, `WScript.Shell`, atau `powershell`;
  - PDF dengan `/JavaScript` atau `/Launch`;
  - APK yang meminta izin `RECEIVE_SMS` dan `BIND_ACCESSIBILITY_SERVICE` sekaligus.
- [ ] Contoh format:

  ```yara
  rule makro_jalan_otomatis
  {
      meta:
          keterangan = "Makro yang langsung jalan saat dokumen dibuka"
      strings:
          $a = "AutoOpen" nocase
          $b = "Document_Open" nocase
          $c = "Workbook_Open" nocase
      condition:
          any of them
  }
  ```

- [ ] Nama aturan dan `keterangan` memakai bahasa Indonesia sederhana, karena teksnya bisa tampil di hasil (misalnya "1 aturan cocok: program di dalam arsip").
- [ ] Uji setiap aturan dengan file dari item 15: harus cocok untuk file yang dimaksud, dan tidak cocok untuk dokumen biasa.

## 15. File uji tahap 3 dan hasil yang diharapkan

**Kebutuhan:** file untuk menguji pemisahan bagian berisiko di browser dan pemindaian di server. Semuanya dummy dan tidak bisa merusak.

| File | Isi | Hasil tahap 1 | Yang dikirim ke tahap 3 | Hasil tahap 3 |
| --- | --- | --- | --- | --- |
| `Materi_Uji.zip` | PDF dummy + `Lihat_Materi.com` berisi string uji EICAR | Arsip berisi program | `Lihat_Materi.com` saja | ClamAV `Eicar-Test-Signature` |
| `Laporan.docm` | Dokumen Word dummy dengan `vbaProject.bin` berisi teks `AutoOpen` (tanpa kode jalan) | Dokumen bermakro | `vbaProject.bin` saja | YARA `makro_jalan_otomatis` |
| `Aplikasi_Uji.zip` | Dokumen dummy + `Setup.exe` berisi header `MZ` saja | Arsip berisi program | `Setup.exe` saja | YARA program di dalam arsip, ClamAV tidak terdeteksi |
| `Foto_Liburan.jpg.exe` | Header `MZ` saja | Program, akhiran ganda | File itu sendiri | Tidak terdeteksi ("bukan berarti aman") |
| `Brosur.pdf` | PDF dengan `/JavaScript` | PDF berskrip | Tidak ditawarkan | — |

- [ ] File berisi EICAR mengikuti aturan item 4: di dalam ZIP, di luar repo, tidak pernah di-commit. File lain boleh dibuat lewat skrip (misalnya tambahan di `data/buat_dummy.py` atau skrip baru), supaya bisa dibuat ulang tanpa menyimpan biner di repo.
- [ ] Catat hasil yang diharapkan di `data/uji/tahap3.json`, supaya Kaysan bisa memakai baris yang sama untuk tes kelayakan (Kaysan item 22).
