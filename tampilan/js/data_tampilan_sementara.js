// SEMENTARA — pindah ke skenario.json
// Teks tampilan dari Figma yang belum ada di skenario.json. Tidak berisi kunci jawaban.
// Posisi kotak memakai koordinat frame Figma 960 x 540: [x, y, lebar, tinggi].
const TAMPILAN_SEMENTARA = {
    nama: {
        judul: 'Sebelum mulai',
        teks: 'Masukkan nama panggilan. Demi privasi, namamu disamarkan, dan di papan peringkat kamu tampil sebagai nomor peserta.',
        label: 'Nama panggilan',
        petunjuk: 'Jangan pakai nama lengkap. Maksimal 18 karakter.',
        disimpan: 'Yang disimpan',
        peringkat: 'Di papan peringkat',
        catatan: 'Kalau keluar sebelum selesai, nomornya dipakai peserta berikutnya.',
        tombol: 'Mulai hari',
        kembali: 'Ke beranda',
        kosong: 'Isi nama panggilan dulu, minimal satu huruf.'
    },

    // Tombol suara di layar nama dan HUD; bunyinya baru diisi di bagian D
    suara: { nyala: 'Suara nyala', mati: 'Suara mati' },

    // lanjut: 'otomatis' = jalan sendiri, 'klik' = tunggu klik/Enter/Spasi, 'tombol' = tunggu tombol di adegan
    prolog: [
        { jenis: 'kamar', narasi: 'Senin, 06.45', getar: true, lanjut: 'otomatis' },
        { jenis: 'alarm', label: 'Alarm', jam: '06.45', hari: 'Senin', tunda: 'Tunda', matikan: 'Matikan', lanjut: 'tombol' },
        { jenis: 'kamar', narasi: 'Kamu staf admin di sebuah kantor. Hari ini ada rapat jam 10.', terang: true, lanjut: 'klik' },
        {
            jenis: 'jadwal', judul: 'Jadwal hari ini', lanjut: 'klik',
            kartu: [
                { gambar: 'kantor_wide.png', jam: '08.10', teks: 'Rapikan berkas sebelum rapat 10.00' },
                { gambar: 'halte_wide.png', jam: '16.10', teks: 'Pulang naik bus' },
                { gambar: 'kamar_wide.png', jam: '22.40', teks: 'Edit video liburan', malam: true }
            ]
        },
        { jenis: 'jembatan', dari: '06.50', ke: '08.10', narasi: 'Satu jam kemudian, di kantor.', ketik: false, lanjut: 'otomatis' },
        { jenis: 'notifikasi', jam: '08.10', app: 'Email · baru saja', isi: '1 email baru', ajakan: 'Ketuk notifikasinya', narasi: 'Hari ini kelihatan biasa aja.', lanjut: 'tombol' }
    ],
    // P2b: hanya muncul kalau pemain memilih Tunda (sekali, tanpa skor)
    prologTunda: { jam: '06.50', narasi: 'Lima menit lagi… alarmnya bunyi lagi.' },
    prologKlik: 'Klik untuk lanjut ›',
    lewatiProlog: 'Lewati prolog',

    hari: ['Pagi', 'Sore', 'Malam'],

    tempat: {
        email: {
            nama: 'Kantor', waktu: 'Senin, 08.10', bagian: 0,
            latar: 'kantor_wide.png',
            tugas: 'Rapikan berkas sebelum rapat jam 10.',
            gambar: [
                { src: 'catatan.png', kotak: [389, 154, 38, 31], putar: 4, untuk: 0 },
                { src: 'amplop.svg', kotak: [650, 268, 50, 30], putar: 90, svg: true, untuk: 2 }
            ],
            perangkat: { label: 'Komputer kerja', kotak: [495, 170, 145, 105], titik: [612, 176] },
            benda: [
                { label: 'Notes di pintu', kotak: [380, 142, 64, 58], titik: [436, 138],
                  teks: 'Notes di pintu: Ruang Dewi Lestari · Bagian Keuangan dewi@sinarjaya.example' },
                { label: 'Rak map SOP', kotak: [684, 92, 72, 72], titik: [748, 88],
                  teks: 'Map SOP: Email aneh? Lapor IT di ekstensi 112.' },
                { label: 'Amplop dari kurir', kotak: [642, 260, 66, 46], titik: [700, 256],
                  teks: 'Amplop dari kurir: Tagihan bulan Oktober · PT Mitra Niaga' }
            ]
        },
        chat: {
            nama: 'Halte', waktu: 'Senin, 16.10', bagian: 1,
            latar: 'halte_wide.png',
            tugas: 'HP kamu bergetar.',
            gambar: [{ src: 'tangan_hp.png', kotak: [600, 250, 300, 385], untuk: 'perangkat' }],
            layar: { kotak: [647, 292, 146, 250], jam: '16.10', judul: 'Status bus', ikon: ['Chat', 'Kontak', 'Telepon'] },
            perangkat: { label: 'HP kamu', kotak: [636, 270, 168, 270], titik: [794, 266] },
            benda: [
                { label: 'Papan jadwal bus', kotak: [298, 56, 80, 72], titik: [370, 52],
                  teks: 'Jadwal: bus datang 5 menit lagi.' }
            ]
        },
        browser: {
            nama: 'Kamar', waktu: 'Senin, 22.40', bagian: 2,
            latar: 'kamar_malam.svg', malam: true,
            tugas: 'Video liburan tinggal diekspor.',
            gambar: [
                { src: 'catatan.png', kotak: [150, 96, 60, 50], untuk: 1 },
                { src: 'poster.svg', kotak: [760, 70, 136, 111], svg: true, untuk: 0,
                  isi: ['Channel kamu', '1.204 subscriber'] },
                { src: 'laptop.svg', kotak: [260, 102, 440, 378], svg: true, untuk: 'perangkat' }
            ],
            layar: { kotak: [341, 120, 279, 178], ikon: ['Editor', 'Browser', 'File', 'Download'] },
            perangkat: { label: 'Laptop pribadi', kotak: [290, 102, 380, 208], titik: [612, 112] },
            benda: [
                { label: 'Poster channel', kotak: [752, 62, 146, 130], titik: [888, 58],
                  teks: 'Channel kamu: 1.204 subscriber.' },
                { label: 'Catatan di dinding', kotak: [144, 88, 66, 60], titik: [196, 84],
                  teks: 'Catatan di dinding: "Upload video liburan sebelum Rabu!"' }
            ]
        }
    },

    petunjukAwal: { judul: 'Klik benda yang ada titiknya', teks: 'Petunjuk ini cuma muncul sekali.' },

    // Komputer kerja di kantor (workspace_email.js)
    kantor: {
        app: { email: 'Email · Kotak masuk', kontak: 'Kontak', pesan: 'Pesan kantor', telepon: 'Telepon' },
        ikon: { email: 'Email', kontak: 'Kontak', pesan: 'Pesan kantor', telepon: 'Telepon' },
        pengingat: 'Rapat 10.00',
        kosongBaca: 'Pilih email untuk dibaca.',
        kontak: [
            { nama: 'Bu Dewi', isi: 'dewi@sinarjaya.example' },
            { nama: 'HRD', isi: 'hrd@sinarjaya.example' },
            { nama: 'Andi', isi: 'andi@sinarjaya.example' },
            { nama: 'PT Mitra Niaga', isi: 'tagihan@mitraniaga.example' },
            { nama: 'Bagian Keuangan', isi: 'Telepon ekst. 204' },
            { nama: 'Bagian IT', isi: 'Telepon ekst. 112' }
        ],
        pesan: ['Bu Dewi', 'Andi', 'HRD', 'Bagian IT'],
        telepon: [{ nama: 'Bagian Keuangan', ekst: '204', ke: 'bagian Keuangan' }],
        teleponStatus: 'Tersambung',
        teleponTutup: 'Tutup telepon',
        teleponPanggil: 'Telepon',
        // Isi dokumen saat dibuka; ada untuk semua lampiran supaya tidak menandai mana yang asli
        dokumen: {
            'Daftar_Berkas_Rapat.pdf': ['Daftar berkas rapat', '1. Laporan penjualan minggu lalu', '2. Formulir karyawan baru', '3. Notulen rapat sebelumnya'],
            'Formulir_Data_Karyawan.docx': ['Formulir data karyawan', 'Nama · Bagian · Tanggal mulai kerja', '(isi dummy, tanpa data pribadi)'],
            'Laporan_Penjualan.xlsx': ['Laporan penjualan minggu lalu', 'Senin–Jumat · total 128 transaksi'],
            'Tagihan_Jatuh_Tempo.pdf': ['Tagihan PT Mitra Niaga', 'Jatuh tempo hari ini'],
            'Revisi_Rapat.pdf': ['Revisi berkas rapat', 'Perubahan urutan pembahasan']
        },
        properti: 'Properti lampiran',
        tutupKlik: 'Klik di mana saja untuk menutup',
        // Balasan IT sama untuk semua lampiran, tanpa petunjuk aman atau bahaya
        lapor: { judul: 'Dilaporkan ke Bagian IT', teks: '"Makasih, kami cek dulu ya."' },
        dihapus: 'Lampiran dihapus dari email ini.',
        akibat: {
            banner: 'sudah dijalankan',
            pesan: [
                { dari: 'Andi', teks: 'File laporan di folder bersama kok nggak bisa dibuka?' },
                { dari: 'HRD', teks: 'Semua file kami tiba-tiba berubah nama jadi .locked' },
                { dari: 'Bagian IT', teks: 'Jangan buka lampiran apa pun dulu. Kami cek semua komputer.' }
            ]
        },
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Ke ruang rapat',
        rapat: { waktu: 'Senin, 10.00', chip: '10.00 · Rapat dimulai' },
        penutup: {
            lanjut: 'Lanjut ke sore',
            bahaya: 'Lampiran itu sempat dibuka.',
            awal: 'Kamu ke ruang rapat lebih dulu.',
            belum: 'lampiran belum kamu putuskan, dan dicatat "belum diperiksa".'
        }
    },

    // HP di halte (workspace_chat.js)
    halte: {
        jam: '16.10',
        busMenit: 3,
        bus: n => `Bus · ${n} menit lagi`,
        app: { pesan: 'Pesan', kontak: 'Kontak', telepon: 'Telepon' },
        tersimpan: ['rina', 'keluarga', 'ibu'],
        bukanKontak: 'Bukan kontak',
        diKontak: 'Tersimpan di kontak',
        mengirimFile: 'Mengirim file',
        kontak: [
            { nama: 'Ibu', isi: 'Tersimpan' },
            { nama: 'Rina', isi: '+62 812-xxxx-2233 · 2 grup yang sama' },
            { nama: 'Grup Keluarga', isi: '12 anggota' }
        ],
        telepon: [{ id: 'rina', nama: 'Rina', pilihan: 0 }],
        memanggil: 'Memanggil',
        tutupTelepon: 'Tutup',
        infoKontak: 'Info kontak',
        infoFile: 'Info file',
        // Balasan blokir sama untuk nomor mana pun, tanpa menyebut file berbahaya
        blokir: 'Blokir & laporkan',
        diblokir: 'Nomor diblokir dan dilaporkan',
        sudahDiblokir: 'Kamu memblokir nomor ini',
        dihapus: 'File dihapus dari chat ini.',
        undangan: { judul: 'Undangan Pernikahan', nama: 'Rina & Dimas', isi: 'Sabtu, 10.00 · Gedung Serbaguna Melati' },
        pasang: {
            judul: 'Pasang aplikasi ini?',
            teks: 'Aplikasi ini berasal dari luar toko aplikasi resmi dan meminta izin membaca SMS dan kontak.',
            batal: 'Batal', ya: 'Pasang'
        },
        memasang: 'Memasang...',
        akibat: {
            kontak: 'ibu',
            banner: 'Akun chat kamu masuk di perangkat lain',
            pesan: [
                { saya: true, teks: 'Ma, aku lagi butuh transfer 2 juta sekarang. Nanti aku ganti ya' },
                { teks: 'Nak, ini beneran kamu? Kok tumben' },
                { teks: 'Ibu telepon nggak diangkat' }
            ]
        },
        tagih: 'Undangannya udah dibuka belum? Dibuka sekarang ya',
        // Dikirim Rina setelah file dari nomor baru diputuskan (jawaban server sudah diterima)
        rinaPeringatan: ['Eh, ada yang pakai namaku buat nyebar undangan palsu. Jangan dibuka ya!', 'Yang asli ini'],
        rinaMakasih: 'Makasih udah nanya dulu ya. Aku ingetin yang lain juga',
        rinaTanya: ['Undangannya udah kamu lihat?', 'Kalau belum sempat, acaranya Sabtu jam 10 di Gedung Serbaguna ya'],
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Masukin HP',
        busDatang: 'Bus datang',
        penutup: {
            lanjut: 'Lanjut ke malam',
            bahaya: 'Undangan itu sempat dipasang.',
            awal: 'Kamu naik bus lebih dulu.',
            belum: 'file belum kamu putuskan, dan dicatat "belum diperiksa".'
        }
    },

    // Laptop di kamar (workspace_browser.js)
    kamar: {
        app: { editor: 'Editor', browser: 'Browser', file: 'File', download: 'Download' },
        editor: {
            judul: 'EditVideo Gratis · Video liburan.mp4',
            merek: 'EditVideo',
            menu: ['Filter', 'Musik', 'Teks'],
            ekspor: 'Ekspor',
            terkunci: 'Watermark tetap ada · fitur premium terkunci',
            diekspor: 'Video diekspor · watermark kecil di pojok'
        },
        promo: { judul: 'Hapus watermark & buka fitur premium', teks: (nama, harga) => `${nama} · ${harga}`, ya: 'Langganan', nanti: 'Nanti aja' },
        // Langganan mengirim "hapus" untuk pemasang bajakan; tidak ada form pembayaran
        langganan: 'Langganan dicatat (simulasi, tanpa pembayaran). Pemasang lain di Download nggak dibutuhkan lagi.',
        sudahLangganan: 'Langganan EditVideo Pro aktif',
        tabBaru: 'Tab baru',
        kembali: 'Kembali',
        cari: 'Cari atau ketik alamat',
        saran: ['aplikasi edit video gratis', 'aplikasi edit video full version', 'aplikasi edit video tanpa watermark'],
        hasil: {
            alamat: q => `cari.example/?q=${q.replace(/ /g, '+')}`,
            jumlah: 'Sekitar 1.240.000 hasil',
            video: 'Video · 12:04 · 48 rb x ditonton',
            resmi: { judul: 'EditVideo · Edit video liburan langsung dari laptop', ket: 'Unduh EditVideo Gratis atau Pro dari situs resmi.' },
            lain: { alamat: 'unduh-gratis.example', judul: 'EditVideo Pro full version gratis, tanpa watermark', ket: 'Unduh cepat, tanpa daftar.' }
        },
        video: {
            putar: 'Putar video',
            poster: ['EditVideo PRO', 'GRATIS · semua fitur kebuka'],
            langkah: n => `Langkah ${n}`,
            layar: ['Memasang EditVideo Pro...', 'Link ada di deskripsi', 'Buruan sebelum dihapus'],
            subscribe: 'Subscribe',
            komentar: n => `${n} komentar`,
            baruSaja: 'baru saja'
        },
        adaDiDownload: nama => `${nama} sudah ada di Download`,
        situs: { unduh: 'Unduh', langganan: 'Langganan', salin: 'Salin kode', disalin: 'Kode SHA-256 disalin.', kode: 'Kode SHA-256' },
        download: {
            judul: 'File · ~/Downloads',
            kolom: ['Nama', 'Ukuran', 'Diunduh dari'],
            menu: { jalankan: 'Jalankan', properti: 'Properti', terminal: 'Cek lewat Terminal (opsional)', hapus: 'Hapus' },
            dihapus: 'Dihapus',
            dijalankan: 'Sudah dijalankan',
            belumDicek: 'Lihat di Properti',
            terminal: 'Terminal'
        },
        properti: {
            judul: 'Properti',
            kolom: { nama: 'Nama file', jenis: 'Jenis', ukuran: 'Ukuran', izin: 'Izin file', dari: 'Diunduh dari', kode: 'Kode SHA-256' },
            bisaJalan: '(bisa dijalankan)',
            bandingkan: 'Bandingkan dengan kode resmi'
        },
        banding: {
            beda: (a, b) => a === b ? `Kode berbeda di karakter ${a}` : `Kode berbeda di karakter ${a}–${b}`,
            sama: 'Kode sama persis',
            punyamu: 'Kode file kamu',
            resmi: situs => `Kode di situs resmi (${situs})`,
            catatan: 'Cuma membandingkan kode. Keputusannya tetap di kamu.'
        },
        catat: {
            sumber: (nama, dari) => `${nama} diunduh dari ${dari}`,
            beda: nama => `${nama}: kodenya beda dengan situs resmi`,
            sama: nama => `${nama}: kodenya sama dengan situs resmi`,
            terminal: (nama, kode) => `sha256sum ${nama}: ${kode.slice(0, 12)}...`
        },
        dihapus: 'File dihapus.',
        terpasang: { judul: 'EditVideo Gratis terpasang', teks: 'Video bisa diekspor, watermark kecil tetap ada di pojok.' },
        akibat: {
            banner: nama => `${nama} sudah dijalankan`,
            notif: [
                { dari: 'NontonIn', waktu: '2 menit lalu', teks: 'Kata sandi akun kamu baru saja diubah' },
                { dari: 'NontonIn', waktu: '1 menit lalu', teks: 'Login baru dari perangkat yang nggak dikenal' },
                { dari: 'Channel kamu', waktu: 'baru saja', teks: 'Video baru diunggah: "Cara pasang EditVideo Pro gratis, semua fitur kebuka"' }
            ]
        },
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Tutup laptop',
        lampu: 'Lampu dimatikan',
        penutup: {
            lanjut: 'Lihat hasil',
            bahaya: 'Pemasang itu sempat dijalankan.',
            awal: 'Kamu menutup laptop lebih dulu.',
            belum: 'file belum kamu putuskan, dan dicatat "belum diperiksa".'
        }
    },

    penutupHari: {
        tanda: 'Tanda yang kamu cek',
        tanpaKode: 'bukan tanda di kasus ini',
        berita: 'Ini pernah terjadi',
        sumber: 'Sumber',
        filemate: {
            judul: 'Hasil cek FileMate',
            contoh: 'Contoh, menunggu data server',
            risiko: { TINGGI: 'Risiko tinggi', SEDANG: 'Risiko sedang', RENDAH: 'Risiko rendah' },
            cocok: 'Cocok'
        },
        // CONTOH — menunggu backend item #3. Nama file rekaan supaya tidak jadi kunci jawaban.
        contohFileMate: {
            email: { file: 'contoh-lampiran.pdf.exe', risiko: 'TINGGI', nilai: 7, cocok: 'sumber (2) · jenis file (4) · konteks (1)', lain: 'kode file: tidak berlaku, nggak ada kode resmi' },
            chat: { file: 'contoh-undangan.apk', risiko: 'TINGGI', nilai: 6, cocok: 'sumber (2) · jenis file (4)', lain: 'kode file: tidak berlaku, nggak ada kode resmi' },
            browser: { file: 'contoh-pemasang.exe', risiko: 'TINGGI', nilai: 7, cocok: 'sumber (2) · kode file (4) · konteks (1)', lain: 'jenis file: sesuai, memang aplikasi' }
        }
    },

    selesai: { judul: 'Hari selesai', teks: 'Lanjut ke halaman hasil' },

    // Dipakai di langkah 2–4 saat pemain keluar dari perangkat sebelum semua file diputuskan
    keluarKasus: {
        email: { judul: 'Masih ada email yang belum kamu putuskan', teks: 'Lampiran yang belum diputuskan dianggap nggak dibuka, tapi dicatat "belum diperiksa".', lanjut: 'Tetap ke ruang rapat' },
        chat: { judul: 'Masih ada file di chat yang belum kamu putuskan', teks: 'File yang belum diputuskan dianggap nggak dibuka, tapi dicatat "belum diperiksa".', lanjut: 'Tetap masukin HP' },
        browser: { judul: 'Masih ada file di Download yang belum kamu putuskan', teks: 'File yang belum diputuskan dianggap nggak dibuka, tapi dicatat "belum diperiksa".', lanjut: 'Tetap tutup laptop' },
        kembali: 'Kembali'
    },

    keluarSimulasi: {
        judul: 'Keluar dari simulasi?',
        teks: 'Progres hari ini nggak disimpan, dan nomor pesertamu dipakai peserta berikutnya.',
        batal: 'Lanjut main',
        keluar: 'Keluar'
    },

    mulaiUlang: {
        judul: 'Mulai ulang simulasi?',
        teks: 'Progres hari ini nggak disimpan, dan skormu kembali ke 100.',
        batal: 'Lanjut main',
        keluar: 'Mulai ulang'
    },

    putar: {
        judul: 'Putar HP kamu ke posisi miring',
        teks: 'Simulasi ini dibuat lebar supaya meja, laptop, dan layar HP kebaca jelas. Cukup putar HP, nanti langsung lanjut.',
        tombol: 'Sudah, lanjutkan'
    }
};
