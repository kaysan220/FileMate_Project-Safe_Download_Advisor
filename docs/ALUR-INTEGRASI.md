# Alur integrasi: redesign jadi versi utama

Tim sudah sepakat redesign di branch `Fardan--Frontend` jadi versi utama FileMate. Semua lewat `main` sebagai pusat:
- tidak ada push langsung ke `main`;
- semua masuk lewat PR yang direview;
- tiap orang kerja di branch sendiri.

Dokumen terkait:
- [RANGKUMAN-PERUBAHAN.md](RANGKUMAN-PERUBAHAN.md): isi redesign.
- [TODO-backend-kaysan.md](TODO-backend-kaysan.md)
- [TODO-data-rohit.md](TODO-data-rohit.md)
- [TODO-server-yazid.md](TODO-server-yazid.md)
- [TODO-frontend-fardan.md](TODO-frontend-fardan.md)

## Pembagian file

| Orang | File yang dipegang | Yang direview |
| --- | --- | --- |
| Fardan | `tampilan/`, `page/`, `CREDITS.md`, dokumen UI | Semua PR yang menyentuh tampilan |
| Kaysan | `backend/`, `tests/` bagian backend, `docs/API_CONTRACT.md` | Semua PR ke `main`, dan dia yang merge |
| Rohit | `data/skenario.json`, `data/dummy_files/`, `data/buat_dummy.py`, dokumen skenario | PR yang menyentuh data |
| Yazid | Konfigurasi server (Nginx, gunicorn, systemd), `docs/NGINX_*`, uji Linux | PR yang menyentuh konfigurasi server |

Kalau perlu mengubah file milik orang lain, kabari pemiliknya dulu dan minta dia ikut review.

## Langkah 1. Backup `main` lama (Kaysan)

- [ ] Ambil `main` terbaru.
- [ ] Buat branch `v1-sebelum-redesign` dari `main`, lalu push.
- [ ] Pastikan branch itu muncul di GitHub.

```bash
git fetch origin
git switch main
git pull origin main
git branch v1-sebelum-redesign
git push origin v1-sebelum-redesign
```

Branch ini cuma untuk arsip dan perbandingan. Jangan ada yang kerja di sana.

## Langkah 2. Satukan `main` ke `Fardan--Frontend`, lalu PR (Fardan, lalu Kaysan)

**Kenapa perlu:** per fetch terakhir di laptop Fardan, `origin/main` punya 5 commit yang belum ada di `Fardan--Frontend`:

| Commit | Dari | Tanggal | Isi |
| --- | --- | --- | --- |
| `ddc79d1`, `ac7ebcd` | Kaysan | 19-12-2026 | "Merapikan code" |
| `2038abb` | Kaysan | 19-12-2026 | Merge commit dari GitHub |
| `d1071a6`, `87b88c3` | Fardan | 17-12-2026 | `sprint_logic/` dan perubahan fitur |

"Merapikan code" menyentuh sekitar 47 file. Kebanyakan perubahannya merapikan komentar, tapi filenya juga diubah di redesign: `game.js`, `result.js`, `inspector.js`, `pages.css`, `service.py`, `scenario.py`, `calculator.py`, `routes.py`, `config.py`, `auth.py`, dan tes. Dua file yang dihapus di redesign (`dashboard.js`, `forensic_desk.js`) ikut diubah di `main`. Jadi PR pasti konflik, dan lebih aman diselesaikan dulu di branch Fardan.

**2a. Fardan menyatukan `main` terbaru ke branch-nya**

- [ ] Commit semua perubahan dulu, termasuk `docs/`.
- [ ] Ambil `main` terbaru dan cek isinya:

```bash
git fetch origin
git log --oneline Fardan--Frontend..origin/main
git diff --stat Fardan--Frontend...origin/main
```

- [ ] Satukan:

```bash
git switch Fardan--Frontend
git merge origin/main
```

- [ ] Selesaikan konflik dengan pegangan berikut:

  | Bagian | Pegangan |
  | --- | --- |
  | `tampilan/`, `page/` | Ambil versi redesign. Rapikan komentar sesuai gaya Kaysan kalau masuk akal. |
  | `dashboard.js`, `forensic_desk.js` | Tetap dihapus. |
  | `backend/app/simulation/`, `backend/app/scoring/calculator.py` | Gabungkan dua-duanya: fungsi baru dari redesign tetap ada, gaya rapi dari Kaysan ikut. **Kerjakan bareng Kaysan.** |
  | `backend/` lainnya (`admin/`, `common/`, `config.py`, `db.py`, `wsgi.py`, `atur_password_admin.py`) | Ambil versi `main`, karena redesign hampir tidak mengubahnya. |
  | `data/buat_dummy.py` | Tanya Rohit. |
  | `tests/` | Gabungkan. Tes baru dari redesign wajib tetap ada. |
  | `.env.example`, `.gitignore` | Ambil versi `main`. |

- [ ] Jalankan tes sampai lulus:

```bash
python -m unittest discover -s tests
python backend/wsgi.py   # buka http://127.0.0.1:5000/page/play.html, main sampai halaman hasil
```

- [ ] Push branch:

```bash
git push origin Fardan--Frontend
```

**2b. Buat PR `Fardan--Frontend` → `main` (Fardan)**

- [ ] Judul, misalnya: "Redesign FileMate mengikuti Figma".
- [ ] Isi PR:
  - link ke `docs/RANGKUMAN-PERUBAHAN.md`;
  - hasil tes terakhir;
  - daftar cara sementara (bagian 10 di rangkuman).

**2c. Review dan merge (Kaysan)**

- [ ] Fokus review:
  - `backend/` dan `tests/`;
  - kunci jawaban tidak dikirim saat `start`;
  - rumus skor tidak berubah.
- [ ] Cek lokal:

```bash
git fetch origin
git switch --detach origin/Fardan--Frontend
python -m unittest discover -s tests
```

- [ ] Merge lewat tombol di GitHub. Jangan push langsung ke `main`.

## Langkah 3. Semua bikin branch dari `main` baru (semua)

Lakukan setelah PR redesign di-merge.

```bash
git fetch origin
git switch main
git pull origin main
git switch -c rohit--data       # Rohit
git switch -c kaysan--backend   # Kaysan
git switch -c yazid--server     # Yazid
git push -u origin <nama-branch>
```

Fardan boleh lanjut di `Fardan--Frontend`, setelah branch itu disamakan dulu dengan `main` (`git pull origin main`). Atau bikin branch baru `fardan--ui`.

## Langkah 4. Rohit dan Kaysan kerja paralel (Rohit, Kaysan)

- [ ] **Sebelum mulai,** Rohit dan Kaysan menyepakati nama field dan ID file di `skenario.json`. Usulannya ada di [TODO-data-rohit.md](TODO-data-rohit.md) item 1. Tulis hasilnya di dokumen itu.
- [ ] ID file yang sudah dipakai jangan diganti (`ek1_f1`–`ek1_f5`, `cu1_f1`–`cu1_f2`, `bt1_f1`–`bt1_f2`), karena dipakai di tes, `service.py`, dan UI.
- [ ] Rohit mengisi data di `rohit--data`. Kaysan mengerjakan endpoint dan field rahasia di `kaysan--backend`.
- [ ] Sementara itu, Fardan menyiapkan perubahan UI yang membaca field baru. Teks lama di `data_tampilan_sementara.js` tetap jadi cadangan sampai data dari server masuk.

## Langkah 5. PR masing-masing ke `main` (semua)

Sebelum membuat PR, selalu samakan dulu dengan `main`:

```bash
git fetch origin
git pull origin main
python -m unittest discover -s tests
git push
```

- [ ] Buka PR dari branch sendiri ke `main`.
- [ ] Reviewer: Kaysan selalu. Ditambah pemilik file yang disentuh, sesuai tabel pembagian.
- [ ] Satu PR untuk satu topik. Contoh: "aksi report", "teks Kantor ke skenario.json".
- [ ] Tes harus lulus sebelum merge.

## Langkah 6. Deploy dari `main` (Yazid)

- [ ] Tunggu semua PR yang direncanakan sudah masuk dan tes lulus di `main`.
- [ ] Jalankan uji Linux sampai 0 skipped (lihat [TODO-server-yazid.md](TODO-server-yazid.md) item 1).
- [ ] Ikuti langkah deploy di TODO Yazid item 2: backup database, tarik `main`, restart gunicorn, lalu cek.
- [ ] Umumkan di grup kalau sudah live, beserta hash commit yang dipasang.

## Urutan tunggu-menunggu

| Siapa | Menunggu apa | Dari siapa |
| --- | --- | --- |
| Kaysan (langkah 1) | Tidak ada | |
| Fardan (2a) | Backup `v1-sebelum-redesign` sudah ada, dan Kaysan siap membantu konflik backend | Kaysan |
| Kaysan (2c) | PR redesign | Fardan |
| Rohit, Kaysan, Yazid (langkah 3) | PR redesign di-merge | Kaysan |
| Rohit (data) | Kesepakatan nama field | Kaysan dan Fardan |
| Kaysan (TODO item 7, 10) | Data dari Rohit, atau minimal contoh satu kasus | Rohit |
| Kaysan (TODO item 2, `leave`) | Keputusan tim soal skor | Semua |
| Fardan (UI baca field baru) | Field dari Kaysan sudah di `main` | Kaysan |
| Fardan (hapus `contohFileMate`, `CONTOH_DILAPORKAN`) | TODO Kaysan item 3 dan 5 di `main` | Kaysan |
| Yazid (uji Linux) | Branch `main` baru | Kaysan |
| Yazid (`buat_dummy.py` di server) | `skenario.json` final | Rohit |
| Yazid (deploy) | Semua PR masuk dan tes lulus | Semua |

## Kesepakatan yang harus diputuskan tim dulu

1. **Skor saat keluar lebih awal (TODO Kaysan item 2).**
   - Sekarang server menganggap file yang belum diputuskan sebagai dibuka, jadi jebakan kena −15.
   - Tapi dialog keluar di UI (`keluarKasus`) menulis file itu "dianggap nggak dibuka, tapi dicatat belum diperiksa". Teks dan skor sekarang tidak cocok.
   - Pilih salah satu:
     - (a) setuju `leave`: dihitung 0, dicatat "belum diperiksa", dan menambah `impulsif`;
     - (b) tetap −15, lalu teks dialognya diganti.
2. **Struktur `skenario.json`** (TODO Rohit item 1):
   - nama field per kasus;
   - di mana menyimpan teks umum (prolog, layar nama, dialog), karena key baru di level atas `skenario.json` akan merusak `ringkasan_bank()` dan tes;
   - teks mana yang tetap di JS.
3. **Teks yang baru boleh muncul setelah keputusan.**
   - Contoh: `halte.rinaPeringatan` ("Eh, ada yang pakai namaku buat nyebar undangan palsu…"). Sekarang teks ini sudah ada di browser sejak awal, jadi sebenarnya membocorkan jawaban.
   - Setelah pindah ke server, teks seperti ini harus masuk field rahasia dan baru dikirim setelah pemain memutuskan.
4. **Data Kamar** (TODO Kaysan item 8 dan 10):
   - jam: Sabtu 21.30 atau Senin 22.40;
   - domain: `tontonan.example` atau `nontonin.example`;
   - harga: per tahun atau per bulan.
5. **"Jenis file" di Kamar** selalu tampil "Tidak berlaku", karena kedua pemasang memang `.exe`. Tetap begitu, atau dihitung? Kalau dihitung, rumusnya berubah dan perlu persetujuan.
6. **`/api/dashboard-stats`:** dihapus atau dibiarkan (TODO Kaysan item 9)?
7. **Jadwal deploy.** Sesi disimpan di memori, jadi restart gunicorn memutus orang yang sedang main. Pilih jam sepi, terutama menjelang uji pengguna atau demo ke dosen.
8. **Dokumen lama yang sudah tidak cocok** (`ARCHITECTURE.md`, `API_CONTRACT.md`, `PANDUAN_TIM.md`, `PSEUDOCODE.md`, `TESTING.md`): siapa yang memperbarui, dan kapan?
9. **`sprint_logic/` di `main`** berisi `hasil.csv` dan `log_pilihan.csv` dari uji 12-12-2026.
   - Namanya sudah disamarkan (`K***n`, kode `P091`), tapi formatnya beda dengan `peserta-001`.
   - Putuskan: file ini ikut versi utama, dipindah ke `docs/`, atau dihapus.

---

## Logika inti v2: pembagian dan urutan

Logika inti v2 **bukan dibuat dari nol**. Ini pengembangan dari Sprint 1 (CLI di `sprint_logic/`) dan dari kode web yang sudah jalan. Tiap tugas diberi label:
- **SUDAH ADA**: kodenya ada, cukup dicek, dirapikan, atau diberi tes.
- **UBAH**: kodenya ada, tapi perlu diubah.
- **BARU**: belum ada kodenya.

Rincian per orang ada di TODO masing-masing, di bagian "Logika inti v2".

### Peta kode yang sudah ada

| Bagian | File | Fungsi atau konstanta | Keadaan |
| --- | --- | --- | --- |
| Skor pemain (web) | `backend/app/scoring/calculator.py` | `nilai()`, `kategori_risiko()`, `SKOR_AWAL`, `PENALTI_*` | Jalan. Skor minimum 0 sudah ada (`max(0, …)`). |
| Skor pemain (CLI Sprint 1) | `sprint_logic/algoritma.py`, `sprint_logic/Logika_Python.py` | `periksa_jawaban()`, `hitung_skor()`, `kategori_risiko()`, `cari_kelemahan()` | **Hanya ada di `main`.** Di `Fardan--Frontend` cuma ada `Logika_Python.py` versi pendek (131 baris). CLI belum punya penalti petunjuk dan rule matching, dan urutan kategorinya masih SPOOFING, HASH, FATIGUE. |
| Rule matching risiko file | `calculator.py` | `nilai_risiko_file()`, `_cek_sumber`, `_cek_jenis`, `_cek_checksum`, `_cek_konteks`, `BOBOT_ATURAN` | Jalan dan sudah dites |
| Aturan terlemah | `backend/app/simulation/service.py` | `_temuan_skenario()`, `_aturan_terlemah()` | Jalan, dikirim di `finish` sebagai `weakest_rule` |
| Sesi, keputusan, keluar | `service.py` | `periksa()`, `putuskan()`, `selesaikan()` | Jalan. File yang belum diputuskan dianggap dibuka. |
| Urutan kasus dan file | `backend/app/simulation/scenario.py` | `pilih_skenario()` | Kasus tetap urut. `files[]` diacak, tapi urutan email dan kontak chat belum. |
| Fakta Linux | `backend/app/simulation/linux_utils.py` | `jalankan_inspeksi_linux()`, `jalankan_sha256sum_linux()`, `validasi_path_aman()` | Jalan lewat `GET /api/inspect` dan `/api/hash`, tapi **belum dipakai** rule matching. Rule matching membaca `skenario.json`. |
| Izin file dummy | `data/buat_dummy.py` | `os.chmod(… 0o755 …)` | File aplikasi sengaja 755, supaya Properti menampilkan "bisa dijalankan" |
| Cek file di browser | `tampilan/js/inspector.js` | `bacaJenisAsli()` (13 magic bytes), `hitungSha256()`, `renderHasil()` | Jenis asli dan SHA-256 jalan. Meter risiko baru ada untuk data contoh (`CONTOH_FILE`). |
| Cek link | `inspector.js` | `hostDariLink()`, `CONTOH_LINK` | Cuma data contoh. **Belum ada rumus atau kode skor link** di mana pun. |
| CSV dan feedback | `backend/app/common/sanitize.py`, `tests/test_sinkron_frontend.py` | `sanitasi_teks_csv()`, `test_sanitasi_csv`, `test_feedback_kosong_ditolak_dan_bisa_dicoba_lagi` | Web sudah dijaga. `catat_log_*` di CLI `main` menulis CSV tanpa `sanitasi_teks_csv`. |
| Pseudocode | `docs/PSEUDOCODE.md` | | Ada, tapi masih versi lama (menyebut `/image/*`) |

### Pembagian

| Orang | Fokus | Folder utama | Bukti untuk video |
| --- | --- | --- | --- |
| Kaysan | Mesin skor dan klasifikasi | `backend/app/scoring/`, `sprint_logic/`, `tests/` | Tabel aturan dan tes lulus |
| Rohit | Data masukan rule matching dan dataset uji | `data/` | Struktur data dan dataset uji |
| Yazid | Fakta dari Linux, umur domain, hak akses | `backend/app/simulation/linux_utils.py`, server | Terminal Linux dan tes lulus |
| Fardan | Logika FileMate Check di browser, integrasi UI, dokumentasi algoritma, review | `tampilan/`, `page/`, `docs/` | Demo FileMate Check dan flowchart |

### Urutan kerja

1. **Hari pertama, semua orang.** Sepakati aturan, bobot, batas kategori, dan nama field. Hasilnya ditulis di TODO masing-masing. Yang wajib disepakati:
   - nama field fakta file dan fakta link;
   - format dataset uji;
   - batas kategori skor link;
   - di mana skor link dihitung (browser atau server).
2. **Rohit** menyelesaikan data dan dataset uji. Sementara itu, **Kaysan** dan **Yazid** mulai dengan data contoh yang sudah ada di `skenario.json` dan `CONTOH_LINK`.
3. **Kaysan** dan **Yazid** mengetes pakai dataset Rohit. Sementara itu, **Fardan** menyambungkan UI dan menyusun flowchart.
4. **PR ke `main`** (langkah 5 di atas). Lalu uji ulang 3 kasus yang dulu gagal di laporan pengujian, dan tes bersama.

| Kode | Kasus | Kode yang terkait sekarang | Siapa |
| --- | --- | --- | --- |
| B04 | Scanner | `inspector.js` (`bacaJenisAsli`, `hitungSha256`). Catatan: `hitungSha256` membaca seluruh file ke memori tanpa batas ukuran. | Fardan |
| B06 | Feedback kosong | `test_feedback_kosong_ditolak_dan_bisa_dicoba_lagi` (server). Cek juga form di `result.js`. | Kaysan, Fardan |
| A10 | CSV injection | `sanitasi_teks_csv()` dan `test_sanitasi_csv` (web), serta `catat_log_*` di CLI | Kaysan |

Laporan pengujian aslinya tidak ada di repo. Tempel baris B04, B06, dan A10 (langkah, hasil yang diharapkan, hasil saat itu) di TODO yang bersangkutan supaya ujinya bisa diulang dengan langkah yang sama.

### Siapa menunggu apa (logika inti v2)

| Siapa | Menunggu apa | Dari siapa |
| --- | --- | --- |
| Semua | Kesepakatan hari pertama | Semua |
| Kaysan (tes rule matching dengan data final) | Dataset uji risiko file | Rohit |
| Kaysan (skor link) | Dataset cek link dan keputusan browser atau server | Rohit, tim |
| Kaysan (skor keluar lebih awal) | Keputusan tim soal `leave` | Semua |
| Yazid (umur domain di server) | Keputusan skor link dihitung di server | Tim |
| Yazid (fakta Linux ke rule matching) | Nama field fakta yang disepakati | Kaysan, Rohit |
| Fardan (meter risiko file sungguhan) | Bobot dan batas final, serta dataset uji file | Kaysan, Rohit |
| Fardan (UI cek link) | Endpoint atau rumus skor link | Kaysan, Yazid |
| Fardan (tabel jejak perubahan) | Isi proposal awal dan catatan versi 0.1.0-beta | Semua |
| Uji ulang B04, B06, A10 | Semua PR logika v2 sudah di `main` | Semua |

### Kesepakatan tambahan untuk logika inti v2

1. **Di mana skor link dihitung?**
   - Browser: link tidak dikirim ke server, tapi umur domain tidak bisa dicek tanpa layanan luar.
   - Server: umur domain lewat RDAP bisa dicek, tapi nama domain dikirim ke server. Isinya cuma host, bukan link lengkap, dan link tidak pernah dibuka.
2. **Batas kategori skor link.** Skor maksimalnya 13. Pakai batas yang sama dengan file (sedang ≥ 2, tinggi ≥ 4), atau batas sendiri?
3. **Sumber "pernah dilaporkan" (bobot 4).** Daftar lokal dari dataset Rohit, atau layanan luar yang butuh API key? Layanan luar butuh izin dan menambah risiko privasi.
4. **Izin eksekusi file dummy.** Tugas Yazid minta dummy tanpa izin eksekusi, tapi `buat_dummy.py`, `skenario.json` (`perm`), dan layar Properti di Kamar ("bisa dijalankan") sengaja memakai 755 sebagai bukti. Pilih salah satu:
   - (a) tetap 755 di folder dummy yang tidak bisa dieksekusi, misalnya mount `noexec`, lalu dicatat sebagai pengecualian;
   - (b) ubah semua ke 644, lalu `perm` di data dan teks UI ikut berubah.
5. **CLI Sprint 1.** Ikut aturan web penuh (petunjuk, rule matching, urutan FATIGUE, SPOOFING, HASH), atau cukup skor dan kategori yang sama? CLI di `main` harus masuk dulu ke `Fardan--Frontend` (langkah 2a).
6. **Pengacakan di dalam kasus.** Yang diacak urutan email, urutan kontak chat, dan `files[]`. Isi percakapan tetap urut, supaya cerita tidak rusak. Desakan yang muncul "setelah 1 email dibaca" tetap berlaku.
7. **Aturan di browser dan server harus sama.** Bobot dan batas ditulis dua kali (Python dan JS), atau JS mengambilnya dari server? Usulan: JS tetap menghitung sendiri karena file tidak boleh diunggah, tapi diuji dengan dataset yang sama dengan Python.
