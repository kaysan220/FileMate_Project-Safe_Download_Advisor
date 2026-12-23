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

    prolog: [
        { jenis: 'kamar', narasi: 'Senin, 06.45', getar: true },
        { jenis: 'alarm', jam: '06.45', hari: 'Senin', tombol: 'Alarm · Matikan' },
        { jenis: 'kamar', narasi: 'Kamu staf admin di sebuah kantor.', terang: true },
        {
            jenis: 'jadwal', judul: 'Jadwal hari ini',
            kartu: [
                { gambar: 'kantor_wide.png', jam: '08.30', teks: 'Rapikan berkas di kantor' },
                { gambar: 'halte_wide.png', jam: '16.10', teks: 'Pulang naik bus' },
                { gambar: 'kamar_wide.png', jam: '22.40', teks: 'Edit video liburan', malam: true }
            ]
        },
        { jenis: 'notifikasi', jam: '08.10', app: 'Email · baru saja', isi: '1 email baru', narasi: 'Hari ini kelihatan biasa aja.' }
    ],
    lewatiProlog: 'Lewati prolog',

    hari: ['Pagi', 'Sore', 'Malam'],

    tempat: {
        email: {
            nama: 'Kantor', waktu: 'Senin, 08.10', bagian: 0,
            latar: 'kantor_wide.png',
            tugas: 'Rapikan berkas sebelum rapat jam 10.',
            gambar: [
                { src: 'catatan.png', kotak: [389, 154, 38, 31], putar: 4 },
                { src: 'amplop.svg', kotak: [650, 268, 50, 30], putar: 90, svg: true }
            ],
            perangkat: { label: 'Komputer kerja', kotak: [495, 170, 145, 105], titik: [632, 163] },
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
            gambar: [{ src: 'tangan_hp.png', kotak: [600, 250, 300, 385] }],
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
                { src: 'catatan.png', kotak: [150, 96, 60, 50] },
                { src: 'poster.svg', kotak: [760, 70, 136, 111], svg: true,
                  isi: ['Channel kamu', '1.204 subscriber'] },
                { src: 'laptop.svg', kotak: [260, 102, 440, 378], svg: true }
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

    putar: {
        judul: 'Putar HP kamu ke posisi miring',
        teks: 'Simulasi ini dibuat lebar supaya meja, laptop, dan layar HP kebaca jelas. Cukup putar HP, nanti langsung lanjut.',
        tombol: 'Sudah, lanjutkan'
    }
};
