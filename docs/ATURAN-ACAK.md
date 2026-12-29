# Aturan Acak Urutan Email dan Chat

Dokumen ini menjelaskan urutan apa saja yang diacak setiap sesi simulasi. Kodenya ada di `pilih_skenario()`, file `backend/app/simulation/scenario.py`.

## 1. Tujuan

- Pemain tidak bisa menghafal posisi file jebakan atau menyalin urutan jawaban teman.
- Cerita satu hari tetap masuk akal walaupun urutannya berubah.

## 2. Yang diacak dan yang dikunci

| Bagian | Aturan |
| --- | --- |
| Urutan tempat | Dikunci: Kantor, Halte, Kamar |
| `files[]` di semua kasus | Diacak |
| Email `e1`, `e2`, `e3`, `e4` di Kantor | Diacak |
| Email `e0` di Kantor | Dikunci paling awal, karena email lama yang sudah dibaca |
| Email `e5` di Kantor | Dikunci paling akhir, karena baru datang setelah 3 file diputuskan |
| Kontak `rina`, `keluarga`, `ibu` di Halte | Diacak |
| Kontak `nomor_baru` di Halte | Dikunci paling atas, karena pesannya baru masuk |
| Isi percakapan (`pesan`, `pilihan`) | Dikunci, supaya cerita tidak rusak |
| Situs dan unduhan di Kamar | Dikunci, mengikuti langkah pemain |

## 3. Aturan jam email

Jam mengikuti posisi, bukan mengikuti isi email. Setelah `e1` sampai `e4` diacak, jamnya dibagi ulang dari awal ke akhir:

| Posisi | Jam |
| --- | --- |
| 1 | 08.12 |
| 2 | 08.20 |
| 3 | 08.31 |
| 4 | 08.40 |

`e0` tetap `14 Okt` dan `e5` tetap `09.05`. Layar menampilkan email terbaru di atas.

Contoh hasil acak:

| Urutan data | Email | Jam |
| --- | --- | --- |
| 1 | `e0` Tagihan bulan Oktober | 14 Okt |
| 2 | `e4` Tagihan jatuh tempo hari ini | 08.12 |
| 3 | `e2` Formulir data karyawan baru | 08.20 |
| 4 | `e1` Berkas rapat jam 10 | 08.31 |
| 5 | `e3` Laporan penjualan minggu lalu | 08.40 |
| 6 | `e5` Revisi berkas rapat | 09.05 |

## 4. Langkah program

```text
UNTUK setiap skenario terpilih:
    acak files

    JIKA skenario punya email:
        bebas = email yang belum dibaca dan tidak punya datangSetelah
        jam   = daftar jam dari email bebas, sesuai urutan di data
        acak bebas
        beri jam ke-1 untuk email ke-1, jam ke-2 untuk email ke-2, dan seterusnya
        email = email lama + bebas + email yang punya datangSetelah

    JIKA skenario punya kontak:
        pengirim = kontak yang percakapannya memuat file
        lainnya  = kontak selain pengirim
        acak lainnya
        kontak = pengirim + lainnya
```

Pengacakan dilakukan pada salinan data. Isi `data/skenario.json` tidak berubah.

## 5. Yang dijamin oleh tes

Semua poin ini diuji di `tests/test_scenario_randomization.py`:

- Urutan tempat tetap Kantor, Halte, Kamar.
- Jumlah dan `id` email, kontak, dan file sama seperti sebelum diacak.
- `e0` paling awal dan `e5` paling akhir, dengan jam yang tidak berubah.
- Jam email di antaranya urut dari 08.12 sampai 08.40.
- `nomor_baru` paling atas, dan isi setiap percakapan tidak berubah.
- Pesan desakan Bu Dewi tetap diatur muncul setelah 1 file diputuskan.
- Dari 50 kali pengacakan, urutan `e1` sampai `e4` dan urutan kontak lain tidak selalu sama.
- Isi `data/skenario.json` tidak berubah.
- Data jawaban tidak ikut terkirim saat sesi dimulai.
