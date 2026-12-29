# Scanner FileMate

Scanner pada `page/index.html` mengidentifikasi format dari signature byte, membandingkannya
dengan ekstensi, menjalankan analyzer lokal yang relevan, dan menghitung SHA-256 di browser. Logika utamanya
ada di `tampilan/js/inspector.js`.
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

Hasil utama adalah **Risiko rendah**, **Risiko sedang**, atau **Risiko tinggi**. Tingkat ini dihitung dari empat tanda:

| Tanda | Bobot | Dianggap tanda bahaya kalau |
|---|---:|---|
| Sumber | 2 | File bukan dari situs resmi pembuatnya |
| Jenis file | 4 | Isi file beda dengan yang dikira pengguna, atau namanya menyamar |
| Checksum | 4 | Kode SHA-256 beda dengan kode resmi yang ditempel pengguna |
| Desakan | 1 | Ada yang membuat pengguna terburu-buru |

Skor 0–1 berarti Rendah, 2–3 Sedang, dan 4 ke atas Tinggi, dengan skor maksimal 11. Tiap tanda berstatus
**Tanda bahaya**, **Aman**, atau **Belum bisa dibuktikan**. Status terakhir tidak menambah skor. Kalau tahap 2
atau tahap 3 mendeteksi malware, hasilnya langsung Tinggi. Risiko rendah bukan jaminan file aman.

Pemeriksaan dibagi tiga tahap:

1. **Tahap 1, di browser.** Nama, jenis asli, sumber, dan checksum. File tidak dikirim.
2. **Tahap 2, cek reputasi.** Hanya berjalan setelah tombol ditekan. Yang dikirim hanya SHA-256.
3. **Tahap 3, pindai mendalam.** Hanya untuk program, skrip, arsip berisi program, atau dokumen bermakro
   sampai 20 MB. Bagian yang berisiko dikirim ke ClamAV di server setelah pengguna setuju, dipindai di
   memori, dan tidak disimpan. Hasil "Tidak terdeteksi" bukan bukti aman.

Bagian **Detail teknis** dapat dibuka untuk melihat rincian skor, magic bytes, isi arsip ZIP, SHA-256, dan
hasil analyzer tambahan. Status analyzer adalah `completed` (selesai), `partial` (sebagian), `unsupported`
(belum bisa diperiksa), atau `error`. Analyzer tambahan hanya menjadi bukti teknis dan tidak mengubah skor.
Skor tahap 1 tetap dihitung oleh `nilaiRisikoFile()`.

`tampilan/js/risk_assessment.js` memakai kategori lain (`safe`, `suspicious`, `malicious`, `unknown`). Berkas itu
tidak dimuat halaman mana pun dan hanya dipakai tes.

## SHA-256

| Ukuran file | Cara menghitung |
|---|---|
| Sampai 200 MB | Sekaligus, dengan `crypto.subtle` bawaan browser |
| Di atas 200 MB sampai 2 GB | Per 1 MB, dengan progres dan bisa dibatalkan |
| Di atas 2 GB | Tidak dihitung. Tahap 1 tetap berjalan, tetapi tahap 2 tidak tersedia |

Kode resmi yang ditempel pengguna harus tepat 64 digit heksadesimal, huruf besar atau kecil. Kode yang
cocok hanya membuktikan isi file sama dengan kode itu, bukan bahwa kodenya berasal dari pembuat resmi.
Batas ini hanya berlaku untuk SHA-256; analyzer mengikuti batasnya masing-masing.

## VirusTotal dan privasi

Tombol cek reputasi memakai `POST /api/cek/reputasi-file`. Endpoint ini menerima satu field `{ "sha256": "<64 hex>" }`.
File, `Blob`, dan byte file tidak diterima atau diunggah. Browser mengirim hash hanya setelah
pengguna menekan tombol reputasi; hash dapat diketahui oleh FileMate dan VirusTotal. API key
disimpan hanya di environment server sebagai `VIRUSTOTAL_API_KEY`. Konfigurasi kosong menghasilkan `503`
tanpa request eksternal, dan hasil tahap 1 tetap tampil. File baru disebut terdeteksi kalau minimal 5 mesin
menandainya sebagai malware.

`POST /api/virustotal/lookup` mengembalikan hasil yang lebih lengkap dengan batas yang sama, tetapi saat ini
tidak dipakai frontend.

Skema request, respons, error, cache, dan rate limit lengkap ada di
[API_CONTRACT.md](API_CONTRACT.md). Risiko dan ancaman umum dibahas di [SECURITY.md](SECURITY.md).
