# Scanner FileMate

Scanner pada `page/index.html` mengidentifikasi format dari signature byte, membandingkannya
dengan ekstensi, menjalankan analyzer lokal yang relevan, dan menghitung SHA-256 di browser.
Pemeriksaan ini bersifat statis: file, executable, macro, dan script tidak dijalankan.
Scanner bukan antivirus, parser penuh untuk semua format, atau jaminan keamanan.

## Format dan cakupan

| Format/keluarga | Identifikasi | Pemeriksaan lokal dan batasan |
|---|---|---|
| Windows PE (EXE/DLL dan keluarga MZ) | Header `MZ`, lalu validasi struktur PE | DOS/PE signature, COFF, Optional Header, section, dan import dibaca defensif; anomali dilaporkan, bukan verdict malware. Batas file 512 MiB dan byte baca PE 2 MiB. Informasi Certificate Table dapat dikenali, tetapi browser tidak memvalidasi Authenticode, certificate chain, revocation, atau trust. |
| ELF | Magic `7F 45 4C 46` dan field dasar | Header dan tabel/program segment terbatas; maksimum 64 entri tabel ELF dan 64 KiB per tabel. File tidak dijalankan. |
| JPEG, PNG, GIF | Signature format | Metadata header/dimensi terbatas. Gambar tidak didekode penuh; CRC PNG tidak diverifikasi dan JPEG hanya memeriksa sejumlah marker terbatas. |
| PDF | Header `%PDF-1.x` | Token tertentu untuk automatic action, JavaScript, dan embedded file diperiksa pada jendela maksimum 256 KiB/30.000 token. Xref, object stream, filter, dan isi stream tidak divalidasi atau didekode. |
| ZIP | Signature ZIP | Central Directory dibaca terbatas: maksimum 256 entri dan 256 KiB; paling banyak 20 nama ditampilkan. Mendeteksi nama path traversal, nama nested archive, dan rasio kompresi. Isi tidak diekstrak dan konten nested archive tidak diperiksa. |
| OOXML DOCX/DOCM, XLSX/XLSM, PPTX/PPTM | Container ZIP; kecocokan subtipe ditentukan dari nama part | Memeriksa part wajib, nama proyek VBA, dan embedded-object entry. XML dan objek tidak diparse/diekstrak; hasil tetap terbatas/`partial`. |
| RAR, 7z | Signature RAR/7z | RAR mendapat metadata header terbatas. Browser belum memiliki parser untuk mendaftar/memeriksa isi entri RAR/7z; analyzer format melaporkan `unsupported`. |
| OLE (DOC/XLS/PPT/MSI) | Signature compound OLE | Tipe hanya diidentifikasi sebagai container; subtipe dan stream internal tidak diverifikasi secara penuh. |
| ISO BMFF (MP4/M4V/M4A/MOV/3GP) | `ftyp` dan ukuran box awal | Container dikenali, tetapi codec/subtipe dan isi media tidak divalidasi penuh. |
| EBML (MKV/WebM/MKA/WEBA) | Signature EBML | Header terbatas; MKV dan WebM tidak dapat dibedakan dari signature awal saja. |
| MP3 | ID3 atau frame sync | Header/tag terbatas; audio tidak didekode. |
| BAT, CMD, PowerShell | Ekstensi nama digunakan untuk memilih pemeriksaan teks | Pemeriksaan pola teks statis sampai 256 KiB; encoding/pola yang tidak dikenali dapat menghasilkan cakupan terbatas. Script tidak pernah dijalankan. Signature format dapat tetap `unknown`. |

Format lain atau struktur yang tidak valid dapat menghasilkan `unknown`, `partial`,
`unsupported`, atau `error`; perilaku tersebut tidak sama dengan hasil aman.

## Hasil scanner dan penilaian risiko

Tampilan utama hanya menampilkan tiga bagian: **Reputasi VirusTotal**, **Analisis Lokal**, dan
**Penilaian Akhir**. Label yang ditampilkan: `safe` sebagai `SAFE/LOW RISK`, `suspicious` sebagai
`SUSPICIOUS`, `malicious` sebagai `DANGEROUS`, dan `unknown` sebagai `UNKNOWN`; status analisis
lokal `completed`, `partial`, `unsupported`, atau `error` ditampilkan sebagai `COMPLETED`,
`PARTIAL`, `UNSUPPORTED`, atau `ERROR`. Saat file masih dibaca, Analisis Lokal menampilkan
“Sedang diperiksa”. Data teknis berikut tetap tersedia di bagian **Detail Teknis Pemeriksaan** yang
dapat dibuka dan ditutup:

- **Identifikasi file dan hash:** `detected_type` berasal dari signature yang dikenali; `extensionMatch`
  membedakan `match`, `compatible`, `mismatch`, dan `unknown`. Signature yang cocok dengan
  ekstensi tidak membuktikan isi file aman atau valid sepenuhnya.
- **Struktur PE dan section:** header, section, anomali struktur, dan error parser PE.
- **Import table dan library:** status import, jumlah library dan symbol, serta contoh symbol per library.
- **Digital signature dan status verifikasinya.**
- **Static indicators:** temuan dari analyzer statis, beserta finding, alasan, evidence, severity, dan confidence.
- **Detail hasil VirusTotal:** status, verdict, jumlah engine per kategori, kode error, waktu cek, dan tautan laporan.
- **Analyzer lokal:** status `completed`, `partial`, `unsupported`, atau `error`, beserta finding,
  alasan, evidence, severity, dan confidence.
- Analyzer tambahan ditampilkan sebagai bukti teknis, bukan penentu skor; skor tahap 1 tetap dihitung
  oleh `nilaiRisikoFile()`.
- **SHA-256:** dihitung dari byte file pilihan pengguna dengan implementasi SHA-256 streaming di browser (dibaca per chunk 1 MiB; tidak memerlukan Web Crypto).
- **Pencocokan hash manual:** input harus tepat 64 digit heksadesimal (huruf besar atau kecil
  diterima) sebelum dibandingkan. Pencocokan hanya membuktikan byte file sama dengan kode yang
  dimasukkan, bukan bahwa kode tersebut berasal dari pengembang resmi.
- **Reputasi VirusTotal:** status terpisah (`not_requested`, `pending`, `available`, `not_found`,
  `unavailable`, atau `error`) dan hanya diminta setelah tindakan eksplisit pengguna.
- **Keputusan risiko:** `safe`, `suspicious`, `malicious`, atau `unknown`, dengan alasan yang dapat
  ditinjau. `safe` (SAFE/LOW RISK) hanya diberikan jika analisis lokal `completed` tanpa temuan,
  tidak ada Certificate Table yang belum diverifikasi, dan VirusTotal melaporkan 0 `malicious` dan
  0 `suspicious` dengan minimal satu engine yang memberikan hasil. Struktur PE yang valid, VirusTotal
  0/0 tanpa engine, atau keberadaan Certificate Table tidak membuktikan file aman. `malicious`
  (DANGEROUS) diprioritaskan saat VirusTotal melaporkan minimal 5 deteksi malicious, walaupun cakupan
  lokal belum lengkap. Cakupan lokal yang belum lengkap atau reputasi yang tidak tersedia menghasilkan
  `unknown`, kecuali bukti lain sudah cukup untuk `suspicious` atau `malicious`. Alasan lengkap
  penilaian juga ditampilkan di bagian ini.

Analyzer menggunakan pembacaan dengan batas waktu dan batas byte per format. SHA-256 browser
dibatasi **2 GiB**. Hash dihitung per chunk 1 MiB sehingga seluruh file tidak perlu dimuat sekaligus ke memori, tetapi tetap dibaca sampai selesai. Batas ini hanya berlaku untuk hash; analyzer tetap mengikuti batasnya masing-masing.
Jika batas terlampaui, hash tidak dihitung; file asli tidak dikirim ke backend.

## VirusTotal dan privasi

Lookup backend `POST /api/virustotal/lookup` menerima satu field `{ "sha256": "<64 hex>" }`.
File, `Blob`, dan byte file tidak diterima atau diunggah. Browser mengirim hash hanya setelah
pengguna menekan tombol reputasi; hash dapat diketahui oleh FileMate dan VirusTotal. API key
disimpan hanya di environment server sebagai `VIRUSTOTAL_API_KEY`. Konfigurasi kosong membuat
lookup berstatus `unavailable` (`not_configured`) tanpa request eksternal.

Skema request, respons, error, cache, dan rate limit lengkap ada di
[API_CONTRACT.md](API_CONTRACT.md). Risiko dan ancaman umum dibahas di [SECURITY.md](SECURITY.md).
