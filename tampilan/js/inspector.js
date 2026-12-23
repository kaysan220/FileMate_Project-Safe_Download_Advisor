/* =========================================================
   INSPECTOR.JS — FileMate Check di Beranda (frame Figma B1–B4, L1–L3)
   Cek file: pilih file → pertanyaan → hasil. Cek link: tempel → hasil.
   Penilaian risiko baru tersedia untuk contoh (CONTOH_FILE, CONTOH_LINK).
   File atau link sungguhan hanya mendapat fakta yang dihitung di perangkat
   (jenis asli dari magic bytes, SHA-256, kecocokan kode resmi).
   Memakai dari common.js: escapeHTML, showToastNotification.
   ========================================================= */

const KETERANGAN_TAB = {
    tabCekFile: 'Cek file dan link sebelum dibuka. File diproses di perangkatmu, nggak diunggah.',
    tabCekLink: 'Cek file dan link sebelum dibuka. Linknya nggak dibuka, yang dicek cuma alamatnya.'
};

const STATUS_TANDA = {
    bahaya: 'Tanda bahaya',
    aman: 'Aman',
    belum: 'Belum bisa dibuktikan'
};

const LABEL_LEVEL = { rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi' };

const LANGKAH_PROSES = {
    file: { langkah: ['Membaca isi file', 'Cek ekstensi asli', 'Cek sumber'], catatan: 'File tetap di perangkatmu. Nggak ada yang diunggah.' },
    link: { langkah: ['Membaca alamat', 'Cek umur domain', 'Cek sumber'], catatan: '' }
};
const JEDA_LANGKAH = 450;
const STATUS_PROSES = { menunggu: 'Menunggu', sedang: 'Sedang dicek', selesai: 'Selesai' };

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

// Langkah pengecekan tampil berurutan sebelum hasil; dilewati kalau gerakan dikurangi
function jalankanProses(kotak, jenis, lalu) {
    if (kotak.dataset.proses) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { lalu(); return; }
    const { langkah, catatan } = LANGKAH_PROSES[jenis];
    kotak.dataset.proses = '1';
    kotak.innerHTML = `
        <ol class="proses-cek">${langkah.map(t => `<li><span class="proses-ikon" aria-hidden="true"></span><span class="proses-nama">${escapeHTML(t)}</span><span class="proses-status"></span></li>`).join('')}</ol>
        <div class="proses-bar" role="progressbar" aria-label="Kemajuan pengecekan" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        ${catatan ? `<p class="proses-catatan">${escapeHTML(catatan)}</p>` : ''}`;
    kotak.hidden = false;
    aturStatusProses(kotak, 0);
    langkah.forEach((_, i) => setTimeout(() => aturStatusProses(kotak, i + 1), (i + 1) * JEDA_LANGKAH));
    setTimeout(() => {
        kotak.hidden = true;
        kotak.innerHTML = '';
        delete kotak.dataset.proses;
        lalu();
    }, langkah.length * JEDA_LANGKAH + 300);
}

const CONTOH_FILE = {
    undangan: {
        nama: 'Undangan_Pernikahan.pdf', ukuran: '5,1 MB', kode: 'APK', bahaya: true,
        jenisAsli: 'Aplikasi Android (APK), bukan PDF', sha: 'b78c71db…6451c8be',
        jawaban: { dugaan: 'Dokumen', asal: 'Pesan atau chat', desakan: ['Disuruh cepat dibuka'], sha: '' },
        hasil: {
            level: 'tinggi', skor: 7, skorMaks: 11,
            judul: 'Undangan_Pernikahan.pdf',
            ringkas: 'Dari pesan atau chat · disuruh cepat dibuka · tanpa kode resmi',
            judulTanda: 'Empat tanda',
            tanda: [
                { nama: 'Sumber', bobot: 2, status: 'bahaya', teks: 'Dari pesan atau chat, bukan dari situs resmi pembuatnya.' },
                { nama: 'Jenis file', bobot: 4, status: 'bahaya', teks: 'Namanya berakhiran .pdf, tapi isinya aplikasi Android (APK).' },
                { nama: 'Checksum', bobot: 4, status: 'belum', teks: 'Nggak ada kode resmi buat dibandingkan.' },
                { nama: 'Desakan', bobot: 1, status: 'bahaya', teks: 'Kamu disuruh cepat membuka file ini.' }
            ],
            judulLangkah: 'Langkah verifikasi',
            langkah: [
                'Jangan buka atau pasang dulu.',
                'Tanya pengirimnya lewat nomor yang udah kamu simpan.',
                'Cek kode SHA-256-nya di VirusTotal.',
                'Hapus kalau pengirim nggak bisa memastikan.'
            ],
            virusTotal: true,
            tombolLain: 'Cek file lain',
            bawahKiri: {
                judul: 'Yang ditemukan di dalam file',
                temuan: [
                    { ikon: 'bahaya', judul: 'Namanya dokumen, isinya aplikasi Android', teks: 'Kamu kira ini dokumen, dan akhirannya .pdf. Isi aslinya APK, aplikasi yang bisa dipasang.' },
                    { ikon: 'bahaya', judul: 'Minta izin membaca dan menerima SMS', teks: 'Izin ini biasa dipakai buat mencuri kode OTP. Wajar di aplikasi SMS, aneh di file undangan.' },
                    { ikon: 'bahaya', judul: 'Minta akses aksesibilitas', teks: 'Akses ini bisa dipakai buat mengendalikan layar HP tanpa kamu sadari.' }
                ]
            },
            bawahKanan: {
                judul: 'Langkah kedua: VirusTotal',
                sub: 'Opsional. Yang dikirim cuma kode SHA-256, bukan isi file.',
                status: { nada: 'warning', judul: 'Belum pernah dilaporkan', teks: 'File ini belum ada di database VirusTotal. File penipuan yang baru dibuat sering belum tercatat, jadi ini bukan tanda aman.' },
                catatan: 'Status lain yang mungkin muncul: "X dari 70 antivirus menandai" · "Lagi nggak bisa dicek, coba sebentar lagi".'
            },
            detail: 'Magic bytes 50 4B 03 04 (ZIP/APK) · berisi AndroidManifest.xml · izin READ_SMS, RECEIVE_SMS, BIND_ACCESSIBILITY_SERVICE · SHA-256 b78c71db…6451c8be',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan file pasti aman.'
        }
    },
    editvideo: {
        nama: 'Setup_EditVideo_Gratis.exe', ukuran: '79 MB', kode: 'EXE', bahaya: false,
        jenisAsli: 'Program Windows (EXE)', sha: '8ac3dd64…6b4c2416',
        jawaban: { dugaan: 'Aplikasi', asal: 'Situs resmi pembuatnya', desakan: ['Nggak ada'], sha: '8ac3dd64f0e2b6a1c77d5e91a0b3f2c4d68e1a9b5c0f7d2e4a8b3c6d6b4c2416' },
        hasil: {
            level: 'rendah', skor: 0, skorMaks: 11,
            judul: 'Setup_EditVideo_Gratis.exe',
            ringkas: 'Dari situs resmi pembuatnya · tanpa desakan · kode resmi ditempel',
            judulTanda: 'Empat tanda',
            tanda: [
                { nama: 'Sumber', bobot: 2, status: 'aman', teks: 'Diunduh dari situs resmi pembuatnya.' },
                { nama: 'Jenis file', bobot: 4, status: 'aman', teks: 'Akhiran .exe dan isinya sama-sama program Windows.' },
                { nama: 'Checksum', bobot: 4, status: 'aman', teks: 'Kode file sama persis dengan kode di situs resmi.' },
                { nama: 'Desakan', bobot: 1, status: 'aman', teks: 'Nggak ada yang bikin kamu buru-buru.' }
            ],
            judulLangkah: 'Langkah verifikasi',
            langkah: [
                'File ini cocok dengan versi resmi.',
                'Kalau masih ragu, cek juga di VirusTotal.',
                'Pasang seperti biasa, dan jangan matikan antivirus.'
            ],
            virusTotal: true,
            tombolLain: 'Cek file lain',
            bawahKiri: {
                judul: 'Yang ditemukan di dalam file',
                temuan: [
                    { ikon: 'info', judul: 'Ini aplikasi Windows', teks: 'Sesuai dugaanmu. Aplikasi bisa mengubah perangkatmu, jadi pastikan sumbernya resmi.' },
                    { ikon: 'aman', judul: 'Kode sama dengan situs resmi', teks: 'File ini nggak diubah siapa pun setelah dirilis pembuatnya.' },
                    { ikon: 'aman', judul: 'Nggak ada akhiran ganda atau nama yang menyamar', teks: 'Nama dan isi file sesuai.' }
                ]
            },
            bawahKanan: {
                judul: 'Langkah kedua: VirusTotal',
                sub: 'Opsional. Yang dikirim cuma kode SHA-256, bukan isi file.',
                status: { nada: 'safe', judul: '0 dari 70 antivirus menandai', teks: 'Dikenal sebagai Setup_EditVideo_Gratis.exe. Ini bukan jaminan, tapi menambah keyakinan.' },
                catatan: 'Status lain yang mungkin muncul: "X dari 70 antivirus menandai" · "Lagi nggak bisa dicek, coba sebentar lagi".'
            },
            detail: 'Magic bytes 4D 5A (program Windows) · SHA-256 8ac3dd64…6b4c2416 · ukuran 79 MB',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan file pasti aman.'
        }
    }
};

const CONTOH_LINK = {
    'mitranlaga.example': {
        link: 'https://mitranlaga.example/tagihan/bayar?id=8812',
        jawaban: { asal: 'Email', minta: ['Bayar atau transfer'], desakan: ['Ada batas waktu', 'Ancaman layanan dihentikan'] },
        hasil: {
            level: 'tinggi', skor: 7, skorMaks: 13,
            judul: 'mitranlaga.example',
            ringkas: 'Dari email · minta bayar · ada batas waktu dan ancaman',
            umurDomain: { nilai: '3 hari', ket: 'Didaftarkan 19 Desember 2026', nada: 'bahaya' },
            judulTanda: 'Tanda pada link',
            tanda: [
                { nama: 'Mirip merek', bobot: 4, status: 'bahaya', teks: 'Beda satu huruf dengan mitraniaga.example ("l" menggantikan "i").' },
                { nama: 'Pernah dilaporkan', bobot: 4, status: 'belum', teks: 'Belum ada laporan. Domain baru sering belum tercatat.' },
                { nama: 'Umur domain', bobot: 2, status: 'bahaya', teks: 'Baru dibuat 3 hari lalu.' },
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
            virusTotal: false,
            tombolLain: 'Cek link lain',
            bawahKiri: {
                judul: 'Pernah dilaporkan?',
                sub: 'Dicek lewat Google Safe Browsing dan VirusTotal di server. Yang dikirim cuma nama domain.',
                status: { nada: 'warning', judul: 'Belum pernah dilaporkan', teks: 'Ini bukan tanda aman. Link penipuan yang baru dibuat biasanya belum masuk daftar laporan.' }
            },
            bawahKanan: {
                judul: 'Dibandingkan dengan',
                teks: ['Domain resmi yang mirip: mitraniaga.example (didaftarkan 2015).', 'Beda: "mitranlaga" vs "mitraniaga".']
            },
            detail: 'Domain mitranlaga.example · terdaftar 2026-12-19 · HTTPS aktif · bagian ?id=8812 dibuang sebelum dicek',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan link pasti aman.'
        }
    },
    'editvideo.example': {
        link: 'https://editvideo.example/unduh',
        jawaban: { asal: 'Ketik sendiri', minta: ['Unduh file'], desakan: ['Nggak ada'] },
        hasil: {
            level: 'rendah', skor: 0, skorMaks: 13,
            judul: 'editvideo.example',
            ringkas: 'Diketik sendiri · minta unduh file · tanpa desakan',
            umurDomain: { nilai: '12 tahun', ket: 'Didaftarkan 2014', nada: 'aman' },
            judulTanda: 'Tanda pada link',
            tanda: [
                { nama: 'Mirip merek', bobot: 4, status: 'aman', teks: 'Nggak mirip domain lain yang dikenal. Ini domain resmi EditVideo.' },
                { nama: 'Pernah dilaporkan', bobot: 4, status: 'aman', teks: 'Nggak ada laporan.' },
                { nama: 'Umur domain', bobot: 2, status: 'aman', teks: 'Sudah 12 tahun.' },
                { nama: 'Ciri teknis', bobot: 2, status: 'aman', teks: 'Bukan link pendek, bukan alamat IP, pakai HTTPS.' },
                { nama: 'Desakan', bobot: 1, status: 'aman', teks: 'Nggak ada yang bikin kamu buru-buru.' }
            ],
            judulLangkah: 'Langkah aman',
            langkah: [
                'Link ini kelihatan wajar.',
                'Setelah file diunduh, cek juga lewat Cek file.',
                'Cocokkan kode SHA-256 dengan yang tertulis di situs ini.'
            ],
            virusTotal: false,
            tombolLain: 'Cek link lain',
            bawahKiri: {
                judul: 'Pernah dilaporkan?',
                sub: 'Dicek lewat Google Safe Browsing dan VirusTotal di server. Yang dikirim cuma nama domain.',
                status: { nada: 'safe', judul: 'Nggak ada laporan', teks: 'Domain ini nggak ada di daftar laporan Google Safe Browsing maupun VirusTotal.' }
            },
            bawahKanan: {
                judul: 'Dibandingkan dengan',
                teks: ['Nggak ada domain terkenal lain yang mirip.', 'Catatan: kalau link ada di layanan hosting umum (misalnya sites.google.com), umur domain nggak menunjukkan kapan halamannya dibuat.']
            },
            detail: 'Domain editvideo.example · terdaftar 2014 · HTTPS aktif · nggak ada pengalihan',
            penutup: 'FileMate menilai dari tanda yang kelihatan. Risiko rendah bukan jaminan link pasti aman.'
        }
    }
};

const IKON_TEMUAN = { bahaya: '!', info: 'i', aman: '✓' };

let fileSekarang = null;     // { contoh: key } atau { file, sha }
let contohLinkAktif = null;

const $ = (id) => document.getElementById(id);

/* ---------- Tab Cek file / Cek link ---------- */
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

/* ---------- Bantuan umum ---------- */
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

function tampilkanBagian(semua, yangTampil) {
    semua.forEach(id => { $(id).hidden = id !== yangTampil; });
    const tujuan = $(yangTampil);
    const judul = tujuan.querySelector('[data-fokus]');
    if (judul) judul.focus({ preventScroll: true });
    $('filemate-check').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    if (byte >= 1048576) return `${(byte / 1048576).toFixed(1).replace('.', ',')} MB`;
    return `${Math.max(1, Math.round(byte / 1024))} KB`;
}

function ringkasSha(sha) {
    return sha.length > 20 ? `${sha.slice(0, 8)}…${sha.slice(-8)}` : sha;
}

/* ---------- Analisis lokal file sungguhan (fakta, tanpa vonis) ---------- */
async function bacaJenisAsli(file) {
    const b = Array.from(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    const hex = b.slice(0, 4).map(x => x.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const cocok = (...bytes) => bytes.every((v, i) => b[i] === v);
    let jenis = { label: 'Belum dikenali dari isinya', kode: '' };
    if (cocok(0x4D, 0x5A)) jenis = { label: 'Program Windows (EXE)', kode: 'EXE' };
    else if (cocok(0x7F, 0x45, 0x4C, 0x46)) jenis = { label: 'Program Linux (ELF)', kode: 'ELF' };
    else if (cocok(0xFF, 0xD8, 0xFF)) jenis = { label: 'Gambar JPEG', kode: 'JPG' };
    else if (cocok(0x89, 0x50, 0x4E, 0x47)) jenis = { label: 'Gambar PNG', kode: 'PNG' };
    else if (cocok(0x47, 0x49, 0x46, 0x38)) jenis = { label: 'Gambar GIF', kode: 'GIF' };
    else if (cocok(0x25, 0x50, 0x44, 0x46)) jenis = { label: 'Dokumen PDF', kode: 'PDF' };
    else if (cocok(0x50, 0x4B, 0x03, 0x04)) jenis = { label: 'Arsip ZIP, APK, atau dokumen Office', kode: 'ZIP' };
    else if (cocok(0x52, 0x61, 0x72, 0x21)) jenis = { label: 'Arsip RAR', kode: 'RAR' };
    else if (b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) jenis = { label: 'Video MP4', kode: 'MP4' };
    else if (cocok(0x1A, 0x45, 0xDF, 0xA3)) jenis = { label: 'Video MKV atau WebM', kode: 'MKV' };
    else if (cocok(0x49, 0x44, 0x33) || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)) jenis = { label: 'Audio MP3', kode: 'MP3' };
    if (!jenis.kode) {
        const ext = file.name.includes('.') ? file.name.split('.').pop() : '';
        jenis.kode = ext.slice(0, 4).toUpperCase() || 'FILE';
    }
    return { ...jenis, hex };
}

async function hitungSha256(file) {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- Cek file ---------- */
const BAGIAN_FILE = ['fileLangkah1', 'fileLangkah2', 'fileLangkah3'];

function isiBarisFile({ nama, ukuran, kode, bahaya, jenisAsli, sha, contoh }) {
    $('fileKode').textContent = kode;
    $('fileKode').classList.toggle('bahaya', !!bahaya);
    $('fileNama').textContent = nama;
    $('fileUkuran').textContent = ukuran;
    $('fileJenisAsli').textContent = jenisAsli;
    $('fileSha').textContent = sha;
    $('fileContohTag').hidden = !contoh;
}

function bukaLangkahFile2() {
    const form = $('fileLangkah2');
    $('fileCatatanHasil').hidden = true;
    setLangkah('langkahFile', 2);
    tampilkanBagian(BAGIAN_FILE, 'fileLangkah2');
    form.querySelector('input[name="dugaan"]').focus({ preventScroll: true });
}

async function handleLiveFile(file) {
    if (!file) return;
    const form = $('fileLangkah2');
    form.reset();
    fileSekarang = { file, sha: '' };
    const jenis = await bacaJenisAsli(file);
    fileSekarang.jenis = jenis;
    isiBarisFile({ nama: file.name, ukuran: formatUkuran(file.size), kode: jenis.kode, bahaya: false, jenisAsli: jenis.label, sha: 'Menghitung...', contoh: false });
    $('fileSalin').disabled = true;
    bukaLangkahFile2();

    const sha = await hitungSha256(file);
    if (fileSekarang.file !== file) return;
    fileSekarang.sha = sha;
    $('fileSha').textContent = ringkasSha(sha);
    $('fileSha').title = sha;
    $('fileSalin').disabled = false;
}

function pakaiContohFile(kunci) {
    const c = CONTOH_FILE[kunci];
    const form = $('fileLangkah2');
    form.reset();
    fileSekarang = { contoh: kunci };
    isiBarisFile({ ...c, contoh: true });
    $('fileSha').removeAttribute('title');
    $('fileSalin').disabled = false;
    aturPilihan(form, 'dugaan', c.jawaban.dugaan);
    aturPilihan(form, 'asal', c.jawaban.asal);
    aturPilihan(form, 'desakan', c.jawaban.desakan);
    $('fileShaResmi').value = c.jawaban.sha;
    bukaLangkahFile2();
}

function salinShaFile() {
    const teks = fileSekarang && (fileSekarang.contoh ? CONTOH_FILE[fileSekarang.contoh].sha : fileSekarang.sha);
    if (!teks || !navigator.clipboard) return;
    navigator.clipboard.writeText(teks)
        .then(() => showToastNotification('Kode SHA-256 disalin.'))
        .catch(() => showToastNotification('Gagal menyalin. Pilih kodenya lalu salin manual.'));
}

function lihatHasilFile(e) {
    e.preventDefault();
    if (!fileSekarang) return;
    if (fileSekarang.contoh) {
        const hasil = CONTOH_FILE[fileSekarang.contoh].hasil;
        jalankanProses($('fileCatatanHasil'), 'file', () => {
            $('fileLangkah3').innerHTML = renderHasil(hasil, true);
            setLangkah('langkahFile', 3);
            tampilkanBagian(BAGIAN_FILE, 'fileLangkah3');
        });
        return;
    }
    tampilkanCatatanFileSungguhan();
}

function tampilkanCatatanFileSungguhan() {
    const box = $('fileCatatanHasil');
    const sha = fileSekarang.sha;
    const resmi = $('fileShaResmi').value.trim().toLowerCase();
    let cocok = '';
    if (resmi && sha) {
        cocok = resmi === sha
            ? '<p class="kotak-status safe"><strong>Kode cocok</strong>Kode SHA-256 file ini sama persis dengan kode resmi yang kamu tempel.</p>'
            : '<p class="kotak-status danger"><strong>Kode nggak cocok</strong>Kode file ini beda dengan kode resmi. Jangan dibuka dulu, unduh ulang dari situs resminya.</p>';
    }
    const vt = sha
        ? `<a class="btn btn-outline" href="https://www.virustotal.com/gui/search/${encodeURIComponent(sha)}" target="_blank" rel="noopener noreferrer">Cek di VirusTotal<span class="sr-only"> (tab baru)</span></a>
           <span class="cek-catatan">Yang dikirim cuma kode SHA-256, bukan isi file.</span>`
        : '<span class="cek-catatan">Kode SHA-256 masih dihitung. Coba lagi sebentar.</span>';
    box.innerHTML = `
        <p><strong>Penilaian risiko untuk file kamu sedang disiapkan.</strong> Sementara ini, cek jenis asli dan kode SHA-256 di atas, atau coba contoh di langkah pertama.</p>
        ${cocok}
        <div class="catatan-aksi">${vt}</div>
    `;
    box.hidden = false;
    box.focus();
}

function ulangCekFile() {
    fileSekarang = null;
    $('fileInput').value = '';
    $('fileLangkah2').reset();
    setLangkah('langkahFile', 0);
    tampilkanBagian(BAGIAN_FILE, 'fileLangkah1');
    $('fileInput').focus({ preventScroll: true });
}

/* ---------- Cek link ---------- */
const BAGIAN_LINK = ['linkLangkah1', 'linkLangkah3'];

function hostDariLink(teks) {
    try {
        const url = new URL(/^[a-z]+:\/\//i.test(teks) ? teks : `https://${teks}`);
        return url.hostname.toLowerCase();
    } catch (e) {
        return '';
    }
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
    const teks = $('cekLinkInput').value.trim();
    const host = hostDariLink(teks);
    const box = $('linkCatatanHasil');
    if (!teks || !host || !host.includes('.')) {
        box.innerHTML = '<p><strong>Alamatnya belum lengkap.</strong> Contoh: https://contoh.example/halaman</p>';
        box.hidden = false;
        $('cekLinkInput').focus();
        return;
    }
    if (contohLinkAktif && contohLinkAktif === host) {
        box.hidden = true;
        jalankanProses(box, 'link', () => {
            $('linkLangkah3').innerHTML = renderHasil(CONTOH_LINK[host].hasil, true);
            setLangkah('langkahLink', 3);
            tampilkanBagian(BAGIAN_LINK, 'linkLangkah3');
        });
        return;
    }
    box.innerHTML = `<p><strong>Penilaian link sedang disiapkan.</strong> Yang nanti dicek cuma alamat <span class="mono">${escapeHTML(host)}</span>, link-nya nggak dibuka. Sementara ini, coba contoh di bawah.</p>`;
    box.hidden = false;
    box.focus();
}

function ulangCekLink() {
    contohLinkAktif = null;
    $('linkLangkah1').reset();
    $('linkCatatanHasil').hidden = true;
    setLangkah('langkahLink', 1);
    perbaruiLangkahLink();
    tampilkanBagian(BAGIAN_LINK, 'linkLangkah1');
    $('cekLinkInput').focus({ preventScroll: true });
}

/* ---------- Tampilan hasil (B3, B4, L2, L3) ---------- */
function renderHasil(h, contoh) {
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
    const vt = h.virusTotal ? `
        <button type="button" class="btn btn-sorot" onclick="bukaVirusTotalContoh()">Cek di VirusTotal</button>
        <p class="ink-catatan">Yang dikirim cuma kode SHA-256, bukan isi file.</p>` : '';

    const kotakStatus = (s) => s ? `<p class="kotak-status ${s.nada}"><strong>${e(s.judul)}</strong>${e(s.teks)}</p>` : '';
    const bk = h.bawahKiri;
    const temuan = bk.temuan ? `<ul class="daftar-temuan">${bk.temuan.map(t => `
        <li><span class="ikon-temuan ${t.ikon}" aria-hidden="true">${IKON_TEMUAN[t.ikon]}</span>
            <div><strong>${e(t.judul)}</strong><span>${e(t.teks)}</span></div></li>`).join('')}</ul>` : '';
    const bn = h.bawahKanan;
    const teksKanan = bn.teks ? bn.teks.map(p => `<p>${e(p)}</p>`).join('') : '';

    const rincianTanda = h.tanda.map(t =>
        `${e(t.nama)}: bobot ${t.bobot}${t.status === 'bahaya' ? `, +${t.bobot}` : ''}`).join(' · ');
    const ulang = h.umurDomain ? 'ulangCekLink()' : 'ulangCekFile()';

    return `
        <div class="hasil-cek">
            <section class="ringkasan-cek" aria-labelledby="judulHasilCek">
                <h3 id="judulHasilCek" class="label-level ${h.level}" tabindex="-1" data-fokus>Risiko ${LABEL_LEVEL[h.level].toLowerCase()}</h3>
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
                    ${vt}
                    <button type="button" class="btn btn-garis-terang" onclick="${ulang}">${e(h.tombolLain)}</button>
                </div>
            </section>
            <div class="hasil-bawah">
            <section class="kotak-bawah" aria-labelledby="judulBawahKiri">
                <h4 id="judulBawahKiri">${e(bk.judul)}</h4>
                ${bk.sub ? `<p class="kotak-sub">${e(bk.sub)}</p>` : ''}
                ${temuan}${kotakStatus(bk.status)}
            </section>
            <section class="kotak-bawah lembut" aria-labelledby="judulBawahKanan">
                <h4 id="judulBawahKanan">${e(bn.judul)}</h4>
                ${bn.sub ? `<p class="kotak-sub">${e(bn.sub)}</p>` : ''}
                ${kotakStatus(bn.status)}${teksKanan}
                ${bn.catatan ? `<p class="cek-catatan">${e(bn.catatan)}</p>` : ''}
            </section>
            </div>
            <details class="detail-teknis">
                <summary>Buat yang mau cek lebih dalam</summary>
                <p>Skor teknis ${h.skor} dari ${h.skorMaks}. ${rincianTanda}.</p>
                <p>${e(h.detail)}</p>
            </details>
        </div>
    `;
}

function bukaVirusTotalContoh() {
    showToastNotification('Ini contoh. Untuk file kamu sendiri, tombol ini membuka VirusTotal dengan kode SHA-256-nya.');
}

/* ---------- Pasang event ---------- */
document.addEventListener('DOMContentLoaded', () => {
    if (!$('filemate-check')) return;
    initTabCek();

    const dz = $('dropzone');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files.length) handleLiveFile(e.dataTransfer.files[0]);
    });

    const formFile = $('fileLangkah2');
    initPilihanEksklusif(formFile);
    formFile.addEventListener('submit', lihatHasilFile);

    const formLink = $('linkLangkah1');
    initPilihanEksklusif(formLink);
    formLink.addEventListener('submit', lihatHasilLink);
    $('cekLinkInput').addEventListener('input', () => {
        contohLinkAktif = null;
        perbaruiLangkahLink();
    });
});
