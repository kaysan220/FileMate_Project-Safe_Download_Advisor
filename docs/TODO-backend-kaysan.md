# TODO backend untuk Kaysan

UI Simulasi sekarang mengikuti Figma (fileKey `CnaIBPrpURLRXQOYuRdkZV`, catatan kode di frame 55:608). Backend belum diubah sama sekali. Di bawah ini daftar data yang masih kurang, dengan contoh request dan response.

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

## 6. Label hasil (tanpa perubahan backend)

`risk_category` di `/result` tetap seperti sekarang. UI yang menerjemahkan labelnya:

| `risk_category` | Label di layar |
| --- | --- |
| RENDAH | Baik |
| SEDANG | Perlu latihan |
| TINGGI | Rawan |

Sudah dipakai di UI (`LABEL_HASIL` di `result.js`): label tampil sebagai "Kebiasaan amanmu: Baik", "Perlu latihan", atau "Rawan".

**Layar:** 8 Hasil.

## 7. Teks sementara yang nanti pindah ke `data/skenario.json`

Semua teks Figma yang belum ada di `skenario.json` sementara dikumpulkan di `tampilan/js/data_tampilan_sementara.js`. File itu diberi tanda "SEMENTARA — pindah ke skenario.json". Isinya:
- layar nama;
- prolog P1–P5;
- peta: nama tempat, jam, tugas, gelembung benda;
- dialog keluar;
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

## 10. Data Kamar yang belum cocok dengan Figma (untuk Rohit)

| Bagian | `skenario.json` sekarang | Figma |
| --- | --- | --- |
| Domain video | `tontonan.example` | `nontonin.example` (aplikasinya NontonIn) |
| Harga EditVideo Pro | Rp99.000 per tahun | Rp99 rb/bulan |
| Jam | Sabtu, 21.30 | Senin, 22.40 (lihat item 8) |

UI menampilkan apa adanya dari `skenario.json`, jadi cukup diganti di data.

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
