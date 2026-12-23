# TODO backend untuk Kaysan

Daftar hal yang skor atau datanya belum cocok dengan "Catatan untuk kode" di Figma (frame 55:608).
UI sudah mengikuti Figma. Backend sengaja belum diubah, jadi untuk sementara hasilnya bisa beda dengan teks di layar.
Daftar ini ditambah setiap langkah Simulasi.

## 1. Aksi baru: Laporkan ke IT, Blokir & laporkan, Langganan resmi

Menurut Figma:
- Ketiga aksi bernilai 0 dan dihitung "nggak dibuka".
- Laporkan ke IT dan Blokir & laporkan juga dicatat sebagai "cek sumber" untuk file itu.

Keputusan Fardan (langkah Kantor):
- Aksi `report` (Laporkan ke IT, juga Blokir & laporkan di Halte) dicatat sebagai bukti cek sumber, tanpa penalti dan tanpa menggantikan keputusan hapus/buka.
- Balasan IT netral dan sama untuk semua lampiran.

Yang terjadi sekarang:
- `AKSI_VALID` di `backend/app/simulation/service.py` hanya `open` dan `delete`.
- Laporkan ke IT hanya memanggil `inspect` dengan alat `sumber`, tanpa `decide`. File itu tetap harus dihapus atau dibuka.
- Langganan resmi mengirim `delete` untuk file bajakan, karena tombol itu cuma ada di jalur file bajakan.

Masalahnya:
- Browser belum tahu file mana yang jebakan sebelum memutuskan, karena `is_malware` baru dikirim setelah `decide`.
- Kalau tombol ternyata menempel ke file aman, UI tidak mengirim apa-apa. Akibatnya file itu dianggap dibuka saat `finish`.

Usulan:
- Endpoint atau alat `report` yang mencatat "cek sumber" dan menambah hitungan "dilaporkan" (lihat bagian 4), tanpa mengubah skor.
- `subscribe` boleh tetap memakai `delete` untuk file bajakan.

## 2. Keluar dari perangkat sebelum memutuskan semua file

Menurut Figma: file yang belum diputuskan dianggap nggak dibuka (0), dicatat "belum diperiksa", dan masuk IMPULSIVE.

Yang terjadi sekarang: `selesaikan()` menganggap file yang belum diputuskan sebagai `open`, jadi file jebakan kena −15.

Usulan:
- Endpoint atau field untuk menandai kasus "ditinggalkan", misalnya `POST /api/session/<sid>/leave {scenario_id}`.
- Setelah itu, file yang belum diputuskan dihitung 0, dicatat `belum diperiksa`, dan menambah `impulsif`.
- Endpoint itu juga sebaiknya mengirim pembahasan kasus (`ending`, `lesson_title`, `lesson_body`, `signs`, `real_case`). Sekarang pembahasan baru datang dari `decide` terakhir, jadi kalau pemain ke ruang rapat lebih awal, penutup kasus memakai teks umum dan tanda yang dihitung di browser.

## 3. Label hasil

| Kategori di DB | Label di layar Figma |
| --- | --- |
| RENDAH | Kebiasaan amanmu: Baik |
| SEDANG | Perlu latihan |
| TINGGI | Rawan |

Kategori di database tidak perlu diubah. Cukup pastikan `result` tetap mengirim kategori yang sama, nanti UI yang menerjemahkannya.

## 4. Status per kasus yang dibutuhkan halaman hasil

Figma menampilkan per kasus:
- catatan temuan yang dikumpulkan pemain;
- jumlah file yang dihapus, dibuka, dan dilaporkan;
- aturan yang sudah dicek per file (sumber, jenis file, checksum).

Sumber, jenis, dan checksum sudah ada di `signs`. Jumlah file yang "dilaporkan" dan catatan temuan belum ada.

Penutup kasus Kantor (frame Kpen) juga punya kotak "Hasil cek FileMate · Risiko TINGGI" per file. Butuh nilai risiko per file dari server setelah kasus selesai. Kotak ini belum dibuat di UI.

## 5. Teks tampilan sementara

Semua teks Figma yang belum ada di `data/skenario.json` dikumpulkan di `tampilan/js/data_tampilan_sementara.js`:
- layar nama;
- prolog P1–P5;
- nama tempat, jam, dan tugas di peta;
- gelembung benda;
- dialog keluar;
- aplikasi kantor: kontak, pesan, telepon, isi dokumen, balasan IT, pesan akibat, dan penutup kasus.

Nanti dipindah ke `skenario.json` setelah UI disetujui.

Jam di peta mengikuti Figma: Senin 08.10, 16.10, 22.40. Di layar komputer kantor Figma memakai 08.42. `skenario.json` masih memakai `Sabtu, 21.30` untuk kasus kamar, jadi jam di HUD berubah saat workspace dibuka.

## 6. Endpoint yang tidak dipakai lagi

- `/api/dashboard-stats`: `dashboard.js` sudah dihapus dan `dashboard.html` cuma redirect ke beranda.

## 7. Nama asli file di banner akibat

Banner "… sudah dijalankan" di Figma menyebut nama asli file (misalnya `.pdf.exe`). Browser baru tahu nama asli kalau pemain sudah membuka Properti. Kalau belum, banner memakai nama yang tampil. Usulan: `decide` dengan `open` ikut mengirim `real_name`.
