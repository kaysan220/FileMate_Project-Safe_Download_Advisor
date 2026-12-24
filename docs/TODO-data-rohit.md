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
- [ ] **Jangan** memakai malware asli. Jangan juga memakai string uji EICAR, karena antivirus di laptop tim akan menghapus atau mengunci repo.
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
| File | `undangan` (Undangan_Pernikahan.pdf, isinya APK), `editvideo` |
| Link | `mitranlaga.example` (beda satu huruf dengan `mitraniaga.example`), `editvideo.example` |

- [ ] Usulkan 3–5 contoh file dan 3–5 contoh link, yang aman dan yang mencurigakan. Semua alamat `.example`.
- [ ] Tiap contoh disertai fakta (jenis asli, kode, asal) dan alasan singkat. Jangan menulis vonis "aman" untuk file sungguhan.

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
