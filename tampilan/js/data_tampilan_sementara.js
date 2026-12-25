// Konfigurasi UI tetap di JavaScript; teks umum dan isi tiap kasus datang dari server.
// Posisi kotak memakai koordinat frame Figma 960 x 540: [x, y, lebar, tinggi].
const TAMPILAN_SEMENTARA = {
    tempat: {
        email: {
            bagian: 0,
            latar: 'kantor_wide.png',
            gambar: [
                { src: 'catatan.png', kotak: [389, 154, 38, 31], putar: 4, untuk: 0 },
                { src: 'amplop.svg', kotak: [650, 268, 50, 30], putar: 90, svg: true, untuk: 2 }
            ],
            perangkat: { label: 'Komputer kerja', kotak: [495, 170, 145, 105], titik: [612, 176] },
            benda: [
                { id: 'catatan', kotak: [380, 142, 64, 58], titik: [436, 138] },
                { id: 'sop', kotak: [684, 92, 72, 72], titik: [748, 88] },
                { id: 'amplop', kotak: [642, 260, 66, 46], titik: [700, 256] }
            ]
        },
        chat: {
            bagian: 1,
            latar: 'halte_wide.png',
            gambar: [{ src: 'tangan_hp.png', kotak: [600, 250, 300, 385], untuk: 'perangkat' }],
            layar: { kotak: [647, 292, 146, 250], jam: '16.10', judul: 'Status bus', ikon: ['Chat', 'Kontak', 'Telepon'] },
            perangkat: { label: 'HP kamu', kotak: [636, 270, 168, 270], titik: [794, 266] },
            benda: [{ id: 'jadwal_bus', kotak: [298, 56, 80, 72], titik: [370, 52] }]
        },
        browser: {
            bagian: 2,
            latar: 'kamar_malam.svg', malam: true,
            gambar: [
                { src: 'catatan.png', kotak: [150, 96, 60, 50], untuk: 1 },
                { src: 'poster.svg', kotak: [760, 70, 136, 111], svg: true, untuk: 0 },
                { src: 'laptop.svg', kotak: [260, 102, 440, 378], svg: true, untuk: 'perangkat' }
            ],
            layar: { kotak: [341, 120, 279, 178], ikon: ['Editor', 'Browser', 'File', 'Download'] },
            perangkat: { label: 'Laptop pribadi', kotak: [290, 102, 380, 208], titik: [612, 112] },
            benda: [
                { id: 'poster', kotak: [752, 62, 146, 130], titik: [888, 58] },
                { id: 'catatan', kotak: [144, 88, 66, 60], titik: [196, 84] }
            ]
        }
    },

    // Komputer kerja di kantor (workspace_email.js)
    kantor: {
        app: { email: 'Email · Kotak masuk', kontak: 'Kontak', pesan: 'Pesan kantor', telepon: 'Telepon' },
        ikon: { email: 'Email', kontak: 'Kontak', pesan: 'Pesan kantor', telepon: 'Telepon' },
        pengingat: 'Rapat 10.00',
        kosongBaca: 'Pilih email untuk dibaca.',
        teleponStatus: 'Tersambung',
        teleponTutup: 'Tutup telepon',
        teleponPanggil: 'Telepon',
        properti: 'Properti lampiran',
        tutupKlik: 'Klik di mana saja untuk menutup',
        dihapus: 'Lampiran dihapus dari email ini.',
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Ke ruang rapat',
        penutupBelum: 'lampiran belum kamu putuskan, dan dicatat "belum diperiksa".'
    },

    // HP di halte (workspace_chat.js)
    halte: {
        bus: n => `Bus · ${n} menit lagi`,
        app: { pesan: 'Pesan', kontak: 'Kontak', telepon: 'Telepon' },
        tersimpan: ['rina', 'keluarga', 'ibu'],
        bukanKontak: 'Bukan kontak',
        diKontak: 'Tersimpan di kontak',
        mengirimFile: 'Mengirim file',
        memanggil: 'Memanggil',
        tutupTelepon: 'Tutup',
        infoKontak: 'Info kontak',
        infoFile: 'Info file',
        // Balasan blokir sama untuk nomor mana pun, tanpa menyebut file berbahaya
        blokir: 'Blokir & laporkan',
        diblokir: 'Nomor diblokir dan dilaporkan',
        sudahDiblokir: 'Kamu memblokir nomor ini',
        dihapus: 'File dihapus dari chat ini.',
        memasang: 'Memasang...',
        rinaTanya: ['Undangannya udah kamu lihat?', 'Kalau belum sempat, acaranya Sabtu jam 10 di Gedung Serbaguna ya'],
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Masukin HP',
        busDatang: 'Bus datang',
        penutupBelum: 'file belum kamu putuskan, dan dicatat "belum diperiksa".'
    },

    // Laptop di kamar (workspace_browser.js)
    kamar: {
        app: { editor: 'Editor', browser: 'Browser', file: 'File', download: 'Download' },
        promo: { teks: (nama, harga) => `${nama} · ${harga}`, ya: 'Langganan', nanti: 'Nanti aja' },
        tabBaru: 'Tab baru',
        kembali: 'Kembali',
        cari: 'Cari atau ketik alamat',
        hasil: {
            alamat: q => `cari.example/?q=${q.replace(/ /g, '+')}`,
            video: 'Video · 12:04 · 48 rb x ditonton',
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
        akibat: {
            banner: nama => `${nama} sudah dijalankan`
        },
        catatanJudul: 'Catatan temuan',
        catatanKosong: 'Belum ada temuan.',
        keluar: 'Tutup laptop',
        lampu: 'Lampu dimatikan',
        penutupBelum: 'file belum kamu putuskan, dan dicatat "belum diperiksa".'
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
    // Teks belum dipindah dalam item ini tetap dipakai oleh layar hasil dan pesan teknis UI.
};
