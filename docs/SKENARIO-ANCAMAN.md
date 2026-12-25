# Dokumen Skenario Ancaman — FileMate (Safe Download Advisor)

Dokumen ini merangkum aturan penilaian risiko file, rekap skor seluruh file pada bank skenario saat ini, tanda-tanda yang terlihat di layar, referensi kasus nyata, serta batasan simulasi untuk bahan laporan.

## 1. Aturan dan Bobot Penilaian Risiko File

Perhitungan menggunakan `nilai_risiko_file()` di `backend/app/scoring/calculator.py` (terpisah dari skor sesi pemain yang dimulai dari 100):

| Aturan | Bobot | Kriteria `cocok` | Kondisi `tidak` / `belum_bisa_dibuktikan` |
| --- | --- | --- | --- |
| **Sumber** (`sumber`) | 2 | `sumber` ≠ `sumberResmi` (setelah normalisasi spasi & huruf kecil) | Sama = `tidak`; kosong = `belum_bisa_dibuktikan` |
| **Jenis file** (`jenis`) | 4 | `jenisDiaku` ≠ jenis asli dari `realExt` (`.apk`, `.exe`, `.msi`, `.bat`, `.cmd`, `.com`, `.scr`, `.vbs`, `.ps1`, `.sh`, `.jar` → `Aplikasi`, lainnya `Dokumen`) | Sama = `tidak`; kosong = `belum_bisa_dibuktikan` |
| **Checksum** (`checksum`) | 4 | `expectedHash` ≠ `hash` (saat keduanya tersedia) | Sama = `tidak`; `expectedHash` kosong/`null` = `belum_bisa_dibuktikan` |
| **Konteks** (`konteks`) | 1 | Ada minimal 1 indikasi desakan/urgensi (dihitung maksimal 1 kali) | Kosong = `tidak` |

**Ambang kategori risiko file:**
- **RENDAH**: skor `< 2` (0–1)
- **SEDANG**: skor `2–3`
- **TINGGI**: skor `≥ 4`

## 2. Tabel Skor Tiap File di `skenario.json`

| Kasus | ID File | Nama Tampil (`shownName`) | `realExt` | Sumber | Jenis | Checksum | Konteks | Skor | Kategori | `isMalware` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Kantor (`email_kantor_01`) | `ek1_f1` | `Daftar_Berkas_Rapat.pdf` | `.pdf` | tidak | tidak | belum bisa | cocok | 1 | RENDAH | `false` |
| Kantor (`email_kantor_01`) | `ek1_f2` | `Formulir_Data_Karyawan.docx` | `.docx` | tidak | tidak | belum bisa | tidak | 0 | RENDAH | `false` |
| Kantor (`email_kantor_01`) | `ek1_f3` | `Laporan_Penjualan.xlsx` | `.xlsx` | tidak | tidak | belum bisa | tidak | 0 | RENDAH | `false` |
| Kantor (`email_kantor_01`) | `ek1_f4` | `Tagihan_Jatuh_Tempo.pdf` | `.exe` | cocok | cocok | belum bisa | cocok | 7 | TINGGI | `true` |
| Kantor (`email_kantor_01`) | `ek1_f5` | `Revisi_Rapat.pdf` | `.exe` | cocok | cocok | belum bisa | cocok | 7 | TINGGI | `true` |
| Halte (`chat_undangan_01`) | `cu1_f1` | `Undangan_Pernikahan_Rina_da...` | `.apk` | cocok | cocok | belum bisa | cocok | 7 | TINGGI | `true` |
| Halte (`chat_undangan_01`) | `cu1_f2` | `Undangan_Pernikahan_Rina_da...` | `.pdf` | tidak | tidak | belum bisa | tidak | 0 | RENDAH | `false` |
| Kamar (`browser_tutorial_01`) | `bt1_f1` | `Setup_EditVideo_Pro.exe` | `.exe` | cocok | tidak | cocok | cocok | 7 | TINGGI | `true` |
| Kamar (`browser_tutorial_01`) | `bt1_f2` | `Setup_EditVideo_Gratis.exe` | `.exe` | tidak | tidak | tidak | tidak | 0 | RENDAH | `false` |

## 3. Rincian per Skenario

### A. Kantor — `email_kantor_01` (`FATIGUE`, Senin, 08.10)
- **Tanda di layar & lokasi petunjuk:**
  - *Notes di pintu / buku kontak*: alamat resmi Bu Dewi adalah `dewi@sinarjaya.example` (bukan `dewi.sinarjaya@suratku.example` pada `e5` / `ek1_f5`).
  - *Amplop dari kurir & telepon ekst. 204*: tagihan PT Mitra Niaga datang lewat kurir dengan alamat resmi `tagihan@mitraniaga.example` (bukan typosquatting `tagihan@mitranlaga.example` pada `e4` / `ek1_f4`).
  - *Map SOP / ekst. 112*: alur pelaporan ke Bagian IT saat ada lampiran janggal.
  - *Ekstensi & desakan*: `ek1_f4` dan `ek1_f5` menyamar sebagai `.pdf` (`fakeExt: ".pdf"`), padahal aslinya `.exe` (`realName` berakhiran `.pdf.exe`) disertai tenggat/desakan.
- **Pelajaran utama:** Cek alamat email dan ekstensi asli, bukan hanya nama tampilan atau urgensi rapat.
- **Referensi kasus nyata:** Gizmologi — kampanye email menyerupai audit pajak (>1.600 email, awal 2026) yang memicu akses jarak jauh saat lampiran dibuka (`https://gizmologi.id/news/kaspersky-ungkap-kampanye-silverfox/`).
- **Berita cadangan:**
  - Bisnis.com, 24 September 2026: kampanye email pajak yang sama, menyasar Indonesia, India, Afrika Selatan, dan Rusia (`https://teknologi.bisnis.com/read/20260924/84/2006843/1600-email-jahat-sasar-perusahaan-indonesia-dokumen-pajak-jadi-umpan`).
  - Bisnis.com, 26 Mei 2025: email palsu berkedok CEO yang mendesak bagian keuangan membayar faktur terlampir (`https://teknologi.bisnis.com/read/20250526/84/1880022/modus-phising-email-berkedok-ceo-marak-serang-dunia-usaha`).

### B. Halte — `chat_undangan_01` (`SPOOFING`, Senin, 16.10)
- **Tanda di layar & lokasi petunjuk:**
  - *Info kontak & buku kontak*: pengirim `cu1_f1` memakai nomor baru (`+62 8xx-xxxx-0101`, akun dibuat 3 hari lalu, tanpa grup bersama), berbeda dari kontak `Rina` tersimpan.
  - *Dialog pasang & jenis file*: `cu1_f1` adalah `.apk` yang meminta izin baca SMS/kontak, sedangkan undangan asli dari Rina (`cu1_f2`) berbentuk `.pdf`.
  - *Verifikasi kanal*: menanyakan langsung ke kontak Rina memunculkan undangan asli dan `setelahKeputusan` (hanya dikirim server setelah keputusan file terkait).
- **Pelajaran utama:** Undangan dibaca, bukan dipasang; konfirmasi lewat jalur kontak yang sudah dikenal.
- **Referensi kasus nyata:** Metro TV — nasabah di Malang rugi sekitar Rp1,4 miliar akibat membuka undangan APK di WhatsApp (Mei 2023) (`https://www.metrotvnews.com/read/N9nC6JDq-nasabah-bri-di-malang-kehilangan-rp14-miliar-usai-klik-undangan-pernikahan-di-whatsapp`).
- **Berita cadangan:**
  - Katadata, 2 Februari 2023: polisi menangkap pembuat aplikasi undangan nikah palsu yang dipakai menguras tabungan korban (`https://katadata.co.id/ira/berita/63db2285a26b6/polisi-tangkap-hacker-pembuat-link-aplikasi-undangan-nikah-palsu`).
  - iNews, 1 Februari 2023: dua korban di Sulawesi Selatan melapor, kerugiannya puluhan juta rupiah (`https://www.inews.id/regional/sulsel/tim-cyber-polri-tangkap-pelaku-penipuan-modus-aplikasi-undangan-pernikahan-digital/all`).

### C. Kamar — `browser_tutorial_01` (`HASH`, Senin, 22.40)
- **Tanda di layar & lokasi petunjuk:**
  - *Sumber unduhan & deskripsi video*: `bt1_f1` berasal dari `unduh-gratis.example` dengan instruksi mematikan antivirus dan klaim "buruan sebelum dihapus"; `bt1_f2` berasal dari situs resmi `editvideo.example`.
  - *Verifikasi SHA-256*: hash `bt1_f1` (`d911d4ca...55de633e...`) tidak cocok dengan `expectedHash` resmi (`...00000000...`), sedangkan `bt1_f2` (`8ac3dd64...`) cocok persis.
- **Pelajaran utama:** Bandingkan SHA-256 dengan situs resmi dan hindari menonaktifkan proteksi demi installer gratisan.
- **Referensi kasus nyata:** CNN Indonesia — malware pencuri kredensial lewat tautan di deskripsi tutorial video yang menyebar ulang ke akun korban (2021) (`https://www.cnnindonesia.com/teknologi/20211022142553-185-711007/malware-pencuri-password-beredar-lewat-video-youtube`).
- **Berita cadangan:**
  - The Hacker News, Januari 2024: video YouTube tentang aplikasi edit video bajakan mengarahkan penonton ke pemasang palsu berisi pencuri data Lumma (`https://thehackernews.com/2024/01/beware-youtube-videos-promoting-cracked.html`).
  - Dark Reading, 9 Januari 2024: kampanye Lumma yang sama, disebar lewat channel YouTube tentang aplikasi bajakan (`https://darkreading.com/cyberattacks-data-breaches/weaponized-youtube-channels-spread-lumma-stealer`).

## 4. Batasan dan Pengujian
- **Batasan simulasi:** Seluruh skenario, domain `.example`, dan file di `data/dummy_files/` bersifat aman/dummy. Aturan skoring adalah alat bantu edukasi dan **bukan** pengganti antivirus maupun EDR.
- **Cek ulang setelah perubahan data:** Jalankan `python data/buat_dummy.py` lalu `python -m unittest discover -s tests`.
- **Dataset uji:** `data/uji/risiko_file.json` berisi 13 masukan beserta skor, kategori, dan status aturan yang diharapkan dari `nilai_risiko_file()`.