# Audit Scanner Frontend Existing

## Ringkasan

Scanner beranda membaca beberapa byte awal untuk mengenali signature, memeriksa pola ekstensi nama file, lalu menghitung SHA-256 lokal untuk pencarian VirusTotal. Ini adalah pemeriksaan heuristik, bukan pemindaian antivirus atau validasi lengkap struktur file. Status "AMAN" saat ini dapat muncul tanpa bukti bahwa isi file cocok dengan ekstensinya.

Audit mencakup [`inspector.js`](../tampilan/js/inspector.js), [`api.js`](../tampilan/js/api.js), dan bagian scanner di [`page/index.html`](../page/index.html).

## Peta fungsi, variabel, event, dan state

### `tampilan/js/inspector.js`

- Global scanner: `lastScannedFileHash`, menyimpan hash terakhir dan tidak dikosongkan ketika scan baru dimulai.
- `DOMContentLoaded`: mencari `#dropzone`, lalu memasang listener `dragover`, `dragleave`, dan `drop`. Drop mengambil file pertama saja.
- `handleLiveFile(file)`: fungsi utama yang menangani pembaruan UI, baca header, deteksi signature, aturan ekstensi, verdict, hash, tautan VirusTotal, dan pencocokan hash manual.
- `checkManualHashMatch()`: membandingkan nilai input dengan hash terakhir dan merender hasil cocok/tidak cocok; tidak memvalidasi format SHA-256.
- Callback lain: callback `DOMContentLoaded`, tiga callback event dropzone, dan callback `map` untuk mengubah byte menjadi teks hex.

Variabel lokal `handleLiveFile` dikelompokkan berdasarkan kegunaan:

- UI/ukuran: `idleGuide`, `resultBox`, `sizeKB`, `sizeText`.
- Header/signature: `sliceBuffer`, `byteArr`, `hexHeader`, `isMZ`, `isELF`, `isJPG`, `isPNG`, `isGIF`, `isPDF`, `isZIP`, `isRAR`, `isMP4`, `isMKV`, `isMP3`, `detectedSignature`.
- Ekstensi/verdict: `safeFileName`, `parts`, `execExts`, `baitDocExts`, `lastExt`, `secondLastExt`, `isExecExt`, `isDoubleExtAttack`, `isHiddenExec`, `isDangerFile`, `isCautionInstaller`, `base`, `badgeTone`, `verdictEl`.
- Hash/hasil: `buffer`, `hashBuffer`, `hashArray`, `vtBtn`, `manualInput`.

`checkManualHashMatch` menggunakan `inputVal`, `badge`, dan `isMatch`. Callback event menggunakan `e`; callback inisialisasi menggunakan `dz`.

### `page/index.html`

Event inline dan kontrol scanner:

- `#dropzone` `onclick` membuka dialog file.
- `#fileInput` `onchange` memanggil `handleLiveFile(this.files[0])`.
- Tombol salin menggunakan `navigator.clipboard.writeText(...)` dan notifikasi toast.
- `#manualOfficialHash` `oninput` memanggil `checkManualHashMatch()`.
- `#vtLookupBtn` adalah tautan biasa, bukan event handler JavaScript.

State UI: `#inspectorIdleGuide`, `#liveScanResult`, `#liveVerdict`, `#liveXrayName`, `#liveRealContent`, `#liveSize`, `#liveHash`, `#vtLookupBtn`, `#manualOfficialHash`, dan `#manualHashVerdict`. Tidak ada flag scan aktif, state error khusus, atau indikator progres hash selain teks "Menghitung sidik jari SHA-256...".

### `tampilan/js/api.js`

- `apiFetchJSON(url, options = {})`: helper request JSON; mengembalikan `null` saat request gagal.
- `apiKirimJSON(url, data)`: helper POST JSON; mengembalikan status dan body, dengan bentuk error ketika request gagal.
- File ini juga menghapus key `localStorage` versi lama. Tidak ada variabel global state scanner dan tidak ada pemanggilan helper API ini dari alur scanner.

## Alur pilih file sampai hasil

1. Pengguna memilih file melalui input atau menjatuhkan file di dropzone. Input tidak membatasi tipe file.
2. `handleLiveFile` mengabaikan nilai file yang kosong, menyembunyikan panduan awal, menampilkan kotak hasil, dan menulis ukuran file.
3. Scanner membaca `file.slice(0, 8).arrayBuffer()` untuk signature. Tampilan hex hanya menunjukkan empat byte pertama.
4. Signature dan ekstensi digunakan untuk menentukan label isi, nama hasil X-ray, dan verdict Aman/Perhatian/Bahaya.
5. Scanner menampilkan placeholder hash, membaca seluruh file lewat `file.arrayBuffer()`, lalu memanggil `crypto.subtle.digest('SHA-256', buffer)`.
6. Setelah hash selesai, scanner memperbarui `lastScannedFileHash`, teks hash, tautan VirusTotal, dan hasil pencocokan hash manual bila input manual sudah terisi.

## Format dan magic bytes yang dikenali

| Format/label | Byte atau pola yang diperiksa |
|---|---|
| Windows MZ | `4D 5A` |
| ELF | `7F 45 4C 46` |
| JPEG | `FF D8 FF` |
| PNG | `89 50 4E 47` |
| GIF | `47 49 46 38` (`GIF8`) |
| PDF | `25 50 44 46` (`%PDF`) |
| ZIP/Office | `50 4B 03 04` |
| RAR | `52 61 72 21` (`Rar!`) |
| MP4/ISO media | `ftyp` pada byte 4-7 |
| MKV/WebM | `1A 45 DF A3` |
| MP3 | Awalan `ID3`, atau pola frame sync: byte pertama `FF` dan tiga bit teratas byte kedua bernilai 1 |
| Tidak dikenali | Label default "Dokumen Teks / Data Umum"; tidak ada validasi bahwa isi benar-benar teks |

Deteksi hanya mencocokkan sebagian header, bukan memvalidasi struktur file. ZIP yang tidak diawali local-file header `PK 03 04` dapat tidak terdeteksi; signature EBML yang sama dipakai untuk label MKV/WebM. Karena tampilan header hanya empat byte pertama, marker `ftyp` MP4 tidak terlihat di sana.

Aturan ekstensi:

- Ekstensi executable: `exe`, `msi`, `bat`, `vbs`, `scr`, `sh`, `cmd`, `ps1`, `com`, `pif`.
- Ekstensi umpan untuk deteksi ekstensi ganda: `pdf`, `doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx`, `txt`, `jpg`, `jpeg`, `png`, `gif`, `mp3`, `mp4`, `mkv`, `zip`, `rar`, `csv`.
- Bahaya: ekstensi ganda umpan + executable, atau header MZ/ELF dengan ekstensi non-executable.
- Perhatian: ekstensi executable atau header MZ/ELF selain kondisi Bahaya.
- Selain itu: Aman. Scanner tidak membandingkan semua ekstensi dengan semua signature; contoh `.jpg` dengan isi yang tidak cocok tetap dapat berstatus Aman.

## Penanganan kondisi dan VirusTotal

- **File kosong:** diterima; header kosong jatuh ke label default. Tidak ada status khusus. Hash file kosong dapat dihitung jika Web Crypto tersedia.
- **File rusak:** tidak diperiksa struktur maupun integritasnya. Awalan yang cocok masih dapat menghasilkan label format.
- **File sangat besar:** baca header hanya memakai maksimum delapan byte, tetapi `file.arrayBuffer()` memuat seluruh isi file untuk hashing. Penggunaan memori tumbuh sebanding dengan ukuran file dan Web Crypto dapat memakai memori tambahan. Tidak ada batas ukuran, progres, atau hashing bertahap.
- **Error baca/Web Crypto:** tidak ada pemeriksaan dukungan `crypto.subtle` dan tidak ada penanganan kegagalan di UI. Penolakan Promise dapat menjadi error yang tidak tertangani.
- **State lama/race:** hash global dan href VirusTotal tidak direset saat scan baru mulai. Jika pembacaan/hash gagal, hasil sebelumnya dapat tertinggal. Beberapa scan yang berjalan bersamaan juga dapat menyelesaikan dan menimpa UI dalam urutan berbeda.
- **Pencocokan manual:** input hanya dibandingkan sebagai string setelah trim/lowercase; format selain 64 digit hex tidak ditolak secara khusus.
- **VirusTotal:** tautan membuka `https://www.virustotal.com/gui/search/<SHA-256>` di tab baru dengan `rel="noopener noreferrer"`. Yang dikirim sebagai kueri adalah hash, bukan isi file. Ini bukan panggilan API atau pemindaian langsung. Tombol tetap aktif ketika hash masih dihitung; href dapat masih `#` atau mengarah ke hash scan sebelumnya.

## Fungsi terkait di file lain

Tidak ditemukan fungsi lain yang menduplikasi scanner file lokal beranda. `inspectFileOnServer` di [`game.js`](../tampilan/js/game.js) memeriksa file skenario simulasi melalui server, bukan file pilihan pengguna. Hash di [`admin.js`](../tampilan/js/admin.js) menangani teks/admin dan memiliki fallback; bukan scanner file. Tabel signature di [`page/guide.html`](../page/guide.html) adalah dokumentasi.

`escapeHTML` dari [`common.js`](../tampilan/js/common.js) dipakai untuk mengamankan nama file saat dirender dan dapat tetap digunakan. Logika pembandingan hash manual dapat dipertahankan, tetapi sebaiknya pisahkan perbandingan murni dari manipulasi DOM.

## Daftar perubahan yang disarankan per file

### `tampilan/js/inspector.js`

1. Pecah `handleLiveFile` menjadi helper yang terpisah untuk membaca/mengenali header, mengklasifikasikan nama, menghitung hash, dan merender hasil; biarkan fungsi utama mengatur urutan alur.
2. Reset hash, verdict manual, placeholder, dan href VirusTotal di awal setiap scan. Nonaktifkan lookup sampai hash scan aktif siap dan cegah hasil scan lama menimpa scan terbaru.
3. Tangani file kosong, kegagalan baca, dan ketiadaan/kegagalan Web Crypto secara eksplisit; tampilkan pesan error dan jangan mempertahankan hash lama sebagai hasil file baru.
4. Bedakan "format tidak dikenali" dari "aman"; jangan menyatakan ekstensi dan isi cocok tanpa aturan pencocokan yang benar-benar memeriksanya.
5. Tentukan strategi file besar: batas ukuran yang dijelaskan kepada pengguna, atau SHA-256 incremental/streaming (Web Crypto `digest()` bukan API streaming). Tambahkan progres jika strategi mendukungnya.
6. Validasi input hash manual sebagai SHA-256 64 digit hex sebelum membandingkan.

### `page/index.html`

1. Tambahkan area status/error yang diumumkan dengan tepat (`aria-live`/role yang sesuai), serta state awal tombol VirusTotal yang tidak dapat dipakai sebelum hash siap.
2. Sesuaikan copy UI agar hasil heuristik tidak diklaim sebagai jaminan aman atau kecocokan tipe file.
3. Jika dipilih batas ukuran, tampilkan batas tersebut dekat kontrol pemilihan file.

### `tampilan/js/api.js`

Tidak perlu perubahan untuk scanner: fungsi API generik tidak dipakai dalam alur pemindaian file lokal.

---

Dokumen ini mencatat audit dan rekomendasi; tidak mengubah implementasi scanner. Tidak ada commit atau push ke GitHub.

Tindak lanjut: butir 6 untuk `inspector.js` sudah diterapkan. Input hash manual divalidasi sebagai 64 digit hex sebelum dibandingkan (`inspectorEvaluateManualHash`). Copy kecocokan diubah dari "FILE ASLI" menjadi "COCOK", dengan catatan bahwa kecocokan hanya membuktikan kesamaan dengan kode yang dimasukkan. Catatan audit di atas tetap dibiarkan sebagai kondisi saat audit.

## Tahap 2 — Kontrak Data dan Status Hasil Scanner

Bagian ini menetapkan kontrak konseptual untuk hasil scanner sebelum analyzer baru ditambahkan. Ini belum mengubah kode dan belum menambahkan endpoint ke `api.js`. Response di bawah adalah bentuk data yang disarankan untuk API atau komunikasi antarmodul.

### Aturan umum kontrak

- Nama properti JSON menggunakan `lowerCamelCase`; pengecualian eksplisit `identification.detected_type` mengikuti nama field yang diminta Tahap 3. Enum menggunakan string huruf kecil sesuai daftar di bawah.
- Properti wajib yang belum diketahui tetap ditampilkan dengan nilai `null`; jangan menghilangkan properti sehingga kegagalan terlihat seperti keberhasilan.
- Daftar yang tidak memiliki item memakai `[]`, bukan `null`.
- Ukuran file dan offset byte memakai bilangan bulat non-negatif. Waktu memakai ISO 8601 UTC.
- Jangan memasukkan isi file atau potongan dokumen pribadi ke response. Bukti scanner berupa metadata terbatas seperti byte signature, offset, dan aturan yang cocok.
- Hasil identifikasi, analisis lokal, reputasi VirusTotal, dan risiko akhir adalah bagian terpisah. Status reputasi tidak menggantikan status analisis lokal.

### Struktur response utama

Setiap response analisis yang berhasil dibentuk menggunakan struktur berikut. Ini pseudo-JSON untuk menunjukkan bentuk; tanda `|` menandai pilihan enum dan bukan nilai literal:

```json
{
  "schemaVersion": "1.0",
  "scanId": "string",
  "file": {
    "name": "string",
    "sizeBytes": 0,
    "claimedExtension": "string atau null",
    "claimedMimeType": "string atau null",
    "sha256": {
      "algorithm": "SHA-256",
      "status": "completed | error | unsupported | not_run",
      "value": "64 digit hex atau null",
      "message": "string atau null"
    }
  },
  "identification": {
    "status": "identified | unknown | ambiguous | error",
    "detected_type": "ID tipe kanonis atau null",
    "candidates": []
  },
  "analysis": {
    "status": "completed | partial | unsupported | error",
    "analyzers": [],
    "findings": [],
    "errors": []
  },
  "reputation": {},
  "risk": {}
}
```

### Identifikasi file

`file` menyimpan fakta yang diketahui dari pilihan file, bukan kesimpulan keamanan:

- `name`: nama file yang dipilih.
- `sizeBytes`: ukuran dalam byte, termasuk `0` untuk file kosong.
- `claimedExtension`: ekstensi terakhir yang diklaim nama file, huruf kecil tanpa titik, atau `null`.
- `claimedMimeType`: MIME dari browser jika tersedia; bukan bukti tipe file.
- `sha256`: status hash independen. `value` hanya diisi setelah hash berhasil dihitung; jangan menaruh hash lama jika scan baru gagal. `message` menjelaskan batas atau kegagalan hash tanpa membuka isi file.

`identification` menyimpan hasil pencocokan format:

- `status`:
  - `identified`: ada satu format yang terpilih.
  - `unknown`: tidak ada signature yang dikenali.
  - `ambiguous`: ada lebih dari satu kandidat dan belum ada pilihan yang dapat dipastikan.
  - `error`: proses identifikasi gagal secara teknis.
- `detected_type`: ID tipe kanonis berdasarkan signature aktual, bukan ekstensi, atau `null` bila tidak dapat dipastikan.
- `candidates`: daftar kandidat dengan bentuk:

```json
{
  "formatId": "windows-pe",
  "label": "Program Windows (PE)",
  "mimeType": "application/vnd.microsoft.portable-executable",
  "confidence": "low | medium | high",
  "evidence": [
    {
      "kind": "magic_bytes",
      "offsetBytes": 0,
      "hex": "4D 5A",
      "ruleId": "mz-prefix"
    }
  ]
}
```

`confidence` menjelaskan kekuatan bukti untuk identifikasi: `high` untuk signature spesifik yang cukup lengkap, `medium` untuk pencocokan parsial/heuristik, dan `low` untuk bukti lemah. MIME yang diklaim pengguna/browser tidak boleh menaikkan confidence identifikasi dengan sendirinya.

### Temuan analyzer dan confidence

Setiap elemen `analysis.findings` adalah temuan lokal dengan struktur:

```json
{
  "id": "filename.double_extension_executable",
  "analyzerId": "filename-consistency",
  "correlationGroup": "filename.double_extension",
  "severity": "low | medium | high | critical",
  "confidence": "low | medium | high",
  "title": "Judul singkat",
  "message": "Penjelasan temuan dan batas interpretasinya.",
  "evidence": [
    {
      "kind": "filename_extension_chain",
      "value": "laporan.pdf.exe"
    }
  ]
}
```

- `id` adalah kode stabil untuk mesin/UI; jangan memakai teks terjemahan sebagai ID.
- `severity` mengukur dampak jika temuan benar, bukan kepastian temuan.
- `confidence` mengukur kekuatan bukti yang mendukung temuan. Confidence rendah tidak berarti file aman.
- `correlationGroup` mengelompokkan temuan yang berasal dari bukti atau perilaku yang sama agar tidak dihitung berulang.
- `evidence` menjelaskan fakta yang memicu temuan; hindari menyertakan isi file.
- `findings: []` berarti tidak ada temuan dari analyzer yang tercantum, bukan bukti file aman.

Setiap analyzer yang dijalankan dicatat di `analysis.analyzers`:

```json
{
  "id": "magic-signature",
  "status": "completed | partial | unsupported | error",
  "message": "string atau null"
}
```

Error teknis dicatat terpisah di `analysis.errors`, misalnya `{ "code": "HASH_UNAVAILABLE", "analyzerId": "sha256", "message": "Web Crypto tidak tersedia." }`. Jangan memasukkan stack trace atau isi file.

### Status analisis

Status `analysis.status` hanya menjelaskan cakupan analyzer lokal pada scan tersebut:

- `completed`: semua analyzer yang diminta dan relevan selesai dijalankan. Hasilnya boleh memiliki temuan atau `findings: []`.
- `partial`: setidaknya satu analyzer selesai, tetapi analyzer lain yang diminta gagal atau tidak didukung.
- `unsupported`: tidak ada analyzer yang dapat memeriksa file/kondisi tersebut dan semua analyzer yang dicoba berstatus `unsupported`.
- `error`: tidak ada analyzer yang menghasilkan analisis yang dapat digunakan karena kegagalan teknis. Bila sebagian analyzer berhasil, gunakan `partial`.

Status per-analyzer juga dapat berupa `partial` bila batas analyzer atau struktur terpotong mencegah sebagian pemeriksaan. Temuan/anomali yang berhasil dikumpulkan tetap dikembalikan.

Tipe yang tidak dikenal tidak otomatis berarti `unsupported`: analyzer signature masih dapat selesai memeriksa dan melaporkan `identification.status: "unknown"`. `unsupported` berarti analyzer yang tersedia memang tidak dapat menjalankan pemeriksaan yang diminta.

### Reputasi VirusTotal

Reputasi memakai objek terpisah agar status layanan eksternal tidak tercampur dengan hasil lokal:

```json
{
  "provider": "virustotal",
  "status": "not_requested | pending | available | not_found | unavailable | error",
  "verdict": "malicious | suspicious | no_detections | unknown",
  "counts": {
    "malicious": 0,
    "suspicious": 0,
    "harmless": 0,
    "undetected": 0
  },
  "checkedAt": "waktu ISO 8601 UTC atau null",
  "reportUrl": "URL atau null"
}
```

- `available`: laporan tersedia; `counts` harus diisi dengan angka non-negatif dan `verdict` diturunkan dari counts.
- `not_found`: hash belum memiliki laporan; counts `null` dan verdict `unknown`.
- `not_requested`, `pending`, `unavailable`, dan `error`: tidak ada verdict reputasi yang dapat disimpulkan; counts `null`, verdict `unknown`.
- Untuk laporan `available`: `malicious > 0` menghasilkan `malicious`; jika tidak, `suspicious > 0` menghasilkan `suspicious`; jika keduanya nol, `no_detections`.
- `no_detections` berarti tidak ada deteksi malicious/suspicious pada laporan yang tersedia, **bukan** bukti bahwa file aman. Jumlah `harmless` tidak menghapus temuan lokal.

### Kategori risiko akhir dan penggabungan

Aturan awal `assessment/category` pada rancangan ini disempurnakan oleh kontrak Tahap 7 di bawah. Kontrak yang berlaku sekarang memakai kategori `safe`, `suspicious`, `malicious`, dan `unknown`, tetapi `safe` hanya berarti tidak ada indikasi dalam cakupan pemeriksaan lengkap—bukan bukti aman secara mutlak.

`risk` menggunakan struktur yang memisahkan bukti lokal, reputasi eksternal, dan keputusan:

```json
{
  "local": {
    "status": "completed | partial | unsupported | error",
    "findings": [],
    "evidenceScore": 0,
    "evidenceGroups": []
  },
  "reputation": {
    "provider": "virustotal",
    "status": "not_requested | pending | available | not_found | unavailable | error",
    "verdict": "malicious | suspicious | no_detections | unknown",
    "counts": null
  },
  "decision": {
    "category": "safe | suspicious | malicious | unknown",
    "reasons": []
  }
}
```

Aturan penggabungan dan bobot terperinci dijelaskan pada bagian Tahap 7. `unknown`, kegagalan VirusTotal, serta pemeriksaan lokal yang tidak lengkap tidak boleh dipetakan menjadi `safe`.

### Contoh response API

Contoh berikut bersifat ilustratif; nilai file dan counts dibuat-buat. Signature MZ cocok dengan ekstensi executable namun nama juga memiliki ekstensi ganda. Pola nama tidak dihitung sebagai bukti malware; pemeriksaan lokal selesai tanpa indikator, sedangkan laporan VirusTotal tidak menunjukkan deteksi. Label `safe` tetap bukan jaminan keamanan:

```json
{
  "schemaVersion": "1.0",
  "scanId": "scan-example-001",
  "file": {
    "name": "laporan.pdf.exe",
    "sizeBytes": 82944,
    "claimedExtension": "exe",
    "claimedMimeType": null,
    "sha256": {
      "algorithm": "SHA-256",
      "status": "completed",
      "value": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "message": null
    }
  },
  "identification": {
    "status": "identified",
    "detected_type": "application/x-dosexec",
    "candidates": [
      {
        "formatId": "windows-mz",
        "label": "Header MZ (keluarga executable Windows/DOS)",
        "mimeType": "application/x-dosexec",
        "confidence": "medium",
        "evidence": [
          {
            "kind": "magic_bytes",
            "offsetBytes": 0,
            "hex": "4D 5A",
            "ruleId": "mz-prefix"
          }
        ]
      }
    ]
  },
  "analysis": {
    "status": "completed",
    "analyzers": [
      {
        "id": "magic-signature",
        "status": "completed",
        "message": null
      },
      {
        "id": "filename-consistency",
        "status": "completed",
        "message": null
      },
      {
        "id": "static-threat",
        "status": "completed",
        "message": null
      }
    ],
    "findings": [],
    "errors": []
  },
  "reputation": {
    "provider": "virustotal",
    "status": "available",
    "verdict": "no_detections",
    "counts": {
      "malicious": 0,
      "suspicious": 0,
      "harmless": 45,
      "undetected": 10
    },
    "checkedAt": "2026-12-21T11:20:00Z",
    "reportUrl": "https://www.virustotal.com/gui/file/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  },
  "risk": {
    "local": {
      "status": "completed",
      "findings": [],
      "evidenceScore": 0,
      "evidenceGroups": []
    },
    "reputation": {
      "provider": "virustotal",
      "status": "available",
      "verdict": "no_detections",
      "counts": {
        "malicious": 0,
        "suspicious": 0,
        "harmless": 45,
        "undetected": 10
      }
    },
    "decision": {
      "category": "safe",
      "reasons": [
        {
          "code": "virustotal_no_detections",
          "source": "virustotal",
          "message": "Laporan VirusTotal tidak menunjukkan deteksi malicious atau suspicious; ini bukan bukti file aman dan tidak menghapus temuan lokal."
        },
        {
          "code": "local_checks_completed_without_indicators",
          "source": "local",
          "message": "Pemeriksaan indikator lokal yang didukung selesai tanpa temuan; ini bukan bukti keamanan mutlak."
        }
      ]
    }
  }
}
```

Contoh hasil tanpa indikasi lokal: `analysis.status: "completed"`, `findings: []`, dan `risk.decision.category: "safe"`; UI wajib menyertakan bahwa ini bukan bukti aman secara mutlak.

Contoh hasil yang belum dapat disimpulkan: jika analyzer `unsupported` atau gagal tanpa temuan yang dapat digunakan dan VirusTotal tidak tersedia/tidak memiliki laporan, `risk.local.status` tetap menunjukkan batas lokal dan `risk.decision.category` adalah `unknown`. Bila server tidak dapat membentuk response sama sekali, gunakan HTTP non-2xx dengan error terstruktur (`code` dan `message`).

## Tahap 3 — Penguatan Identifikasi File

Implementasi identifikasi memperluas helper di [`inspector.js`](../tampilan/js/inspector.js) yang dipakai langsung oleh `handleLiveFile`; tidak ada scanner paralel. Fungsi `identifyFileSignature(fileName, bytes, fileSize)` mengembalikan `detected_type` berdasarkan signature, status header, confidence, bukti signature, kecocokan ekstensi (`match`, `compatible`, `mismatch`, atau `unknown`), dan pola nama.

Perubahan deteksi:

- Memeriksa signature yang lebih lengkap untuk PNG, GIF, PDF, RAR, dan MP3; mempertahankan format MZ, ELF, JPEG, ZIP, ISO BMFF (`ftyp`), serta EBML.
- Menambahkan signature OLE/CFB dan ZIP end-of-central-directory untuk arsip ZIP kosong.
- Mengklasifikasikan OOXML/OLE dan container ISO BMFF/EBML sebagai `compatible` bila signature hanya memastikan container, bukan subtipe. Contohnya header EBML tidak cukup untuk membedakan MKV dari WebM.
- Membandingkan tipe terdeteksi dengan ekstensi terakhir yang dikenal. Ekstensi yang tidak didukung atau tidak dapat diverifikasi memberi `unknown`, bukan dianggap cocok atau tidak cocok.
- Menandai signature parsial atau file yang lebih pendek daripada header minimum sebagai `truncated`; header kosong, header tak dikenal, dan struktur header invalid juga memiliki state terpisah.
- Menandai ekstensi ganda umpan + ekstensi aktif serta nama dengan titik/spasi di akhir sebagai pola berpotensi menyesatkan.
- Format MZ menghasilkan `executionType: "executable"` sebagai klasifikasi format, bukan verdict risiko; ELF tetap `unknown` untuk jenis executable/library tanpa pemeriksaan header lebih lanjut. UI tidak menyatakan format teridentifikasi sebagai bukti keamanan.

Pengujian Node.js di [`tests/inspector.test.js`](../tests/inspector.test.js) menguji signature valid dan byte signature yang diubah untuk format yang didukung, kecocokan/mismatch/kompatibilitas ekstensi, ekstensi ganda, file kosong, signature parsial, file terpotong, header invalid, dan hasil executable tanpa kesimpulan berbahaya.

Validasi Tahap 3: `node --test tests/inspector.test.js` lulus (35 tes); `node --check` untuk scanner dan tes lulus; `git diff --check` lulus. Pemeriksaan ini tetap berbasis signature/header dan tidak memvalidasi integritas seluruh isi file atau membuktikan file bebas malware.

## Tahap 4.1 — PE Analyzer

Analyzer PE berada di [`pe_analyzer.js`](../tampilan/js/pe_analyzer.js) dan dipanggil oleh alur scanner yang sama di [`inspector.js`](../tampilan/js/inspector.js) saat signature MZ terdeteksi. Analyzer hanya membaca rentang kecil menggunakan `File.slice()`; analyzer tidak mengeksekusi file dan tidak mengunggah isinya. PE signature valid memperbarui `detected_type` menjadi `application/vnd.microsoft.portable-executable`.

Pemeriksaan:

- Memastikan magic `MZ`, panjang DOS header, beberapa field DOS header, serta membaca `e_lfanew` dan memvalidasi rentang sebelum membaca.
- Memastikan signature `PE\0\0`, lalu membaca field COFF secara little-endian.
- Mengenali Optional Header PE32/PE32+, membatasi ukurannya, dan memeriksa keberadaan/batas Data Directory.
- Membatasi Section Table sampai 96 section; memeriksa panjang tabel, rentang raw setiap section, rentang virtual, overlap raw, dan pemetaan RVA ke data file-backed.
- Membaca Import Table bila tersedia; memeriksa RVA/length, terminator descriptor/thunk, nama library, serta nama symbol.
- Menyimpan nama import sampai batas analyzer (2.048 symbol total dan 512 per library) agar analyzer statis dapat memeriksa daftar lengkap yang terbaca; UI tetap hanya menampilkan contoh terbatas.
- Merekam anomali struktur sebagai kode dan pesan terpisah dari verdict risiko. Anomali atau import mencurigakan tidak otomatis disebut malware.

Batas analyzer:

| Batas | Nilai |
|---|---:|
| Ukuran file maksimum | 512 MiB |
| Total byte yang dibaca | 2 MiB |
| Satu operasi baca | 64 KiB |
| Optional Header yang dibaca | 4 KiB |
| Jumlah section | 96 |
| Import Directory | 64 KiB |
| Import descriptor / library | 256 / 128 |
| Import symbol / per-library | 2.048 / 512 |
| Panjang nama import | 260 byte |
| Jumlah anomali yang disimpan | 64 |

Status hasil analyzer: `completed` bila pemeriksaan struktur selesai (anomali tetap boleh ada), `partial` bila truncation atau batas analyzer mencegah sebagian pemeriksaan, `unsupported` untuk input non-PE atau file di atas batas ukuran, dan `error` untuk kegagalan baca. `peStatus` terpisah membedakan hasil `valid`, `malformed`, `truncated`, `not_pe`, dan `unsupported`.

Panel UI menampilkan status struktur, ringkasan COFF/section/import, serta anomali secara terbatas; panel menegaskan bahwa hasilnya bukan verdict malware. Pengujian [`pe_analyzer.test.js`](../tests/pe_analyzer.test.js) mencakup PE32/PE32+ valid, section dan import, DOS/PE header terpotong, offset/signature malformed, batas section/import, ukuran ekstrem, input non-PE, dan kegagalan baca.

Validasi Tahap 4.1: `node --test tests/inspector.test.js tests/pe_analyzer.test.js` lulus (46 tes), termasuk pemeriksaan urutan pemuatan script, konflik deklarasi global, dan akses static analyzer ke import setelah 32 nama pertama; `node --check` untuk analyzer, scanner, dan tes lulus; `git diff --check` lulus.

## Tahap 4.2 — Metadata Analyzer

[`metadata_analyzer.js`](../tampilan/js/metadata_analyzer.js) menambah pembaca metadata berbasis format dan dipanggil dari `handleLiveFile` setelah identifikasi. Metadata PE menggunakan hasil `pe_analyzer.js` yang sudah tersedia; parser tidak membaca ulang PE atau mengeksekusi isi file.

| Format terdeteksi | Metadata yang dibaca | Batas interpretasi |
|---|---|---|
| PE/COFF | Machine, timestamp COFF (angka Unix dan UTC bila tersedia), characteristics, format Optional Header, SizeOfImage, jumlah section dan import | Struktur/import PE tetap bukan verdict malware |
| ELF32/ELF64 | Class, byte order, ABI, type, machine, entry point, flags, jumlah program/section header | Tabel program/section tidak dimuat atau dijalankan |
| PNG | Dimensi, bit depth, color type, metode interlace dan nilai IHDR | CRC tidak diverifikasi dan pixel tidak didekode |
| GIF | Versi, dimensi dan field Logical Screen Descriptor | Frame/animasi tidak didekode |
| JPEG | Dimensi, presisi, komponen dan marker SOF | EXIF/APP payload tidak diparse; gambar tidak didekode |
| PDF | Versi header | Object, metadata document-info, JavaScript, dan stream tidak diparse |
| ZIP | Jumlah entri serta offset/ukuran Central Directory dari EOCD | Nama/isi entri tidak dibuka atau diekstrak; ZIP64/multi-disk dibatasi |
| OLE/CFB | Versi, byte order, ukuran sector dan sejumlah field FAT/directory | Stream Office dan macro tidak dibuka |
| RAR | Versi dari signature | Block, daftar file, dan isi arsip tidak diparse |
| ISO BMFF | Major/compatible brands, minor version dan ukuran box `ftyp` | Track/media tidak didekode |
| EBML | DocType dan ukuran/jumlah element header yang diperiksa | Segment dan payload media tidak dibuka |
| MP3 dengan ID3v2 | Versi, flags, ukuran tag dan keberadaan footer | Frame teks/tag tidak dibaca; MPEG frame tidak didekode |

Format tanpa parser yang sesuai (termasuk subtype/script yang tidak tercantum) mengembalikan `unsupported`, bukan metadata kosong yang tampak sukses. `completed` berarti field metadata header yang dirancang berhasil diperiksa, bukan seluruh format atau isi file tervalidasi. Header/field terpotong atau tidak valid, pembacaan melewati batas, atau habis waktu menghasilkan `partial` dengan warning; kegagalan baca menghasilkan `error`. Tidak adanya metadata yang didukung atau metadata malformed tidak menghasilkan threat finding.

Batas metadata analyzer: ukuran file 512 MiB; total pembacaan 256 KiB; satu pembacaan 64 KiB; 256 operasi baca; batas waktu pemrosesan 250 ms; 64 marker JPEG; header EBML 4 KiB dan 64 element; jendela akhir ZIP 65.557 byte; 32 warning. Pembacaan memakai `File.slice()`; file ZIP hanya diperiksa EOCD dan tidak didekompresi. Tag ID3 di atas 16 MiB menghasilkan hasil terbatas tanpa membaca tag tersebut. Nilai sentinel COFF timestamp tidak dikonversi menjadi tanggal dan menghasilkan metadata `partial`. Panel metadata menampilkan field/warning melalui `textContent` dan membedakan hasil unsupported/partial/error.

## Tahap 4.3 — Static Threat Analyzer

[`static_threat_analyzer.js`](../tampilan/js/static_threat_analyzer.js) memeriksa struktur PE dan daftar import hasil analyzer sebelumnya, serta meneruskan finding format non-PE dari `extended_format_analyzer.js`. Parser format dipisah agar aturan statis tidak menduplikasi pembacaan struktur. Tidak ada script, macro, executable, maupun active content yang dijalankan. Untuk format yang belum didukung, status tetap `unsupported`, bukan `completed` tanpa temuan.

Aturan yang digunakan:

| Indicator ID | Kondisi | Severity | Confidence | Alasan pembatasan |
|---|---|---|---|---|
| `pe.writable_executable_section` | Flag section PE memiliki `MEM_WRITE` dan `MEM_EXECUTE` sekaligus | `low` | `medium` | Bisa dipakai runtime/JIT atau software sah; satu flag saja tidak memicu |
| `pe.remote_process_injection_api_set` | Import memuat `OpenProcess`, `VirtualAllocEx`, `WriteProcessMemory`, dan `CreateRemoteThread` atau `NtCreateThreadEx` | `medium` | `medium` | Kombinasi menunjukkan kapabilitas yang perlu ditinjau; debugger/alat administrasi juga dapat memakai API tersebut |

Satu API import, format executable, atau nama section tertentu tidak menjadi temuan dengan sendirinya. Confidence menjelaskan kekuatan bukti bagi indikator, bukan probabilitas bahwa file malware. Setiap finding memisahkan `indicator`, `severity`, `confidence`, dan `evidence` (nama section/flag atau nama API dan library). Analyzer tidak membuat field malware/benign atau verdict aman. Pemeriksaan tidak menghitung entropy, tidak membongkar packer, tidak mengeksekusi file, dan tidak mengklaim bahwa `findings: []` berarti file aman.

Status static analyzer: `completed` jika PE dan data yang diperlukan dapat diperiksa; `partial` jika hasil PE/import dibatasi (temuan positif yang sudah didapat tetap ditampilkan); `unsupported` untuk format non-PE atau input PE yang tak dapat dipastikan; `error` bila hasil analyzer PE gagal secara teknis. UI menyatakan batas ini dan menampilkan severity, confidence, serta bukti; jika pemeriksaan selesai tanpa indikator, teksnya menyatakan “tidak ditemukan indikator yang dipasang”, bukan “aman”.

Pengujian [`metadata_analyzer.test.js`](../tests/metadata_analyzer.test.js) mencakup metadata format umum yang didukung, reuse PE, malformed/truncated/unsupported, file ekstrem, kegagalan baca, dan timeout. Pengujian [`static_threat_analyzer.test.js`](../tests/static_threat_analyzer.test.js) memakai kasus import/section normal, RWX, kombinasi import lengkap dan tidak lengkap, hasil partial, dan finding format non-PE agar hasil terbatas tidak berubah menjadi kesimpulan aman.

Catatan batas gabungan pada tahap tersebut: batas 512 MiB/256 KiB/250 ms berlaku untuk analyzer metadata dan pembacaan header. Kebijakan hashing file kemudian ditetapkan terpisah pada Tahap 5.

Validasi Tahap 4.2/4.3: `node --test tests/inspector.test.js tests/pe_analyzer.test.js tests/metadata_analyzer.test.js tests/static_threat_analyzer.test.js` lulus (60 tes); `node --check` untuk analyzer, scanner, dan seluruh tes JavaScript lulus; `git diff --check` lulus.

## Tahap 4.4 — Digital Signature Analyzer

[`digital_signature_analyzer.js`](../tampilan/js/digital_signature_analyzer.js) menggunakan hasil PE analyzer yang sama untuk memeriksa deklarasi Security Directory dan header record `WIN_CERTIFICATE`. Data yang ditemukan hanya dilaporkan sebagai informasi sertifikat `present_unverified`; status certificate table juga dapat berupa `absent`, `partial`, `malformed`, atau `unknown`.

Validasi Authenticode penuh **belum didukung di mode browser**: analyzer tidak memverifikasi digest Authenticode, tanda tangan PKCS#7, rantai sertifikat, pencabutan sertifikat, atau kebijakan trust. Karena itu `authenticodeValidation.status` selalu `unsupported` dan UI tidak menyatakan tanda tangan valid/tepercaya. Batas analyzer: ukuran file 512 MiB, total header dibaca maksimal 128 byte, maksimal 16 operasi baca, 8 record sertifikat, dan 150 ms. Isi blob sertifikat tidak dibaca.

## Tahap 4.5 — Pemeriksaan format tambahan (parsial)

[`extended_format_analyzer.js`](../tampilan/js/extended_format_analyzer.js) dipanggil dari alur `handleLiveFile` setelah metadata; tidak membuat jalur pemindaian paralel. Temuan format diteruskan ke `staticThreatAnalysis`, sedangkan `extendedFormatAnalysis` tetap tersedia terpisah agar status cakupan parser tidak hilang. Output memakai `findings` dengan `indicator`, `severity`, `confidence`, dan `evidence`; keberadaan indikator bukan verdict malware.

| Format | Pemeriksaan yang tersedia | Batas/hasil |
|---|---|---|
| PDF | Token object/dictionary secara lexical; nama `/JavaScript`, `/JS`, `/OpenAction`, `/AA`, `/EmbeddedFile`, `/EmbeddedFiles`, dan `/Filespec` yang ditemukan di dictionary | Selalu `partial`. Jendela 256 KiB dan 30.000 token; string/comment dilewati dan scan berhenti pada `stream`. Tidak membangun xref/object stream atau memvalidasi isi stream, sehingga marker hanya indikator untuk ditinjau. |
| ZIP | EOCD/central-directory yang tersedia dari metadata; daftar nama, ukuran, metode kompresi, rasio, enkripsi, path absolut/`..`, serta kandidat nested archive berdasar akhiran nama | Selalu `partial`; maksimal 256 entri, 20 entri ditampilkan, 256 KiB central directory. Tidak ekstraksi/dekompresi, tidak verifikasi local header, dan isi nested archive tidak diperiksa. ZIP64 belum diresolusikan. |
| DOCX/XLSX/PPTX dan DOCM/XLSM/PPTM | Pemeriksaan nama part OOXML dalam ZIP, part utama dan `[Content_Types].xml`, `vbaProject.bin`, serta nama di `embeddings/` | `partial`; isi XML, macro, dan embedded object tidak dibuka atau dijalankan. Kehadiran macro/object bukan bukti berbahaya. |
| RAR / 7z | Signature/metadata header terbatas oleh tahap identifikasi/metadata | Daftar entri dan nested archive `unsupported`; belum ada parser entri aman di browser. |
| BAT / CMD / PS1 | Pola teks terbatas untuk encoded command, decode disertai evaluator, dan konstruksi string tertentu | Tidak pernah dieksekusi. Scan maksimal 256 KiB; UTF-8/UTF-16LE saja. Encoding tak terbaca menghasilkan `unsupported`; file lebih besar menghasilkan `partial`. Pola heuristik bukan bukti malware. |
| JPG / PNG | Signature dan metadata struktur dasar melalui [`metadata_analyzer.js`](../tampilan/js/metadata_analyzer.js), termasuk dimensi/frame dan field header yang tersedia | Tidak mendekode piksel atau memvalidasi seluruh file. Status metadata `completed` hanya berarti field terbatas berhasil dibaca, bukan seluruh format tervalidasi. |
| ELF | Header serta tabel program/section dan batas rentang dasar melalui `metadata_analyzer.js` | Pemeriksaan terbatas; tidak menganalisis instruksi, library dinamis, atau perilaku. Static threat rules ELF belum didukung. |

Batas lintas analyzer format: ukuran file maksimal 512 MiB, total baca 256 KiB, satu operasi maksimal 64 KiB, 32 operasi, dan target waktu 250 ms. Header/struktur dibaca dengan `File.slice()`; analyzer tidak mengekstrak atau menjalankan konten aktif. Kebijakan alokasi untuk hash SHA-256 dijelaskan terpisah pada Tahap 5.

Contoh respons gabungan untuk PDF dengan marker JavaScript (field non-esensial dipersingkat):

```json
{
  "identification": {
    "status": "identified",
    "detected_type": "application/pdf",
    "claimedExtension": "pdf",
    "extensionMatch": "match"
  },
  "extendedFormatAnalysis": {
    "analyzerId": "extended-format",
    "status": "partial",
    "format": "pdf",
    "bytesRead": 2048,
    "metadata": {
      "streamContentInspected": false,
      "objectAndXrefResolutionComplete": false
    },
    "findings": [{
      "indicator": "pdf_javascript_action_marker",
      "severity": "low",
      "confidence": "medium",
      "evidence": [{ "kind": "pdf_name_token", "name": "/JavaScript", "occurrences": 1 }]
    }]
  },
  "staticThreatAnalysis": {
    "analyzerId": "static-threat",
    "status": "partial",
    "findings": [{
      "indicator": "pdf_javascript_action_marker",
      "severity": "low",
      "confidence": "medium"
    }]
  },
  "digitalSignatureAnalysis": {
    "status": "unsupported",
    "authenticodeValidation": { "status": "unsupported" }
  }
}
```

`findings: []` hanya berarti tidak ada indikator yang dipasang ditemukan pada cakupan yang berhasil diperiksa. Status `partial`/`unsupported`, file tak terbaca, marker yang tidak ditemukan, dan validasi tanda tangan yang tidak tersedia tidak boleh ditafsirkan sebagai bukti aman; reputasi VirusTotal tetap hasil eksternal dan terpisah.

Validasi Tahap 4.4/4.5: `node --test tests` lulus (74 tes); `node --check` untuk semua analyzer dan tes JavaScript terkait lulus; `git diff --check` lulus.

## Tahap 5 — SHA-256 dan pengelolaan sumber daya

Pemindaian file memakai satu helper `calculateFileSha256()` di [`inspector.js`](../tampilan/js/inspector.js). Helper menghitung SHA-256 dari `ArrayBuffer` byte file terpilih secara langsung; nama, ekstensi, MIME, dan metadata tidak menjadi input hash. Nilai hash yang sama digunakan untuk tautan pencarian VirusTotal dan pembandingan hash manual. Hasil hash terpisah dari status analyzer lokal. Objek `sha256` mempertahankan field kontrak `algorithm`, `status`, `value`, dan `message`; detail kegagalan teknis dikembalikan terpisah di `errors` dengan `analyzerId: "sha256"`.

Web Crypto `subtle.digest()` tidak menyediakan hashing streaming. Karena itu browser tidak diberi file tanpa batas untuk di-buffer: batas hash ditetapkan **64 MiB**. File di atas batas mendapat `sha256.status: "not_run"` dengan pesan batas; `File.arrayBuffer()` tidak dipanggil untuk hash. Analyzer lokal tetap berjalan sesuai batas masing-masing, tetapi tombol VirusTotal dan salin hash tetap nonaktif serta nilai hash lama dikosongkan. Batas 64 MiB membatasi input yang dimuat penuh; browser masih mungkin membuat salinan internal tambahan saat digest, sehingga ini pengurangan risiko memori, bukan jaminan batas penggunaan RAM total.

Jika `crypto.subtle.digest` atau `File.arrayBuffer()` tidak tersedia, hash berstatus `unsupported`, nilai `null`, dan error `HASH_UNAVAILABLE` dicatat. Kegagalan baca, jumlah byte yang tidak sesuai `file.size`, atau penolakan Web Crypto menghasilkan status `error`, nilai `null`, serta kode `FILE_READ_FAILED`, `FILE_READ_INCOMPLETE`, atau `HASH_COMPUTATION_FAILED`. Pesan status ditampilkan di UI; kegagalan hashing sendiri tidak menggagalkan analyzer lokal. Jika `Blob.arrayBuffer()` untuk pembacaan header tidak tersedia/gagal, scanner berhenti sebelum analyzer dan mengembalikan error `file-reader` secara eksplisit. Scan baru menghapus hash/link sebelumnya sebelum membaca file agar tidak ada hash stale.

Pada implementasi Tahap 5, VirusTotal dibuka sebagai tautan pencarian langsung `https://www.virustotal.com/gui/search/<sha256>` setelah hash berhasil. Integrasi Tahap 7 tetap mempertahankan tautan ini dan menambahkan tombol lookup backend terpisah yang hanya berjalan setelah klik pengguna; tidak ada file asli atau byte file yang dikirim. [`api.js`](../tampilan/js/api.js) digunakan hanya untuk request hash-only tersebut.

Validasi Tahap 5: `node --test tests` lulus (74 tes); `node --check` untuk semua analyzer dan tes JavaScript terkait lulus; `git diff --check` lulus. Tes memverifikasi digest cocok dengan hash byte file, batas ukuran terlampaui tanpa membaca seluruh file, Web Crypto/File API tidak tersedia, kegagalan baca/digest, dan penonaktifan link/copy saat hash gagal atau dilewati. Hash hanya dijalankan untuk file berukuran sampai 64 MiB karena `digest()` memerlukan buffer lengkap.

Catatan lanjutan: batas hash kemudian dinaikkan menjadi 2 GiB (`INSPECTOR_HASH_LIMITS` di [`inspector.js`](../tampilan/js/inspector.js)). Paragraf di atas tetap menggambarkan keputusan awal Tahap 5.

## Tahap 6 — Integrasi reputasi VirusTotal di backend

### Audit struktur dan integrasi

Backend memakai Flask application factory di [`backend/app/__init__.py`](../backend/app/__init__.py), konfigurasi terpusat di [`backend/app/config.py`](../backend/app/config.py), blueprint terpisah untuk fitur, helper respons JSON di `common/respons.py`, dan limiter lokal per-IP di `common/kiriman.py`. Integrasi ditambahkan sebagai paket [`backend/app/virustotal/`](../backend/app/virustotal/__init__.py), dengan blueprint didaftarkan oleh factory. Lookup memakai standard library `urllib`; tidak perlu dependency HTTP baru.

### Kontrak endpoint

- `POST /api/virustotal/lookup`
- Request JSON harus berisi tepat satu properti `sha256` dengan 64 digit heksadesimal. Nilai dinormalisasi menjadi huruf kecil. Field tambahan, body non-JSON, dan hash tidak valid ditolak; tidak ada field file maupun endpoint upload.
- Endpoint melakukan `GET https://www.virustotal.com/api/v3/files/{sha256}`. Byte file tidak dikirim ke FileMate atau VirusTotal; hanya hash yang dikirim ke layanan reputasi. API key berada di header upstream `x-apikey`, bukan di URL, body, frontend, atau respons.
- Respons memisahkan status layanan eksternal dari hasil analyzer lokal. Hash ditemukan memberi `status: "available"` dan `verdict: "malicious"`, `"suspicious"`, atau `"no_detections"` berdasarkan statistik provider. Hash yang tidak ditemukan memberi `status: "not_found"` dan `verdict: "unknown"`; ini bukan bukti aman. Provider gagal/tidak tersedia memberi `status: "unavailable"` dan `verdict: "unknown"`.
- Provider 429, timeout/kegagalan jaringan, konfigurasi key yang hilang, respons upstream tidak valid, serta kesalahan provider ditangani dengan status unavailable dan kode error aman. Retry-After provider diteruskan hanya sebagai angka yang dibatasi. Redirect upstream ditolak agar key tidak diteruskan ke host lain.
- API menolak atau membatasi request lokal di 4 permintaan/IP/60 detik secara default. Cache in-memory menyimpan hasil tersedia dan not-found selama 900 detik, maksimum 1.000 hash; hasil unavailable tidak dicache. Keduanya per proses, sehingga produksi multi-worker perlu limiter/cache bersama atau pembatas tambahan di reverse proxy.

### Konfigurasi dan dokumentasi

Atur `VIRUSTOTAL_API_KEY` di environment server (contoh nama variabel tersedia di [`.env.example`](../.env.example)); jangan mengisi key di frontend atau mengirimkannya melalui request klien. Nilai lain yang dapat dikonfigurasi: `VIRUSTOTAL_REQUEST_TIMEOUT_DETIK` (default 5), `VIRUSTOTAL_CACHE_TTL_DETIK` (900), `VIRUSTOTAL_CACHE_MAKS_ENTRI` (1.000), `VIRUSTOTAL_LOOKUP_BATAS_PER_IP` (4), `VIRUSTOTAL_LOOKUP_JENDELA_DETIK` (60), `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT` (4), dan `VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI` (100).

Kontrak endpoint dan contoh respons dicatat di [`docs/API_CONTRACT.md`](../docs/API_CONTRACT.md), arsitektur di [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md), serta perlindungan privasi/key di [`docs/SECURITY.md`](../docs/SECURITY.md). Tahap 7 menghubungkan endpoint lewat aksi lookup eksplisit di UI; tautan pencarian langsung tetap tersedia dan tidak membocorkan API key server.

Validasi terarah: `python -m unittest discover -s tests -p test_virustotal.py -v` lulus (8 tes pada tahap ini; jumlah saat ini 13 tes), mencakup validasi input, lookup/cache, rate limit lokal dan provider, 404/unknown, timeout, redirect, serta tidak adanya key dalam respons.

## Tahap 7 — Risk Assessment Engine

### Skema temuan seragam

[`risk_assessment.js`](../tampilan/js/risk_assessment.js) menormalkan temuan dari hasil analyzer lokal ke satu bentuk:

```json
{
  "id": "pe.remote_process_injection_api_set",
  "analyzerId": "static-threat",
  "correlationGroup": "pe.remote_process_injection",
  "indicator": "remote_process_injection_api_set",
  "severity": "low | medium | high | critical",
  "confidence": "low | medium | high",
  "title": "Judul bukti",
  "message": "Penjelasan dan batas interpretasi",
  "evidence": [{ "kind": "pe_import", "symbol": "CreateRemoteThread" }]
}
```

`id` stabil dan unik global; `analyzerId` menandai analyzer sumber; `correlationGroup` menyatakan bukti yang bergantung/berkorelasi; `severity` adalah dampak jika temuan benar; `confidence` adalah keyakinan bukti. `evidence` wajib berupa daftar objek terbatas yang memiliki `kind`. Finding yang rusak atau terpotong membuat cakupan lokal setidaknya `partial`, bukan lolos sebagai hasil bersih. Salinan temuan dengan ID sama dideduplikasi lintas analyzer; atribut severity/confidence terkuat dan bukti unik dipertahankan.

Semua hasil analyzer (`pe-structure`, `digital-signature`, `file-metadata`, `extended-format`, `static-threat`) menyediakan `findings: []`, termasuk bila analyzer tidak mengeluarkan indikator. Peringatan, anomali struktur, dan info sertifikat tetap di field masing-masing; tidak otomatis menjadi finding risiko. `staticThreatAnalysis` menggabungkan temuan PE dan format, sedangkan parser format juga mengembalikan temuannya sendiri. Engine memproses keduanya dan mendeduplikasi temuan yang sama. Kelompok dependensi yang eksplisit: marker aksi JavaScript/otomatis PDF memakai `pdf.active_action_markers`; pola script decoder/evaluator memakai `script.obfuscation_patterns`; macro dan embedded object OOXML memakai `ooxml.active_content`. Temuan lain memakai ID sendiri sebagai group kecuali analyzer menyatakan korelasi lain. PE anomalies, metadata/warnings, nama ekstensi, mismatch signature, serta label executable bukan temuan ancaman kecuali analyzer mengeluarkan finding berbukti dengan skema tersebut.

### Pemisahan hasil

Hasil `assessFileRisk({ analysisStatus, analyzers }, reputation)` menjaga tiga bagian agar tidak tercampur. `analysisStatus` adalah status agregat analyzer indikator lokal; `analyzers` berisi hasil analyzer yang menyediakan `findings`:

- `local`: status cakupan lokal, temuan canonical, bobot bukti, dan daftar group independen.
- `reputation`: status VirusTotal, counts, verdict provider yang tervalidasi. Nilai ini tidak mengubah atau menghapus temuan/status lokal.
- `decision`: kategori akhir serta `reasons` yang menyebut sumber dan finding ID pendukung.

Contoh hasil engine:

```json
{
  "schemaVersion": "1.0",
  "local": {
    "status": "partial",
    "findings": [{
      "id": "pdf.javascript_action_marker",
      "analyzerId": "extended-format",
      "correlationGroup": "pdf.active_action_markers",
      "indicator": "pdf_javascript_action_marker",
      "severity": "low",
      "confidence": "medium",
      "title": "Nama aksi JavaScript PDF ditemukan",
      "message": "Marker lexical ditemukan; isi aksi tidak divalidasi.",
      "evidence": [{ "kind": "pdf_name_token", "name": "/JavaScript" }]
    }],
    "evidenceScore": 0.75,
    "evidenceGroups": [{ "id": "pdf.active_action_markers", "score": 0.75, "findingIds": ["pdf.javascript_action_marker"] }]
  },
  "reputation": {
    "provider": "virustotal",
    "status": "unavailable",
    "verdict": "unknown",
    "counts": null,
    "checkedAt": null,
    "reportUrl": null,
    "errorCode": "lookup_failed"
  },
  "decision": {
    "category": "unknown",
    "reasons": [
      { "code": "local_indicator_below_threshold", "source": "local", "findingId": "pdf.javascript_action_marker", "message": "..." },
      { "code": "virustotal_unavailable", "source": "virustotal", "message": "Lookup VirusTotal tidak tersedia; hasil analisis lokal tetap digunakan." },
      { "code": "local_evidence_below_threshold", "source": "coverage", "message": "..." }
    ]
  }
}
```

### Bobot bukti lokal dan aturan kategori

Bobot severity: `low=1`, `medium=2`, `high=3`, `critical=4`. Pengali confidence: `low=0.5`, `medium=0.75`, `high=1`. Nilai sebuah finding adalah perkalian keduanya. Dalam satu `correlationGroup` hanya nilai finding tertinggi yang dihitung; nilai group independen dijumlahkan. Duplikasi ID tidak dihitung dua kali. Ambang lokal `suspicious` adalah skor `>= 1.5`.

| Kategori | Definisi dan aturan |
|---|---|
| `safe` | Status analyzer indikator lokal `completed`, tidak ada finding, dan tidak ada sinyal positif reputasi. Artinya tidak ditemukan indikasi dalam cakupan; **bukan** “terbukti aman”. Kegagalan/tidak adanya reputasi saja tidak mengubah hasil lokal lengkap menjadi `unknown` atau menghapus temuan. |
| `suspicious` | Bukti lokal mencapai skor 1.5 atau lebih; atau laporan VirusTotal tersedia dengan deteksi suspicious; atau ada 1–4 deteksi malicious (di bawah ambang konsensus kategori malicious). Temuan tetap ditampilkan saat analyzer `partial`. |
| `malicious` | Laporan VirusTotal `available` dan sedikitnya 5 engine melaporkan malicious. Aturan ini membutuhkan konsensus multi-engine; kategori ini tidak diturunkan dari ekstensi executable atau heuristik lokal saat ini. |
| `unknown` | Tidak ada sinyal positif kuat dan cakupan lokal bukan `completed`, atau hanya ada finding di bawah ambang. Termasuk format unsupported, analisis gagal/partial tanpa temuan, dan hasil lokal ambigu. `no_detections`, `not_found`, atau kegagalan VirusTotal tidak mengubah cakupan tidak lengkap menjadi `safe`. |

VirusTotal di sini memiliki dua ambang yang disengaja: verdict provider tetap mengikuti kontrak endpoint (`malicious > 0`), tetapi keputusan akhir memakai `malicious >= 5` untuk kategori `malicious`; hitungan `malicious` 1–4 tetap `suspicious`, bukan diabaikan. Ini mengurangi risiko satu deteksi provider menjadi keputusan malicious yang berlebihan.

Aturan konflik:

1. Reputasi VirusTotal `malicious` dengan konsensus minimal 5 menjadi kategori akhir `malicious`, walaupun analyzer lokal tidak menemukan indikator atau berstatus unsupported. Status dan findings lokal tetap ditampilkan apa adanya.
2. Sinyal provider suspicious atau 1–4 deteksi malicious menjadi setidaknya `suspicious`; finding lokal tidak ditimpa.
3. `no_detections` tidak menurunkan skor lokal dan tidak menghapus finding lokal. Ia juga tidak menaikkan status analisis lokal menjadi completed.
4. `not_found`, `unavailable`, `error`, atau `pending` menambah alasan reputasi tidak diketahui, tetapi keputusan masih memakai hasil lokal. Kegagalan request tidak mengosongkan daftar temuan lokal.
5. Signature executable, filename/double extension, atau mismatch ekstensi sendiri tidak menambah skor. Hanya bukti analyzer yang memenuhi skema bisa menjadi finding.

### Contoh kasus

| Bukti lokal | VirusTotal | Hasil |
|---|---|---|
| PE checks `completed`, findings kosong | `not_requested` atau unavailable | `safe`, dengan penjelasan bahwa pemeriksaan selesai tanpa indikasi, bukan bukti aman |
| PE import-set: severity medium, confidence medium (2 × 0.75 = 1.5) | `no_detections` | `suspicious`; hasil VirusTotal tidak menurunkan indikator lokal |
| Dua marker PDF severity low/confidence medium pada group yang sama (maksimum 0.75); parser partial | unavailable | `unknown`; marker dan keterbatasan parser tetap terlihat |
| Dua bukti low/medium pada group berbeda (0.75 + 0.75) | not found | `suspicious` oleh bukti lokal independen |
| Cakupan lokal unsupported | tersedia, malicious=2 | `suspicious`; jumlah belum memenuhi ambang kategori malicious |
| Cakupan lokal unsupported | tersedia, malicious=5 | `malicious`; local tetap unsupported dan tidak dihapus |
| Ekstensi `.pdf.exe` tanpa finding analyzer | no detections | ekstensi tidak menambah skor; keputusan bergantung pada cakupan scan dan temuan yang nyata |

### UI dan pengiriman lookup

Panel `liveRiskAssessment` menampilkan kategori, cakupan/score lokal, status/counts VirusTotal terpisah, serta alasan keputusan per sumber. `safe` selalu menyertakan caveat “bukan bukti file aman secara mutlak”; `unknown` menjelaskan kegagalan/cakupan yang belum lengkap.

Lookup backend berjalan hanya setelah pengguna menekan tombol **Cek reputasi untuk penilaian**. Request mengirim tepat `{ "sha256": "<hash>" }`; file/Blob/byte tidak dikirim. Tautan pencarian langsung VirusTotal tetap tersedia terpisah. Hash baru mereset reputasi ke `not_requested`. Jika lookup gagal, hasil lokal saat ini dipertahankan dan keputusan dihitung ulang tanpa sinyal reputasi. Respons lama diabaikan bila hash yang sedang dipindai sudah berubah.

### Unit test

[`tests/risk_assessment.test.js`](../tests/risk_assessment.test.js) menguji kategori safe/unknown, bobot dan korelasi, deduplikasi temuan, ambang 1.5, ambang consensus VirusTotal, konflik no-detections, unavailable, dan respons malformed. [`tests/metadata_analyzer.test.js`](../tests/metadata_analyzer.test.js) menguji integrasi UI/scan: hash-only request, kegagalan reputasi yang mempertahankan temuan PDF, serta konflik saat VirusTotal memberikan hitungan deteksi.

Validasi Tahap 7: `node --test tests` lulus (82 tes); `python -m unittest discover -s tests -p test_virustotal.py -v` lulus (8 tes); `node --check` pada JavaScript yang berubah dan `git diff --check` lulus. UI juga diperiksa di browser: analyzer unsupported tetap memberi kategori `unknown`, lookup belum diminta, dan tombol reputasi hanya aktif setelah hash tersedia.

## Tahap 8 — Integrasi UI Scanner

### Alur UI dan aksesibilitas

- `#dropzone` tetap dipakai, kini dapat dioperasikan dengan klik, `Enter`, atau `Space`; area memiliki nama aksesibel, deskripsi bantuan, dan indikator fokus keyboard.
- Pemilihan file, drag-and-drop, lookup VirusTotal, salin hash, dan pencocokan hash manual ditangani melalui listener di satu blok `DOMContentLoaded`. Handler inline untuk alur scanner dihapus. Nilai input file dikosongkan setelah pilihan ditangkap agar file yang sama dapat dipilih ulang.
- Setiap scan baru mendapat generation ID. Hasil pembacaan/analyzer/hash yang terlambat dan error dari scan lama diabaikan sehingga tidak mengganti hasil file terbaru.
- `#liveScanStatus` mengumumkan progres dan hasil melalui live region serta mengatur `aria-busy`. Status akhir dihitung dari gabungan status analyzer: cakupan campuran menjadi `partial`, semua analyzer unsupported menjadi `unsupported`, dan error teknis tetap tampak sebagai error.
- Identifikasi signature dirender segera setelah header dibaca. Hash tetap dibatasi 64 MiB dan tombol lookup/copy dinonaktifkan sampai hash scan aktif tersedia.

### Temuan, risiko, dan reputasi

- Temuan lokal menampilkan indikator, alasan, severity, confidence, dan bukti yang dirender sesuai jenisnya (PE, PDF, arsip/OOXML, atau pola script), bukan lagi menampilkan properti `undefined`.
- Kategori `suspicious` dan `malicious` menampilkan peringatan aksesibel `role="alert"` agar pengguna tidak membuka atau menjalankan file sebelum verifikasi.
- Keterbatasan analyzer dan status `partial`/`unsupported` ditampilkan; `unknown` tetap dibedakan dari hasil lengkap tanpa indikasi.
- Lookup VirusTotal tetap hanya berdasarkan hash setelah aksi eksplisit pengguna. Timeout 6,5 detik membatalkan request bila tersedia; status reputasi menjadi `unavailable` sementara analyzer lokal dan temuan yang sudah ada dipertahankan. Status timeout/error disampaikan terpisah dari hasil lokal.
- Kegagalan clipboard ditampilkan pada status hash dan dicatat, sementara penyalinan berhasil menggunakan toast yang sudah ada.
- Panel hasil dan panduan awal tetap memakai grid responsif. CSS fokus dropzone berlaku untuk keyboard; input manual dan tombol hash tetap dapat digunakan tanpa JavaScript inline.

### File terkait

- [`page/index.html`](../page/index.html): semantik dan bantuan aksesibel, live status, serta penghapusan handler inline scanner.
- [`tampilan/js/inspector.js`](../tampilan/js/inspector.js): listener terpusat, status progres/coverage, penanganan error, perlindungan scan usang, render bukti, peringatan risiko, timeout lookup, dan clipboard.
- [`tampilan/js/api.js`](../tampilan/js/api.js): mendukung `AbortSignal` dan kode error request agar lookup dapat berhenti pada timeout.
- [`tampilan/css/pages.css`](../tampilan/css/pages.css): outline fokus keyboard dropzone.
- [`tests/inspector.test.js`](../tests/inspector.test.js) dan [`tests/metadata_analyzer.test.js`](../tests/metadata_analyzer.test.js): uji listener klik/keyboard/drop, pemilihan file berulang, rendering bukti/peringatan, agregasi cakupan, scan usang, serta timeout lookup yang mempertahankan temuan lokal.

### Validasi Tahap 8

- `node --test tests`: lulus, 85 tes.
- `node --check` untuk `inspector.js`, `api.js`, dan dua file tes yang berubah; `git diff --check`: lulus.
- Uji browser memakai file PNG lokal: signature `image/png` dikenali, SHA-256 selesai, status lokal `partial` dan risiko `unknown` tampil dengan jelas, serta tombol lookup aktif setelah hash tersedia.
- Uji keyboard memastikan fokus terlihat dan `Enter` membuka pemilih file. Pada viewport 375 px tidak ada overflow horizontal (lebar dokumen 360 px).
- Browser juga mencatat 403 pada pemuatan leaderboard di konteks `file://`; ini bukan bagian scanner dan tidak memblokir pengujian UI scanner.

Tidak ada commit atau push ke GitHub.

## Tahap 9 — Pengujian Keamanan dan Regresi

### Cakupan pengujian

- Suite JavaScript memeriksa signature valid/rusak dan mismatch ekstensi, file kosong/terpotong, ukuran ekstrem, struktur PE normal/malformed serta offset dan section di luar batas, parser PDF/ZIP/OOXML/script, traversal dan nested archive, metadata gambar/ELF, dan SHA-256 dari byte file. Ditambahkan sampel normal untuk ZIP/OOXML tanpa macro serta BAT/CMD/PowerShell tanpa mengeksekusi isinya.
- Suite VirusTotal memeriksa hash yang ditemukan, 404/unknown, hash/request malformed, rate limit lokal dan upstream, timeout/network failure, server error, cache, API key tidak tersedia, request upstream GET tanpa body, dan penolakan field file.
- Ditambahkan pemeriksaan bahwa token API uji tidak muncul pada halaman HTML atau JavaScript, respons error upstream, maupun log saat upstream error.
- Ditambahkan [`tests/test_simulation_utils_endpoints.py`](../tests/test_simulation_utils_endpoints.py) untuk membuktikan `/api/hash` dan `/api/inspect` masih bekerja atas fixture teks aman di direktori sementara, serta menolak path traversal.
- Test integrasi frontend yang sudah ada membuktikan request VirusTotal hanya memuat `sha256`; byte/file pengguna tidak dikirim.

### Hasil validasi

- `node --test tests`: lulus, 87 tes.
- `python -m unittest -v tests.test_virustotal tests.test_simulation_utils_endpoints`: lulus, 12 tes.
- `python -m unittest -v tests.test_linux_utils tests.test_virustotal tests.test_simulation_utils_endpoints`: lulus, 41 tes dengan 8 tes yang memang dilewati karena membutuhkan Linux atau dukungan symlink/POSIX.
- Suite Python penuh dijalankan: 90 tes, 26 gagal, 15 error, 8 dilewati. Semua kegagalan/error berasal dari `tests/test_sinkron_frontend.py` dan `data/dummy_files`: sebagian target dummy tidak tersedia/merupakan placeholder symlink OneDrive yang tidak dapat dibaca, hash skenario menjadi kosong, dan perbandingan byte fixture terkena CRLF vs LF. Run awal sebelum perubahan Tahap 9 menghasilkan 26 gagal dan 15 error yang sama (86 tes saat itu); tes yang ditambahkan Tahap 9 lulus. Ini adalah masalah fixture/line ending lama, bukan regresi scanner.
- `node --check` untuk test JavaScript yang diubah, `python -m py_compile` untuk test Python baru, dan `git diff --check`: lulus.

API key asli tidak dibaca atau disalin selama pengujian; verifikasi kebocoran memakai token dummy khusus tes. Tidak ada commit atau push ke GitHub.

## Tahap 10 — Dokumentasi dan Rilis

Dokumentasi scanner dan konfigurasi disusun di [`docs/SCANNER.md`](../docs/SCANNER.md) dan
[`docs/PANDUAN_KONFIGURASI.md`](../docs/PANDUAN_KONFIGURASI.md). README, arsitektur, kontrak API,
keamanan, dan panduan pengujian diperbarui agar menjelaskan cakupan analyzer, batas hash 64 MiB,
lookup VirusTotal hash-only, variabel environment (tanpa nilai rahasia), serta known limitations.
[`.env.example`](../.env.example) tetap hanya memuat variabel kosong.

Review menemukan bahwa cleanup rate limit dapat menerapkan jendela VirusTotal pada riwayat skor,
serta cache miss dari banyak IP dapat menghabiskan kuota API key bersama. Perbaikannya menyimpan
jendela per key dan menambahkan batas global cache miss per proses (default 4/menit, 100/24 jam);
cache hit tidak menghabiskan kuota upstream. Test regresi mencakup kedua kasus dan limit lintas IP.

Validasi Tahap 10: `node --test tests` lulus (87 tes); tes Python terarah setelah perbaikan lulus
(15 tes). Suite Python lengkap menghasilkan 93 tes dengan 26 gagal, 15 error, dan 8 skip; seluruh
gagal/error masih berada di test fixture dummy OneDrive/line ending yang telah teridentifikasi pada
Tahap 9, bukan di scanner atau endpoint VirusTotal. `git diff --check` lulus. Target integrasi
belum dikonfirmasi; pengguna membatalkan form konfirmasi, sehingga belum ada commit, push, merge,
atau PR.

## Catatan tindak lanjut

Status terbaru setelah perubahan batas hash dan verifikasi ulang kode:

- Hashing lokal kini memakai SHA-256 bertahap di [`inspector.js`](../tampilan/js/inspector.js) (`calculateFileSha256`). File dibaca per 1 MiB lewat `File.slice()`, sehingga tidak perlu satu buffer penuh. Batas maksimum naik menjadi 2 GiB (2^31 byte); file di atas batas itu berstatus `not_run`.
- Hashing tidak lagi bergantung pada `crypto.subtle.digest()`, sehingga juga berjalan pada konteks HTTP yang bukan secure context. Ini perubahan perilaku yang perlu diperhatikan.
- Verifikasi: `node --test tests` lulus 89 tes, termasuk tes batas chunk dan padding SHA-256 yang dibandingkan dengan `node:crypto`. Di Node, throughput sekitar 108–129 MB/s, sehingga estimasi file 2 GiB sekitar 16–20 detik. Kecepatan di browser belum diukur.
- Uji browser: file 3 MiB + 7 byte diunggah ke halaman scanner; hash yang tampil sama dengan `Get-FileHash -Algorithm SHA256`.
- Dokumen yang disinkronkan: `README.md`, `docs/SCANNER.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/PSEUDOCODE.md`, dan `page/index.html`.

Item yang masih terbuka:

- Analyzer lokal dibatasi 512 MiB, sedangkan hash dibatasi 2 GiB. File 512 MiB sampai 2 GiB tetap di-hash, tetapi tidak dianalisis secara lokal.
- Jika file diganti saat hash sebelumnya masih berjalan, proses lama tetap memakai CPU sampai selesai. Hasilnya diabaikan oleh `currentFileScanGeneration`, tetapi prosesnya belum dibatalkan.
- Lookup VirusTotal belum diuji ke layanan eksternal. Kunci API hanya dibaca dari `VIRUSTOTAL_API_KEY` di sisi server; UI tidak memiliki input kunci.
- Nilai 64 MiB dan digest buffered pada catatan tahap sebelumnya adalah catatan historis. Nilai yang berlaku sekarang adalah 2 GiB dan SHA-256 bertahap.