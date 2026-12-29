// FileMate Check di Beranda; tahap 1 jalan di browser dan tahap lanjut lewat cekLanjut() di api.js.

const KETERANGAN_TAB = {
    tabCekFile: 'Cek file dan link sebelum dibuka. Pemeriksaan dasar jalan di perangkatmu.',
    tabCekLink: 'Cek link sebelum dibuka. Link-nya nggak pernah dibuka oleh server FileMate.'
};

const STATUS_TANDA = { bahaya: 'Tanda bahaya', aman: 'Aman', belum: 'Belum bisa dibuktikan' };
const LABEL_LEVEL = { rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi' };

const BOBOT_FILE = { sumber: 2, jenis: 4, checksum: 4, konteks: 1 };
const SKOR_MAKS_FILE = 11;
const SKOR_MAKS_LINK = 13;
const BATAS_SEDANG = 2;
const BATAS_TINGGI = 4;
const BATAS_TAHAP3 = 20 * 1024 * 1024;
const BATAS_SHA_LANGSUNG = 200 * 1024 * 1024;
const BATAS_SHA_BROWSER = 2 * 1024 * 1024 * 1024;
const POTONGAN_SHA = 1024 * 1024;
const BATAS_ENTRI_ZIP = 2000;
const BATAS_BACA_PDF = 30 * 1024 * 1024;

const EKS_PROGRAM = ['exe', 'com', 'scr', 'msi', 'apk', 'jar', 'dll', 'pif', 'cpl', 'app', 'dmg', 'deb', 'rpm', 'elf'];
const EKS_SKRIP = ['js', 'jse', 'vbs', 'vbe', 'ps1', 'bat', 'cmd', 'sh', 'hta', 'wsf', 'lnk'];
const EKS_DOKUMEN = ['pdf', 'doc', 'docx', 'docm', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'pptm', 'txt', 'rtf', 'odt', 'csv'];
const EKS_GAMBAR = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'];
const EKS_VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'webm'];
const EKS_AUDIO = ['mp3', 'wav', 'm4a', 'ogg'];
const KARAKTER_TERSEMBUNYI = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

// Jenis yang dianggap sesuai dengan jawaban "Kamu kira file ini apa?"
const COCOK_DUGAAN = {
    'Dokumen': ['dokumen', 'pdf', 'makro'],
    'Foto atau video': ['gambar', 'video', 'audio'],
    'Aplikasi': ['program', 'skrip', 'arsip-program'],
    'Arsip (ZIP)': ['arsip']
};

const LANGKAH_PROSES = {
    file: { langkah: ['Membaca isi file', 'Cek jenis asli dan isi arsip', 'Cek nama yang menipu', 'Mencocokkan aturan'], catatan: 'File tetap di perangkatmu. Nggak ada yang diunggah.' },
    link: { langkah: ['Merapikan alamat', 'Cek ciri teknis', 'Cek kemiripan merek'], catatan: 'Link-nya nggak dibuka. Yang dicek cuma alamatnya.' },
    reputasiFile: { langkah: ['Mengirim kode SHA-256', 'Memeriksa laporan VirusTotal', 'Menampilkan jumlah deteksi'], catatan: 'Isi file tetap di perangkatmu.' },
    reputasiLink: { langkah: ['Mengirim host dan path tanpa query string', 'Mencocokkan URLhaus dan OpenPhish', 'Memeriksa umur domain lewat RDAP'], catatan: 'Link tidak dibuka. Query string dan fragment tidak dikirim.' }
};
const JEDA_LANGKAH = 450;
const STATUS_PROSES = { menunggu: 'Menunggu', sedang: 'Sedang dicek', selesai: 'Selesai' };

const KENDALA = {
    besar: { judul: 'File terlalu besar untuk pindai mendalam', teks: 'Batas tahap 3 adalah 20 MB. Tahap 1 dan 2 tetap bisa dipakai untuk file ini.', tombol: 'Pakai tahap 1 dan 2', aksi: 'tutup-kendala' },
    baca: { judul: 'File nggak bisa dibaca', teks: 'File mungkin rusak atau masih diunduh. Coba pilih ulang setelah unduhan selesai.', tombol: 'Pilih file lagi', aksi: 'pilih-ulang' },
    reputasi: { judul: 'Cek reputasi belum tersedia', teks: 'Layanan reputasi belum tersedia atau tidak dapat dihubungi. Hasil tahap 1 tetap berlaku.', tombol: 'Tutup', aksi: 'tutup-kendala' },
    pindai: { judul: 'Pindai mendalam belum tersedia', teks: 'Layanan pindai belum tersedia atau tidak dapat dihubungi. Hasil tahap 1 dan 2 tetap berlaku.', tombol: 'Tutup', aksi: 'tutup-kendala' },
    pisah: { judul: 'Bagian berisiko nggak bisa dipisah', teks: 'Browser ini belum bisa membuka isi arsip itu, atau arsipnya dikunci kata sandi. Hasil tahap 1 dan 2 tetap berlaku.', tombol: 'Oke', aksi: 'tutup-kendala' }
};

const LANGKAH_AMAN = {
    tinggi: ['Jangan buka, pasang, atau ekstrak file ini. Hapus dari folder Download.', 'Tanya pengirimnya lewat nomor yang sudah kamu simpan.'],
    sedang: ['Jangan buka dulu sampai sumbernya jelas.', 'Unduh ulang dari situs resmi pembuatnya, lalu cocokkan kode SHA-256-nya.'],
    rendah: ['Tanda yang kelihatan wajar, tapi risiko rendah bukan jaminan aman.', 'Jangan matikan antivirus saat membuka atau memasang.']
};

// Data lokal untuk tombol demo; hasil reputasi dan pindai selalu diminta dari backend.
const CONTOH_FILE = {
    materi: {
        nama: 'Materi_Rapat.zip', ukuran: 2411724, asalTeks: 'dari chat grup kantor',
        sha: '3a7c1e94b0d25f6a8c3e7b19d4f06a2e5c8b71d3f9a04e6b2c5d8e17a3b49f12',
        analisis: {
            kode: 'ZIP', hex: '50 4B 03 04', ext: 'zip', kelompok: 'arsip-program', bahayaKode: true,
            label: 'Arsip ZIP berisi 1 PDF dan 1 program Windows (.com)',
            nama: { bersih: 'Materi_Rapat.zip', tersembunyi: false, ganda: '', spasi: false },
            zip: { total: 2, entri: [{ nama: 'Materi_Rapat.pdf', ukuranAsli: 2411530 }, { nama: 'Lihat_Materi.com', ukuranAsli: 68 }] },
            programArsip: ['Lihat_Materi.com'], pdfSkrip: [],
            bagian: {
                jenis: 'arsip', ukuran: 68, kirim: [{ nama: 'Lihat_Materi.com', ukuran: 68 }],
                teksKirim: 'Lihat_Materi.com (68 byte), program di dalam arsip',
                tetap: 'Materi_Rapat.pdf dan isi arsip lainnya',
                alasan: 'Tersedia karena arsip ini berisi program. Yang dikirim cuma program itu, PDF di dalamnya tetap di perangkatmu.'
            }
        },
        jawaban: { dugaan: 'Dokumen', asal: 'Pesan atau chat', desakan: ['Disuruh cepat dibuka'], sha: '' },
        temuanTambahan: []
    },
    undangan: {
        nama: 'Undangan_Pernikahan.pdf', ukuran: 5347738, asalTeks: 'dari chat nomor baru',
        sha: 'b78c71db4e0a9f13c2d58e6a07b1f49d3c6e2a85f0d17b94e3a6c28d51f6451c',
        analisis: {
            kode: 'APK', hex: '50 4B 03 04', ext: 'pdf', kelompok: 'program', bahayaKode: true,
            label: 'Aplikasi Android (APK)',
            nama: { bersih: 'Undangan_Pernikahan.pdf', tersembunyi: false, ganda: '', spasi: false },
            zip: { total: 3, entri: [{ nama: 'AndroidManifest.xml', ukuranAsli: 4120 }, { nama: 'classes.dex', ukuranAsli: 4820311 }, { nama: 'resources.arsc', ukuranAsli: 402118 }] },
            programArsip: [], pdfSkrip: [],
            bagian: {
                jenis: 'file', ukuran: 5347738, kirim: [{ nama: 'Undangan_Pernikahan.pdf', ukuran: 5347738 }],
                teksKirim: 'Undangan_Pernikahan.pdf (5,1 MB), aplikasi Android itu sendiri',
                tetap: 'Tidak ada. Aplikasi hampir nggak pernah berisi data pribadimu.',
                alasan: 'Tersedia karena isi file ini aplikasi Android. Yang dikirim file ini sendiri.'
            }
        },
        jawaban: { dugaan: 'Dokumen', asal: 'Pesan atau chat', desakan: ['Disuruh cepat dibuka'], sha: '' },
        temuanTambahan: [
            { nada: 'bahaya', teks: 'Aplikasinya minta izin membaca dan menerima SMS. Izin ini biasa dipakai buat mencuri kode OTP.' },
            { nada: 'bahaya', teks: 'Aplikasinya minta akses aksesibilitas, yang bisa dipakai buat mengendalikan layar HP.' }
        ]
    },
    editvideo: {
        nama: 'Setup_EditVideo_Gratis.exe', ukuran: 82837504, asalTeks: 'dari situs resmi pembuatnya',
        sha: '8ac3dd64f0e2b6a1c77d5e91a0b3f2c4d68e1a9b5c0f7d2e4a8b3c6d6b4c2416',
        analisis: {
            kode: 'EXE', hex: '4D 5A', ext: 'exe', kelompok: 'program', bahayaKode: false,
            label: 'Program Windows (EXE)',
            nama: { bersih: 'Setup_EditVideo_Gratis.exe', tersembunyi: false, ganda: '', spasi: false },
            zip: null, programArsip: [], pdfSkrip: [],
            bagian: {
                jenis: 'file', ukuran: 82837504, kirim: [{ nama: 'Setup_EditVideo_Gratis.exe', ukuran: 82837504 }],
                teksKirim: 'Setup_EditVideo_Gratis.exe (79 MB), program itu sendiri',
                tetap: 'Tidak ada. Program hampir nggak pernah berisi data pribadimu.',
                alasan: 'Tersedia karena file ini program. Yang dikirim file ini sendiri.'
            }
        },
        jawaban: { dugaan: 'Aplikasi', asal: 'Situs resmi pembuatnya', desakan: ['Nggak ada'], sha: '8ac3dd64f0e2b6a1c77d5e91a0b3f2c4d68e1a9b5c0f7d2e4a8b3c6d6b4c2416' },
        temuanTambahan: []
    }
};

const DAFTAR_MEREK = [
    'mitraniaga.example', 'editvideo.example', 'nontonin.example', 'sinarjaya.example',
    'tokobuku.example', 'bankcendana.example', 'kirimkilat.example', 'dompetrupa.example',
    'kampusnalar.example', 'layanwarga.example', 'pasarlembayung.example', 'tiketjelajah.example',
    'klinikteduh.example', 'listrikpijar.example', 'sekolahrimba.example'
];
const PEMENDEK_LINK = ['bit.ly', 's.id', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'shorturl.at', 'rb.gy', 'is.gd', 'ow.ly'];

const CONTOH_LINK = {
    'mitranlaga.example': {
        link: 'https://mitranlaga.example/bayar-tagihan?id=8812#email=andi',
        jawaban: { asal: 'Email', minta: ['Bayar atau transfer'], desakan: ['Ada batas waktu', 'Ancaman layanan dihentikan'] },
        hasil: {
            jenisCek: 'link', skorMaks: SKOR_MAKS_LINK,
            judul: 'mitranlaga.example',
            ringkas: 'Dari email · minta bayar · ada batas waktu dan ancaman',
            judulTanda: 'Tanda pada link',
            tanda: [
                { nama: 'Mirip merek', bobot: 4, status: 'bahaya', teks: 'Beda satu huruf dengan mitraniaga.example ("l" menggantikan "i").' },
                { nama: 'Pernah dilaporkan', bobot: 4, status: 'belum', teks: 'Dicek di tahap 2.' },
                { nama: 'Umur domain', bobot: 2, status: 'belum', teks: 'Dicek di tahap 2 lewat RDAP.' },
                { nama: 'Ciri teknis', bobot: 2, status: 'aman', teks: 'Pakai HTTPS, bukan link pendek, bukan alamat IP. HTTPS bukan tanda aman.' },
                { nama: 'Desakan', bobot: 1, status: 'bahaya', teks: 'Ada batas waktu dan ancaman layanan dihentikan.' }
            ],
            judulLangkah: 'Langkah aman',
            langkah: [
                'Jangan bayar atau login dari link ini.',
                'Buka situs resmi dengan mengetik alamatnya sendiri.',
                'Tanya bagian keuangan atau pengirim lewat kontak yang kamu simpan.',
                'Laporkan email ini ke IT atau tandai sebagai spam.'
            ],
            tombolLain: 'Cek link lain',
            bawahKiri: {
                judul: 'Yang dicek',
                sub: 'mitranlaga.example/bayar-tagihan',
                status: { nada: 'safe', judul: 'Query string dibuang', teks: 'Bagian ?id=8812 dan #email=andi nggak ikut dicek atau dikirim, karena sering berisi data pribadi.' }
            },
            bawahKanan: {
                judul: 'Dibandingkan dengan',
                teks: ['Domain resmi yang mirip: mitraniaga.example (didaftarkan 2015).', 'Beda: "mitranlaga" vs "mitraniaga".']
            },
            detail: 'Domain mitranlaga.example · path /bayar-tagihan · HTTPS aktif · bagian ?id=8812 dan #email=andi dibuang sebelum dicek',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan link pasti aman.'
        },
    },
    'editvideo.example': {
        link: 'https://editvideo.example/unduh',
        jawaban: { asal: 'Ketik sendiri', minta: ['Unduh file'], desakan: ['Nggak ada'] },
        hasil: {
            jenisCek: 'link', skorMaks: SKOR_MAKS_LINK,
            judul: 'editvideo.example',
            ringkas: 'Diketik sendiri · minta unduh file · tanpa desakan',
            judulTanda: 'Tanda pada link',
            tanda: [
                { nama: 'Mirip merek', bobot: 4, status: 'aman', teks: 'Ini domain resmi EditVideo, bukan tiruan.' },
                { nama: 'Pernah dilaporkan', bobot: 4, status: 'belum', teks: 'Dicek di tahap 2.' },
                { nama: 'Umur domain', bobot: 2, status: 'belum', teks: 'Dicek di tahap 2 lewat RDAP.' },
                { nama: 'Ciri teknis', bobot: 2, status: 'aman', teks: 'Bukan link pendek, bukan alamat IP, pakai HTTPS.' },
                { nama: 'Desakan', bobot: 1, status: 'aman', teks: 'Nggak ada yang bikin kamu buru-buru.' }
            ],
            judulLangkah: 'Langkah aman',
            langkah: [
                'Link ini kelihatan wajar.',
                'Setelah file diunduh, cek juga lewat Cek file.',
                'Cocokkan kode SHA-256 dengan yang tertulis di situs ini.'
            ],
            tombolLain: 'Cek link lain',
            bawahKiri: {
                judul: 'Yang dicek',
                sub: 'editvideo.example/unduh',
                status: { nada: 'safe', judul: 'Nggak ada query string', teks: 'Alamatnya sudah bersih, jadi nggak ada yang perlu dibuang.' }
            },
            bawahKanan: {
                judul: 'Dibandingkan dengan',
                teks: ['Nggak ada domain terkenal lain yang mirip.', 'Catatan: kalau link ada di layanan hosting umum (misalnya sites.google.com), umur domain nggak menunjukkan kapan halamannya dibuat.']
            },
            detail: 'Domain editvideo.example · path /unduh · HTTPS aktif · nggak ada pengalihan',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan link pasti aman.'
        },
    }
};

let cekFile = null;   // keadaan cek file yang sedang tampil
let cekLink = null;   // keadaan cek link yang sedang tampil
let contohLinkAktif = null;
let generasiAnalisisFile = 0;

const $ = (id) => document.getElementById(id);

// Proses bertahap
function aturStatusProses(kotak, ke) {
    const baris = kotak.querySelectorAll('.proses-cek li');
    baris.forEach((li, i) => {
        const status = i < ke ? 'selesai' : (i === ke ? 'sedang' : 'menunggu');
        li.dataset.status = status;
        li.querySelector('.proses-status').textContent = STATUS_PROSES[status];
    });
    const persen = Math.round(Math.min(ke, baris.length) / baris.length * 100);
    const bar = kotak.querySelector('.proses-bar');
    bar.setAttribute('aria-valuenow', persen);
    bar.style.setProperty('--isi', persen / 100);
}

// Langkah tampil berurutan; kalau gerakan dikurangi cukup satu kalimat tanpa animasi
function jalankanProses(kotak, proses, lalu) {
    if (kotak.dataset.proses) return;
    const { langkah, catatan } = typeof proses === 'string' ? LANGKAH_PROSES[proses] : proses;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        kotak.innerHTML = '<p class="proses-catatan">Sedang dicek...</p>';
        kotak.hidden = false;
        lalu();
        return;
    }
    kotak.dataset.proses = '1';
    kotak.innerHTML = `
        <ol class="proses-cek">${langkah.map(t => `<li><span class="proses-ikon" aria-hidden="true"></span><span class="proses-nama">${escapeHTML(t)}</span><span class="proses-status"></span></li>`).join('')}</ol>
        <div class="proses-bar" role="progressbar" aria-label="Kemajuan pengecekan" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        ${catatan ? `<p class="proses-catatan">${escapeHTML(catatan)}</p>` : ''}`;
    kotak.hidden = false;
    aturStatusProses(kotak, 0);
    langkah.forEach((_, i) => setTimeout(() => aturStatusProses(kotak, i + 1), (i + 1) * JEDA_LANGKAH));
    setTimeout(() => {
        delete kotak.dataset.proses;
        lalu();
    }, langkah.length * JEDA_LANGKAH + 300);
}

function prosesDanTunggu(kotak, proses, janji) {
    return new Promise(selesai => {
        let hasil;
        let animasi = false;
        let data = false;
        const cek = () => { if (animasi && data) selesai(hasil); };
        janji.then(h => { hasil = h; data = true; cek(); });
        jalankanProses(kotak, proses, () => { animasi = true; cek(); });
    });
}

// Tab Cek file / Cek link
function pilihTabCek(tab, fokus) {
    document.querySelectorAll('.tab-alat [role="tab"]').forEach(t => {
        const aktif = t === tab;
        t.setAttribute('aria-selected', String(aktif));
        t.tabIndex = aktif ? 0 : -1;
        $(t.getAttribute('aria-controls')).hidden = !aktif;
    });
    const ket = $('cekKeterangan');
    if (ket) ket.textContent = KETERANGAN_TAB[tab.id];
    if (fokus) tab.focus();
}

function initTabCek() {
    const tabs = Array.from(document.querySelectorAll('.tab-alat [role="tab"]'));
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => pilihTabCek(tab, false));
        tab.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const arah = e.key === 'ArrowRight' ? 1 : -1;
            pilihTabCek(tabs[(i + arah + tabs.length) % tabs.length], true);
        });
    });
}

// Bantuan umum
function setLangkah(idDaftar, nomorAktif) {
    const daftar = $(idDaftar);
    if (!daftar) return;
    daftar.hidden = nomorAktif === 0;
    daftar.querySelectorAll('li').forEach((li, i) => {
        const n = i + 1;
        li.className = n < nomorAktif ? 'selesai' : (n === nomorAktif ? 'aktif' : '');
        if (n === nomorAktif) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
    });
}

// Penanda Tahap 1 · 2 · 3 di atas kartu
function aturTahap(idDaftar, selesai, aktif) {
    const daftar = $(idDaftar);
    if (!daftar) return;
    daftar.querySelectorAll('li').forEach(li => {
        const n = Number(li.dataset.tahap);
        const beres = selesai.includes(n);
        li.className = beres ? 'selesai' : (n === aktif ? 'aktif' : '');
        li.querySelector('.sr-only').textContent = beres ? ' (selesai)' : (n === aktif ? ' (sedang berjalan)' : '');
        if (n === aktif) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
    });
}

function tampilkanBagian(semua, yangTampil) {
    semua.forEach(id => { $(id).hidden = id !== yangTampil; });
    const tujuan = $(yangTampil);
    const judul = tujuan.querySelector('[data-fokus]');
    if (judul) judul.focus({ preventScroll: true });
    $('filemate-check').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function nilaiPilihan(form, nama) {
    return Array.from(form.querySelectorAll(`input[name="${nama}"]:checked`)).map(i => i.value);
}

function aturPilihan(form, nama, nilai) {
    const daftar = Array.isArray(nilai) ? nilai : [nilai];
    form.querySelectorAll(`input[name="${nama}"]`).forEach(i => { i.checked = daftar.includes(i.value); });
}

// "Nggak ada" dan pilihan lain saling meniadakan di pertanyaan yang boleh pilih banyak
function initPilihanEksklusif(form) {
    form.addEventListener('change', (e) => {
        const el = e.target;
        if (el.type !== 'checkbox' || !el.checked) return;
        const semua = form.querySelectorAll(`input[name="${el.name}"]`);
        const eksklusif = el.dataset.eksklusif !== undefined;
        semua.forEach(i => {
            if (i === el) return;
            if (eksklusif || i.dataset.eksklusif !== undefined) i.checked = false;
        });
    });
}

function formatUkuran(byte) {
    if (byte < 1024) return `${byte} byte`;
    if (byte >= 1048576) return `${(byte / 1048576).toFixed(1).replace('.', ',')} MB`;
    return `${Math.max(1, Math.round(byte / 1024))} KB`;
}

function ringkasSha(sha) {
    return sha.length > 20 ? `${sha.slice(0, 4)}…${sha.slice(-4)}` : sha;
}

function levelDariSkor(skor) {
    if (skor >= BATAS_TINGGI) return 'tinggi';
    if (skor >= BATAS_SEDANG) return 'sedang';
    return 'rendah';
}

function huruf(teks) {
    return teks ? teks.charAt(0).toLowerCase() + teks.slice(1) : '';
}

function daftarKalimat(item) {
    if (item.length <= 1) return item.join('');
    return `${item.slice(0, -1).join(', ')} dan ${item[item.length - 1]}`;
}

function kotakKendala(jenis) {
    const k = KENDALA[jenis];
    return `
        <div class="kotak-kendala" role="alert">
            <span class="ikon-kendala" aria-hidden="true">!</span>
            <div>
                <strong>${escapeHTML(k.judul)}</strong>
                <p>${escapeHTML(k.teks)}</p>
                <button type="button" class="btn btn-outline btn-sm" data-aksi="${k.aksi}">${escapeHTML(k.tombol)}</button>
            </div>
        </div>`;
}

// Tahap 1: analisis lokal (fakta, tanpa vonis)
function ekstensiDari(nama) {
    const bersih = nama.replace(KARAKTER_TERSEMBUNYI, '').trim().toLowerCase();
    return bersih.includes('.') ? bersih.split('.').pop() : '';
}

function kelompokEkstensi(ext) {
    if (EKS_PROGRAM.includes(ext)) return 'program';
    if (EKS_SKRIP.includes(ext)) return 'skrip';
    if (EKS_DOKUMEN.includes(ext)) return ext === 'pdf' ? 'pdf' : 'dokumen';
    if (EKS_GAMBAR.includes(ext)) return 'gambar';
    if (EKS_VIDEO.includes(ext)) return 'video';
    if (EKS_AUDIO.includes(ext)) return 'audio';
    if (['zip', 'rar', '7z'].includes(ext)) return 'arsip';
    return '';
}

function cekNama(nama) {
    const tersembunyi = KARAKTER_TERSEMBUNYI.test(nama);
    KARAKTER_TERSEMBUNYI.lastIndex = 0;
    const bersih = nama.replace(KARAKTER_TERSEMBUNYI, '');
    const bagian = bersih.toLowerCase().split('.');
    const akhirTitikSpasi = /[. ]$/.test(bersih);
    let ganda = '';
    if (bagian.length >= 3) {
        const akhir = bagian[bagian.length - 1].trim();
        const sebelum = bagian[bagian.length - 2].trim();
        const pura = [...EKS_DOKUMEN, ...EKS_GAMBAR, ...EKS_VIDEO, ...EKS_AUDIO].includes(sebelum);
        if (pura && (EKS_PROGRAM.includes(akhir) || EKS_SKRIP.includes(akhir))) ganda = `.${sebelum}.${akhir}`;
    }
    const spasi = /\s{3,}\.[a-z0-9]{1,5}$/i.test(bersih);
    return { bersih, tersembunyi, ganda, spasi, akhirTitikSpasi };
}

function kelompokYangDiakui(ext) {
    const kelompok = kelompokEkstensi(ext);
    if (kelompok === 'pdf') return 'dokumen';
    return ['dokumen', 'gambar', 'video', 'audio'].includes(kelompok) ? kelompok : '';
}

function pesanNamaMenyamar(analisis) {
    if (!['program', 'skrip'].includes(analisis.kelompok)) return '';
    const nama = analisis.nama || {};
    const isi = huruf(analisis.label);

    if (nama.ganda) {
        const extSebelumnya = nama.ganda.split('.').filter(Boolean)[0];
        const kelompokDiakui = kelompokYangDiakui(extSebelumnya);
        if (kelompokDiakui) return `Namanya mengaku ${kelompokDiakui}, padahal isinya ${isi}.`;
    }
    if (nama.tersembunyi) return `Nama file memakai karakter pembalik, padahal isinya ${isi}.`;
    if (nama.spasi) return `Nama file memakai spasi panjang sebelum akhiran, padahal isinya ${isi}.`;

    const kelompokDiakui = kelompokYangDiakui(analisis.ext);
    return kelompokDiakui
        ? `Namanya mengaku ${kelompokDiakui}, padahal isinya ${isi}.`
        : '';
}

async function bacaIsiZip(file) {
    const panjang = Math.min(file.size, 65557);
    const ekor = new DataView(await file.slice(file.size - panjang).arrayBuffer());
    let eocd = -1;
    for (let i = ekor.byteLength - 22; i >= 0; i--) {
        if (ekor.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const total = ekor.getUint16(eocd + 10, true);
    const ukuranCd = ekor.getUint32(eocd + 12, true);
    const offsetCd = ekor.getUint32(eocd + 16, true);
    if (offsetCd + ukuranCd > file.size) return null;
    const cd = new DataView(await file.slice(offsetCd, offsetCd + Math.min(ukuranCd, 4194304)).arrayBuffer());
    const dekoder = new TextDecoder();
    const entri = [];
    let p = 0;
    for (let n = 0; n < Math.min(total, BATAS_ENTRI_ZIP) && p + 46 <= cd.byteLength; n++) {
        if (cd.getUint32(p, true) !== 0x02014b50) break;
        const pn = cd.getUint16(p + 28, true);
        const pe = cd.getUint16(p + 30, true);
        const pk = cd.getUint16(p + 32, true);
        if (p + 46 + pn > cd.byteLength) break;
        const nama = dekoder.decode(new Uint8Array(cd.buffer, p + 46, pn));
        if (!nama.endsWith('/')) {
            entri.push({
                nama,
                terkunci: (cd.getUint16(p + 8, true) & 1) === 1,
                metode: cd.getUint16(p + 10, true),
                ukuranZip: cd.getUint32(p + 20, true),
                ukuranAsli: cd.getUint32(p + 24, true),
                offset: cd.getUint32(p + 42, true)
            });
        }
        p += 46 + pn + pe + pk;
    }
    return { total, entri };
}

function namaPendek(jalur) {
    return jalur.split('/').pop();
}

function jenisIsiProgram(nama) {
    const ext = ekstensiDari(nama);
    if (ext === 'apk') return 'aplikasi Android (.apk)';
    if (EKS_SKRIP.includes(ext)) return `skrip (.${ext})`;
    return `program Windows (.${ext})`;
}

function ringkasIsiZip(entri, program) {
    const hitung = {};
    entri.filter(e => !program.includes(e)).forEach(e => {
        const ext = ekstensiDari(e.nama).toUpperCase() || 'file';
        hitung[ext] = (hitung[ext] || 0) + 1;
    });
    const bagian = Object.entries(hitung).slice(0, 2).map(([ext, n]) => `${n} ${ext}`);
    const sisa = Object.keys(hitung).length > 2 ? 'file lain' : '';
    const prog = program.length === 1 ? `1 ${jenisIsiProgram(program[0].nama)}` : (program.length ? `${program.length} program` : '');
    return daftarKalimat([...bagian, sisa, prog].filter(Boolean));
}

async function cariSkripPdf(file) {
    const dekoder = new TextDecoder('latin1');
    let teks;
    if (file.size <= BATAS_BACA_PDF) teks = dekoder.decode(await file.arrayBuffer());
    else teks = dekoder.decode(await file.slice(0, 5242880).arrayBuffer()) + dekoder.decode(await file.slice(file.size - 5242880).arrayBuffer());
    const tanda = [];
    if (/\/JavaScript\b|\/JS\b/.test(teks)) tanda.push('/JavaScript');
    if (/\/Launch\b/.test(teks)) tanda.push('/Launch');
    return tanda;
}

function bagianBerisiko(a, file) {
    const nama = a.nama.bersih;
    if (a.kelompok === 'makro') {
        const makro = a.zip.entri.find(e => e.nama.toLowerCase().endsWith('vbaproject.bin'));
        return {
            jenis: 'makro', ukuran: makro.ukuranAsli, kirim: [{ nama: 'vbaProject.bin', ukuran: makro.ukuranAsli, entri: makro }],
            teksKirim: `kode makro dari dokumen ini (vbaProject.bin, ${formatUkuran(makro.ukuranAsli)})`,
            tetap: 'Isi dokumen',
            alasan: 'Tersedia karena dokumen ini berisi makro. Yang dikirim cuma kode makronya, isi dokumen tetap di perangkatmu.'
        };
    }
    if (a.kelompok === 'arsip-program') {
        const program = a.zip.entri.filter(e => a.programArsip.includes(e.nama));
        const lain = a.zip.entri.filter(e => !a.programArsip.includes(e.nama)).map(e => namaPendek(e.nama));
        const ukuran = program.reduce((n, e) => n + e.ukuranAsli, 0);
        const teksProgram = program.length === 1 ? `${namaPendek(program[0].nama)} (${formatUkuran(ukuran)})` : `${program.length} program (${formatUkuran(ukuran)})`;
        return {
            jenis: 'arsip', ukuran, kirim: program.map(e => ({ nama: namaPendek(e.nama), ukuran: e.ukuranAsli, entri: e })),
            teksKirim: `${teksProgram}, program di dalam arsip`,
            tetap: lain.length ? `${daftarKalimat(lain.slice(0, 2))}${lain.length > 2 ? ' dan isi arsip lainnya' : ''}` : 'Nggak ada file lain di arsip ini',
            alasan: 'Tersedia karena arsip ini berisi program. Yang dikirim cuma program itu, file lain di dalamnya tetap di perangkatmu.'
        };
    }
    if (a.kelompok === 'program' || a.kelompok === 'skrip') {
        const jenis = a.kelompok === 'skrip' ? 'skrip' : (a.kode === 'APK' ? 'aplikasi Android' : 'program');
        return {
            jenis: 'file', ukuran: file.size, kirim: [{ nama, ukuran: file.size }],
            teksKirim: `${nama} (${formatUkuran(file.size)}), ${jenis} itu sendiri`,
            tetap: 'Tidak ada. Program dan skrip hampir nggak pernah berisi data pribadimu.',
            alasan: `Tersedia karena file ini ${jenis}. Yang dikirim file ini sendiri.`
        };
    }
    return null;
}

async function analisisFile(file) {
    const kepala = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const b = Array.from(kepala);
    const hex = b.slice(0, 4).map(x => x.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const cocok = (...bytes) => bytes.every((v, i) => b[i] === v);
    const ext = ekstensiDari(file.name);
    const a = { hex, ext, nama: cekNama(file.name), zip: null, programArsip: [], pdfSkrip: [], catatanTahap3: '' };
    const set = (kelompok, label, kode) => Object.assign(a, { kelompok, label, kode });

    if (cocok(0x4D, 0x5A)) set('program', ext === 'msi' ? 'Paket pemasang Windows (MSI)' : 'Program Windows (EXE)', 'EXE');
    else if (cocok(0x7F, 0x45, 0x4C, 0x46)) set('program', 'Program Linux (ELF)', 'ELF');
    else if (cocok(0x25, 0x50, 0x44, 0x46)) set('pdf', 'Dokumen PDF', 'PDF');
    else if (cocok(0xD0, 0xCF, 0x11, 0xE0)) {
        if (ext === 'msi') set('program', 'Paket pemasang Windows (MSI)', 'MSI');
        else {
            set('dokumen', 'Dokumen Office format lama (DOC, XLS, atau PPT)', 'DOC');
            a.catatanTahap3 = 'Makro di dokumen Office format lama belum bisa dipisah di browser.';
        }
    } else if (cocok(0x50, 0x4B, 0x03, 0x04) || cocok(0x50, 0x4B, 0x05, 0x06)) {
        a.zip = await bacaIsiZip(file);
        const nama = a.zip ? a.zip.entri.map(e => e.nama.toLowerCase()) : [];
        const ada = (n) => nama.includes(n);
        if (ada('androidmanifest.xml') && nama.some(n => n.endsWith('.dex'))) set('program', 'Aplikasi Android (APK)', 'APK');
        else if (ada('[content_types].xml')) {
            const jenis = nama.some(n => n.startsWith('word/')) ? 'Word' : nama.some(n => n.startsWith('xl/')) ? 'Excel' : nama.some(n => n.startsWith('ppt/')) ? 'PowerPoint' : 'Office';
            if (nama.some(n => n.endsWith('vbaproject.bin'))) set('makro', `Dokumen ${jenis} bermakro`, ext.toUpperCase().slice(0, 4) || 'DOCM');
            else set('dokumen', `Dokumen ${jenis}`, ext.toUpperCase().slice(0, 4) || 'DOCX');
        } else if (a.zip) {
            const program = a.zip.entri.filter(e => { const x = ekstensiDari(e.nama); return EKS_PROGRAM.includes(x) || EKS_SKRIP.includes(x); });
            a.programArsip = program.map(e => e.nama);
            if (program.length) set('arsip-program', `Arsip ZIP berisi ${ringkasIsiZip(a.zip.entri, program)}`, 'ZIP');
            else set('arsip', `Arsip ZIP berisi ${a.zip.total} file`, 'ZIP');
        } else set('arsip', 'Arsip ZIP, isinya nggak bisa dibaca', 'ZIP');
    } else if (cocok(0x52, 0x61, 0x72, 0x21)) {
        set('arsip', 'Arsip RAR', 'RAR');
        a.catatanTahap3 = 'Isi arsip RAR nggak bisa dibaca di browser, jadi programnya nggak bisa dipisah.';
    } else if (cocok(0x37, 0x7A, 0xBC, 0xAF)) {
        set('arsip', 'Arsip 7z', '7Z');
        a.catatanTahap3 = 'Isi arsip 7z nggak bisa dibaca di browser, jadi programnya nggak bisa dipisah.';
    } else if (cocok(0xFF, 0xD8, 0xFF)) set('gambar', 'Gambar JPEG', 'JPG');
    else if (cocok(0x89, 0x50, 0x4E, 0x47)) set('gambar', 'Gambar PNG', 'PNG');
    else if (cocok(0x47, 0x49, 0x46, 0x38)) set('gambar', 'Gambar GIF', 'GIF');
    else if (b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) set('video', 'Video MP4', 'MP4');
    else if (cocok(0x1A, 0x45, 0xDF, 0xA3)) set('video', 'Video MKV atau WebM', 'MKV');
    else if (cocok(0x49, 0x44, 0x33) || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)) set('audio', 'Audio MP3', 'MP3');
    else if (cocok(0x23, 0x21)) set('skrip', 'Skrip (diawali #!)', 'SH');
    else if (EKS_SKRIP.includes(ext)) set('skrip', `Skrip (.${ext})`, ext.toUpperCase().slice(0, 4));
    else set('lain', 'Belum dikenali dari isinya', ext.toUpperCase().slice(0, 4) || 'FILE');

    if (a.kelompok === 'pdf') a.pdfSkrip = await cariSkripPdf(file);
    a.bahayaKode = ['program', 'skrip', 'arsip-program', 'makro'].includes(a.kelompok);
    a.bagian = bagianBerisiko(a, file);
    return a;
}

function identifikasiUntukAnalyzer(analisis) {
    const hex = analisis.hex || '';
    let detectedType = null;

    if (hex.startsWith('4D 5A')) detectedType = 'application/x-dosexec';
    else if (analisis.kelompok === 'program' && analisis.kode === 'ELF') detectedType = 'application/x-elf';
    else if (analisis.kelompok === 'pdf') detectedType = 'application/pdf';
    else if (analisis.kelompok === 'gambar') {
        detectedType = {
            JPG: 'image/jpeg',
            PNG: 'image/png',
            GIF: 'image/gif'
        }[analisis.kode] || null;
    } else if (analisis.kelompok === 'video') {
        detectedType = analisis.kode === 'MP4' ? 'application/isobmff'
            : analisis.kode === 'MKV' ? 'application/ebml' : null;
    } else if (analisis.kelompok === 'audio' && analisis.kode === 'MP3') {
        detectedType = 'audio/mpeg';
    } else if (hex.startsWith('50 4B')
        && ['arsip', 'arsip-program', 'makro', 'dokumen', 'program'].includes(analisis.kelompok)) {
        detectedType = 'application/zip';
    } else if (hex.startsWith('D0 CF 11 E0')
        && ['dokumen', 'program'].includes(analisis.kelompok)) {
        detectedType = 'application/x-ole-storage';
    } else if (analisis.kelompok === 'arsip' && analisis.kode === 'RAR') {
        detectedType = 'application/vnd.rar';
    } else if (analisis.kelompok === 'arsip' && analisis.kode === '7Z') {
        detectedType = 'application/x-7z-compressed';
    }

    return {
        status: detectedType ? 'identified' : 'unknown',
        detected_type: detectedType,
        claimedExtension: analisis.ext
    };
}

async function jalankanAnalyzer(id, nama, pemeriksaan) {
    try {
        const hasil = await pemeriksaan();
        if (hasil && typeof hasil.status === 'string') return { id, nama, hasil };
    } catch (error) {
        return {
            id,
            nama,
            hasil: { status: 'error', findings: [], errors: [{ code: 'ANALYZER_FAILED' }] }
        };
    }
    return {
        id,
        nama,
        hasil: { status: 'error', findings: [], errors: [{ code: 'ANALYZER_INVALID_RESULT' }] }
    };
}

async function analisisTambahanFile(file, analisis) {
    const identification = identifikasiUntukAnalyzer(analisis);
    const pe = await jalankanAnalyzer('pe', 'Struktur program PE', () => analyzePEFile(file));
    const tandaTangan = await jalankanAnalyzer(
        'digital-signature',
        'Data tanda tangan digital',
        () => analyzeDigitalSignature(file, pe.hasil, identification)
    );
    const metadata = await jalankanAnalyzer(
        'metadata',
        'Metadata file',
        () => analyzeFileMetadata(file, identification, pe.hasil)
    );
    const format = await jalankanAnalyzer(
        'extended-format',
        'Struktur format lanjutan',
        () => analyzeExtendedFormat(file, identification, metadata.hasil)
    );
    const indikator = await jalankanAnalyzer(
        'static-threat',
        'Indikator statis',
        () => analyzeStaticThreats(pe.hasil, identification, format.hasil)
    );
    return [pe, tandaTangan, metadata, format, indikator];
}

function statusCakupanAnalyzer(analyzers) {
    const statuses = analyzers
        .map(analyzer => analyzer && analyzer.hasil && analyzer.hasil.status)
        .filter(status => ['completed', 'partial', 'unsupported', 'error'].includes(status));
    if (!statuses.length) return 'unsupported';
    if (statuses.every(status => status === 'unsupported')) return 'unsupported';
    if (statuses.every(status => status === 'error')) return 'error';
    if (statuses.every(status => status === 'completed')) return 'completed';
    return 'partial';
}

function labelAnalyzerField(key) {
    const labels = {
        kind: 'jenis bukti',
        name: 'nama penanda',
        entryName: 'nama entri',
        occurrences: 'jumlah kemunculan',
        section: 'bagian program',
        characteristics: 'atribut program',
        library: 'pustaka',
        symbol: 'fungsi',
        count: 'jumlah',
        offset: 'posisi byte',
        length: 'panjang',
        fileSizeBytes: 'ukuran file (byte)',
        bytesRead: 'byte yang diperiksa',
        width: 'lebar',
        height: 'tinggi',
        bitDepth: 'kedalaman warna (bit)',
        colorType: 'jenis warna',
        compressionMethod: 'metode kompresi',
        filterMethod: 'metode filter',
        interlaceMethod: 'metode interlace',
        crcChecked: 'CRC diperiksa',
        globalColorTablePresent: 'tabel warna global tersedia',
        colorResolution: 'resolusi warna',
        backgroundColorIndex: 'indeks warna latar',
        pixelAspectRatio: 'rasio piksel',
        precisionBits: 'presisi warna (bit)',
        frameMarker: 'penanda frame',
        version: 'versi',
        machine: 'jenis mesin',
        status: 'status',
        peStatus: 'status struktur PE',
        timeDateStampUnix: 'waktu kompilasi (Unix)',
        timeDateStampUtc: 'waktu kompilasi (UTC)',
        optionalHeaderFormat: 'format Optional Header',
        sizeOfImage: 'ukuran program di memori',
        sectionCount: 'jumlah bagian program',
        importLibraryCount: 'jumlah pustaka impor',
        importSymbolCount: 'jumlah fungsi impor',
        class: 'kelas ELF',
        byteOrder: 'urutan byte',
        abi: 'ABI',
        entryPoint: 'titik masuk',
        flags: 'atribut',
        programHeaderOffset: 'posisi tabel program',
        programHeaderEntrySize: 'ukuran entri tabel program',
        programHeaderCount: 'jumlah entri tabel program',
        programHeaderTypes: 'jenis segmen program',
        loadableSegmentCount: 'jumlah segmen yang dimuat',
        sectionTypes: 'jenis bagian',
        entryCount: 'jumlah entri',
        centralDirectorySizeBytes: 'ukuran daftar isi arsip (byte)',
        centralDirectoryOffset: 'posisi daftar isi arsip',
        commentLengthBytes: 'panjang komentar',
        sectorSizeBytes: 'ukuran sektor (byte)',
        miniSectorSizeBytes: 'ukuran sektor kecil (byte)',
        fatSectorCount: 'jumlah sektor FAT',
        firstDirectorySector: 'sektor direktori pertama',
        miniStreamCutoffBytes: 'batas mini-stream (byte)',
        miniFatSectorCount: 'jumlah sektor mini-FAT',
        difatSectorCount: 'jumlah sektor DIFAT',
        minorVersion: 'versi minor',
        boxSizeBytes: 'ukuran box (byte)',
        tagSizeBytes: 'ukuran tag (byte)',
        footerPresent: 'footer tersedia',
        textFramesParsed: 'frame teks dibaca',
        ooxml: 'rincian dokumen Office',
        claimedExtension: 'akhiran nama',
        contentTypesPartPresent: 'bagian jenis konten ditemukan',
        mainPartPresent: 'bagian utama ditemukan',
        macroProjectCountObserved: 'jumlah proyek makro yang tercatat',
        embeddedObjectCountObserved: 'jumlah objek tertanam yang tercatat',
        xmlContentsParsed: 'isi XML dibaca',
        embeddedObjectsInspected: 'objek tertanam diperiksa',
        type: 'jenis format',
        entryCountDeclared: 'jumlah entri menurut arsip',
        entriesParsed: 'jumlah entri yang diperiksa',
        pathTraversalEntryCount: 'jumlah nama jalur khusus',
        nestedArchiveNameCandidates: 'jumlah nama arsip di dalam arsip',
        maxCompressionRatio: 'rasio kompresi tertinggi',
        maxUncompressedEntryBytes: 'ukuran isi terbesar (byte)',
        centralDirectoryBytesRead: 'byte daftar isi arsip yang dibaca',
        nestedArchiveContentsInspected: 'isi arsip di dalam arsip diperiksa',
        streamContentInspected: 'isi stream diperiksa',
        objectHeaderCount: 'jumlah penanda objek',
        xrefTokenCount: 'jumlah penanda xref',
        streamEncountered: 'stream ditemukan',
        tokenLimitReached: 'batas jumlah penanda tercapai',
        malformedLexicalData: 'format penanda tidak sesuai',
        eofMarkerFoundNearScanEnd: 'penanda akhir ditemukan',
        bytesScanned: 'byte yang diperiksa',
        fullFileScanned: 'seluruh file diperiksa',
        textDecoded: 'teks dibaca',
        contentExecuted: 'isi file dijalankan'
    };
    return labels[key] || 'rincian teknis';
}

function nilaiAnalyzer(value, field = '') {
    const kinds = {
        pdf_name_token: 'penanda pada PDF',
        archive_entry_path: 'jalur entri arsip',
        ooxml_entry: 'entri dokumen Office',
        ooxml_embedded_entry_count: 'jumlah objek tertanam',
        pe_section_characteristics: 'atribut bagian program',
        pe_import: 'fungsi impor',
        script_static_pattern: 'pola teks skrip'
    };
    const values = {
        status: {
            present_unverified: 'ditemukan, belum diverifikasi',
            absent: 'tidak ditemukan',
            partial: 'sebagian',
            malformed: 'strukturnya tidak sesuai',
            unknown: 'belum diketahui',
            completed: 'selesai',
            unsupported: 'belum bisa diperiksa'
        },
        byteOrder: {
            'little-endian': 'urutan byte kecil',
            'big-endian': 'urutan byte besar'
        },
        format: {
            'ooxml-zip': 'arsip dokumen Office',
            pdf: 'PDF',
            rar: 'RAR',
            '7z': '7z',
            script: 'skrip'
        },
        type: {
            'word-processing': 'dokumen Word',
            'word-processing-macro-enabled': 'dokumen Word dengan makro',
            spreadsheet: 'lembar kerja',
            'spreadsheet-macro-enabled': 'lembar kerja dengan makro',
            presentation: 'presentasi',
            'presentation-macro-enabled': 'presentasi dengan makro'
        }
    };
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map(item => nilaiAnalyzer(item, field)).filter(Boolean).join(', ');
    if (typeof value === 'object') {
        return Object.entries(value)
            .map(([key, item]) => {
                const text = key === 'kind' && kinds[item] ? kinds[item] : nilaiAnalyzer(item, key);
                return `${labelAnalyzerField(key)}: ${text}`;
            })
            .filter(part => !part.endsWith(': '))
            .join('; ');
    }
    if (typeof value === 'boolean') return value ? 'ya' : 'tidak';
    if (values[field] && values[field][value]) return values[field][value];
    return String(value);
}

function renderBuktiAnalyzer(analyzers) {
    if (!Array.isArray(analyzers)) return '<p>Pemeriksaan tambahan sedang berjalan.</p>';
    const coverageLabels = {
        completed: 'selesai',
        partial: 'sebagian',
        unsupported: 'belum bisa diperiksa',
        error: 'belum bisa diperiksa'
    };
    const e = value => escapeHTML(String(value === undefined || value === null ? '' : value));
    const items = analyzers.map(analyzer => {
        const hasil = analyzer && analyzer.hasil ? analyzer.hasil : { status: 'error' };
        const status = coverageLabels[hasil.status] || 'belum bisa diperiksa';
        if (hasil.status === 'error' || hasil.status === 'unsupported') {
            return `<li><strong>${e(analyzer.nama)} · ${status}</strong><p>Belum bisa diperiksa.</p></li>`;
        }

        const detail = [];
        (Array.isArray(hasil.anomalies) ? hasil.anomalies : [])
            .forEach(item => { if (item.message) detail.push(`Catatan struktur: ${item.message}`); });
        (Array.isArray(hasil.warnings) ? hasil.warnings : [])
            .forEach(item => { if (item.message) detail.push(`Batas pemeriksaan: ${item.message}`); });
        if (hasil.headers && hasil.headers.coff) {
            detail.push(`Header program dibaca; jumlah bagian: ${hasil.headers.coff.numberOfSections}.`);
        }
        if (Array.isArray(hasil.sections) && hasil.sections.length) {
            detail.push(`Bagian program: ${hasil.sections.map(section => section.name).join(', ')}.`);
        }
        if (hasil.imports && Array.isArray(hasil.imports.libraries) && hasil.imports.libraries.length) {
            detail.push(`Pustaka dan fungsi: ${nilaiAnalyzer(hasil.imports.libraries)}.`);
        }
        if (hasil.certificate && hasil.certificate.status) {
            detail.push(`Data tabel sertifikat: ${nilaiAnalyzer(hasil.certificate.status, 'status')}; keabsahan tanda tangan tidak diverifikasi.`);
        }
        if (hasil.format) detail.push(`Format yang diperiksa: ${nilaiAnalyzer(hasil.format, 'format')}.`);
        if (hasil.metadata && typeof hasil.metadata === 'object') {
            Object.entries(hasil.metadata).forEach(([key, value]) => {
                if (value !== null && value !== undefined) {
                    detail.push(`${labelAnalyzerField(key)}: ${nilaiAnalyzer(value, key)}.`);
                }
            });
        }
        (Array.isArray(hasil.errors) ? hasil.errors : [])
            .forEach(item => { if (item.message) detail.push(`Catatan pemeriksaan: ${item.message}`); });

        const temuan = (Array.isArray(hasil.findings) ? hasil.findings : []).map(finding => {
            const evidence = Array.isArray(finding.evidence) && finding.evidence.length
                ? `<ul>${finding.evidence.map(item => `<li>${e(nilaiAnalyzer(item))}</li>`).join('')}</ul>`
                : '';
            const message = finding.message ? `<p>${e(finding.message)}</p>` : '';
            const level = { low: 'rendah', medium: 'menengah', high: 'tinggi' };
            const detail = [];
            if (finding.severity) detail.push(`Tingkat indikator: ${level[finding.severity] || 'belum diketahui'}.`);
            if (finding.confidence) detail.push(`Keyakinan analyzer: ${level[finding.confidence] || 'belum diketahui'}.`);
            const rating = detail.length ? `<p>${e(detail.join(' '))}</p>` : '';
            return `<li><strong>${e(finding.title || 'Temuan tambahan')}</strong>${message}${rating}${evidence}</li>`;
        });
        const rincian = detail.map(line => `<li>${e(line)}</li>`);
        if (!temuan.length && !rincian.length) {
            rincian.push('<li>Tidak ada temuan tambahan pada bagian yang diperiksa.</li>');
        }
        return `<li><strong>${e(analyzer.nama)} · ${status}</strong><ul>${temuan.join('')}${rincian.join('')}</ul></li>`;
    }).join('');
    const coverage = coverageLabels[statusCakupanAnalyzer(analyzers)] || 'belum bisa diperiksa';
    return `<p>Status pemeriksaan tambahan: ${coverage}.</p><ul>${items}</ul>`;
}

// crypto.subtle butuh seluruh file di memori, jadi file besar dihitung per potongan.
const INSPECTOR_SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function inspectorSha256Create() {
    return {
        h: new Uint32Array([
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ]),
        block: new Uint8Array(64),
        blockLength: 0,
        totalBytes: 0,
        schedule: new Uint32Array(64)
    };
}

function inspectorSha256Compress(state, bytes, offset) {
    const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits));
    const w = state.schedule;
    for (let i = 0; i < 16; i++) {
        const j = offset + i * 4;
        w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }

    const h = state.h;
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (let i = 0; i < 64; i++) {
        const bigS1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + bigS1 + ch + INSPECTOR_SHA256_K[i] + w[i]) >>> 0;
        const bigS0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (bigS0 + maj) >>> 0;
        hh = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
}

function inspectorSha256Update(state, bytes) {
    let offset = 0;
    state.totalBytes += bytes.length;
    if (state.blockLength > 0) {
        const take = Math.min(64 - state.blockLength, bytes.length);
        state.block.set(bytes.subarray(0, take), state.blockLength);
        state.blockLength += take;
        offset = take;
        if (state.blockLength < 64) return;
        inspectorSha256Compress(state, state.block, 0);
        state.blockLength = 0;
    }
    for (; offset + 64 <= bytes.length; offset += 64) {
        inspectorSha256Compress(state, bytes, offset);
    }
    if (offset < bytes.length) {
        state.block.set(bytes.subarray(offset), 0);
        state.blockLength = bytes.length - offset;
    }
}

function inspectorSha256Finish(state) {
    const block = state.block;
    let length = state.blockLength;
    block[length++] = 0x80;
    if (length > 56) {
        block.fill(0, length);
        inspectorSha256Compress(state, block, 0);
        length = 0;
    }
    block.fill(0, length);
    const bitLengthHigh = Math.floor(state.totalBytes / 0x20000000);
    const bitLengthLow = (state.totalBytes * 8) >>> 0;
    for (let i = 0; i < 4; i++) {
        block[56 + i] = bitLengthHigh >>> (24 - i * 8);
        block[60 + i] = bitLengthLow >>> (24 - i * 8);
    }
    inspectorSha256Compress(state, block, 0);
    return Array.from(state.h, word => word.toString(16).padStart(8, '0')).join('');
}

function metodeSha256(ukuran) {
    if (ukuran <= BATAS_SHA_LANGSUNG) return 'langsung';
    return ukuran <= BATAS_SHA_BROWSER ? 'bertahap' : 'ditolak';
}

async function hitungSha256Bertahap(file, { dibatalkan = () => false, progres = () => {} } = {}) {
    const state = inspectorSha256Create();
    let persen = -1;
    for (let posisi = 0; posisi < file.size; posisi += POTONGAN_SHA) {
        const akhir = Math.min(posisi + POTONGAN_SHA, file.size);
        const isi = new Uint8Array(await file.slice(posisi, akhir).arrayBuffer());
        if (dibatalkan()) return '';
        if (isi.length !== akhir - posisi) throw new Error('File tidak terbaca utuh');
        inspectorSha256Update(state, isi);
        const baru = Math.floor(akhir / file.size * 100);
        if (baru !== persen) progres(persen = baru);
    }
    return inspectorSha256Finish(state);
}

async function hitungSha256(file, opsi) {
    const metode = metodeSha256(file.size);
    if (metode === 'ditolak') throw new Error('File lebih dari 2 GB');
    if (metode === 'bertahap') return hitungSha256Bertahap(file, opsi);
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Mengeluarkan satu file dari ZIP tanpa library: data mentah (metode 0) atau deflate (metode 8)
async function ambilIsiEntri(file, e) {
    if (e.terkunci) throw new Error('terkunci');
    const kepala = new DataView(await file.slice(e.offset, e.offset + 30).arrayBuffer());
    if (kepala.getUint32(0, true) !== 0x04034b50) throw new Error('kepala');
    const mulai = e.offset + 30 + kepala.getUint16(26, true) + kepala.getUint16(28, true);
    const data = file.slice(mulai, mulai + e.ukuranZip);
    if (e.metode === 0) return data;
    if (e.metode !== 8 || typeof DecompressionStream === 'undefined') throw new Error('metode');
    return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

async function pisahkanBagian(file, bagian) {
    return Promise.all(bagian.kirim.map(async k => ({ nama: k.nama, isi: k.entri ? await ambilIsiEntri(file, k.entri) : file })));
}

// Tahap 1: rule matching file
function nilaiRisikoFile(f) {
    const tanda = [];
    const asalTeks = huruf(f.asal);
    tanda.push(!f.asal
        ? { id: 'sumber', nama: 'Sumber', bobot: BOBOT_FILE.sumber, status: 'belum', teks: 'Kamu belum memilih dapat file ini dari mana.' }
        : f.asal === 'Situs resmi pembuatnya'
            ? { id: 'sumber', nama: 'Sumber', bobot: BOBOT_FILE.sumber, status: 'aman', teks: 'Diunduh dari situs resmi pembuatnya.' }
            : { id: 'sumber', nama: 'Sumber', bobot: BOBOT_FILE.sumber, status: 'bahaya', teks: `Dari ${asalTeks}, bukan dari situs resmi pembuatnya.` });

    const pesanMenyamar = typeof f.namaMenyamar === 'string' ? f.namaMenyamar : '';
    let jenis;
    if (pesanMenyamar) jenis = { status: 'bahaya', teks: pesanMenyamar };
    else if (f.kelompok === 'lain') jenis = { status: 'belum', teks: 'Jenis aslinya belum dikenali dari isinya.' };
    else if (!f.dugaan || f.dugaan === 'Nggak tahu') jenis = { status: 'belum', teks: 'Kamu belum tahu file ini apa, jadi belum bisa dibandingkan.' };
    else if ((COCOK_DUGAAN[f.dugaan] || []).includes(f.kelompok)) jenis = { status: 'aman', teks: `Kamu kira ${huruf(f.dugaan)}, isinya memang ${huruf(f.label)}.` };
    else jenis = { status: 'bahaya', teks: `Kamu kira ${huruf(f.dugaan)}, padahal isinya ${huruf(f.label)}.` };
    const tandaJenis = { id: 'jenis', nama: 'Jenis file', bobot: BOBOT_FILE.jenis, ...jenis };
    if (pesanMenyamar) tandaJenis.namaMenyamar = true;
    tanda.push(tandaJenis);

    let checksum;
    const shaResmi = typeof f.shaResmi === 'string' ? f.shaResmi.trim() : '';
    if (f.dikenalResmi) checksum = { status: 'aman', teks: 'Kodenya dikenal sebagai file resmi.' };
    else if (!shaResmi) checksum = { status: 'belum', teks: 'Nggak ada kode resmi buat dibandingkan.' };
    else if (!/^[0-9a-f]{64}$/i.test(shaResmi)) checksum = { status: 'belum', teks: 'Kode resmi harus berisi 64 digit heksadesimal.' };
    else if (!f.sha) checksum = { status: 'belum', teks: 'Kode file ini nggak bisa dihitung di browser.' };
    else if (f.sha.toLowerCase() === shaResmi.toLowerCase()) checksum = { status: 'aman', teks: 'Kode file sama persis dengan kode resmi.' };
    else checksum = { status: 'bahaya', teks: 'Kode file beda dengan kode resmi yang kamu tempel.' };
    tanda.push({ id: 'checksum', nama: 'Checksum', bobot: BOBOT_FILE.checksum, ...checksum });

    const desakan = (f.desakan || []).filter(d => d !== 'Nggak ada');
    tanda.push(desakan.length
        ? { id: 'konteks', nama: 'Desakan', bobot: BOBOT_FILE.konteks, status: 'bahaya', teks: `${daftarKalimat(desakan)}.` }
        : { id: 'konteks', nama: 'Desakan', bobot: BOBOT_FILE.konteks, status: 'aman', teks: 'Nggak ada yang bikin kamu buru-buru.' });

    const skor = tanda.filter(t => t.status === 'bahaya').reduce((n, t) => n + t.bobot, 0);
    return { skor, level: levelDariSkor(skor), tanda };
}

function temuanTahap1(c) {
    const a = c.analisis;
    const j = c.jawaban;
    const r = c.tahap1;
    const status = (id) => r.tanda.find(t => t.id === id).status;
    const tandaJenis = r.tanda.find(t => t.id === 'jenis');
    const namaMenyamar = tandaJenis.namaMenyamar;
    const daftar = [];
    if (!namaMenyamar && a.nama.tersembunyi) daftar.push({ nada: 'bahaya', teks: `Nama file berisi karakter tersembunyi yang membalik urutan teks. Nama aslinya: ${a.nama.bersih}.` });
    if (!namaMenyamar && a.nama.ganda) daftar.push({ nada: 'bahaya', teks: `Namanya punya dua akhiran (${a.nama.ganda}). Akhiran terakhir yang menentukan jenis file.` });
    if (!namaMenyamar && a.nama.spasi) daftar.push({ nada: 'bahaya', teks: 'Ada spasi panjang sebelum akhiran, biasanya supaya akhiran aslinya nggak kelihatan.' });
    if (a.nama.akhirTitikSpasi) daftar.push({ nada: 'bahaya', teks: 'Nama file berakhir dengan titik atau spasi; sebagian sistem dapat mengubah cara nama itu dibaca.' });
    const kelompokNama = kelompokEkstensi(a.ext);
    const kelompokIsi = a.kelompok === 'arsip-program' ? 'arsip' : (a.kelompok === 'makro' ? 'dokumen' : a.kelompok);
    if (!namaMenyamar && kelompokNama && a.kelompok !== 'lain' && kelompokNama !== kelompokIsi && !(kelompokNama === 'dokumen' && kelompokIsi === 'pdf')) {
        daftar.push({ nada: 'bahaya', teks: `Namanya berakhiran .${a.ext}, tapi isinya ${huruf(a.label)}.` });
    }
    if (namaMenyamar) {
        daftar.push({ nada: 'bahaya', teks: tandaJenis.teks });
    } else if (status('jenis') === 'bahaya') {
        daftar.push({
            nada: 'bahaya',
            teks: a.kelompok === 'arsip-program'
                ? `Arsip ini berisi program (${daftarKalimat(a.programArsip.map(namaPendek).slice(0, 2))}), padahal kamu kira isinya ${huruf(j.dugaan) === 'arsip (zip)' ? 'arsip biasa' : huruf(j.dugaan)}.`
                : `Kamu kira ini ${huruf(j.dugaan)}, padahal isinya ${huruf(a.label)}.`
        });
    } else if (status('jenis') === 'aman' && a.bahayaKode && a.kelompok !== 'makro') {
        daftar.push({ nada: 'info', teks: `Ini ${huruf(a.label)}, sesuai dugaanmu. Program bisa mengubah perangkatmu, jadi pastikan sumbernya resmi.` });
    }
    if (a.kelompok === 'makro') daftar.push({ nada: 'bahaya', teks: 'Dokumen ini berisi makro, yaitu kode yang bisa jalan saat dokumen dibuka.' });
    if (a.pdfSkrip.length) daftar.push({ nada: 'bahaya', teks: `PDF ini berisi perintah ${daftarKalimat(a.pdfSkrip)} yang bisa menjalankan skrip atau membuka program.` });
    (c.temuanTambahan || []).forEach(t => daftar.push(t));

    const desakan = (j.desakan || []).filter(d => d !== 'Nggak ada');
    if (status('sumber') === 'bahaya') {
        daftar.push({ nada: 'bahaya', teks: desakan.length ? `Dapat dari ${huruf(j.asal)}, dengan desakan: ${huruf(daftarKalimat(desakan))}.` : `Dapat dari ${huruf(j.asal)}, bukan dari situs resmi pembuatnya.` });
    } else if (desakan.length) {
        daftar.push({ nada: 'bahaya', teks: `Ada desakan: ${huruf(daftarKalimat(desakan))}.` });
    }
    const cs = status('checksum');
    if (cs === 'belum') daftar.push({ nada: 'info', teks: r.tanda.find(t => t.id === 'checksum').teks });
    else if (cs === 'bahaya') daftar.push({ nada: 'bahaya', teks: 'Kode file beda dengan kode resmi. File ini bukan versi aslinya.' });
    else daftar.push({ nada: 'aman', teks: 'Kode file sama persis dengan kode resmi.' });
    if (!daftar.some(t => t.nada === 'bahaya') && !a.nama.ganda && !a.nama.tersembunyi) {
        daftar.push({ nada: 'aman', teks: 'Nggak ada akhiran ganda atau nama yang menyamar.' });
    }
    return daftar;
}

// Terdeteksi di tahap 2 atau 3 = Tinggi; selain itu ikut skor tahap 1. Hitungan resmi nanti di server.
function gabungKategori(c) {
    if (c.pindai && c.pindai.terdeteksi) return { level: 'tinggi', alasan: 'terdeteksi antivirus' };
    if (c.reputasi && c.reputasi.terdeteksi) return { level: 'tinggi', alasan: 'dikenal sebagai malware' };
    return { level: c.tahap1.level, alasan: '' };
}

function hitungTahap1(c) {
    c.tahap1 = nilaiRisikoFile({
        asal: c.jawaban.asal, dugaan: c.jawaban.dugaan, desakan: c.jawaban.desakan,
        kelompok: c.analisis.kelompok, label: c.analisis.label,
        sha: c.sha, shaResmi: c.jawaban.sha, dikenalResmi: !!(c.reputasi && c.reputasi.dikenalResmi),
        namaMenyamar: pesanNamaMenyamar(c.analisis)
    });
}

// Cek file: langkah 1 dan 2
const BAGIAN_FILE = ['fileLangkah1', 'fileLangkah2', 'fileLangkah3'];

function isiBarisFile({ nama, ukuran, kode, bahaya, jenisAsli, sha, contoh }) {
    $('fileKode').textContent = kode;
    $('fileKode').classList.toggle('bahaya', !!bahaya);
    $('fileNama').textContent = nama;
    $('fileUkuran').textContent = ukuran;
    $('fileJenisAsli').textContent = jenisAsli;
    $('fileSha').textContent = sha;
    $('fileSha').removeAttribute('title');
    $('fileContohTag').hidden = !contoh;
}

function bukaLangkahFile2() {
    const form = $('fileLangkah2');
    $('fileCatatanHasil').hidden = true;
    $('fileLihatHasil').disabled = false;
    setLangkah('langkahFile', 2);
    aturTahap('tahapFile', [], 1);
    tampilkanBagian(BAGIAN_FILE, 'fileLangkah2');
    form.querySelector('input[name="dugaan"]').focus({ preventScroll: true });
}

function tampilkanKendalaAwal(jenis) {
    const box = $('fileKendala');
    box.innerHTML = kotakKendala(jenis);
    box.hidden = false;
}

async function handleLiveFile(file) {
    if (!file) return;
    const generasi = ++generasiAnalisisFile;
    $('fileKendala').hidden = true;
    let analisis;
    try {
        if (file.size === 0) throw new Error('kosong');
        analisis = await analisisFile(file);
    } catch (e) {
        if (generasi !== generasiAnalisisFile) return;
        cekFile = null;
        setLangkah('langkahFile', 0);
        tampilkanBagian(BAGIAN_FILE, 'fileLangkah1');
        tampilkanKendalaAwal('baca');
        return;
    }
    if (generasi !== generasiAnalisisFile) return;
    const form = $('fileLangkah2');
    form.reset();
    const c = {
        file, contoh: null, analisis, sha: '', ukuran: file.size,
        temuanTambahan: [], analyzerResults: null
    };
    cekFile = c;
    isiBarisFile({ nama: analisis.nama.bersih, ukuran: formatUkuran(file.size), kode: analisis.kode, bahaya: analisis.bahayaKode, jenisAsli: analisis.label, sha: 'Menghitung...', contoh: false });
    $('fileSalin').disabled = true;
    bukaLangkahFile2();

    c.janjiAnalyzer = analisisTambahanFile(file, analisis).then((analyzers) => {
        if (generasi !== generasiAnalisisFile || cekFile !== c) return;
        c.analyzerResults = analyzers;
        const panel = $('detailAnalyzerEvidence');
        if (panel) panel.innerHTML = renderBuktiAnalyzer(analyzers);
    });

    if (metodeSha256(file.size) === 'ditolak') {
        c.janjiSha = Promise.resolve('');
        $('fileSha').textContent = 'Nggak dihitung, file lebih dari 2 GB';
        return;
    }
    const dibatalkan = () => generasi !== generasiAnalisisFile;
    c.shaBerjalan = true;
    c.janjiSha = hitungSha256(file, {
        dibatalkan,
        progres: persen => { $('fileSha').textContent = `Menghitung... ${persen}%`; }
    }).catch(() => '');
    const sha = await c.janjiSha;
    c.shaBerjalan = false;
    if (dibatalkan() || cekFile !== c) return;
    c.sha = sha;
    $('fileSha').textContent = sha ? ringkasSha(sha) : 'Nggak bisa dihitung';
    $('fileSha').title = sha;
    $('fileSalin').disabled = !sha;
}

function pakaiContohFile(kunci) {
    generasiAnalisisFile += 1;
    const d = CONTOH_FILE[kunci];
    const form = $('fileLangkah2');
    form.reset();
    $('fileKendala').hidden = true;
    cekFile = { file: null, contoh: kunci, analisis: d.analisis, sha: d.sha, ukuran: d.ukuran, temuanTambahan: d.temuanTambahan, janjiSha: Promise.resolve(d.sha) };
    isiBarisFile({ nama: d.nama, ukuran: formatUkuran(d.ukuran), kode: d.analisis.kode, bahaya: d.analisis.bahayaKode, jenisAsli: d.analisis.label, sha: ringkasSha(d.sha), contoh: true });
    $('fileSalin').disabled = false;
    aturPilihan(form, 'dugaan', d.jawaban.dugaan);
    aturPilihan(form, 'asal', d.jawaban.asal);
    aturPilihan(form, 'desakan', d.jawaban.desakan);
    $('fileShaResmi').value = d.jawaban.sha;
    bukaLangkahFile2();
}

function salinShaFile() {
    const teks = cekFile && cekFile.sha;
    if (!teks || !navigator.clipboard) return;
    navigator.clipboard.writeText(teks)
        .then(() => showToastNotification('Kode SHA-256 disalin.'))
        .catch(() => showToastNotification('Gagal menyalin. Pilih kodenya lalu salin manual.'));
}

async function lihatHasilFile(e) {
    e.preventDefault();
    const c = cekFile;
    const box = $('fileCatatanHasil');
    const tombol = $('fileLihatHasil');
    if (!c || tombol.disabled || box.dataset.proses) return;
    const generasi = generasiAnalisisFile;
    const usang = () => generasi !== generasiAnalisisFile || cekFile !== c;
    const form = $('fileLangkah2');
    tombol.disabled = true;
    if (c.shaBerjalan) {
        box.innerHTML = '<p class="proses-catatan">Menunggu kode SHA-256 selesai dihitung. Hasilnya muncul otomatis.</p>';
        box.hidden = false;
        box.focus({ preventScroll: true });
    }
    c.sha = await c.janjiSha;
    if (usang()) return;
    c.jawaban = {
        dugaan: nilaiPilihan(form, 'dugaan')[0] || '',
        asal: nilaiPilihan(form, 'asal')[0] || '',
        desakan: nilaiPilihan(form, 'desakan'),
        sha: $('fileShaResmi').value.trim().toLowerCase()
    };
    c.reputasi = null;
    c.pindai = null;
    c.kendala = '';
    hitungTahap1(c);
    jalankanProses(box, 'file', () => {
        if (usang()) return;
        box.hidden = true;
        box.innerHTML = '';
        renderCekFile();
        setLangkah('langkahFile', 0);
        aturTahap('tahapFile', [1], 0);
        tampilkanBagian(BAGIAN_FILE, 'fileLangkah3');
    });
}

function ulangCekFile() {
    generasiAnalisisFile += 1;
    cekFile = null;
    $('fileInput').value = '';
    $('fileLangkah2').reset();
    $('fileKendala').hidden = true;
    setLangkah('langkahFile', 0);
    aturTahap('tahapFile', [], 1);
    tampilkanBagian(BAGIAN_FILE, 'fileLangkah1');
    $('fileInput').focus({ preventScroll: true });
}

// Cek file: hasil dan tahap lanjut (C1–C3d)
function tabelSumber(judulKolom, baris) {
    return `
        <table class="tabel-sumber">
            <thead><tr><th scope="col">${escapeHTML(judulKolom)}</th><th scope="col">Hasil</th></tr></thead>
            <tbody>${baris.map(b => {
                const status = ['bahaya', 'aman', 'belum'].includes(b.status) ? b.status : 'belum';
                return `<tr><td>${escapeHTML(b.nama)}</td><td class="hasil-db ${status}">${escapeHTML(b.hasil)}</td></tr>`;
            }).join('')}</tbody>
        </table>`;
}

function renderPanelFile(c) {
    const e = escapeHTML;
    const a = c.analisis;
    const kendala = c.kendala ? kotakKendala(c.kendala) : '';
    const bisaTahap3 = !!a.bagian && !c.pindai && !c.terlaluBesar;
    const kartuTahap2 = `
        <div class="kartu-lanjut">
            <h4>Tahap 2 · Cek reputasi</h4>
            <p>${c.sha ? 'Kode SHA-256 dicocokkan dengan daftar malware yang sudah dikenal. Yang dikirim cuma kodenya, file tetap di perangkatmu.' : (c.ukuran > BATAS_SHA_BROWSER ? 'Butuh kode SHA-256, dan file di atas 2 GB nggak dihitung di browser. Hasil tahap 1 tetap berlaku.' : 'Butuh kode SHA-256, dan kode file ini gagal dihitung di browser.')}</p>
            <button type="button" class="btn btn-primary" data-aksi="reputasi"${c.sha ? '' : ' disabled'}>Cek reputasi</button>
        </div>`;
    const kartuTahap3 = bisaTahap3 ? `
        <div class="kartu-lanjut">
            <h4>Tahap 3 · Pindai mendalam</h4>
            <p>${e(a.bagian.alasan)}</p>
            <button type="button" class="btn btn-outline" data-aksi="lihat-kirim">Lihat yang dikirim</button>
        </div>` : '';
    let catatanTanpa3 = '';
    if (c.terlaluBesar && !c.kendala) catatanTanpa3 = '<p class="cek-catatan">Tahap 3 nggak tersedia untuk file ini karena lebih dari 20 MB.</p>';
    else if (!a.bagian && !c.pindai) catatanTanpa3 = `<p class="cek-catatan">${e(a.catatanTahap3 || 'Tahap 3 nggak ditawarkan: PDF, gambar, dan dokumen tanpa makro cukup dicek di tahap 1 dan 2.')}</p>`;

    if (!c.reputasi && !c.pindai) {
        return `
            <h3 class="judul-panel">Mau cek lebih dalam?</h3>
            <p class="sub-panel">Pilih sendiri. Hasil tahap 1 tetap berlaku.</p>
            ${kendala}
            <div class="daftar-lanjut">${kartuTahap2}${kartuTahap3}</div>
            ${catatanTanpa3}`;
    }

    const rep = c.reputasi ? `
        <section class="blok-lanjut" aria-labelledby="judulReputasi">
            <h3 class="judul-panel" id="judulReputasi">Tahap 2 · Cek reputasi</h3>
            ${tabelSumber('Basis data', c.reputasi.sumber)}
            ${c.reputasi.terdeteksi ? '' : '<p class="kotak-status warning"><strong>Belum terdeteksi bukan berarti aman</strong>Kode ini belum tercatat, atau baru sedikit mesin yang menandainya. File penipuan yang baru dibuat sering belum masuk daftar.</p>'}
            <p class="cek-catatan">Yang dikirim: kode SHA-256 (${e(ringkasSha(c.sha))}). Isi file tetap di perangkatmu. Server FileMate cuma menyimpan kode ini sementara.</p>
        </section>` : '';

    const pindai = c.pindai ? `
        <section class="blok-lanjut" aria-labelledby="judulPindai">
            <h3 class="judul-panel" id="judulPindai">Tahap 3 · Pindai mendalam</h3>
            ${tabelSumber('Pemindai', c.pindai.hasil)}
            ${c.pindai.terdeteksi ? '' : `<p class="kotak-status warning"><strong>Tidak terdeteksi, bukan berarti aman</strong>Artinya belum dikenal. Malware baru bisa lolos dari antivirus mana pun.</p>
            <p class="cek-catatan">${e(alasanTetap(c))}</p>`}
            ${c.pindai.dihapus ? '<p class="kotak-status safe"><strong>File sudah dihapus dari server.</strong>Bagian yang dikirim langsung dibuang setelah dipindai.</p>' : ''}
        </section>` : '';

    const lanjut3 = bisaTahap3 ? `
        <div class="aksi-panel">
            <button type="button" class="btn btn-primary" data-aksi="lihat-kirim">Lanjut pindai mendalam</button>
            <button type="button" class="btn btn-outline" data-aksi="nggak-jadi">Oke, nggak jadi dibuka</button>
        </div>` : (!c.pindai ? `<div class="aksi-panel"><button type="button" class="btn btn-outline" data-aksi="nggak-jadi">Oke, nggak jadi dibuka</button></div>${catatanTanpa3}` : '');
    const ulang2 = !c.reputasi ? `<div class="daftar-lanjut">${kartuTahap2}</div>` : '';
    return `${kendala}${rep}${pindai}${ulang2}${lanjut3}`;
}

function alasanTetap(c) {
    const level = LABEL_LEVEL[c.tahap1.level];
    const bahaya = c.tahap1.tanda.filter(t => t.status === 'bahaya').map(t => huruf(t.teks.replace(/\.$/, '')));
    if (!bahaya.length) return `Risiko tetap ${level} sesuai hasil tahap 1.`;
    return `Risiko tetap ${level} karena ${daftarKalimat(bahaya.slice(0, 2))}.`;
}

function renderCekFile() {
    const c = cekFile;
    const e = escapeHTML;
    const a = c.analisis;
    const akhir = gabungKategori(c);
    const temuan = temuanTahap1(c);
    const contoh = c.contoh ? CONTOH_FILE[c.contoh] : null;
    const asalTeks = contoh ? contoh.asalTeks : (c.jawaban.asal ? `dari ${huruf(c.jawaban.asal)}` : '');
    const meter = ['rendah', 'sedang', 'tinggi'].map(l => `
        <span class="meter-ruas${l === akhir.level ? ' aktif ' + l : ''}"><i></i>${LABEL_LEVEL[l]}</span>`).join('');
    const rincian = c.tahap1.tanda.map(t => `<li><strong>${e(t.nama)}</strong> · bobot ${t.bobot}${t.status === 'bahaya' ? `, +${t.bobot}` : ''} · ${STATUS_TANDA[t.status]}. ${e(t.teks)}</li>`).join('');
    const isiZip = a.zip && a.zip.entri.length
        ? `<p>Isi arsip (${a.zip.total} file): ${a.zip.entri.slice(0, 12).map(z => `${e(namaPendek(z.nama))} (${formatUkuran(z.ukuranAsli)})`).join(' · ')}${a.zip.entri.length > 12 ? ' · …' : ''}</p>`
        : '';

    $('fileLangkah3').innerHTML = `
        <div class="cek-v2">
            <div class="baris-file baris-hasil">
                <span class="kode-file${a.bahayaKode ? ' bahaya' : ''}" aria-hidden="true">${e(a.kode)}</span>
                <div class="baris-file-nama">
                    <strong>${e(a.nama.bersih)}</strong>
                    <span>${e(formatUkuran(c.ukuran))}${asalTeks ? ` · ${e(asalTeks)}` : ''}${c.contoh ? ' <span class="tag-contoh">Contoh</span>' : ''}</span>
                </div>
                <div class="baris-file-fakta">
                    <span>Jenis asli</span>
                    <strong>${e(a.label)}</strong>
                </div>
            </div>
            <div class="grid-cek">
                <section class="hasil-tahap1" aria-labelledby="judulHasilFile">
                    <h3 id="judulHasilFile" class="label-level ${akhir.level}" tabindex="-1" data-fokus>Risiko ${LABEL_LEVEL[akhir.level].toLowerCase()}${akhir.alasan ? ` · ${akhir.alasan}` : ''}</h3>
                    <div class="meter-risiko" role="img" aria-label="Meter risiko: ${LABEL_LEVEL[akhir.level]}">${meter}</div>
                    <p class="skor-teknis">Skor teknis ${c.tahap1.skor} dari ${SKOR_MAKS_FILE} <button type="button" class="tautan-teks" data-aksi="detail">lihat detail teknis</button></p>
                    <h4>Yang ditemukan di perangkatmu</h4>
                    <ul class="temuan-awam">${temuan.map(t => `<li class="${t.nada}">${e(t.teks)}</li>`).join('')}</ul>
                    <h4>Langkah aman</h4>
                    <ul class="temuan-awam langkah">${LANGKAH_AMAN[akhir.level].map(l => `<li>${e(l)}</li>`).join('')}</ul>
                </section>
                <section class="panel-lanjut" id="panelLanjutFile" aria-live="polite">${renderPanelFile(c)}</section>
            </div>
            <details class="detail-teknis" id="detailTeknisFile">
                <summary>Detail teknis</summary>
                <p>Skor teknis ${c.tahap1.skor} dari ${SKOR_MAKS_FILE}. Rendah 0–1, Sedang 2–3, Tinggi 4 ke atas. Hasil tahap 2 atau 3 yang terdeteksi langsung jadi Tinggi.</p>
                <ul class="rincian-aturan">${rincian}</ul>
                <p>Magic bytes ${e(a.hex || '-')} · jenis asli ${e(a.label)}${a.pdfSkrip.length ? ` · perintah PDF ${e(a.pdfSkrip.join(', '))}` : ''}</p>
                ${isiZip}
                <div id="detailAnalyzerEvidence">${c.contoh
        ? '<p>Analyzer tambahan tidak dijalankan pada data contoh.</p>'
        : renderBuktiAnalyzer(c.analyzerResults)}</div>
                ${c.sha ? `<p>SHA-256 <span class="mono">${e(c.sha)}</span></p>` : ''}
            </details>
            <div class="aksi-cek"><button type="button" class="btn btn-outline" data-aksi="ulang">Cek file lain</button></div>
        </div>`;
}

function perbaruiPanelFile(fokusId) {
    renderCekFile();
    const selesai = [1];
    if (cekFile.reputasi) selesai.push(2);
    if (cekFile.pindai) selesai.push(3);
    aturTahap('tahapFile', selesai, 0);
    const tujuan = fokusId && $(fokusId);
    if (tujuan) { tujuan.setAttribute('tabindex', '-1'); tujuan.focus({ preventScroll: false }); }
}

async function jalankanReputasiFile() {
    const c = cekFile;
    const panel = $('panelLanjutFile');
    c.kendala = '';
    aturTahap('tahapFile', [1], 2);
    panel.innerHTML = '<h3 class="judul-panel">Tahap 2 · Cek reputasi</h3><div class="kotak-proses"></div>';
    const jawab = await prosesDanTunggu(panel.querySelector('.kotak-proses'), 'reputasiFile', cekLanjut('reputasi-file', { sha256: c.sha }));
    if (cekFile !== c) return;
    if (!jawab.ok) c.kendala = 'reputasi';
    else { c.reputasi = jawab.data; hitungTahap1(c); }
    perbaruiPanelFile(jawab.ok ? 'judulReputasi' : 'judulHasilFile');
}

function bukaPersetujuan() {
    const c = cekFile;
    if (!c || c.contoh || !c.file) {
        showToastNotification('Pindai mendalam hanya tersedia untuk file asli.');
        return;
    }
    const b = c.analisis.bagian;
    if (b.ukuran > BATAS_TAHAP3) {
        c.kendala = 'besar';
        c.terlaluBesar = true;
        perbaruiPanelFile('panelLanjutFile');
        return;
    }
    const backdrop = $('modalBackdrop');
    pembukaModal = document.activeElement;
    $('modalTitle').textContent = 'Pindai mendalam di server';
    $('modalContent').innerHTML = `
        <div class="persetujuan">
            <p class="sub-panel">Cek dulu apa yang dikirim sebelum setuju.</p>
            <div class="kotak-kirim"><span>Yang dikirim</span><strong>${escapeHTML(b.teksKirim)}</strong></div>
            <div class="kotak-tetap"><span>Tetap di perangkatmu</span><strong>${escapeHTML(b.tetap)}</strong></div>
            <ul class="janji-pindai">
                <li>Dipindai ClamAV, nggak pernah dijalankan.</li>
                <li>Langsung dihapus dari server setelah dipindai.</li>
                <li>Nama file dan alamat IP-mu nggak dicatat.</li>
            </ul>
            <label class="setuju"><input type="checkbox" id="setujuPindai"> <span>Aku paham dan setuju bagian di atas dikirim untuk dipindai.</span></label>
            <div class="aksi-persetujuan">
                <button type="button" class="btn btn-outline" onclick="closeModal()">Batal</button>
                <button type="button" class="btn btn-primary" id="kirimPindai" disabled>Kirim dan pindai</button>
            </div>
        </div>`;
    $('setujuPindai').addEventListener('change', (ev) => { $('kirimPindai').disabled = !ev.target.checked; });
    $('kirimPindai').addEventListener('click', jalankanPindai);
    backdrop.classList.add('open');
    $('setujuPindai').focus();
}

async function jalankanPindai() {
    const c = cekFile;
    if (!c || c.contoh || !c.file) {
        showToastNotification('Pindai mendalam hanya tersedia untuk file asli.');
        return;
    }
    const b = c.analisis.bagian;
    closeModal();
    c.kendala = '';
    let bagian = [];
    if (c.file) {
        try { bagian = await pisahkanBagian(c.file, b); } catch (err) {
            c.kendala = 'pisah';
            perbaruiPanelFile('panelLanjutFile');
            return;
        }
    }
    const selesai = c.reputasi ? [1, 2] : [1];
    aturTahap('tahapFile', selesai, 3);
    const panel = $('panelLanjutFile');
    panel.innerHTML = '<h3 class="judul-panel">Tahap 3 · Pindai mendalam</h3><div class="kotak-proses"></div>';
    const namaKirim = b.kirim.length === 1 ? `${b.kirim[0].nama} (${formatUkuran(b.ukuran)})` : `${b.kirim.length} bagian (${formatUkuran(b.ukuran)})`;
    const proses = {
        langkah: [`Mengirim ${namaKirim}`, 'Memindai dengan ClamAV', 'Menghapus dari server'],
        catatan: 'Biasanya selesai dalam beberapa detik.'
    };
    const jawab = await prosesDanTunggu(panel.querySelector('.kotak-proses'), proses, cekLanjut('pindai', { bagian }));
    if (cekFile !== c) return;
    if (!jawab.ok) c.kendala = 'pindai';
    else c.pindai = jawab.data;
    perbaruiPanelFile(jawab.ok ? 'judulPindai' : 'judulHasilFile');
}

function aksiPanelFile(ev) {
    const tombol = ev.target.closest('[data-aksi]');
    if (!tombol || !cekFile) return;
    const aksi = tombol.dataset.aksi;
    if (aksi === 'reputasi') jalankanReputasiFile();
    else if (aksi === 'lihat-kirim') bukaPersetujuan();
    else if (aksi === 'tutup-kendala') { cekFile.kendala = ''; perbaruiPanelFile('panelLanjutFile'); }
    else if (aksi === 'nggak-jadi') showToastNotification('Pilihan yang aman. Hapus file-nya dari folder Download.');
    else if (aksi === 'ulang') ulangCekFile();
    else if (aksi === 'detail') {
        const d = $('detailTeknisFile');
        d.open = true;
        d.querySelector('summary').focus();
    }
}

// Cek link
const BAGIAN_LINK = ['linkLangkah1', 'linkLangkah3'];

// Query string dan #... dibuang di sini, sebelum alamat dipakai atau dikirim ke mana pun
function rapikanLink(teks) {
    let url;
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(teks) ? teks : `https://${teks}`);
    } catch (e) {
        return null;
    }
    if (!/^https?:$/.test(url.protocol)) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!host.includes('.') && !host.startsWith('[')) return null;
    const path = url.pathname === '/' ? '' : url.pathname;
    return {
        host, path, tampil: host + path,
        https: url.protocol === 'https:',
        adaAt: url.username !== '' || url.password !== '',
        dibuang: url.search !== '' || url.hash !== '',
        query: url.search + url.hash
    };
}

function hostDariLink(teks) {
    const r = rapikanLink(teks);
    return r ? r.host : '';
}

function jarakEdit(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return d[a.length][b.length];
}

function domainUtama(host) {
    const label = host.split('.');
    const sld = ['co', 'ac', 'go', 'or', 'web', 'my', 'sch', 'net', 'com'];
    const n = label.length >= 3 && sld.includes(label[label.length - 2]) && label[label.length - 1].length === 2 ? 3 : 2;
    return label.slice(-n).join('.');
}

function cekMirip(host) {
    const utama = domainUtama(host);
    const merekResmi = DAFTAR_MEREK.find(merek => utama === merek);
    if (merekResmi) return { resmi: merekResmi };
    for (const merek of DAFTAR_MEREK) {
        const namaMerek = merek.split('.')[0];
        const namaHost = utama.split('.')[0];
        if (jarakEdit(namaHost, namaMerek) <= 2) return { mirip: merek, alasan: `Beda tipis dengan ${merek} ("${namaHost}" vs "${namaMerek}").` };
        if (namaHost.includes(namaMerek)) return { mirip: merek, alasan: `Memakai nama ${namaMerek} dengan tambahan kata, padahal domain resminya ${merek}.` };
        if (host.split('.').slice(0, -2).includes(namaMerek)) return { mirip: merek, alasan: `Nama ${namaMerek} cuma ada di depan alamat. Domain aslinya ${utama}.` };
    }
    return null;
}

function ciriTeknis(r) {
    const ciri = [];
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(r.host) || r.host.startsWith('[')) ciri.push('alamatnya berupa angka IP');
    if (r.adaAt) ciri.push('ada tanda @ yang bisa menyamarkan tujuan');
    if (PEMENDEK_LINK.includes(r.host)) ciri.push('memakai pemendek link, jadi tujuannya nggak kelihatan');
    if (r.host.split('.').length >= 5) ciri.push('subdomainnya berlapis-lapis');
    if (!r.https) ciri.push('bukan HTTPS');
    if (r.host.split('.').some(l => l.startsWith('xn--'))) ciri.push('memakai huruf non-Latin yang bisa menyerupai huruf biasa (punycode)');
    return ciri;
}

function nilaiRisikoLink(r, jawaban) {
    const mirip = cekMirip(r.host);
    const ciri = ciriTeknis(r);
    const desakan = jawaban.desakan.filter(d => d !== 'Nggak ada');
    const tanda = [
        mirip && mirip.mirip
            ? { nama: 'Mirip merek', bobot: 4, status: 'bahaya', teks: mirip.alasan }
            : { nama: 'Mirip merek', bobot: 4, status: 'aman', teks: mirip && mirip.resmi ? `Ini domain resmi ${mirip.resmi}.` : 'Nggak mirip merek di daftar FileMate.' },
        { nama: 'Pernah dilaporkan', bobot: 4, status: 'belum', teks: 'Dicek di tahap 2.' },
        { nama: 'Umur domain', bobot: 2, status: 'belum', teks: 'Dicek di tahap 2 lewat RDAP.' },
        ciri.length
            ? { nama: 'Ciri teknis', bobot: 2, status: 'bahaya', teks: `${daftarKalimat(ciri).replace(/^./, s => s.toUpperCase())}.` }
            : { nama: 'Ciri teknis', bobot: 2, status: 'aman', teks: 'Bukan alamat IP, tanpa tanda @, bukan pemendek link. HTTPS bukan tanda aman.' },
        desakan.length
            ? { nama: 'Desakan', bobot: 1, status: 'bahaya', teks: `${daftarKalimat(desakan)}.` }
            : { nama: 'Desakan', bobot: 1, status: 'aman', teks: 'Nggak ada yang bikin kamu buru-buru.' }
    ];
    const minta = jawaban.minta.filter(m => m !== 'Nggak minta apa-apa');
    const ringkas = [
        jawaban.asal ? `Dari ${huruf(jawaban.asal)}` : '',
        minta.length ? `minta ${huruf(daftarKalimat(minta))}` : 'nggak minta apa-apa',
        desakan.length ? huruf(daftarKalimat(desakan)) : 'tanpa desakan'
    ].filter(Boolean).join(' · ');
    return {
        jenisCek: 'link', skorMaks: SKOR_MAKS_LINK,
        judul: r.host, ringkas,
        judulTanda: 'Tanda pada link', tanda,
        judulLangkah: 'Langkah aman',
        langkah: minta.some(m => /login|OTP|bayar|pribadi/i.test(m))
            ? ['Jangan isi login, OTP, atau data apa pun dari link ini.', 'Buka situs resminya dengan mengetik alamatnya sendiri.', 'Tanya pengirimnya lewat kontak yang kamu simpan.']
            : ['Kalau ragu, buka situs resminya dengan mengetik alamatnya sendiri.', 'Kalau link ini mengunduh file, cek file-nya lewat Cek file.'],
        tombolLain: 'Cek link lain',
        bawahKiri: {
            judul: 'Yang dicek', sub: r.tampil,
            status: r.dibuang
                ? { nada: 'safe', judul: 'Query string dibuang', teks: 'Bagian setelah ? dan # nggak ikut dicek atau dikirim, karena sering berisi data pribadi.' }
                : { nada: 'safe', judul: 'Nggak ada query string', teks: 'Alamatnya sudah bersih, jadi nggak ada yang perlu dibuang.' }
        },
        bawahKanan: {
            judul: 'Dibandingkan dengan',
            teks: mirip && mirip.mirip ? [`Domain resmi yang mirip: ${mirip.mirip}.`, mirip.alasan] : ['Nggak ada merek di daftar FileMate yang mirip dengan domain ini.']
        },
        detail: `Domain ${r.host} · path ${r.path || '/'} · ${r.https ? 'HTTPS' : 'HTTP'}${r.dibuang ? ' · query string dan # dibuang sebelum dicek' : ''}`,
        penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan link pasti aman.'
    };
}

function hitungLevelLink(h) {
    h.skor = h.tanda.filter(t => t.status === 'bahaya').reduce((n, t) => n + t.bobot, 0);
    h.level = levelDariSkor(h.skor);
    return h;
}

function terapkanReputasiLink(dasar, rep) {
    const h = JSON.parse(JSON.stringify(dasar));
    const lapor = h.tanda.find(t => t.nama === 'Pernah dilaporkan');
    Object.assign(lapor, rep.dilaporkan
        ? { status: 'bahaya', teks: 'Tercatat di daftar phishing atau penyebar malware.' }
        : { status: 'belum', teks: 'Belum tercatat. Link penipuan yang baru dibuat sering belum masuk daftar, jadi ini bukan tanda aman.' });
    const umur = h.tanda.find(t => t.nama === 'Umur domain');
    const daftar = Array.isArray(rep.sumber)
        ? rep.sumber.find(s => s.nama === 'Daftar phishing (URLhaus dan OpenPhish)')
        : null;
    if (rep.umurHari === null || rep.umurHari === undefined) {
        Object.assign(umur, { status: 'belum', teks: 'Umur domain nggak tersedia, jadi nggak dihitung.' });
        h.umurDomain = { nilai: 'Nggak tersedia', ket: rep.umurKet || 'Data RDAP nggak tersedia', nada: '' };
    } else {
        const baru = rep.umurHari < 30;
        const nilai = rep.umurHari >= 365 ? `${Math.floor(rep.umurHari / 365)} tahun` : `${rep.umurHari} hari`;
        Object.assign(umur, { status: baru ? 'bahaya' : 'aman', teks: baru ? `Baru dibuat ${nilai} lalu.` : `Sudah ${nilai}.` });
        h.umurDomain = { nilai, ket: rep.umurKet, nada: baru ? 'bahaya' : 'aman' };
    }
    if (!rep.dilaporkan && daftar && daftar.hasil === 'Daftar belum tersedia.') {
        Object.assign(lapor, {
            status: 'belum',
            teks: 'Daftar phishing belum tersedia, jadi status laporan tidak dapat dibuktikan.'
        });
    }
    return h;
}

function perbaruiLangkahLink() {
    const terisi = $('cekLinkInput').value.trim() !== '';
    const daftar = $('langkahLink');
    daftar.querySelectorAll('li').forEach((li, i) => {
        const n = i + 1;
        const aktif = terisi ? 2 : 1;
        li.className = n < aktif ? 'selesai' : (n === aktif ? 'aktif' : '');
        if (n === aktif) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
    });
}

function pakaiContohLink(host) {
    const c = CONTOH_LINK[host];
    const form = $('linkLangkah1');
    form.reset();
    $('cekLinkInput').value = c.link;
    aturPilihan(form, 'asalLink', c.jawaban.asal);
    aturPilihan(form, 'minta', c.jawaban.minta);
    aturPilihan(form, 'desakanLink', c.jawaban.desakan);
    contohLinkAktif = host;
    $('linkCatatanHasil').hidden = true;
    perbaruiLangkahLink();
    $('cekLinkInput').focus();
}

async function tempelLink() {
    try {
        const teks = await navigator.clipboard.readText();
        if (teks) {
            $('cekLinkInput').value = teks.trim();
            contohLinkAktif = null;
            perbaruiLangkahLink();
        }
    } catch (e) {
        showToastNotification('Browser nggak mengizinkan. Tempel manual dengan Ctrl+V atau tahan lalu Tempel.');
    }
    $('cekLinkInput').focus();
}

function lihatHasilLink(e) {
    e.preventDefault();
    const form = $('linkLangkah1');
    const r = rapikanLink($('cekLinkInput').value.trim());
    const box = $('linkCatatanHasil');
    if (!r) {
        box.innerHTML = '<p><strong>Alamatnya belum lengkap.</strong> Contoh: https://contoh.example/halaman</p>';
        box.hidden = false;
        $('cekLinkInput').focus();
        return;
    }
    const jawaban = {
        asal: nilaiPilihan(form, 'asalLink')[0] || '',
        minta: nilaiPilihan(form, 'minta'),
        desakan: nilaiPilihan(form, 'desakanLink')
    };
    const contoh = contohLinkAktif && contohLinkAktif === r.host ? contohLinkAktif : null;
    const dasar = contoh ? JSON.parse(JSON.stringify(CONTOH_LINK[contoh].hasil)) : nilaiRisikoLink(r, jawaban);
    cekLink = { r, contoh, dasar: hitungLevelLink(dasar), reputasi: null, kendala: '' };
    box.hidden = true;
    jalankanProses(box, 'link', () => {
        box.hidden = true;
        box.innerHTML = '';
        renderCekLink();
        setLangkah('langkahLink', 0);
        aturTahap('tahapLink', [1], 0);
        tampilkanBagian(BAGIAN_LINK, 'linkLangkah3');
    });
}

function renderPanelLink(c) {
    const e = escapeHTML;
    const kendala = c.kendala ? kotakKendala(c.kendala) : '';
    if (!c.reputasi) {
        return `
            <h3 class="judul-panel">Mau cek lebih dalam?</h3>
            <p class="sub-panel">Pilih sendiri. Hasil tahap 1 tetap berlaku.</p>
            ${kendala}
            <div class="daftar-lanjut">
                <div class="kartu-lanjut">
                    <h4>Tahap 2 · Cek reputasi</h4>
                    <p>Host dan path dicocokkan dengan URLhaus dan OpenPhish, serta umur domain diperiksa lewat RDAP. Link tidak dibuka. Query string tidak dikirim. Yang dikirim cuma ${e(c.r.tampil)}.</p>
                    <button type="button" class="btn btn-primary" data-aksi="reputasi-link">Cek reputasi</button>
                </div>
            </div>`;
    }
    const daftar = Array.isArray(c.reputasi.sumber)
        ? c.reputasi.sumber.find(s => s.nama === 'Daftar phishing (URLhaus dan OpenPhish)')
        : null;
    const catatanDaftar = c.reputasi.dilaporkan ? '' : daftar && daftar.hasil === 'Daftar belum tersedia.'
        ? '<p class="kotak-status warning"><strong>Daftar belum tersedia</strong>Status laporan link belum bisa dipastikan.</p>'
        : '<p class="kotak-status warning"><strong>Tidak tercatat bukan berarti aman</strong>Link penipuan yang baru dibuat sering belum masuk daftar laporan.</p>';
    return `
        ${kendala}
        <section class="blok-lanjut" aria-labelledby="judulReputasiLink">
            <h3 class="judul-panel" id="judulReputasiLink">Tahap 2 · Cek reputasi</h3>
            ${tabelSumber('Sumber', c.reputasi.sumber)}
            ${catatanDaftar}
            <p class="cek-catatan">Yang dikirim: ${e(c.r.tampil)}. Query string dibuang sebelum dicek.</p>
        </section>
        `;
}

function renderCekLink() {
    const c = cekLink;
    let h = c.reputasi ? terapkanReputasiLink(c.dasar, c.reputasi) : c.dasar;
    h = hitungLevelLink(h);
    if (c.reputasi && c.reputasi.dilaporkan) h.alasan = 'tercatat sebagai phishing';
    $('linkLangkah3').innerHTML = renderHasil(h, !!c.contoh,
        `<section class="panel-lanjut lebar" id="panelLanjutLink" aria-live="polite">${renderPanelLink(c)}</section>`);
}

function perbaruiPanelLink(fokusId) {
    renderCekLink();
    const selesai = [1];
    if (cekLink.reputasi) selesai.push(2);
    aturTahap('tahapLink', selesai, 0);
    const tujuan = fokusId && $(fokusId);
    if (tujuan) { tujuan.setAttribute('tabindex', '-1'); tujuan.focus(); }
}

async function jalankanReputasiLink() {
    const c = cekLink;
    const panel = $('panelLanjutLink');
    c.kendala = '';
    aturTahap('tahapLink', [1], 2);
    panel.innerHTML = '<h3 class="judul-panel">Tahap 2 · Cek reputasi</h3><div class="kotak-proses"></div>';
    const jawab = await prosesDanTunggu(panel.querySelector('.kotak-proses'), 'reputasiLink', cekLanjut('reputasi-link', { host: c.r.host, path: c.r.path }));
    if (cekLink !== c) return;
    if (!jawab.ok) c.kendala = 'reputasi';
    else c.reputasi = jawab.data;
    perbaruiPanelLink(jawab.ok ? 'judulReputasiLink' : 'panelLanjutLink');
}

function aksiPanelLink(ev) {
    const tombol = ev.target.closest('[data-aksi]');
    if (!tombol || !cekLink) return;
    const aksi = tombol.dataset.aksi;
    if (aksi === 'reputasi-link') jalankanReputasiLink();
    else if (aksi === 'tutup-kendala') { cekLink.kendala = ''; perbaruiPanelLink('panelLanjutLink'); }
}

function ulangCekLink() {
    contohLinkAktif = null;
    cekLink = null;
    $('linkLangkah1').reset();
    $('linkCatatanHasil').hidden = true;
    setLangkah('langkahLink', 1);
    aturTahap('tahapLink', [], 1);
    perbaruiLangkahLink();
    tampilkanBagian(BAGIAN_LINK, 'linkLangkah1');
    $('cekLinkInput').focus({ preventScroll: true });
}

// Tampilan hasil link (L2, L3)
function renderHasil(h, contoh, sisipan = '') {
    const e = escapeHTML;
    const meter = ['rendah', 'sedang', 'tinggi'].map(l => `
        <span class="meter-ruas${l === h.level ? ' aktif ' + l : ''}"><i></i>${LABEL_LEVEL[l]}</span>`).join('');

    const umur = h.umurDomain ? `
        <div class="umur-domain">
            <span>Umur domain</span>
            <strong class="${h.umurDomain.nada}">${e(h.umurDomain.nilai)}</strong>
            <span>${e(h.umurDomain.ket)}</span>
            <small>Sumber data: RDAP/WHOIS</small>
        </div>` : '';

    const tanda = h.tanda.map(t => `
        <li class="kartu-tanda">
            <div class="kartu-tanda-kepala">
                <strong>${e(t.nama)}</strong>
                <span class="status-tanda-cek ${t.status}">${STATUS_TANDA[t.status]}</span>
            </div>
            <p>${e(t.teks)}</p>
        </li>`).join('');

    const langkah = h.langkah.map(l => `<li>${e(l)}</li>`).join('');
    const kotakStatus = (s) => s ? `<p class="kotak-status ${s.nada}"><strong>${e(s.judul)}</strong>${e(s.teks)}</p>` : '';
    const bk = h.bawahKiri;
    const bn = h.bawahKanan;
    const teksKanan = bn.teks ? bn.teks.map(p => `<p>${e(p)}</p>`).join('') : '';
    const rincianTanda = h.tanda.map(t =>
        `${e(t.nama)}: bobot ${t.bobot}${t.status === 'bahaya' ? `, +${t.bobot}` : ''}`).join(' · ');

    return `
        <div class="hasil-cek">
            <section class="ringkasan-cek" aria-labelledby="judulHasilCek">
                <h3 id="judulHasilCek" class="label-level ${h.level}" tabindex="-1" data-fokus>Risiko ${LABEL_LEVEL[h.level].toLowerCase()}${h.alasan ? ` · ${e(h.alasan)}` : ''}</h3>
                <div class="meter-risiko" role="img" aria-label="Meter risiko: ${LABEL_LEVEL[h.level]}">${meter}</div>
                <p class="ringkasan-judul">${e(h.judul)}${contoh ? ' <span class="tag-contoh">Contoh</span>' : ''}</p>
                <p class="ringkasan-sub">${e(h.ringkas)}</p>
                ${umur}
                <p class="ringkasan-penutup">${e(h.penutup)}</p>
            </section>
            <section class="tanda-cek" aria-labelledby="judulTandaCek">
                <h4 id="judulTandaCek">${e(h.judulTanda)}</h4>
                <ul>${tanda}</ul>
            </section>
            <section class="langkah-ink" aria-labelledby="judulLangkahInk">
                <h4 id="judulLangkahInk">${e(h.judulLangkah)}</h4>
                <ol>${langkah}</ol>
                <div class="langkah-ink-aksi">
                    <button type="button" class="btn btn-garis-terang" onclick="${h.jenisCek === 'link' ? 'ulangCekLink()' : 'ulangCekFile()'}">${e(h.tombolLain)}</button>
                </div>
            </section>
            ${sisipan}
            <div class="hasil-bawah">
            <section class="kotak-bawah" aria-labelledby="judulBawahKiri">
                <h4 id="judulBawahKiri">${e(bk.judul)}</h4>
                ${bk.sub ? `<p class="kotak-sub mono">${e(bk.sub)}</p>` : ''}
                ${kotakStatus(bk.status)}
            </section>
            <section class="kotak-bawah lembut" aria-labelledby="judulBawahKanan">
                <h4 id="judulBawahKanan">${e(bn.judul)}</h4>
                ${teksKanan}
            </section>
            </div>
            <details class="detail-teknis">
                <summary>Detail teknis</summary>
                <p>Skor teknis ${h.skor} dari ${h.skorMaks}. ${rincianTanda}.</p>
                <p>${e(h.detail)}</p>
            </details>
        </div>
    `;
}

// Pasang event
document.addEventListener('DOMContentLoaded', () => {
    if (!$('filemate-check')) return;
    initTabCek();
    aturTahap('tahapFile', [], 1);
    aturTahap('tahapLink', [], 1);

    const dz = $('dropzone');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files.length) handleLiveFile(e.dataTransfer.files[0]);
    });

    const fileInput = $('fileInput');
    fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        fileInput.value = '';
        handleLiveFile(file);
    });

    const formFile = $('fileLangkah2');
    initPilihanEksklusif(formFile);
    formFile.addEventListener('submit', lihatHasilFile);
    $('fileLangkah3').addEventListener('click', aksiPanelFile);
    $('fileKendala').addEventListener('click', (e) => {
        const t = e.target.closest('[data-aksi="pilih-ulang"]');
        if (t) { $('fileKendala').hidden = true; $('fileInput').value = ''; $('fileInput').click(); }
    });

    const formLink = $('linkLangkah1');
    initPilihanEksklusif(formLink);
    formLink.addEventListener('submit', lihatHasilLink);
    $('linkLangkah3').addEventListener('click', aksiPanelLink);
    $('cekLinkInput').addEventListener('input', () => {
        contohLinkAktif = null;
        perbaruiLangkahLink();
    });
});
