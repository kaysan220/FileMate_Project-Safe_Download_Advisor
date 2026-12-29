# Format Data Uji Pengguna FileMate

Panduan mengisi `ringkasan.csv`. Satu baris untuk satu peserta.

Data peserta disimpan di luar repo. Yang ada di repo hanya panduan format ini.

## 1. Tujuan

- Mengetahui apakah peserta lebih waspada terhadap file berbahaya setelah memakai simulasi.
- Menemukan kasus dan tanda bahaya yang paling sering terlewat.
- Menemukan bagian yang masih membingungkan.

## 2. Aturan privasi

- Peserta dicatat dengan kode `P01`, `P02`, dan seterusnya. Kode ini terpisah dari `peserta-001` di papan peringkat.
- Tanpa nama, NIM, nomor HP, email, alamat, atau foto.
- Umur memakai rentang, bukan angka pasti.
- Persetujuan peserta dicatat di luar repo. Minta persetujuan sebelum mulai, termasuk untuk memuat kutipan.
- Repo ini publik. `ringkasan.csv`, catatan mentah, rekaman, ekspor Google Forms, dan formulir persetujuan tidak masuk repo, walaupun sudah disamarkan.
- Matikan pengumpulan alamat email di Google Forms.

## 3. Urutan uji

1. Panitia menjelaskan tujuan, meminta persetujuan, lalu memberi kode peserta.
2. Peserta mengisi pretest di Google Forms.
3. Peserta memainkan simulasi sampai halaman hasil, tanpa dibantu menjawab.
4. Panitia langsung mencatat isi halaman hasil.
5. Peserta mengisi posttest, lalu memberi pendapat.

## 4. Kolom data

| Kolom | Isi | Contoh |
| --- | --- | --- |
| `kode` | `P` dan dua angka | `P01` |
| `tanggal` | Tahun-bulan-tanggal | `2027-01-05` |
| `perangkat` | Jenis perangkat | `HP Android` |
| `rentang_umur` | `<18`, `18-24`, `25-34`, `35-44`, `45+` | `18-24` |
| `kenal_istilah_teknis` | `ya` atau `tidak` | `tidak` |
| `skor_pretest` | 0 sampai 100, dari Google Forms | `60` |
| `skor` | Skor simulasi, 0 sampai 100 | `85` |
| `label` | `Baik`, `Perlu latihan`, atau `Rawan`, sesuai halaman hasil | `Baik` |
| `lama_main_menit` | Waktu main, dibulatkan ke menit | `12` |
| `kasus_sulit` | `Kantor`, `Halte`, atau `Kamar` | `Kamar` |
| `tanda_terlewat` | Tanda bahaya yang tidak disadari | `checksum` |
| `skor_posttest` | 0 sampai 100, dari Google Forms | `90` |
| `kutipan` | Ucapan peserta, tanpa data pribadi | `"Aku kira kodenya cuma hiasan"` |
| `catatan_pengamat` | Hal yang dilihat panitia | `Lama mencari menu Properti` |

Contoh baris (data rekaan, bukan hasil uji, jangan disalin ke `ringkasan.csv`):

```csv
kode,tanggal,perangkat,rentang_umur,kenal_istilah_teknis,skor_pretest,skor,label,lama_main_menit,kasus_sulit,tanda_terlewat,skor_posttest,kutipan,catatan_pengamat
P01,2027-01-05,HP Android,18-24,tidak,60,85,Baik,12,Kamar,checksum,90,"Aku kira kodenya cuma hiasan",Lama mencari menu Properti
```

## 5. Aturan pencatatan

- Tulis angka apa adanya. Jangan mengarang nilai.
- Kosongkan nilai yang tidak ada. Jangan diisi 0.
- Kalau isi kolom memuat koma, apit dengan tanda kutip dua.
- Pakai hasil permainan pertama. Permainan ulang tidak dihitung.
- Peserta yang tidak selesai tidak masuk rata-rata, tetapi jumlahnya tetap ditulis di laporan.

## 6. Cara mengolah

| Yang dihitung | Cara |
| --- | --- |
| Rata-rata | Jumlah nilai dibagi jumlah peserta |
| Kenaikan tiap peserta | `skor_posttest - skor_pretest` |
| Kasus tersulit | `kasus_sulit` yang paling sering muncul |
| Tanda paling sering terlewat | `tanda_terlewat` yang paling sering muncul |

Tulis jumlah peserta di setiap hasil. Kalau pesertanya sedikit, sebut sebagai gambaran awal. Nilai yang turun atau tetap juga dilaporkan.