# TODO backend untuk Kaysan

UI Simulasi sekarang mengikuti Figma (fileKey `CnaIBPrpURLRXQOYuRdkZV`, catatan kode di frame 55:608). Di bawah ini daftar data yang masih kurang, dengan contoh request dan response.

**Status backend:**
- Backend sempat diubah di awal redesign (commit `2ca26d6` sampai `3011183`, 20–22 Desember 2026): aturan risiko file, `ask`, `preview`, dan kunci jawaban pindah ke server. Rinciannya ada di [RANGKUMAN-PERUBAHAN.md](RANGKUMAN-PERUBAHAN.md) bagian 7.
- Sejak `3011183` sampai akhir fase UI (commit `7e32e8f`), backend tidak diubah lagi. Semua item di bawah belum dikerjakan.

**Dokumen terkait:**
- Teks dan data skenario dikerjakan bareng Rohit: [TODO-data-rohit.md](TODO-data-rohit.md) (terutama item 1, yang berisi usulan nama field).
- Alur PR dan siapa menunggu apa: [ALUR-INTEGRASI.md](ALUR-INTEGRASI.md).
- Kebutuhan server: [TODO-server-yazid.md](TODO-server-yazid.md).
- Sebelum PR redesign, `main` perlu disatukan dulu ke `Fardan--Frontend`, karena commit "Merapikan code" (19-12-2026) menyentuh file backend yang sama (ALUR-INTEGRASI langkah 2a). Konflik di `backend/app/simulation/` dan `calculator.py` sebaiknya diselesaikan bareng Fardan.

Urutan pengerjaan yang disarankan:

| Item | Isi | Mengubah skor? | Prioritas |
| --- | --- | --- | --- |
| 12 | Error 500 saat mulai sesi tidak tercatat di log | Tidak | Tinggi |
| 1 | Aksi `report` | Tidak | Tinggi |
| 3, 4 | `filemate` dan `real_name` di pembahasan kasus | Tidak | Sedang |
| 5 | `counts` di `/result` | Tidak | Sedang |
| 2 | `leave` untuk keluar lebih awal | Ya, perlu persetujuan tim | Sedang |
| 7, 8, 10 | Teks dan data ke `skenario.json` (bersama Rohit) | Tidak | Rendah |
| 9 | Hapus `dashboard-stats` | Tidak | Rendah |

- Semua respons tetap memakai pembungkus yang sudah ada: `{"status": "ok", "data": {...}}`. Di contoh di bawah, cuma isi `data` yang ditulis.
- `sid` = id sesi dari `POST /api/session/start`.
- Item yang ditandai **mengubah skor** baru boleh dikerjakan setelah disetujui tim.
- Yang sudah ada dan tidak perlu diubah: `inspect` (xray, hash, properti, sumber), `ask`, `preview`, `decide` (open, delete), `hint`, `finish`, `result`, `save`.

## 1. Aksi "report": Laporkan ke IT dan Blokir & laporkan

**Kebutuhan:** Aksi ini cuma dicatat sebagai bukti cek sumber untuk file itu. Tidak ada penalti, dan tidak menggantikan keputusan hapus atau buka. Server juga perlu menghitung berapa file yang dilaporkan, untuk halaman hasil (item 5).

**Sekarang:** UI memanggil `inspect` dengan `tool: "sumber"`, jadi cek sumbernya sudah tercatat. Hitungan "dilaporkan" belum ada.

**Usulan:** tambah `report` ke `ALAT_PERIKSA` di `service.py`. Aturannya sama dengan `sumber`, plus satu catatan `dilaporkan`.

```http
POST /api/session/<sid>/inspect
{"file_id": "ek1_f4", "tool": "report"}
```

```json
{"file_id": "ek1_f4", "tool": "report", "inspected": true, "reported": true}
```

Respons tidak boleh memuat `is_malware` atau petunjuk aman/bahaya, karena balasan IT di layar sama untuk semua file.

**Layar:** Kantor (lampiran email, frame Kz), Halte (chat di HP), 8 Hasil.

Catatan: "Langganan resmi" di kasus Kamar tetap memakai `decide` dengan `delete` untuk file bajakan. Tidak perlu aksi baru.

## 2. Keluar dari tempat sebelum semua file diputuskan (mengubah skor)

**Kebutuhan:** Pemain boleh menekan "Ke ruang rapat" (atau tombol keluar di tempat lain) sebelum semua file diputuskan. Menurut Figma, file yang belum diputuskan:
- dihitung 0, bukan dibuka;
- dicatat "belum diperiksa";
- menambah `impulsif`.

Penutup kasus juga butuh pembahasan dari server.

**Sekarang:**
- `selesaikan()` menganggap file yang belum diputuskan sebagai `open`, jadi file jebakan kena −15.
- Pembahasan kasus cuma datang dari `decide` terakhir. Kalau pemain keluar lebih awal, kartu penutup memakai teks umum, dan tanda yang dicek dihitung di browser.
- Hitungan dari browser itu hanya untuk kartu penutup sementara. Halaman hasil tetap memakai `/result` dari server, dan sudah dijaga oleh tes `test_halaman_hasil_hanya_memakai_tanda_dari_server`.

**Usulan:** endpoint baru.

```http
POST /api/session/<sid>/leave
{"scenario_id": "email_kantor_01"}
```

```json
{
  "scenario_id": "email_kantor_01",
  "undecided": ["ek1_f2", "ek1_f4"],
  "current_score": 100,
  "ending_type": "good",
  "ending": "...",
  "lesson_title": "...",
  "lesson_body": "...",
  "real_life_tip": "...",
  "signs": {"sumber": {"found": 1, "total": 5}, "jenis": {"found": 0, "total": 5}, "checksum": {"found": 0, "total": 0}},
  "real_case": {"teks": "...", "sumber": "...", "url": "https://..."}
}
```

Isinya sama dengan pembahasan di respons `decide` saat `scenario_done: true`. Setelah `leave`, `decide` untuk file di kasus itu dibalas 409.

**Layar:** Kantor (Kout, Kpen), penutup Halte dan Kamar, 8 Hasil.

## 3. Risiko per file setelah kasus selesai

**Kebutuhan:** Kartu penutup di ketiga tempat (Kpen, Hpen, Rpen) punya kotak "Hasil cek FileMate". Isinya:
- nama asli file;
- label risiko plus angkanya, misalnya "Risiko tinggi · 7";
- aturan yang cocok beserta bobotnya, misalnya "Cocok: sumber (2) · jenis file (4) · konteks (1)";
- aturan yang tidak berlaku, misalnya "kode file: tidak berlaku, nggak ada kode resmi".

Di Figma, kotak ini menampilkan satu file, yaitu file dengan risiko tertinggi di kasus itu.

**Sekarang di UI:** kotaknya sudah dibuat, tapi isinya data contoh dengan nama file rekaan (`contoh-lampiran.pdf.exe`, `contoh-undangan.apk`, `contoh-pemasang.exe`). Data ini ada di `contohFileMate` di `tampilan/js/data_tampilan_sementara.js`, ditandai "CONTOH — menunggu backend item #3". Kotaknya juga diberi tulisan "Contoh, menunggu data server". Nama file asli sengaja tidak dipakai, karena file itu dimuat sejak awal sesi dan akan jadi kunci jawaban.

**Usulan:** tambah `filemate` ke pembahasan kasus, di `decide` saat `scenario_done: true` dan di `leave` (item 2). Nilainya dari `nilai_risiko_file()` yang sudah ada. Dikirim hanya setelah kasus selesai, supaya tidak jadi kunci jawaban.

```json
{
  "scenario_done": true,
  "filemate": {
    "file_id": "ek1_f4",
    "real_name": "Tagihan_Jatuh_Tempo.pdf.exe",
    "risk_category": "TINGGI",
    "risk_score": 7,
    "matched": [{"rule": "sumber", "weight": 2}, {"rule": "jenis", "weight": 4}, {"rule": "konteks", "weight": 1}],
    "not_applicable": [{"rule": "checksum", "reason": "nggak ada kode resmi"}]
  }
}
```

Kalau nanti semua file perlu ditampilkan, cukup ubah `filemate` jadi daftar dengan bentuk yang sama.

**Layar:** penutup Kantor (Kpen), Halte (Hpen), Kamar (Rpen), termasuk versi akibatnya.

## 4. Nama asli file saat jebakan dibuka

**Kebutuhan:** Banner "… sudah dijalankan" (frame Ka) menyebut nama asli file, misalnya `Tagihan_Jatuh_Tempo.pdf.exe`.

**Sekarang:** Browser baru tahu nama asli kalau pemain sudah membuka Properti. Kalau belum, banner memakai nama yang tampil.

**Usulan:** `decide` dengan `action: "open"` ikut mengirim `real_name`. Aman, karena file sudah diputuskan.

```http
POST /api/session/<sid>/decide
{"file_id": "ek1_f4", "action": "open"}
```

```json
{"file_id": "ek1_f4", "action": "open", "outcome": "malware_opened", "real_name": "Tagihan_Jatuh_Tempo.pdf.exe", "current_score": 85, "scenario_done": false}
```

**Layar:** Kantor (Ka), lalu adegan akibat di Halte dan Kamar.

## 5. Rincian per kasus di halaman hasil

**Kebutuhan:** Halaman 8 Hasil di Figma menampilkan per kasus:
- jumlah file yang dihapus, dibuka, dilaporkan, dan belum diputuskan;
- aturan yang dicek (sudah ada di `signs`).

**Usulan:** tambah `counts` di tiap item `scenarios` pada `/finish` dan `/result`.

```http
GET /api/session/<sid>/result
```

```json
{
  "scenarios": [
    {
      "scenario_id": "email_kantor_01",
      "signs": {"sumber": {"found": 2, "total": 5}, "jenis": {"found": 1, "total": 5}, "checksum": {"found": 0, "total": 0}},
      "counts": {"deleted": 2, "opened": 1, "reported": 1, "undecided": 2}
    }
  ]
}
```

**Sekarang di UI:** "Rincian keputusan" di halaman hasil menampilkan baris "2 dihapus · 1 dibuka · 1 dilaporkan · 1 belum diputuskan" per kasus.
- Angka dihapus dan dibuka dihitung dari `history`. Angka belum diputuskan = `files_total` dikurangi jumlah file di `history`, karena `history` hanya berisi file yang diputuskan.
- Angka dilaporkan masih contoh, ada di `CONTOH_DILAPORKAN` di `tampilan/js/result.js`, ditandai "CONTOH — menunggu backend item #5". Di layar tertulis "(contoh, menunggu data server)".
- Contohnya ditaruh di `result.js`, bukan `data_tampilan_sementara.js`, karena tes `test_halaman_hasil_hanya_memakai_tanda_dari_server` melarang halaman hasil memuat data sementara. Setelah `counts` ada, `CONTOH_DILAPORKAN` dihapus dan semua angka diambil dari `counts`.

"Catatan temuan" di layar Kantor ditulis browser selama main, dan tidak perlu disimpan di server.

**Layar:** 8 Hasil.

## 6. Label hasil dan papan peringkat (tanpa perubahan backend)

`risk_category` di `/result` tetap seperti sekarang. UI yang menerjemahkan labelnya:

| `risk_category` | Label di layar |
| --- | --- |
| RENDAH | Baik |
| SEDANG | Perlu latihan |
| TINGGI | Rawan |

Sudah dipakai di UI (`LABEL_HASIL` di `result.js`): label tampil sebagai "Kebiasaan amanmu: Baik", "Perlu latihan", atau "Rawan".

Label yang sama sekarang juga dipakai di papan peringkat Beranda. Kolomnya bernama "Kebiasaan aman", dan terjemahannya ada di `LABEL_RISIKO` di `leaderboard.js`.

`leaderboard.js` masih punya cadangan: kalau `risk` kosong, kategori ditebak dari skor (>80 Baik, >50 Perlu latihan, sisanya Rawan). `/api/leaderboard` sudah selalu mengirim `risk`, jadi cadangan ini bisa dihapus kalau kolom `kategori_risiko` dipastikan tidak pernah kosong.

**Layar:** 8 Hasil, papan peringkat di Beranda.

## 7. Teks sementara yang nanti pindah ke `data/skenario.json`

Semua teks Figma yang belum ada di `skenario.json` sementara dikumpulkan di `tampilan/js/data_tampilan_sementara.js`. File itu diberi tanda "SEMENTARA — pindah ke skenario.json". Isinya:
- layar nama dan teks tombol suara;
- prolog P1–P6: kamar, alarm dengan Tunda/Matikan, jadwal, jembatan jam 06.50→08.10, notifikasi;
- peta: nama tempat, jam, tugas, gelembung benda, petunjuk awal;
- dialog keluar kasus, keluar simulasi, dan mulai ulang;
- layar "putar HP";
- aplikasi kantor: kontak, pesan, telepon, isi dokumen, balasan IT, pesan akibat;
- teks penutup kasus.

Usulan bentuk di `skenario.json`, per kasus di dalam `workspace`:

```json
"workspace": {
  "waktu": "Senin, 08.10",
  "tempat": {"nama": "Kantor", "tugas": "Rapikan email sebelum rapat jam 10"},
  "kontak": [{"nama": "Bagian IT", "isi": "Telepon ekst. 112"}],
  "dokumen": {"Daftar_Berkas_Rapat.pdf": ["Daftar berkas rapat", "1. Laporan penjualan minggu lalu"]},
  "akibat": {"pesan": [{"dari": "Andi", "teks": "File laporan di folder bersama kok nggak bisa dibuka?"}]}
}
```

Isi dokumen harus ada untuk semua file, termasuk jebakan. Kalau cuma file aman yang punya isi, browser bisa menebak jawabannya.

**Dikerjakan setelah UI disetujui.** Ini ikut menyangkut Rohit, karena dia yang pegang skenario.

**Diperbarui mengikuti usulan di [TODO-data-rohit.md](TODO-data-rohit.md) item 1.** Contoh di atas cuma gambaran awal. Usulan yang dipakai sekarang:
- Isi kasus masuk ke field baru di `workspace`: `tempat` (dengan `benda[].id`), `bukuKontak`, `pesanKantor`, `telepon`, `balasanLapor`, `akibat`, `penutup`, dan field per kasus lainnya.
- Isi dokumen pindah ke tiap file sebagai `isi`, dengan key ID file, bukan lagi `shownName`. Field ini publik, jadi kelima file Kantor wajib punya `isi`.
- Teks yang baru boleh muncul setelah keputusan masuk ke `workspace.setelahKeputusan`. Contohnya `rinaPeringatan` dan `rinaMakasih` di Halte. Yang perlu dikerjakan:
  - tambahkan `setelahKeputusan` ke `FIELD_RAHASIA_WORKSPACE`;
  - kirim isinya di respons `decide` (dan `leave`, item 2) untuk file yang terkait.

  Sekarang `rinaPeringatan` sudah ada di browser sejak halaman dimuat, jadi sebenarnya membocorkan jawaban.
- Teks umum (layar nama, prolog, dialog) diusulkan masuk key `umum` di level atas `skenario.json`. Dua tempat akan error, karena keduanya menganggap semua key adalah daftar skenario:
  - `ringkasan_bank()`, yang memakai `bank.items()`;
  - `test_sinkron_frontend.py` di baris sekitar 270 dan 316, yang memakai `bank.values()`.

  Keduanya perlu dibatasi ke key di `KATEGORI`. Pilihan lainnya file terpisah `data/teks_umum.json`. Ini keputusan tim.
- `umum` perlu dikirim ke browser, misalnya ikut di respons `start` atau lewat endpoint baca-saja. Bentuknya disepakati dengan Fardan.
- Nama field final ditulis Rohit di dokumennya setelah disepakati. Item ini mengikuti dokumen itu.

## 8. Jam yang belum cocok dengan Figma

| Kasus | `workspace.waktu` sekarang | Figma |
| --- | --- | --- |
| Kantor | Senin, 08.10 | Peta 08.10, layar komputer 08.42 |
| Halte | Senin, 16.10 | Senin, 16.10 |
| Kamar | Sabtu, 21.30 | Senin, 22.40 |

Karena ini, jam di HUD berubah begitu kasus Kamar dibuka.

**Layar:** HUD di semua tempat.

## 9. Endpoint yang tidak dipakai lagi

- `GET /api/dashboard-stats`: `dashboard.js` sudah dihapus, dan `dashboard.html` cuma redirect ke beranda. Kalau endpoint ini dihapus, tes `test_dashboard_stats_sesuai_dashboard_js` juga perlu dihapus.
- `STATIC_DIRS` di `config.py` masih memuat `"image"`, padahal folder `image/` sudah pindah ke `tampilan/aset/logo/`. Tidak berbahaya, tapi bisa dirapikan. Dicatat juga di [TODO-server-yazid.md](TODO-server-yazid.md) item 3.

## 10. Data Kamar yang belum cocok dengan Figma (untuk Rohit)

| Bagian | `skenario.json` sekarang | Figma |
| --- | --- | --- |
| Domain video | `tontonan.example` | `nontonin.example` (aplikasinya NontonIn) |
| Harga EditVideo Pro | Rp99.000 per tahun | Rp99 rb/bulan |
| Jam | Sabtu, 21.30 | Senin, 22.40 (lihat item 8) |

UI menampilkan apa adanya dari `skenario.json`, jadi cukup diganti di data. Item ini juga tercatat di [TODO-data-rohit.md](TODO-data-rohit.md) item 7.

Catatan lain di Kamar, tanpa perubahan backend:
- "Langganan" (pop-up editor dan kartu Pro di situs) memakai `decide` `delete` untuk pemasang Pro yang diunduh dari luar situs resmi, sesuai catatan di item 1. Tidak ada form pembayaran. File gratis tetap diputuskan pemain.
- `unduhan[].dari` disembunyikan `_workspace_publik()`, jadi kolom "Diunduh dari" di Download baru terisi setelah pemain membuka Properti (`inspect` `sumber`). Ini sudah benar dan tidak perlu diubah.
- `signs` hanya menghitung aturan yang jadi tanda di tiap file. Di Kamar kedua pemasang benar-benar `.exe`, jadi "Jenis file" selalu `total: 0` dan tampil "Tidak berlaku". Kalau tim ingin baris itu tetap dihitung, itu perubahan rumus dan perlu disetujui dulu.
- Kotak "Hasil cek FileMate" di penutup Rpen sudah tampil dengan data contoh (item 3).

## 11. Cara sementara di UI yang nanti harus diganti

Bagian UI berikut sengaja memakai jalan pintas supaya alurnya bisa dimainkan sekarang. Setelah backend siap, bagian ini diganti.

| Cara sementara | File UI | Diganti dengan |
| --- | --- | --- |
| "Laporkan ke IT" (Kantor) dikirim sebagai `inspect` `sumber` | `workspace_email.js` | `inspect` `report` (item 1) |
| "Blokir & laporkan" (Halte) dikirim sebagai `inspect` `sumber`, lalu `decide` `delete` | `workspace_chat.js` | `inspect` `report`, lalu `decide` `delete` (item 1) |
| "Langganan" (Kamar) dikirim sebagai `decide` `delete` untuk pemasang Pro | `workspace_browser.js` | Tetap begini, tidak perlu aksi baru (item 1) |
| Keluar sebelum semua file diputuskan: file ditandai di browser saja, lalu server menganggapnya `open` saat `finish`, jadi jebakan kena −15 | `workspace_*.js`, `game.js` | `leave` yang menghitungnya 0 dan mencatat "belum diperiksa" (item 2, mengubah skor) |
| Tanda di kartu penutup dihitung di browser kalau pemain keluar lebih awal | `game.js` (`tampilkanPenutupHari`) | `signs` dari `leave` (item 2) |
| Kotak "Hasil cek FileMate" memakai data contoh | `data_tampilan_sementara.js` (`contohFileMate`) | `filemate` di pembahasan kasus (item 3) |
| Hitungan dilaporkan di halaman hasil memakai data contoh | `result.js` (`CONTOH_DILAPORKAN`) | `counts` di `/result` (item 5) |
| Teks tampilan Figma disimpan di browser | `data_tampilan_sementara.js` | `workspace` di `skenario.json` (item 7) |

Cari penanda "CONTOH — menunggu backend item #" di `tampilan/js/` untuk menemukan semua data contoh.

## 12. Error 500 saat mulai sesi tidak tercatat di log

**Yang terjadi:** saat uji UI, `POST /api/session/start` beberapa kali membalas 500 "Terjadi kesalahan di server." setelah puluhan sesi uji berturut-turut di server yang sama. Setelah server dijalankan ulang, error itu tidak muncul lagi, walaupun semua uji diulang dengan urutan yang sama.

**Masalahnya:** `server.log` (stdout dan stderr dari `python backend/wsgi.py`) tidak berisi traceback, jadi penyebabnya belum diketahui. Yang sudah dipastikan dari kode:
- Batas `MAKS_SESI_AKTIF` (500) membalas 503, bukan 500. Jadi kemungkinan bukan dari situ.
- Handler `errorhandler(500)` di `app/__init__.py` memanggil `app.logger.exception`, tapi hasilnya tidak terlihat di log.

**Usulan:**
1. Pastikan error server benar-benar tertulis ke log saat debug mati, misalnya dengan `logging.basicConfig` di `wsgi.py` atau handler file di `create_app`.
2. Coba ulangi dengan puluhan sesi `start` → `finish` berturut-turut tanpa restart.

**Layar:** layar nama (tombol "Mulai hari" menampilkan pesan error dari server).

## 13. Dari fase UX polish: sudah memakai endpoint yang ada

Tidak ada endpoint baru yang dibutuhkan untuk bagian ini. Dicatat supaya tidak ikut diubah:
- **Layar nama:** pratinjau nomor peserta memakai `GET /api/session/next-participant`.
- **Halaman hasil:** baris "Tercatat sebagai peserta-0xx" memakai `participant_code` dari `/result` dan `/save`. Tombol "Masukan terkirim" memakai `feedback_sent` dari `/result`.
- **Proses FileMate Check** (status langkah dan progress bar) murni di browser. File tidak dikirim ke server.
- **Suara simulasi** murni di browser (`suara.js`). File suaranya nanti ditaruh di `tampilan/aset/suara/` dan dicatat di `CREDITS.md`.

---

# Logika inti v2: mesin skor dan klasifikasi

Pembagian dan urutan kerja tim ada di [ALUR-INTEGRASI.md](ALUR-INTEGRASI.md), bagian "Logika inti v2". Item di bawah melanjutkan nomor sebelumnya.

Label:
- **SUDAH ADA**: cukup dicek, dirapikan, atau diberi tes.
- **UBAH**: ada, tapi perlu diubah.
- **BARU**: belum ada.

| Item | Isi | Label | Mengubah skor? |
| --- | --- | --- | --- |
| 14 | Aturan skor pemain v2 | UBAH (sebagian SUDAH ADA) | Ya, untuk aturan keluar lebih awal |
| 15 | Rule matching risiko file dan `weakest_rule` | SUDAH ADA | Tidak |
| 16 | Rumus skor cek link | BARU | Tidak (bukan skor pemain) |
| 17 | Samakan CLI `sprint_logic` dengan aturan web | UBAH | Tidak |
| 18 | Tes unit dan edge case | UBAH (tambah) | Tidak |
| 19 | Bukti untuk video | BARU | Tidak |

## 14. Aturan skor pemain v2

**Titik awal:** `backend/app/scoring/calculator.py` (`nilai()`, `SKOR_AWAL`, `PENALTI_MALWARE`, `PENALTI_FALSE_ALARM`, `PENALTI_HINT`) dan `backend/app/simulation/service.py` (`_hasil_keputusan()`, `_skor_saat_ini()`, `selesaikan()`).

| Aturan | Label | Keadaan sekarang |
| --- | --- | --- |
| Skor minimum 0 | SUDAH ADA | `nilai()` memakai `max(0, SKOR_AWAL - penalti)`. Tinggal ditambah tes kalau belum ada, misalnya 7 jebakan dibuka. |
| Laporkan = 0 | BARU | Aksi `report` belum ada (item 1). Sekarang dikirim sebagai `inspect sumber`, yang hasilnya juga 0. |
| Blokir = 0 | UBAH | Sekarang berupa `inspect sumber` lalu `decide delete`. Kalau yang diblokir file aman, `delete` kena −5. Putuskan: blokir nomor penipu memang selalu ke file jebakan di skenario sekarang, jadi cukup dites, atau blokir dipisah dari `delete`. |
| Langganan = 0 | SUDAH ADA | `decide delete` untuk pemasang Pro, yang memang jebakan, jadi hasilnya "benar" dan 0. Tinggal dites. |
| Keluar sebelum memutuskan | UBAH, **tunggu keputusan tim** | `selesaikan()` menganggap file yang belum diputuskan sebagai `open` (−15 untuk jebakan). Usulan `leave` ada di item 2. |
| Menebak tanpa mengecek: 0, dicatat | SUDAH ADA | `data["impulsif"]` masuk ke `IMPULSIVE`. Cek lagi apakah hitungannya benar setelah `report` ada. |

Contoh tes yang diharapkan:

```python
self.assertEqual(nilai(7, 0, 0), (0, "TINGGI"))     # 100 - 105 tetap 0
self.assertEqual(nilai(0, 0, 0), (100, "RENDAH"))
self.assertEqual(nilai(1, 1, 1), (75, "SEDANG"))
```

## 15. Rule matching risiko file dan `weakest_rule`

**Label:** SUDAH ADA. Fungsinya cuma perlu dicek, dirapikan, dan diuji dengan dataset Rohit.

**Titik awal:**
- `calculator.py`:
  - `BOBOT_ATURAN = {"sumber": 2, "jenis": 4, "checksum": 4, "konteks": 1}`;
  - `BATAS_RISIKO_SEDANG = 2`, `BATAS_RISIKO_TINGGI = 4`;
  - `nilai_risiko_file()`, `kategori_risiko_file()`, `_cek_*`, `EKSTENSI_APLIKASI`.
- `service.py`: `_temuan_skenario()` dan `_aturan_terlemah()`. Aturan yang paling sering terlewat menang. Kalau seri, yang bobotnya lebih besar.

**Yang dikerjakan:**
- [ ] Uji ulang dengan dataset risiko file dari Rohit ([TODO-data-rohit.md](TODO-data-rohit.md) item 9). Tiap baris berisi masukan dan keluaran yang diharapkan.
- [ ] Putuskan apakah fakta dari Linux (Yazid item 6) boleh mengisi `jenis` asli dan `hash`. Kalau boleh, `_jenis_asli()` dan `_cek_checksum()` perlu menerima sumber fakta itu.
- [ ] Kirim hasil per file ke UI setelah kasus selesai (item 3).

## 16. Rumus skor cek link

**Label:** BARU. Di Python belum ada apa-apa. Di browser cuma ada data contoh (`CONTOH_LINK` di `tampilan/js/inspector.js`), yang sudah memakai bobot di bawah.

**Titik awal:** salin pola `nilai_risiko_file()` di `calculator.py`. Tiap aturan punya status `cocok`, `tidak`, atau `belum_bisa_dibuktikan`, plus alasan. Skor = jumlah bobot aturan yang cocok.

| Aturan | Bobot | Cocok kalau |
| --- | --- | --- |
| Mirip merek | 4 | Host mirip domain yang dikenal, tapi tidak sama (misalnya `mitranlaga.example` dan `mitraniaga.example`) |
| Pernah dilaporkan | 4 | Host ada di daftar laporan. Sumber daftarnya belum diputuskan. |
| Umur domain | 2 | Domain lebih muda dari batas tertentu, misalnya 30 hari. Faktanya dari Yazid item 7. |
| Ciri teknis | 2 | Link pendek, alamat IP, punycode (`xn--`), atau tanpa HTTPS. Catatan: HTTPS bukan tanda aman. |
| Desakan | 1 | Pemain memilih ada batas waktu, ancaman, atau minta bayar |

Usulan fungsi:

```python
BOBOT_LINK = {"mirip": 4, "dilaporkan": 4, "umur": 2, "teknis": 2, "desakan": 1}

def nilai_risiko_link(fakta):
    """fakta: {"host", "miripDengan", "dilaporkan", "umurHari", "https", "linkPendek", "alamatIp", "desakan": []}"""
    ...
    return {"skor": 7, "kategori": "TINGGI", "aturan": [{"nama": "mirip", "bobot": 4, "status": "cocok", "alasan": "..."}]}
```

**Perlu diputuskan tim dulu:**
- batas kategori (usulan sama dengan file: sedang ≥ 2, tinggi ≥ 4; skor maksimal 13);
- skor dihitung di browser atau server;
- sumber "pernah dilaporkan".

Kalau dihitung di server, perlu endpoint baru, misalnya `POST /api/cek-link {"host": "mitranlaga.example", "desakan": [...]}`. Yang dikirim cuma host, link tidak pernah dibuka.

## 17. Samakan CLI `sprint_logic` dengan aturan web

**Label:** UBAH.

**Titik awal:** `sprint_logic/algoritma.py` (`periksa_jawaban`, `hitung_skor`, `kategori_risiko`, `cari_kelemahan`) dan `sprint_logic/Logika_Python.py` (`baca_skenario`, `validasi_soal`, `pilih_3_skenario`, `catat_log_pilihan`, `catat_log_hasil`).

**Penting:** versi lengkap kedua file itu baru ada di `main`. Di `Fardan--Frontend`, `Logika_Python.py` masih versi pendek dan `algoritma.py` belum ada. Kerjakan setelah `main` disatukan (ALUR-INTEGRASI langkah 2a), karena `Logika_Python.py` pasti konflik.

| Beda CLI dengan web | Usulan |
| --- | --- |
| `KATEGORI = ("SPOOFING", "HASH", "FATIGUE")` | Ikut web: FATIGUE, SPOOFING, HASH |
| Tidak ada penalti petunjuk | Tambahkan, atau catat bahwa CLI memang tanpa petunjuk |
| Konstanta skor ditulis ulang di `algoritma.py` | Impor dari `backend/app/scoring/calculator.py`, atau tes yang memastikan nilainya sama |
| Belum ada rule matching | Tampilkan hasil `nilai_risiko_file()` saat pemain memilih "Periksa file" |
| `cari_kelemahan()` memakai kategori kasus | Tambahkan `weakest_rule` (aturan yang paling sering terlewat) |
| `catat_log_*` menulis CSV tanpa `sanitasi_teks_csv()` | Lewatkan teks lewat `sanitasi_teks_csv()`. Ini terkait uji ulang A10. |
| `buat_pseudonim()` menghasilkan `A***e`, web menghasilkan `A****M` (`sensor_nama`) | Samakan, atau catat bedanya di dokumen |

## 18. Tes unit dan edge case

**Label:** UBAH (menambah). Tes yang sudah ada di `tests/test_sinkron_frontend.py`: `test_batas_kategori_risiko_file`, `test_fakta_kosong_tidak_error`, `test_tanpa_kode_resmi_checksum_dilewati`, `test_konteks_lebih_dari_satu_tetap_bobot_1`, `test_sumber_beda_huruf_atau_spasi_dianggap_sama`, `test_alamat_mirip_tetap_dianggap_beda`, `test_skor_tiap_file_di_skenario`, `test_hasil_tinggi_sama_dengan_label_ismalware`.

Tes baru yang diusulkan:
- [ ] Skor minimum 0, dan semua kombinasi penalti dari tabel skor di `CLAUDE.md`.
- [ ] `report`, blokir, dan langganan tidak mengubah skor.
- [ ] `leave` (setelah disetujui): file yang belum diputuskan dihitung 0 dan dicatat.
- [ ] Rule matching memakai dataset Rohit (`data/uji/risiko_file.json`). Satu tes membaca semua baris.
- [ ] Skor link memakai dataset Rohit (`data/uji/cek_link.json`). Edge case:
  - host kosong;
  - huruf besar;
  - `www.`;
  - punycode;
  - alamat IP;
  - `umurHari` tidak diketahui (harus "belum bisa dibuktikan", bukan 0).
- [ ] CLI dan web memberi skor dan kategori yang sama untuk keputusan yang sama.
- [ ] Uji ulang B04, B06, A10 setelah semua PR masuk. Tempel baris laporan pengujian aslinya di sini.

## 19. Bukti untuk video

**Label:** BARU.
- [ ] Tabel aturan: bobot, batas kategori, dan contoh satu file per kategori. Bisa diambil dari [TODO-data-rohit.md](TODO-data-rohit.md) item 3.
- [ ] Rekaman terminal `python -m unittest discover -s tests -v` yang lulus.
- [ ] Satu contoh `nilai_risiko_file()` dan `nilai_risiko_link()` dijalankan langsung, dengan output-nya.

# FileMate Check 3 tahap dan halaman admin

UI dua fitur ini sudah jadi dan memakai data contoh. Konsepnya ada di `docs/FILEMATE-CHECK-V2.md`, layarnya di Figma (halaman "Beranda & Scanner" frame C1–C3d, L4, E1, dan halaman "Admin" frame AD0–AD5). Item di bawah melanjutkan nomor sebelumnya.

| Item | Isi | Label | Mengubah skor atau database? |
| --- | --- | --- | --- |
| 20 | Tahap 2: cek reputasi file dan link | BARU | Tidak |
| 21 | Tahap 3: pindai mendalam dan sandbox link | BARU | Tidak |
| 22 | Penggabungan kategori dan kelayakan tahap 3 | BARU | Tidak (bukan skor pemain) |
| 23 | `GET /api/admin/ringkasan` | BARU | Tidak |
| 24 | Log admin dengan filter dan halaman | BARU | Ya, tabel log baru |
| 25 | Papan peringkat admin dan hapus satu entri | BARU | Tidak |
| 26 | Mode demo, reset demo, riwayat aksi admin | BARU | Ya, kolom penanda demo dan tabel riwayat |
| 27 | Token CSRF untuk endpoint admin | BARU | Tidak |
| 28 | Sesi 30 menit dan cookie | SUDAH ADA, tinggal dites | Tidak |
| 29 | Sanitasi CSV dan penyajian halaman admin di `ADMIN_PATH` | Sebagian SUDAH ADA | Tidak |

Perubahan database di item 24 dan 26 baru dikerjakan setelah disetujui tim.

**Titik pertemuan dengan UI:**
- Semua panggilan tahap 2 dan 3 lewat satu fungsi `cekLanjut(jenis, data, contoh)` di `tampilan/js/api.js`. Alamatnya sudah ditulis di `ENDPOINT_CEK`. Begitu endpoint ada, cukup ganti isi `cekLanjut()` supaya memanggil `fetch`. Bentuk `data` yang diharapkan UI ada di contoh respons di bawah dan di `CONTOH_FILE` / `CONTOH_LINK` di `tampilan/js/inspector.js`.
- Halaman admin ada di folder `admin/` (bukan `page/` atau `tampilan/`). Data contohnya ditandai `CONTOH — menunggu backend` di `admin/admin.js`.

## 20. Tahap 2: cek reputasi file dan link

**Kebutuhan:** setelah tahap 1, pengunjung bisa mengirim **kode SHA-256 saja** (file) atau **host dan path tanpa query string** (link) untuk dicocokkan dengan basis data reputasi. Isi file tidak pernah dikirim di tahap ini.

**Endpoint file:** `POST /api/cek/reputasi-file`

```json
// request
{"sha256": "3a7c1e94b0d25f6a8c3e7b19d4f06a2e5c8b71d3f9a04e6b2c5d8e17a3b49f12"}

// data respons
{
  "terdeteksi": true,
  "dikenalResmi": false,
  "sumber": [
    {"nama": "MalwareBazaar (abuse.ch)", "hasil": "Dikenal: file uji EICAR", "status": "bahaya"},
    {"nama": "VirusTotal", "hasil": "61 dari 66 mesin menandai", "status": "bahaya"},
    {"nama": "CIRCL hashlookup", "hasil": "Tidak dikenal sebagai file resmi", "status": "belum"}
  ]
}
```

**Endpoint link:** `POST /api/cek/reputasi-link`

```json
// request (query string dan #... sudah dibuang di browser)
{"host": "mitranlaga.example", "path": "/bayar-tagihan"}

// data respons
{
  "dilaporkan": true,
  "umurHari": 3,
  "umurKet": "Didaftarkan 21 Desember 2026",
  "sumber": [
    {"nama": "Daftar phishing (OpenPhish, URLhaus) di server FileMate", "hasil": "Tercatat sebagai phishing", "status": "bahaya"},
    {"nama": "Google Safe Browsing (potongan hash URL)", "hasil": "Ditandai situs penipuan", "status": "bahaya"},
    {"nama": "Umur domain (RDAP)", "hasil": "Terdaftar 3 hari lalu", "status": "bahaya"}
  ]
}
```

- `status` per baris hanya `bahaya`, `aman`, atau `belum`. "Tidak dikenal" selalu `belum`, bukan `aman`.
- `umurHari` `null` kalau RDAP tidak memberi data. UI lalu menampilkan "nggak tersedia" dan aturan umur domain tidak dihitung.
- Validasi masukan: `sha256` tepat 64 karakter hex huruf kecil; `host` lolos pemeriksaan nama domain (huruf, angka, `-`, `.`, maks 253 karakter), `path` maks 512 karakter dan tanpa `?` atau `#`.
- **Jangan menyimpan** hash, host, atau path di database maupun log. Cukup hitung jumlah pemakaian per tahap untuk item 23.
- Pemanggilan ke layanan luar lewat proxy dari Yazid (TODO Yazid item 12), dengan batas waktu. Kalau layanan tidak tersedia, jawab `503` dengan `{"status": "error", "message": "...", "kendala": "reputasi"}`. UI menampilkan pesan E1 dan hasil tahap 1 tetap berlaku.
- **Keputusan tim:** `terdeteksi` untuk VirusTotal mulai dari berapa mesin? Usulan: **minimal 3 mesin**, supaya satu-dua deteksi palsu tidak langsung membuat Tinggi. MalwareBazaar yang mengenali hash langsung dihitung `terdeteksi`.
- Rate limit per IP (misalnya 20 per menit), memakai pola yang sama dengan `SUBMIT_BATAS_PER_IP`.

## 21. Tahap 3: pindai mendalam dan sandbox link

**Pindai file:** `POST /api/cek/pindai` (`multipart/form-data`, field `bagian` boleh lebih dari satu)

Browser sudah memisahkan bagian berisiko sebelum dikirim:

| Jenis file (dari tahap 1) | Yang dikirim |
| --- | --- |
| Dokumen Office bermakro | `vbaProject.bin` saja |
| Arsip ZIP berisi program | Program di dalamnya saja (`.exe`, `.com`, `.apk`, skrip, dst) |
| Program, APK, atau skrip | File itu sendiri |
| PDF, gambar, dokumen tanpa makro | Tidak ditawarkan tahap 3 |

```json
// data respons
{
  "terdeteksi": true,
  "dihapus": true,
  "hasil": [
    {"nama": "ClamAV", "hasil": "Eicar-Test-Signature", "status": "bahaya"},
    {"nama": "YARA", "hasil": "1 aturan cocok: program di dalam arsip", "status": "bahaya"}
  ]
}
```

- Total ukuran maksimal **20 MB**. Lebih dari itu: `413` dengan `"kendala": "besar"`.
- Pindai di memori atau folder sementara yang langsung dihapus, **tidak pernah dijalankan**. `dihapus: true` hanya dikirim setelah penghapusan benar-benar selesai.
- Jangan mencatat nama file atau IP (TODO Yazid item 17).
- Server sibuk atau clamd mati: `503` dengan `"kendala": "pindai"`.
- Tidak terdeteksi: `terdeteksi: false`, `hasil` berisi `{"nama": "ClamAV dan YARA", "hasil": "Tidak terdeteksi", "status": "belum"}`. UI menulis "bukan berarti aman" dan kategori tetap mengikuti tahap 1.

**Sandbox link:** `POST /api/cek/sandbox`

```json
// request
{"host": "mitranlaga.example", "path": "/bayar-tagihan"}

// data respons
{"teks": "Halamannya meniru tagihan PT Mitra Niaga dan meminta nomor kartu serta kode OTP.", "gambar": "/api/cek/sandbox/abc123.png"}
```

- Situsnya dibuka di urlscan.io mode *unlisted*, bukan di server FileMate. `gambar` opsional; kalau ada, UI bisa menampilkannya nanti.

## 22. Penggabungan kategori dan kelayakan tahap 3

**Penggabungan (dihitung server, UI sekarang menirunya di `gabungKategori()`):**
1. Terdeteksi di tahap 2 atau 3 → **Tinggi**, apa pun skor tahap 1.
2. CIRCL mengenali hash sebagai file resmi → aturan checksum dianggap lolos, lalu skor tahap 1 dihitung ulang.
3. Selain itu → kategori ikut skor tahap 1 (bobot dan batas yang sama dengan `nilai_risiko_file()`).

Usulan: respons item 20 dan 21 ikut membawa `kategoriAkhir` (`RENDAH`/`SEDANG`/`TINGGI`) dan `alasan` (`"dikenal sebagai malware"`, `"terdeteksi antivirus"`), supaya UI tidak perlu menghitung sendiri.

**Kelayakan tahap 3 divalidasi ulang di server**, karena browser bisa diakali:
- [ ] Jenis tiap bagian dicek dari isinya (magic bytes), bukan dari nama. Yang boleh: program (MZ, ELF, APK), skrip, dan `vbaProject.bin` (OLE `D0 CF 11 E0`).
- [ ] PDF, gambar, video, dan dokumen tanpa makro ditolak dengan `422`.
- [ ] Total ukuran ≤ 20 MB, jumlah bagian dibatasi (misalnya maks 10).
- [ ] Tes unit untuk tiap aturan di atas.

## 23. `GET /api/admin/ringkasan`

**Kebutuhan:** angka di bagian Ringkasan halaman admin (AD1). Sekarang hanya jumlah peserta, rata-rata skor, dan sebaran kategori yang asli (dari `/api/dashboard-stats`); sisanya `CONTOH_RINGKASAN` di `admin/admin.js`.

```json
// GET /api/admin/ringkasan?hari=7  (wajib login)
{
  "peserta": {"total": 42, "selesai": 36, "keluar": 6},
  "skor": {"rata": 74, "median": 80},
  "waktu": {"rata_detik": 365, "tercepat_detik": 192},
  "sebaran": {"RENDAH": 18, "SEDANG": 14, "TINGGI": 4},
  "terlewat": [{"aturan": "jenis", "label": "Lihat dulu jenis filenya", "peserta": 17}],
  "jebakan": [{"file": "Revisi_Rapat.pdf.exe", "kasus": "Kantor · email", "dibuka": 21, "persen": 58}],
  "cek": {"tahap1": 120, "tahap2": 48, "tahap3": 9}
}
```

- `terlewat` memakai `weakest_rule` yang sudah ada (item 15).
- `cek` cuma jumlah per tahap, **tanpa nama file atau hash**. Tahap 1 jalan di browser, jadi angkanya hanya bisa dihitung kalau UI mengirim ping anonim. Putuskan bersama apakah ping ini perlu.

## 24. Log admin dengan filter dan halaman

**Kebutuhan:** bagian Log (AD2). Sekarang seluruhnya `CONTOH_LOG`.

```json
// GET /api/admin/log?jenis=keputusan&cari=revisi&halaman=1&per=8  (wajib login)
{
  "total": 312,
  "halaman": 1,
  "baris": [
    {"waktu": "2026-12-24 11:36:02", "jenis": "keputusan", "level": "peringatan",
     "ringkasan": "Kantor: Revisi_Rapat.pdf.exe dibuka tanpa cek (−15)", "peserta": "peserta-042"}
  ]
}
```

- `jenis`: `sesi`, `keputusan`, `cek`, `error`, `login`, `aksi`. `level`: `info`, `peringatan`, `error`.
- IP selalu disamarkan (`103.xx.xx.12`), nama asli tidak pernah masuk, cuma `peserta-xxx`.
- Error 500 dari item 12 ikut tercatat di sini.
- Data lebih dari 30 hari dihapus otomatis (bareng Yazid, TODO Yazid item 17).
- `GET /api/admin/export/log` untuk tombol "Unduh CSV log", memakai `sanitasi_teks_csv()` yang sama.
- **Mengubah database** (tabel log baru): tunggu persetujuan tim.

## 25. Papan peringkat admin dan hapus satu entri

**Kebutuhan:** bagian Papan peringkat (AD4). Sekarang memakai `/api/leaderboard` yang publik (maks 15 entri, tanpa nama disamarkan). Kolom nama disamarkan dan tombol Hapus masih contoh.

```json
// GET /api/admin/peringkat  (wajib login, semua entri)
[{"id": 7, "kode_peserta": "peserta-007", "nama_anonim": "A****M", "skor": 100, "waktu": "4:51", "kategori_risiko": "RENDAH"}]

// DELETE /api/admin/scores/7  (wajib login + CSRF)
{"deleted": 1}
```

- Nama disamarkan **hanya** dikirim lewat endpoint admin, tidak pernah lewat `/api/leaderboard`.
- Hapus satu entri tidak mereset nomor peserta.
- Setiap hapus tercatat di riwayat aksi admin (item 26).
- `GET /api/admin/feedback` sebaiknya ikut membawa `kategori_risiko` dari skor peserta yang sama, supaya kartu masukan (AD3) bisa menampilkan label Baik / Perlu latihan / Rawan. Sekarang UI menampilkan skor.

## 26. Mode demo, reset demo, riwayat aksi admin

**Kebutuhan:** bagian Sistem (AD5). Saklar, tombol reset, dan riwayat sekarang contoh.

```json
// GET  /api/admin/demo            -> {"aktif": false}
// POST /api/admin/demo {"aktif": true}   (CSRF)
// POST /api/admin/demo/reset              (CSRF) -> {"deleted": {"scores": 5, "feedback": 2}}
// GET  /api/admin/riwayat?limit=20 -> [{"waktu": "2026-12-24 10:58:00", "aksi": "CSV Masukan diunduh"}]
```

- Selama mode demo aktif, skor dan masukan baru diberi penanda `demo = 1`. Reset hanya menghapus baris bertanda demo.
- Riwayat mencatat setiap unduhan CSV, kosongkan data, hapus entri, dan perubahan mode demo.
- **Mengubah database** (kolom `demo` di `scores` dan `feedback`, tabel `riwayat_admin`): tunggu persetujuan tim.

## 27. Token CSRF untuk endpoint admin

**Label:** BARU. Sekarang cookie sudah `SameSite=Strict`, tapi belum ada token.

- [ ] Buat token acak per sesi admin saat login berhasil, simpan di `session`.
- [ ] Kirim ke browser lewat `data.csrf_token` di respons `POST /api/admin/login` dan `GET /api/admin/status` (kalau sudah login).
- [ ] Wajibkan header `X-CSRF-Token` yang cocok (`hmac.compare_digest`) untuk semua `POST`/`DELETE` admin, termasuk `logout` dan `clear`. Kalau salah: `403`.
- [ ] `admin/admin.js` (`adminRequest()`) **sudah** membaca `csrf_token` dari respons dan mengirim headernya. Tidak perlu ubah frontend.
- [ ] Tes: POST tanpa token ditolak, dengan token diterima.

## 28. Sesi 30 menit dan cookie

**Label:** SUDAH ADA, tinggal dites.
- `SESI_IDLE_DETIK = 30 * 60` dan `SESI_MAKS_DETIK` di `admin/auth.py`, `PERMANENT_SESSION_LIFETIME` di `__init__.py`.
- `SESSION_COOKIE_HTTPONLY = True`, `SESSION_COOKIE_SAMESITE = "Strict"`, `SESSION_COOKIE_SECURE` dari `COOKIE_SECURE` di `config.py`.
- [ ] Tes: sesi lewat 30 menit tanpa aktivitas → `401`.
- [ ] Pastikan `COOKIE_SECURE=1` di server (TODO Yazid item 15).
- UI menghitung mundur 30 menit sendiri dan kembali ke layar masuk saat mendapat `401`.

## 29. Sanitasi CSV dan penyajian halaman admin

**Sanitasi CSV (kasus A10):** SUDAH ADA di `admin/export.py` lewat `sanitasi_teks_csv()`.
- [ ] Pakai fungsi yang sama untuk ekspor log baru (item 24).
- [ ] Tes: sel yang diawali `=`, `+`, `-`, `@`, tab, atau carriage return tidak terbaca sebagai rumus di Excel.

**Penyajian `admin/`:** BARU.
- [ ] Baca `ADMIN_PATH` dari `.env` (misalnya `/kelola-7f3k`, nilainya tidak masuk GitHub).
- [ ] Sajikan `admin/index.html` di `ADMIN_PATH/`, serta `admin.css` dan `admin.js` di bawahnya. Path lain di luar `STATIC_DIRS` tetap 404 biasa.
- [ ] Tambah header `X-Robots-Tag: noindex, nofollow` dan `Cache-Control: no-store` untuk respons di `ADMIN_PATH`.
- [ ] `admin/` **jangan** dimasukkan ke `STATIC_DIRS`, dan jangan ada tautan ke `ADMIN_PATH` dari halaman publik maupun robots.txt.
- [ ] Kalau Nginx yang menyajikan file statis, aturannya disamakan dengan Yazid (TODO Yazid item 14).
