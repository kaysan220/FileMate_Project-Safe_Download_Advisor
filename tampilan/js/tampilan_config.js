// Geometri adegan dan teks UI umum. Isi dan label tiap kasus datang dari server.
// Posisi kotak memakai koordinat frame Figma 960 x 540: [x, y, lebar, tinggi].
const TAMPILAN_UI = {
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
        ikon: { email: 'Email', kontak: 'Kontak', pesan: 'Pesan kantor', telepon: 'Telepon' }
    },

    // HP di halte (workspace_chat.js)
    halte: {
        bus: n => `Bus · ${n} menit lagi`,
        tersambung: 'Tersambung',
        app: { pesan: 'Pesan', kontak: 'Kontak', telepon: 'Telepon' }
    },

    // Laptop di kamar (workspace_browser.js)
    kamar: {
        app: { editor: 'Editor', browser: 'Browser', file: 'File', download: 'Download' },
        promo: { teks: (nama, harga) => `${nama} · ${harga}` },
        video: {
            langkah: n => `Langkah ${n}`,
            komentar: n => `${n} komentar`
        },
        adaDiDownload: nama => `${nama} sudah ada di Download`,
        banding: {
            beda: (a, b) => a === b ? `Kode berbeda di karakter ${a}` : `Kode berbeda di karakter ${a}–${b}`,
            resmi: situs => `Kode di situs resmi (${situs})`
        },
        catat: {
            sumber: (nama, dari) => `${nama} diunduh dari ${dari}`,
            beda: nama => `${nama}: kodenya beda dengan situs resmi`,
            sama: nama => `${nama}: kodenya sama dengan situs resmi`,
            terminal: (nama, kode) => `sha256sum ${nama}: ${kode.slice(0, 12)}...`
        },
        akibat: { banner: nama => `${nama} sudah dijalankan` },
        tidakDipakai: { status: 'Tidak dipakai', ket: 'filenya nggak kamu pakai' },
        keteranganCekTutorial: 'Ini contoh hasil cek file dari tutorial itu.'
    }
};
