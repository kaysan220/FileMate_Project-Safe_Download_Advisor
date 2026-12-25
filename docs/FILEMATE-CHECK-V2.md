# FileMate Check v2: cara kerja 3 tahap dan pembagian tugas

Dec 24, 2026 · fd

> **Status implementasi (2026-12-25):** pemeriksaan lokal tahap 1 tersedia di beranda.
> `/api/cek/reputasi-file` sudah menjadi adapter VirusTotal; ambang deteksinya 5 mesin yang
> menandai malware. MalwareBazaar dan CIRCL belum diintegrasikan. `/api/cek/reputasi-link`,
> `/api/cek/pindai`, dan `/api/cek/sandbox` belum tersedia dan masih menjawab `404`. Frontend
> tidak mengganti kegagalan itu dengan data contoh. Bagian tahap 2/3 selain reputasi file aktif
> di bawah menjelaskan rancangan/target, bukan layanan yang sudah aktif.

## Ringkasan

FileMate Check v2 memeriksa file dan link dalam tiga tahap. Tiap tahap lebih akurat dari sebelumnya, dan tiap tahap mengirim data lebih sedikit dari yang orang kira. Isi file pribadi tidak pernah meninggalkan perangkat pengguna.

| Tahap | Jalan di | Yang dikirim keluar | Wajib? |
| --- | --- | --- | --- |
| 1. Pemeriksaan lokal | Browser pengguna | Tidak ada | Selalu jalan |
| 2. Cek reputasi | Server FileMate sebagai perantara | Kode SHA-256 file, atau nama domain link | Pengguna klik dulu |
| 3. Pindai mendalam | Server FileMate (ClamAV + YARA) | Hanya bagian berisiko (program, skrip, kode makro) | Opsional, ditawarkan hanya bila tahap 1 menemukan tanda bahaya, dengan persetujuan |

Versi ini menjawab kasus uji B04 di laporan pengujian v0.1.0-beta: scanner lama hanya membaca nama ekstensi, sehingga semua `.exe` dicap berbahaya. Prinsip proposal tetap berlaku: pemeriksaan dasar berjalan lokal di perangkat pengguna.

## Tahap 1: pemeriksaan lokal di browser

Tahap 1 selalu jalan dan tidak mengirim apa pun. Hasilnya meter Rendah, Sedang, atau Tinggi dalam hitungan detik.

### Cek file

1. Pengguna memilih file. Browser membaca isinya langsung di perangkat.
2. Pengguna menjawab pertanyaan singkat: file ini dikira apa (dokumen, gambar, aplikasi), dapat dari mana, ada desakan atau tidak, dan kode resmi (opsional).
3. Pemeriksaan otomatis:
   - **Jenis asli dari magic bytes**, beberapa byte pertama file. Contoh: `%PDF` = PDF, `MZ` = program Windows, `PK` = ZIP, DOCX atau APK, `FF D8` = JPG.
   - **Isi arsip:** bila formatnya ZIP, daftar isinya dibaca untuk membedakan DOCX (`word/`), APK (`AndroidManifest.xml`, `classes.dex`), dan dokumen bermakro (`vbaProject.bin`).
   - **Nama yang menipu:** ekstensi ganda (`.pdf.exe`), karakter pembalik teks (RTLO), spasi panjang sebelum ekstensi.
   - **PDF:** tanda skrip seperti `/JavaScript` dan `/Launch`.
   - **Aturan YARA** yang dijalankan di browser lewat WebAssembly.
   - **SHA-256** dihitung di browser, lalu dicocokkan dengan kode resmi bila pengguna mengisinya.
4. Rule matching yang sama dengan simulasi menghasilkan skor risiko (bagian Aturan naik tahap).

`.exe` dan `.apk` tidak otomatis dicap bahaya. Aturan jenis hanya kena bila jenis yang dikira pengguna berbeda dari jenis asli, misalnya dikira PDF ternyata program.

### Cek link

1. Pengguna menempel link dan menjawab: dapat dari mana, minta login atau bayar, ada batas waktu atau ancaman.
2. Browser merapikan link: query string dan bagian setelah `#` dibuang karena sering berisi token atau email, punycode (`xn--`) diterjemahkan, domain utama diambil.
3. Ciri teknis dicek di browser: alamat IP, tanda `@`, pemendek link (bit.ly), subdomain berlapis, bukan HTTPS, dan domain yang mirip merek terkenal tapi bukan domain resminya.

## Tahap 2: cek reputasi tanpa mengirim isi

Tahap 2 mencocokkan sidik file atau domain dengan basis data ancaman yang sudah dikenal. Isi file tidak pernah dikirim, dan kode SHA-256 tidak bisa dibalik menjadi isi file.

| Untuk | Yang dikirim | Dicek ke | Yang dideteksi |
| --- | --- | --- | --- |
| File | Kode SHA-256 | VirusTotal (aktif; ambang 5 deteksi malware) | Malware yang sudah dikenal |
| File | Kode SHA-256 | CIRCL hashlookup (belum dipasang) | File asli yang dikenal (installer resmi, file sistem), untuk mengurangi peringatan palsu |
| Link | Nama domain | Daftar URLhaus dan OpenPhish yang disimpan di server FileMate | Link phishing dan penyebar malware |
| Link | Potongan hash URL | Google Safe Browsing | Situs berbahaya yang dilaporkan Google |
| Link | Nama domain | RDAP / WHOIS | Umur domain, ditampilkan ke pengguna (“terdaftar 3 hari lalu”) |

Aturan perantara:

- Semua permintaan lewat server FileMate, jadi IP pengguna tidak terlihat oleh pihak ketiga.
- Hash tidak dicatat di log atau database; service VirusTotal hanya menyimpannya sementara di cache memori (bawaan 15 menit). Domain dan IP pengguna tidak disimpan.
- File tidak pernah diunggah ke VirusTotal, karena sampel di sana bisa diakses pengguna lain.
- Hasil “tidak dikenal” berarti belum pernah tercatat, bukan berarti aman.
- Saat ini reputasi file hanya memakai VirusTotal; `dikenalResmi` tetap `false` karena CIRCL belum tersedia.

## Tahap 3: pindai mendalam, hanya bagian berisiko

Tahap 3 memindai dengan antivirus sungguhan (ClamAV) dan aturan YARA di server, tanpa mengunggah dokumen pribadi. Tahap ini hanya ditawarkan bila tahap 1 menemukan program, skrip, arsip berisi program, dokumen bermakro, atau jenis asli yang berbeda dari yang dikira pengguna.

### Yang dikirim

| File | Yang dikirim | Yang tetap di perangkat |
| --- | --- | --- |
| Dokumen Office bermakro | Hanya kode makronya (`vbaProject.bin`) | Isi dokumen |
| ZIP atau RAR berisi program | Hanya file programnya, diekstrak di browser | File lain di arsip |
| `.exe`, `.apk`, skrip | File itu sendiri | Tidak ada, karena program dan skrip hampir tidak pernah berisi data pribadi |
| PDF, gambar, dokumen tanpa makro | Tidak pernah dikirim | Seluruh file (cukup tahap 1 dan 2) |

### Alurnya

1. Layar persetujuan menampilkan persis apa yang dikirim, misalnya “Yang dikirim: kode makro dari dokumen ini (14 KB). Isi dokumen tidak dikirim.” Pengguna mencentang persetujuan lalu memilih kirim.
2. Server memindai bagian itu langsung dari memori dengan ClamAV (`clamd`) dan aturan YARA, tanpa menulisnya ke disk dan tanpa menjalankannya.
3. Bagian itu langsung dibuang. Layar hasil menyatakan “File sudah dihapus dari server”.
4. Hasil ditampilkan apa adanya: nama deteksi bila terdeteksi (contoh: `Eicar-Test-Signature`), atau “tidak terdeteksi” dengan catatan bahwa itu bukan jaminan aman.

Untuk link, tahap 3 setara dengan urlscan.io mode *unlisted*: situsnya dibuka di sandbox mereka, bukan di server FileMate, dan yang dikirim hanya domain dan path tanpa query string.

## Aturan naik tahap dan penggabungan skor

Tahap 3 hanya terbuka bila tahap 1 menemukan tanda bahaya, dan hasil deteksi tahap 2 atau 3 selalu menang atas skor tahap 1.

*Diagram: Hanya tanda bahaya di tahap 1 yang membuka tahap 3 (alur naik tahap FileMate Check · 3 tahap, 1 gerbang)*

+ Tahap 2 dan 3 jalan setelah pengguna klik; tahap 3 butuh persetujuan
+ Tahap 1 · lokal
  + Magic bytes, nama, YARA
  + Skor 0–11, tanpa kirim
+ Tahap 2 · reputasi
  + Kirim hash atau domain
  + Dikenal sebagai ancaman?
+ Tanda bahaya di tahap 1?
+ Tahap 3 · pindai
  + Bagian berisiko saja
  + ClamAV + YARA, lalu dihapus
+ Kategori akhir (highlighted) · Terdeteksi di tahap 2 atau 3 = Tinggi. Selain itu, kategori mengikuti skor tahap 1.
+ Tahap 1 · lokal → Tahap 2 · reputasi
+ Tahap 2 · reputasi → Tanda bahaya di tahap 1?
+ Tanda bahaya di tahap 1? → Tahap 3 · pindai: ya
+ Tahap 1 · lokal → Kategori akhir
+ Tahap 2 · reputasi → Kategori akhir
+ Tanda bahaya di tahap 1? → Kategori akhir: tidak
+ Tahap 3 · pindai → Kategori akhir

Skor tahap 1 memakai bobot yang sama dengan simulasi: sumber 2, jenis 4, checksum 4, konteks 1, total 11. Kategorinya 0–1 Rendah, 2–3 Sedang, 4 ke atas Tinggi. Cek link memakai bobot mirip merek 4, dilaporkan 4, umur domain 2, ciri teknis 2, desakan 1, total 13.

| Hasil tambahan | Pengaruh ke kategori akhir |
| --- | --- |
| Tahap 2: dikenal malware (minimal 5 mesin VirusTotal menandai malware) | Langsung Tinggi |
| Tahap 2: dikenal sebagai file asli (CIRCL) | Aturan checksum dianggap lolos |
| Tahap 2: domain ada di daftar phishing atau malware | Aturan dilaporkan kena (+4) |
| Tahap 2 atau 3: tidak dikenal atau tidak terdeteksi | Tidak mengubah kategori |
| Tahap 3: terdeteksi ClamAV atau YARA | Langsung Tinggi, nama deteksinya ditampilkan |

Satu sampai empat deteksi malware dari VirusTotal tetap ditampilkan, tetapi belum memenuhi ambang
dan tidak membuat `terdeteksi` bernilai `true`.

## Privasi, keamanan server, dan kaitan dengan mata kuliah

Prinsipnya minimisasi data: kirim sesedikit mungkin, hanya bagian yang berisiko, dan jangan simpan apa pun.

Aturan server untuk tahap 3:

- Bagian berisiko dipindai dari memori, tidak ditulis ke disk. Bila terpaksa ke disk, folder karantina sementara ber-`chmod 600` dan langsung dihapus.
- File tidak pernah dijalankan. Proses pemindai berjalan sebagai user non-root.
- Log tidak mencatat nama file, isi file, atau IP untuk endpoint pemindaian. Yang dicatat hanya hasil anonim.
- Batas ukuran (usulan 20 MB) dan batas jumlah pindaian per menit, supaya server tidak disalahgunakan.
- Semua lalu lintas lewat HTTPS. Database signature diperbarui berkala dengan `freshclam`.

| Mata kuliah | Yang diterapkan |
| --- | --- |
| Dasar Keamanan Siber | Confidentiality (isi file tidak keluar), Integrity (SHA-256), defense in depth tiga tahap, privacy by design |
| Algoritma dan Pemrograman | Rule matching risiko file dan link, aturan kapan naik tahap sebagai keputusan berbasis aturan, klasifikasi Rendah/Sedang/Tinggi |
| Linux Fundamental | `file`, `sha256sum`, `clamd`, `freshclam`, YARA, hak akses karantina, user non-root, konfigurasi log Nginx |

Demo memakai file uji EICAR dan file dummy. EICAR adalah file standar yang tidak berbahaya tetapi dikenali semua antivirus sebagai “virus uji”, sehingga sesuai aturan AAS yang melarang data asli.

## Keterbatasan dan rencana pengembangan

FileMate Check bukan pengganti antivirus. Batasnya perlu ditulis di laporan akhir:

- Malware baru yang belum dikenal, di dalam file yang jenisnya benar, bisa lolos dari ketiga tahap. Hasil Rendah bukan jaminan aman.
- Tahap 2 hanya mengenali ancaman yang sudah tercatat di basis data pihak ketiga.
- Phishing di domain lama yang dibobol lolos dari cek umur domain.
- Beberapa domain negara tidak menyediakan data RDAP. Hasilnya “umur tidak tersedia” dan tidak dihitung.
- Kuota API gratis (VirusTotal, Safe Browsing) terbatas, jadi tahap 2 bisa sementara tidak tersedia.

Rencana pengembangan: sandbox dinamis yang menjalankan file di mesin virtual (misalnya CAPE). Cara ini paling akurat, tetapi terlalu berat dan berisiko untuk proyek semester 1.

## Pembagian tugas logika inti v2 (diperbarui)

Logika inti v2 dikembangkan dari Sprint 1, bukan dibuat dari nol. Status: **Ada** = cukup dicek dan dirapikan, **Ubah** = ada tetapi perlu diubah, **Baru** = belum ada.

| Anggota | Tugas | Status | Titik awal |
| --- | --- | --- | --- |
| Kaysan | Skor pemain v2: laporkan, blokir, langganan = 0; aturan keluar sebelum memutuskan; skor minimum 0 | Ubah | `backend/app/scoring/calculator.py`, `service.py` |
| Kaysan | Rule matching risiko file (sumber 2, jenis 4, checksum 4, konteks 1) dan `weakest_rule` | Ada | `calculator.py` |
| Kaysan | Penggabungan skor FileMate Check: tahap 1 + hasil reputasi tahap 2 + deteksi tahap 3, dan aturan kapan tahap 3 ditawarkan | Baru | modul baru di `backend/app/scoring/` |
| Kaysan | Rumus skor cek link (mirip merek 4, dilaporkan 4, umur domain 2, ciri teknis 2, desakan 1) | Baru | modul baru di `backend/app/scoring/` |
| Kaysan | Samakan CLI `sprint_logic` dengan aturan web, tes unit dan edge case | Ubah | `sprint_logic/` |
| Rohit | Fakta tiap file di skenario sebagai masukan rule matching + jawaban yang diharapkan | Ubah | `data/skenario.json` |
| Rohit | Pindahkan teks workspace ke `skenario.json`, acak urutan isi tiap kasus | Ada | `data/skenario.json`; frontend hanya menyimpan konfigurasi tampilan umum di `tampilan/js/tampilan_config.js` |
| Rohit | Aturan YARA buatan sendiri (ekstensi ganda, skrip tersembunyi, makro otomatis) | Baru | folder baru `rules/yara/` |
| Rohit | Data uji: EICAR, dokumen bermakro dummy, arsip berisi program dummy, daftar merek, contoh link `.example` + hasil yang diharapkan | Baru | folder baru `tests/data/` |
| Yazid | `clamd` + `freshclam` + YARA di server, pindai dari memori, user non-root | Baru | server Linux |
| Yazid | Perantara reputasi tanpa log (MalwareBazaar, VirusTotal, CIRCL, Safe Browsing) dan RDAP/WHOIS | Baru | `backend/app/` (endpoint baru) |
| Yazid | Feed URLhaus dan OpenPhish diunduh berkala (cron), hak akses dan log tanpa IP | Baru | server Linux, konfigurasi Nginx |
| Yazid | `file`, `sha256sum`, `ls -l`, `stat` pada file dummy; semua tes jalan di Linux sampai 0 skipped | Ada | `backend/app/simulation/linux_utils.py` |
| Fardan | Tahap 1 di browser: magic bytes, isi ZIP, RTLO, SHA-256, YARA WebAssembly, perapian link | Ubah | `tampilan/js/inspector.js` |
| Fardan | Pemisahan bagian berisiko di browser (makro, program dari arsip) dan layar persetujuan tahap 3 | Baru | `tampilan/js/inspector.js` |
| Fardan | Flowchart dan pseudocode logika inti v2, tabel jejak perubahan dari Sprint 1, review PR | Baru | `docs/` |

### Urutan kerja

1. Hari pertama, bersama: sepakati bobot, ambang kategori, aturan keluar, aturan naik tahap, dan nama field `skenario.json`.
2. Rohit menyelesaikan data uji dan aturan YARA. Kaysan dan Yazid mulai dengan data contoh.
3. Yazid memasang `clamd` dan perantara reputasi. Kaysan membuat penggabungan skor. Fardan membuat tahap 1 dan layar persetujuan.
4. Semua diuji dengan data uji Rohit, termasuk demo EICAR.
5. PR ke `main`, uji ulang kasus B04 (scanner), B06 (feedback kosong), dan A10 (CSV injection), lalu tes bersama.

Prioritas bila waktu sebelum demo 15 Januari 2027 mepet: ClamAV + EICAR, lalu reputasi hash, lalu Safe Browsing dan URLhaus untuk link, lalu YARA, terakhir urlscan.io.

## Acuan layar di Figma

Semua layar ada di [file Figma prototype - filemate 2D](https://www.figma.com/design/CnaIBPrpURLRXQOYuRdkZV), halaman **Beranda & Scanner**. Tiap frame punya kartu kuning “Catatan v2” di bawahnya yang menjelaskan perilakunya. Alur cek file bisa dicoba dari titik mulai prototipe “FileMate Check 3 tahap (cek file)”.

| Frame | Isi |
| --- | --- |
| C1 | Hasil tahap 1 dan tawaran tahap 2 serta tahap 3 |
| C2 | Hasil cek reputasi (MalwareBazaar, VirusTotal, CIRCL) |
| C3a | Persetujuan tahap 3: yang dikirim dan yang tetap di perangkat |
| C3b | Proses pindai, diakhiri “Menghapus dari server” |
| C3c | Hasil terdeteksi (contoh demo: file uji EICAR, `Eicar-Test-Signature`) |
| C3d | Hasil tidak terdeteksi, dengan catatan “bukan berarti aman” |
| L4 | Cek link tahap 2 dan tawaran sandbox urlscan.io |
| E1 | Pesan kendala: file terlalu besar, file tidak terbaca, layanan reputasi tidak tersedia |
| A1 sampai A3 | Menu Satgas: masuk maintainer, rekap masukan, konfirmasi hapus |
| D1 | Contoh tema gelap bagian atas Beranda |

Catatan untuk D1: logo navbar perlu versi terang untuk latar gelap, karena logo yang sekarang masih memakai kotak latar putih.
