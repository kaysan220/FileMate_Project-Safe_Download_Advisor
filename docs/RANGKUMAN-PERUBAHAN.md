# Rangkuman perubahan: redesign FileMate

Rentang: commit `8ce24fe` (sinkron `Fardan--Frontend` dengan `main`) sampai `7e32e8f` (suara simulasi). Isinya 23 commit di branch `Fardan--Frontend`, semuanya dari Fardan.

Singkatnya, tampilan FileMate dirombak mengikuti Figma (fileKey `CnaIBPrpURLRXQOYuRdkZV`). Simulasi sekarang berupa satu hari dengan tiga tempat: Kantor, Halte, dan Kamar. Pemain sendiri yang menilai file, sementara alat cuma menampilkan fakta. Backend sempat diubah di awal (20–22 Desember 2026) supaya kunci jawaban pindah ke server dan aturan risiko file bisa dihitung. Sejak commit `3011183`, backend tidak diubah lagi.

Cara melihat sendiri:

```bash
git log --oneline 8ce24fe..7e32e8f
git diff --stat 8ce24fe 7e32e8f
```

---

## 1. Beranda dan FileMate Check

**Yang berubah**
- Beranda baru (`page/index.html`):
  - kartu hero bisa diklik dan punya cuplikan;
  - kartu simulasi memakai cahaya pagi, sore, dan malam, dengan tombol "Mulai dari pagi";
  - papan peringkat punya kolom "Kebiasaan aman" (Baik, Perlu latihan, Rawan).
- `page/dashboard.html` sekarang cuma mengalihkan ke Beranda. `dashboard.js` dihapus.
- FileMate Check (frame Figma B2–B4 dan L1–L3) terbagi jadi Cek file dan Cek link:
  - Cek file: pilih file, jawab beberapa pertanyaan, lalu lihat hasil.
  - Cek link: tempel link, lalu lihat hasil.
  - Selama proses, ada status per langkah dan progress bar.
- File diproses di perangkat pemain dan tidak diunggah ke server. Yang dihitung cuma jenis asli dari magic bytes, SHA-256, dan kecocokan dengan kode resmi.
- Penilaian risiko lengkap baru ada untuk data contoh (`CONTOH_FILE` dan `CONTOH_LINK` di `inspector.js`).

**File utama:** `page/index.html`, `tampilan/js/inspector.js`, `tampilan/js/leaderboard.js`, `tampilan/css/pages.css`

**Sengaja beda dari versi lama**
- Tidak ada lagi dashboard terpisah.
- FileMate Check tidak memberi vonis "aman" untuk file sungguhan. Vonis cuma muncul di data contoh.

## 2. Panduan

**Yang berubah**
- Panduan dibuat dua lapis (frame G1 dan G2). Lapis pertama berisi langkah singkat untuk orang awam. Lapis kedua, "Detail teknis", berisi istilah seperti izin, magic bytes, dan SHA-256.
- Ada pemilih OS, yang disembunyikan di bagian awal.
- Daftar isi mengikuti jarak di Figma.
- Saat dicetak, semua bagian ikut tampil.

**File utama:** `page/guide.html`, `tampilan/css/pages.css`

**Sengaja beda:** istilah teknis tidak lagi tampil di depan. Semuanya ada di balik "Detail teknis".

## 3. Simulasi

### 3a. Layar nama dan prolog

- Layar nama:
  - latar kamar dibuat buram;
  - pratinjau nomor peserta (`peserta-0xx`) diambil dari `GET /api/session/next-participant`;
  - tombol "Mulai hari" mati selama nama masih kosong;
  - ada tombol suara.
- Prolog interaktif P1–P6:
  - kamar, lalu alarm 06.45 dengan pilihan Tunda atau Matikan;
  - kamar terang, lalu jadwal dengan tiga kartu (08.10, 16.10, 22.40);
  - jembatan waktu 06.50→08.10, lalu notifikasi yang diketuk untuk pindah ke peta.
- Peta tiga tempat:
  - titik berdenyut, lalu berubah jadi centang abu-abu setelah tempat itu selesai;
  - sorotan mengikuti bentuk benda dan diberi label;
  - di layar sentuh, benda diketuk dua kali.
- HUD menampilkan jam, tempat, hari, dan tombol suara.

**File utama:** `page/play.html`, `tampilan/js/game.js`, `tampilan/js/peta.js`, `tampilan/css/peta.css`

### 3b. Kantor (FATIGUE, `email_kantor_01`, workspace email)

- Bentuknya aplikasi email kantor dengan 5 lampiran:
  - aman: `Daftar_Berkas_Rapat.pdf`, `Formulir_Data_Karyawan.docx`, `Laporan_Penjualan.xlsx`;
  - jebakan: `Tagihan_Jatuh_Tempo.pdf.exe` dan `Revisi_Rapat.pdf.exe`, yang tampil sebagai `.pdf`.
- Ada kontak, pesan, telepon (Bagian IT ekst. 112), isi dokumen, "Laporkan ke IT", dan catatan temuan.
- Kalau jebakan dibuka, banner "… sudah dijalankan" muncul dan rekan kerja mengirim pesan akibatnya.
- Tombol keluar bernama "Ke ruang rapat".

**File utama:** `tampilan/js/workspace_email.js`, `tampilan/css/workspace_email.css`

### 3c. Halte (SPOOFING, `chat_undangan_01`, workspace chat)

- Bentuknya chat di HP. Undangan pernikahan Rina dan Dimas dikirim dari nomor baru dalam bentuk `.apk`. Yang asli berupa `.pdf` dari kontak tersimpan.
- Ada pilihan Blokir & laporkan, tanya Rina, dan dialog pasang aplikasi.
- Kalau APK dipasang, ibu pemain menerima pesan minta transfer dan pemain ikut menghentikannya.
- Tombol keluar bernama "Masukin HP".

**File utama:** `tampilan/js/workspace_chat.js`, `tampilan/css/workspace_chat.css`

### 3d. Kamar (HASH, `browser_tutorial_01`, workspace browser)

- Bentuknya editor video, pencarian, video tutorial, situs resmi `editvideo.example`, dan folder Download.
- Ada dua pemasang:
  - `Setup_EditVideo_Pro.exe` dari `unduh-gratis.example`, kodenya tidak cocok;
  - `Setup_EditVideo_Gratis.exe` dari situs resmi.
- Ada Properti, Bandingkan kode, dan Catat.
- "Langganan resmi" memakai `decide delete` untuk pemasang Pro.
- Kalau file palsu dipasang, aplikasi NontonIn kena akibatnya.
- Tombol keluar bernama "Tutup laptop".

**File utama:** `tampilan/js/workspace_browser.js`, `tampilan/css/workspace_browser.css`

### 3e. Penutup hari dan halaman hasil

- Penutup tiap kasus berisi:
  - pelajaran;
  - tanda yang sudah dicek atau terlewat (`signs` dari server);
  - kartu "Ini pernah terjadi" dengan berita asli dari Gizmologi, Metro TV, dan CNN Indonesia;
  - kotak "Hasil cek FileMate", yang isinya masih contoh.
- Layar "7 Hari selesai".
- Halaman hasil (`page/result.html`):
  - label Baik, Perlu latihan, atau Rawan;
  - rincian keputusan per kasus;
  - baris "Tercatat sebagai peserta-0xx · Lihat di papan peringkat";
  - tombol "Masukan terkirim" yang mati setelah dikirim, lalu toast terima kasih.

**File utama:** `tampilan/js/game.js`, `tampilan/js/result.js`, `page/result.html`

**Sengaja beda dari versi lama (seluruh simulasi)**
- Tidak ada lagi sandbox, layar ransomware, atau meja forensik. `forensic_desk.js` dihapus.
- Urutan kasus tetap: Kantor, Halte, lalu Kamar. Urutan file di tiap kasus tetap diacak.
- Alat tidak memberi vonis. Properti dan sumber cuma menampilkan fakta.
- Salah langkah tidak membuat game over. Akibatnya langsung terjadi di aplikasi itu dan mengenai orang lain.

## 4. Tema dan CSS

- Tema terang jadi default. Mode gelap tetap jalan.
- Semua warna memakai variabel di `tampilan/css/base.css`, dengan font Inter.
- CSS baru: `peta.css`, `workspace_email.css`, `workspace_chat.css`, `workspace_browser.css`.
- Hover dan fokus diseragamkan di semua halaman, dan fokus selalu terlihat.
- Nyaman dipakai di lebar 375px. HP yang dipegang tegak dapat layar "putar HP".
- Modal dan toast lama dipindah ke kelas CSS, tidak lagi pakai style inline.

**Sengaja beda:** tidak ada neon, garis bahaya, atau label huruf besar semua. Yang membedakan tiap kasus adalah susunan layarnya, bukan warnanya.

## 5. Animasi dan suara

- Animasi halaman dan animasi di simulasi cuma muncul saat pemain bertindak atau ada pesan masuk. Semua animasi menghormati `prefers-reduced-motion`.
- Suara dikelola `tampilan/js/suara.js`:
  - volume 0,4;
  - pilihan nyala/mati disimpan;
  - baru aktif setelah "Mulai hari";
  - diam saat tab disembunyikan.
- Ada 11 bunyi: alarm, getar, email masuk, chat masuk, ketuk, kertas, masuk perangkat, keluar perangkat, hapus, nada rendah file jebakan, dan ting penutup.
- **File suaranya belum ada.** Nama file di `FILE_SUARA` masih kosong, jadi simulasi berjalan tanpa bunyi.

## 6. Aset dan CREDITS

- Logo pindah dari `image/` ke `tampilan/aset/logo/`.
- Aset peta baru di `tampilan/aset/peta/`: `amplop.svg`, `catatan.png`, `halte_wide.png`, `hp.png`, `kamar_malam.svg`, `kamar_pagi.svg`, `kamar_wide.png`, `kantor_wide.png`, `laptop.png`, `laptop.svg`, `poster.svg`, `tangan.svg`, `tangan_hp.png`, `titik.svg`.
- Semua ilustrasi berasal dari aset CC0 (freesvg.org) dan dicatat di `CREDITS.md`. Ada juga catatan bahwa warna latar `kantor_wide` dan `halte_wide` sudah disesuaikan.
- `CREDITS.md` punya tabel "Suara" berisi 11 baris. Kolom sumber dan lisensinya masih kosong sampai file suaranya dipilih.

## 7. Backend

### Yang sudah berubah

Hanya di commit `2ca26d6`, `7b1b06b`, `3e29337`, dan `3011183`, tanggal 20–22 Desember 2026.

| File | Perubahan |
| --- | --- |
| `backend/app/scoring/calculator.py` | Aturan risiko file: `BOBOT_ATURAN` (sumber 2, jenis 4, checksum 4, konteks 1), `nilai_risiko_file()`, `kategori_risiko_file()` (sedang ≥ 2, tinggi ≥ 4), dan cek per aturan (`_cek_sumber`, `_cek_jenis`, `_cek_checksum`, `_cek_konteks`). Tiap aturan berstatus cocok, tidak, atau belum bisa dibuktikan. **Skor pemain tidak berubah.** |
| `backend/app/simulation/routes.py` | Endpoint baru `POST /ask` (tanya orang) dan `POST /preview` (coba buka tanpa mengunci keputusan). |
| `backend/app/simulation/scenario.py` | Urutan kategori tetap FATIGUE, SPOOFING, HASH. Field rahasia ditambah (`fakta`, `filePenipu`, `fileAsli`, `kasusNyata`). Field bukti file (nama asli, mime, hash, dan lainnya) disembunyikan di kasus workspace. Fungsi baru `bukti_file()`, `jawaban_orang()`, `_workspace_publik()`. |
| `backend/app/simulation/service.py` | Alat periksa ditambah `properti` dan `sumber`. Ada `ATURAN_ALAT`, `tanya()`, dan `coba_buka()`. `decide` mengirim `signs` dan `real_case` saat kasus selesai. `finish` mengirim temuan per kasus dan `weakest_rule`. |
| `docs/API_CONTRACT.md` | Ditambah `ask`, `preview`, alat `inspect` baru, `signs`, dan `real_case`. |

### Yang tidak berubah

- Rumus skor pemain:
  - mulai dari 100;
  - −15 per jebakan dibuka;
  - −5 per file aman dihapus;
  - −5 per petunjuk.
- Database dan skemanya.
- Endpoint admin, papan peringkat, dan masukan.

### Yang belum dikerjakan

Semua kebutuhan backend dari fase UI ada di daftar tugas Kaysan (item 1–13). Daftar tugas tiap anggota dan panduan tim tidak disimpan di repo, tapi dikirim langsung ke masing-masing anggota. Yang paling penting:
- aksi `report`;
- `leave` untuk keluar lebih awal (mengubah skor, perlu persetujuan tim);
- `filemate` dan `real_name` di pembahasan kasus;
- `counts` di `/result`;
- error 500 yang tidak tercatat di log.

Pemindahan teks tampilan ke `skenario.json` dibahas bersama Rohit lewat daftar tugasnya.

## 8. Data dan tes

- `data/skenario.json` ditulis ulang. Isinya sekarang satu skenario per kategori, dengan data `workspace`, `fakta` per file, dan `kasusNyata`.
- `data/dummy_files/` sekarang berisi 9 file yang cocok dengan `realName` dan `hash` di skenario. Puluhan file lama dihapus.
- `tests/test_sinkron_frontend.py` bertambah sekitar 260 baris. Yang dites:
  - urutan kasus;
  - jawaban tidak bocor saat `start`;
  - `ask` dan `preview`;
  - `signs` dikirim hanya saat kasus selesai;
  - batas kategori risiko;
  - kemiripan alamat;
  - kelengkapan workspace;
  - halaman hasil hanya memakai tanda dari server.
- Hasil terakhir di Windows: **96 OK, 8 skipped**. Delapan tes itu khusus Linux, ada di `tests/test_linux_utils.py`.

## 9. File yang dihapus

- `tampilan/js/dashboard.js` dan `tampilan/js/forensic_desk.js`.
- Folder `image/`, yang isinya pindah ke `tampilan/aset/logo/`.
- 43 file lama di `data/dummy_files/`, misalnya `Kupon_Belanja_Gratis.pdf.exe` dan `Aplikasi_Edit_Video_Pro.zip`.

## 10. Cara sementara yang masih aktif

Semua cara sementara ini sengaja dipasang supaya simulasi bisa dimainkan penuh sebelum backend siap. Masing-masing diganti setelah item backend atau data terkait selesai.

| Penanda atau cara | Lokasi | Diganti dengan |
| --- | --- | --- |
| `SEMENTARA — pindah ke skenario.json` (semua teks tampilan Figma) | `tampilan/js/data_tampilan_sementara.js:1` | Isi `skenario.json` (TODO Rohit item 1, TODO Kaysan item 7) |
| `CONTOH — menunggu backend item #3` (`contohFileMate`, nama file rekaan) | `tampilan/js/data_tampilan_sementara.js:306` | `filemate` di pembahasan kasus (TODO Kaysan item 3) |
| `CONTOH — menunggu backend item #5` (`CONTOH_DILAPORKAN`) | `tampilan/js/result.js:85` | `counts` di `/result` (TODO Kaysan item 5) |
| "Laporkan ke IT" dan "Blokir & laporkan" dikirim sebagai `inspect sumber` | `workspace_email.js`, `workspace_chat.js` | `inspect report` (TODO Kaysan item 1) |
| Keluar sebelum semua file diputuskan: server menganggap file itu dibuka saat `finish` | `workspace_*.js`, `game.js` | `leave` (TODO Kaysan item 2, mengubah skor) |
| Tanda di kartu penutup dihitung browser kalau pemain keluar lebih awal | `game.js` (`tampilkanPenutupHari`) | `signs` dari `leave` (TODO Kaysan item 2) |
| Penilaian risiko FileMate Check cuma untuk data contoh | `inspector.js` (`CONTOH_FILE`, `CONTOH_LINK`) | Tetap contoh untuk sekarang. Daftar contoh dirapikan Rohit (TODO Rohit item 5) |
| Nama file suara kosong | `tampilan/js/suara.js` (`FILE_SUARA`) | File CC0 di `tampilan/aset/suara/`, dicatat di `CREDITS.md` |

Untuk menemukan semuanya, jalankan `grep -rn "SEMENTARA\|CONTOH —" tampilan/`.

## 11. Dokumen lama yang sudah tidak cocok

Dokumen berikut belum diubah dan masih menyebut file lama:
- `docs/ARCHITECTURE.md`: `image/`, `dashboard.js`, `forensic_desk.js`, dan rute statis `/image`.
- `docs/API_CONTRACT.md`: `dashboard-stats` dipakai `dashboard.js`.
- `docs/PSEUDOCODE.md`: `/image/*`.
- `docs/TESTING.md`: `dashboard.js`.

Panduan tim (dibagikan terpisah, bukan di repo) juga masih menyebut kepemilikan `image/` dan perintah demo Yazid yang memakai file dummy yang sudah dihapus.
