/* =========================================================
   ADMIN.JS — Halaman maintainer (Figma AD0–AD5)
   Disajikan backend hanya di ADMIN_PATH dari .env, bukan dari page/ atau tampilan/.
   Endpoint yang sudah ada:
     GET  /api/admin/status, POST /api/admin/login {password_hash}, POST /api/admin/logout
     GET  /api/admin/feedback?limit=, GET  /api/admin/export/<scores|feedback|logs>
     POST /api/admin/clear/<scores|feedback>
     GET  /api/admin/logs?jenis=&cari=&halaman=&per_halaman=
     GET  /api/leaderboard, GET /api/dashboard-stats (publik)
   Browser hanya mengirim SHA-256(password). Sesi = cookie HttpOnly dari server.
   Memakai dari common.js: escapeHTML, showToastNotification, closeModal, toggleTheme.
   ========================================================= */

const LIMIT_MASUKAN = 200;
const SESI_MENIT = 30;
const BATAS_WAKTU_WAJAR = 60;
const PER_HALAMAN_LOG = 8;
const LABEL_KEBIASAAN = { RENDAH: 'Baik', SEDANG: 'Perlu latihan', TINGGI: 'Rawan' };
const KELAS_KEBIASAAN = { RENDAH: 'baik', SEDANG: 'latihan', TINGGI: 'rawan' };
const LABEL_ATURAN_TERLEWAT = {
    sumber: 'Cek sumber pengirim',
    jenis: 'Lihat dulu jenis filenya',
    checksum: 'Cocokkan kode file'
};
const JENIS_DATA = {
    scores: { nama: 'papan peringkat', csv: 'CSV Skor' },
    feedback: { nama: 'masukan', csv: 'CSV Masukan' },
    logs: { nama: 'log', csv: 'CSV log' }
};
const BAGIAN = {
    ringkasan: { judul: 'Ringkasan', render: renderRingkasan },
    log: { judul: 'Log', render: renderLog },
    masukan: { judul: 'Masukan', render: renderMasukan },
    peringkat: { judul: 'Papan peringkat', render: renderPeringkat },
    sistem: { judul: 'Sistem', render: renderSistem }
};

const JENIS_LOG = { sesi: 'Sesi', keputusan: 'Keputusan', cek: 'Cek reputasi file', error: 'Error', login: 'Login admin', aksi: 'Aksi admin' };
const LABEL_LEVEL_LOG = { info: 'Info', peringatan: 'Peringatan', error: 'Error' };
const CONTOH_SISTEM = [
    ['aman', 'Aplikasi', 'Aktif', 'Versi commit 7e32e8f · gunicorn 1 worker'],
    ['aman', 'ClamAV (clamd)', 'Aktif', 'Database signature 24-12-2026 03.00 (freshclam)'],
    ['aman', 'Feed link', 'Diperbarui 2 jam lalu', 'URLhaus dan OpenPhish, jadwal tiap 6 jam (cron)'],
    ['waspada', 'Kuota API hari ini', 'VirusTotal 312 / 500', 'Safe Browsing aman, MalwareBazaar tanpa batas ketat'],
    ['aman', 'Disk server', '41% terpakai', 'Karantina sementara kosong'],
    ['aman', 'Database', 'filemate.db 2,4 MB', 'Hak akses 600, backup terakhir 23-12-2026']
];
const riwayatAksi = [
    ['24-12 · 10.58', 'CSV Masukan diunduh'],
    ['24-12 · 09.30', 'Entri peserta-008 dihapus dari papan peringkat'],
    ['23-12 · 21.10', 'Mode demo dinyalakan']
];

let csrfToken = '';
let sesiBerakhir = 0;
let timerSesi = null;
let timerKunci = null;
let bagianAktif = '';
let modeDemo = false;
const filterLog = { jenis: 'semua', cari: '', halaman: 1 };
let dataMasukan = [];
let cariMasukan = '';
let timerCariLog = null;
let nomorPermintaanLog = 0;

const $ = (id) => document.getElementById(id);
const tagContoh = '<span class="tag-contoh">Contoh</span>';

/* ---------- SHA-256 dan request (pindahan dari tampilan/js/admin.js) ---------- */
async function sha256Hex(teks) {
    const data = new TextEncoder().encode(String(teks));
    // crypto.subtle hanya ada di HTTPS / localhost; server HTTP biasa pakai versi JS
    if (window.crypto && window.crypto.subtle) {
        const buf = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return sha256Cadangan(data);
}

function sha256Cadangan(bytes) {
    const K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const panjangBit = bytes.length * 8;
    const totalByte = Math.ceil((bytes.length + 9) / 64) * 64;
    const pesan = new Uint8Array(totalByte);
    pesan.set(bytes);
    pesan[bytes.length] = 0x80;
    const view = new DataView(pesan.buffer);
    view.setUint32(totalByte - 8, Math.floor(panjangBit / 0x100000000));
    view.setUint32(totalByte - 4, panjangBit >>> 0);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const W = new Uint32Array(64);
    for (let blok = 0; blok < totalByte; blok += 64) {
        for (let i = 0; i < 16; i++) W[i] = view.getUint32(blok + i * 4);
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
            const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
            W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + t1) >>> 0;
            d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
        H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(x => x.toString(16).padStart(8, '0')).join('');
}

/** Mengembalikan {ok, status, body}. Header CSRF ikut dikirim begitu server menyediakan tokennya. */
async function adminRequest(method, url, data) {
    const opsi = { method, credentials: 'same-origin', headers: {} };
    if (csrfToken && method !== 'GET') opsi.headers['X-CSRF-Token'] = csrfToken;
    if (data !== undefined) {
        opsi.headers['Content-Type'] = 'application/json';
        opsi.body = JSON.stringify(data);
    }
    try {
        const res = await fetch(url, opsi);
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        body = body || {};
        const token = body.csrf_token || (body.data && body.data.csrf_token);
        if (token) csrfToken = token;
        if (res.ok && url.startsWith('/api/admin/')) perpanjangSesi();
        return { ok: res.ok, status: res.status, body };
    } catch (err) {
        return { ok: false, status: 0, body: { message: 'Server tidak dapat dihubungi. Pastikan server Python berjalan.' } };
    }
}

function pesanError(hasil, cadangan) {
    return (hasil && hasil.body && hasil.body.message) || cadangan || `Terjadi kesalahan (HTTP ${hasil ? hasil.status : '?'}).`;
}

function pesanAdminRequest(hasil, cadangan) {
    if (hasil.status === 401) return hasil.body.message || 'Sesi admin berakhir. Silakan masuk lagi.';
    if (hasil.status === 403) return hasil.body.message || 'Akses ditolak. Muat ulang halaman admin dan coba lagi.';
    if (hasil.status === 404) return hasil.body.message || 'Data atau endpoint admin tidak ditemukan (404).';
    if (hasil.status === 429) return hasil.body.message || 'Terlalu banyak permintaan. Coba lagi beberapa saat.';
    if (hasil.status === 0) return 'Server tidak dapat dihubungi. Pastikan server Python berjalan.';
    return pesanError(hasil, cadangan);
}

function formatDurasi(detik) {
    detik = Number(detik) || 0;
    if (detik >= 3600) return `${Math.ceil(detik / 3600)} jam`;
    if (detik >= 60) return `${Math.ceil(detik / 60)} menit`;
    return `${detik} detik`;
}

// "2026-12-01 14:30:05" -> "01-12-2026 · 14.30"
function formatWaktu(teks) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(teks || '').trim());
    return m ? `${m[3]}-${m[2]}-${m[1]} · ${m[4]}.${m[5]}` : String(teks || '');
}

function detikMain(teks) {
    const bagian = String(teks || '').split(':').map(Number);
    if (bagian.length < 2 || bagian.some(n => !Number.isFinite(n))) return null;
    return bagian.reduce((total, n) => total * 60 + n, 0);
}

function formatWaktuMain(teks) {
    const total = detikMain(teks);
    if (total === null) return String(teks || '-');
    return `${Math.floor(total / 60)} mnt ${String(total % 60).padStart(2, '0')} dtk`;
}

function formatDetik(nilai) {
    if (typeof nilai !== 'number' || !Number.isFinite(nilai) || nilai < 0) return '—';
    const total = Math.round(nilai);
    return `${Math.floor(total / 60)} mnt ${String(total % 60).padStart(2, '0')} dtk`;
}

function sekarangPendek() {
    const d = new Date();
    const dua = (n) => String(n).padStart(2, '0');
    return `${dua(d.getDate())}-${dua(d.getMonth() + 1)} · ${dua(d.getHours())}.${dua(d.getMinutes())}`;
}

function catatAksi(teks) {
    riwayatAksi.unshift([sekarangPendek(), teks]);
}

function toastAman(teks) {
    showToastNotification(`<strong style="color: var(--safe-text);">${escapeHTML(teks)}</strong>`);
}

function toastGagal(teks) {
    showToastNotification(`<strong style="color: var(--danger-text);">${escapeHTML(teks)}</strong>`);
}

/* ---------- Sesi (30 menit tanpa aktivitas, sama dengan SESI_IDLE_DETIK di server) ---------- */
function perpanjangSesi() {
    sesiBerakhir = Date.now() + SESI_MENIT * 60 * 1000;
    tampilkanSisaSesi();
}

function tampilkanSisaSesi() {
    const sisa = Math.max(0, Math.ceil((sesiBerakhir - Date.now()) / 60000));
    const el = $('sisaSesi');
    if (el) el.textContent = `Sesi habis dalam ${sisa} menit`;
    if (sesiBerakhir && Date.now() >= sesiBerakhir) kembaliKeMasuk('Sesi berakhir karena 30 menit tanpa aktivitas. Silakan masuk lagi.');
}

function mulaiTimerSesi() {
    clearInterval(timerSesi);
    perpanjangSesi();
    timerSesi = setInterval(tampilkanSisaSesi, 15000);
}

/* ---------- AD0 · Masuk ---------- */
function tampilkanLayarMasuk(pesan, info = false) {
    clearInterval(timerSesi);
    sesiBerakhir = 0;
    closeModal();
    $('layarAdmin').hidden = true;
    $('layarMasuk').hidden = false;
    $('adminPassword').value = '';
    $('pesanMasuk').textContent = pesan || '';
    $('pesanMasuk').classList.toggle('info', info);
    aturFormMasuk(true);
    $('adminPassword').focus();
}

function aturFormMasuk(aktif) {
    ['adminPassword', 'tombolTampilkan', 'tombolMasuk'].forEach(id => { $(id).disabled = !aktif; });
}

function tampilkanTerkunci(info) {
    info = info || {};
    clearInterval(timerKunci);
    aturFormMasuk(false);
    if (info.blocked) {
        $('pesanMasuk').textContent = info.message || 'Akses dari perangkat atau jaringan ini diblokir karena terlalu banyak password salah. Hubungi tim backend untuk membukanya.';
        return;
    }
    let sisa = Number(info.retry_after) || 30;
    const tulis = () => { $('pesanMasuk').textContent = `Terlalu banyak password salah. Coba lagi dalam ${formatDurasi(sisa)}.`; };
    tulis();
    timerKunci = setInterval(() => {
        sisa -= 1;
        if (sisa > 0) return tulis();
        clearInterval(timerKunci);
        $('pesanMasuk').textContent = '';
        aturFormMasuk(true);
        $('adminPassword').focus();
    }, 1000);
}

async function cekAwal() {
    const st = await adminRequest('GET', '/api/admin/status');
    const info = st.body.data || st.body;
    if (!st.ok) {
        tampilkanLayarMasuk();
        if (st.status === 429) return tampilkanTerkunci(st.body);
        $('pesanMasuk').textContent = pesanError(st);
        return;
    }
    if (!info.has_password) {
        tampilkanLayarMasuk('Password admin belum diatur di server. Hubungi tim backend.');
        return aturFormMasuk(false);
    }
    if (info.blocked) {
        tampilkanLayarMasuk();
        return tampilkanTerkunci(info);
    }
    // Sesi lama masih berlaku kalau endpoint wajib-login menjawab 200
    const coba = await adminRequest('GET', '/api/admin/feedback?limit=1');
    if (coba.ok) return bukaAdmin();
    tampilkanLayarMasuk();
}

async function kirimMasuk(e) {
    e.preventDefault();
    $('pesanMasuk').classList.remove('info');
    const input = $('adminPassword');
    if (!input.value) {
        $('pesanMasuk').textContent = 'Password belum diisi.';
        return input.focus();
    }
    aturFormMasuk(false);
    $('pesanMasuk').textContent = '';
    const hasil = await adminRequest('POST', '/api/admin/login', { password_hash: await sha256Hex(input.value) });
    input.value = '';
    if (hasil.ok) return bukaAdmin();
    if (hasil.status === 423 || hasil.status === 429) return tampilkanTerkunci(hasil.body);
    aturFormMasuk(hasil.status !== 503);
    $('pesanMasuk').textContent = pesanError(hasil);
    input.focus();
}

function tombolTampilkan() {
    const input = $('adminPassword');
    const tampil = input.type === 'password';
    input.type = tampil ? 'text' : 'password';
    const tombol = $('tombolTampilkan');
    tombol.textContent = tampil ? 'Sembunyikan' : 'Tampilkan';
    tombol.setAttribute('aria-pressed', String(tampil));
    input.focus();
}

async function kembaliKeMasuk(pesan) {
    tampilkanLayarMasuk(pesan);
}

// 401 = sesi habis, 429 = ditunda (sesi dicabut server)
function sesiHabis(hasil) {
    if (hasil.status !== 401 && hasil.status !== 429) return false;
    if (hasil.status === 429) {
        tampilkanLayarMasuk();
        tampilkanTerkunci(hasil.body);
    } else {
        kembaliKeMasuk(pesanError(hasil));
    }
    return true;
}

async function keluar() {
    await adminRequest('POST', '/api/admin/logout');
    csrfToken = '';
    tampilkanLayarMasuk('Kamu sudah keluar.', true);
}

/* ---------- Kerangka halaman ---------- */
function bukaAdmin() {
    $('layarMasuk').hidden = true;
    $('layarAdmin').hidden = false;
    mulaiTimerSesi();
    const dariHash = location.hash.slice(1);
    pilihBagian(BAGIAN[dariHash] ? dariHash : 'ringkasan', false);
}

function pilihBagian(nama, fokus = true) {
    bagianAktif = nama;
    document.querySelectorAll('.adm-menu button').forEach(b => {
        if (b.dataset.bagian === nama) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    });
    if (location.hash !== '#' + nama) history.replaceState(null, '', '#' + nama);
    document.title = `${BAGIAN[nama].judul} · FileMate maintainer`;
    BAGIAN[nama].render();
    if (fokus) $('isiAdmin').focus({ preventScroll: true });
}

function kepala(judul, sub, aksi = '') {
    return `
        <header class="adm-kepala">
            <div>
                <h1>${escapeHTML(judul)}</h1>
                <p>${sub}</p>
            </div>
            ${aksi ? `<div class="adm-kepala-aksi">${aksi}</div>` : ''}
        </header>`;
}

function isiBagian(html) {
    $('isiAdmin').innerHTML = html;
}

function badgeKebiasaan(risk) {
    const kunci = LABEL_KEBIASAAN[risk] ? risk : 'SEDANG';
    return `<span class="adm-badge ${KELAS_KEBIASAAN[kunci]}">${LABEL_KEBIASAAN[kunci]}</span>`;
}

function memuat() {
    return '<p class="adm-kosong">Memuat data dari server...</p>';
}

/* ---------- Konfirmasi hapus (tombol merah cuma di langkah terakhir) ---------- */
function konfirmasi({ judul, teks, tombol, lalu }) {
    pembukaModal = document.activeElement;
    $('modalTitle').textContent = judul;
    $('modalContent').innerHTML = `
        <p class="modal-teks">${teks}</p>
        <div class="adm-aksi-modal">
            <button type="button" class="btn btn-ghost" onclick="closeModal()">Batal</button>
            <button type="button" class="btn btn-danger" id="tombolYakin">${escapeHTML(tombol)}</button>
        </div>`;
    $('tombolYakin').addEventListener('click', async () => {
        $('tombolYakin').disabled = true;
        await lalu();
        closeModal();
    });
    $('modalBackdrop').classList.add('open');
    $('modalContent').querySelector('.btn-ghost').focus();
}

/* ---------- Unduh CSV dan kosongkan data (endpoint asli) ---------- */
async function unduhCSV(jenis) {
    let res;
    try {
        res = await fetch(`/api/admin/export/${encodeURIComponent(jenis)}`, { credentials: 'same-origin' });
    } catch (err) {
        return toastGagal('Server tidak dapat dihubungi.');
    }
    if (!res.ok) {
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        const hasil = { ok: false, status: res.status, body };
        if (sesiHabis(hasil)) return;
        return toastGagal(pesanError(hasil));
    }
    perpanjangSesi();
    const cocok = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') || '');
    const namaFile = cocok ? cocok[1] : `${jenis}.csv`;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = namaFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    catatAksi(`${JENIS_DATA[jenis].csv} diunduh`);
    toastAman(`${JENIS_DATA[jenis].csv} berhasil diunduh.`);
}

function konfirmasiKosongkan(jenis) {
    const skor = jenis === 'scores';
    konfirmasi({
        judul: skor ? 'Kosongkan papan peringkat?' : 'Kosongkan masukan?',
        teks: `Semua data ${JENIS_DATA[jenis].nama} di server dihapus dan nggak bisa dikembalikan. Unduh CSV dulu kalau masih dibutuhkan.` +
            (skor ? ' Nomor peserta mulai lagi dari <strong>peserta-001</strong>.' : ''),
        tombol: skor ? 'Ya, kosongkan papan peringkat' : 'Ya, kosongkan masukan',
        lalu: async () => {
            const hasil = await adminRequest('POST', `/api/admin/clear/${encodeURIComponent(jenis)}`);
            if (sesiHabis(hasil)) return;
            if (!hasil.ok) return toastGagal(pesanError(hasil));
            const jumlah = Number(hasil.body.data && hasil.body.data.deleted) || 0;
            catatAksi(`Data ${JENIS_DATA[jenis].nama} dikosongkan (${jumlah} data)`);
            toastAman(`Data ${JENIS_DATA[jenis].nama} dikosongkan, ${jumlah} data dihapus.`);
            BAGIAN[bagianAktif].render();
        }
    });
}

/* ---------- AD1 · Ringkasan ---------- */
async function renderRingkasan() {
    const deskripsi = 'Statistik dari peserta yang sudah menyimpan hasil simulasi.';
    isiBagian(kepala('Ringkasan', deskripsi) + memuat());
    const stat = await adminRequest('GET', '/api/admin/summary');
    if (bagianAktif !== 'ringkasan') return;
    if (sesiHabis(stat)) return;
    if (!stat.ok) {
        isiBagian(kepala('Ringkasan', deskripsi) +
            `<p class="adm-peringatan">${escapeHTML(pesanAdminRequest(stat, 'Ringkasan tidak bisa dimuat.'))}</p>`);
        return;
    }
    const s = stat.body.data;
    const total = Number(s.total);
    const cek30Hari = Number(s.cek_reputasi_30_hari) || 0;
    const rataRataSkor = s.rata_rata_skor === null || s.rata_rata_skor === undefined
        ? null
        : Number(s.rata_rata_skor);
    const rataRataSkorTampil = Number.isFinite(rataRataSkor)
        ? String(Number(rataRataSkor.toFixed(1)))
        : null;
    const adaPeserta = Number.isFinite(total) && total > 0;
    const adaWaktu = typeof s.rata_rata_detik === 'number' && s.detik_tercepat !== null;
    const sebaran = s.sebaran_risiko || {};
    const totalSebaran = ['RENDAH', 'SEDANG', 'TINGGI'].reduce((n, k) => n + (sebaran[k] || 0), 0);
    const kpi = (label, nilai, sub) => `
        <section class="adm-kartu adm-kpi">
            <h2>${label}</h2>
            <strong>${nilai}</strong>
            <p>${sub}</p>
        </section>`;
    const batang = adaPeserta ? ['RENDAH', 'SEDANG', 'TINGGI'].map(k => {
        const n = Number(sebaran[k]) || 0;
        const persen = totalSebaran ? Math.round(n / totalSebaran * 100) : 0;
        return `
            <li>
                <span>${LABEL_KEBIASAAN[k]}</span>
                <span class="adm-batang" aria-hidden="true"><i class="${KELAS_KEBIASAAN[k]}" style="width: ${persen}%"></i></span>
                <strong>${escapeHTML(String(n))}</strong>
            </li>`;
    }).join('') : '<li class="adm-kosong">Belum ada data peserta selesai.</li>';
    const aturanTerlewat = Array.isArray(s.aturan_terlewat) ? s.aturan_terlewat : [];
    const barisAturan = aturanTerlewat.length
        ? aturanTerlewat.map(r => {
            const label = LABEL_ATURAN_TERLEWAT[r.aturan] || r.aturan;
            return `<li><span>${escapeHTML(label)}</span><strong>${escapeHTML(String(r.jumlah))} peserta</strong></li>`;
        }).join('')
        : '<li class="adm-kosong">Belum ada data aturan terlewat.</li>';
    const jebakanDibuka = Array.isArray(s.jebakan_dibuka) ? s.jebakan_dibuka : [];
    const barisJebakan = jebakanDibuka.length
        ? jebakanDibuka.map(r => `
            <tr>
                <td>${escapeHTML(r.nama_file)}</td>
                <td>${escapeHTML(r.judul_kasus)}</td>
                <td>${escapeHTML(String(r.jumlah))}</td>
                <td>${escapeHTML(String(r.persen))}%</td>
            </tr>`).join('')
        : '<tr><td colspan="4" class="adm-kosong">Belum ada jebakan yang dibuka.</td></tr>';
    const median = adaPeserta && s.median_skor !== null ? escapeHTML(String(s.median_skor)) : '—';
    isiBagian(kepala('Ringkasan', deskripsi) + `
        <div class="adm-grid-kpi">
            ${kpi('Peserta', adaPeserta ? escapeHTML(String(total)) : '—', adaPeserta ? 'Hasil simulasi tersimpan.' : 'Belum ada peserta selesai.')}
            ${kpi('Rata-rata skor', adaPeserta && rataRataSkorTampil !== null ? `${escapeHTML(String(rataRataSkorTampil))} / 100` : '—', `Median ${median}`)}
            ${kpi('Rata-rata waktu', adaWaktu ? escapeHTML(String(formatDetik(s.rata_rata_detik))) : '—',
        adaWaktu ? `Tercepat ${escapeHTML(String(formatDetik(s.detik_tercepat)))}` : 'Belum ada waktu valid.')}
            ${kpi('Cek reputasi file', escapeHTML(String(cek30Hari)), 'Pemeriksaan dalam 30 hari terakhir.')}
        </div>
        <div class="adm-grid-dua">
            <section class="adm-kartu">
                <h2>Sebaran kebiasaan aman</h2>
                <ul class="adm-sebaran" aria-label="Jumlah peserta per kategori">${batang}</ul>
            </section>
            <section class="adm-kartu">
                <h2>Kebiasaan yang paling sering terlewat</h2>
                <ul class="adm-daftar-baris">${barisAturan}</ul>
            </section>
        </div>
        <section class="adm-kartu adm-tabel-wadah">
            <h2>File jebakan paling sering dibuka</h2>
            <table class="adm-tabel">
                <thead><tr><th scope="col">File</th><th scope="col">Kasus</th><th scope="col">Dibuka</th><th scope="col">Dari peserta</th></tr></thead>
                <tbody>${barisJebakan}</tbody>
            </table>
        </section>`);
}

/* ---------- AD2 · Log ---------- */
function renderLog() {
    const chip = (kunci, label) => `<button type="button" class="adm-chip" data-jenis="${kunci}" aria-pressed="${filterLog.jenis === kunci}">${label}</button>`;
    isiBagian(kepala('Log', 'Log anonim, dihapus otomatis setelah 30 hari.',
        '<button type="button" class="btn btn-outline" data-aksi="csv-log">Unduh CSV log</button>') + `
        <div class="adm-alat">
            <div class="adm-chip-baris" role="group" aria-label="Saring jenis log">
                ${chip('semua', 'Semua')}${Object.entries(JENIS_LOG).map(([k, v]) => chip(k, v)).join('')}
            </div>
            <label class="sr-only" for="cariLog">Cari di log</label>
            <input type="search" id="cariLog" class="adm-input adm-cari" placeholder="Cari di log…" value="${escapeHTML(filterLog.cari)}">
        </div>
        <div id="hasilLog">${memuat()}</div>`);
    $('cariLog').addEventListener('input', (e) => {
        filterLog.cari = e.target.value;
        filterLog.halaman = 1;
        clearTimeout(timerCariLog);
        const requestId = ++nomorPermintaanLog;
        timerCariLog = setTimeout(() => {
            timerCariLog = null;
            muatLog(requestId);
        }, 300);
    });
    muatLog(++nomorPermintaanLog);
}

async function muatLog(requestId, fokusAksi) {
    const id = requestId === undefined ? ++nomorPermintaanLog : requestId;
    const params = new URLSearchParams({
        halaman: String(filterLog.halaman),
        per_halaman: String(PER_HALAMAN_LOG)
    });
    if (filterLog.jenis !== 'semua') params.set('jenis', filterLog.jenis);
    if (filterLog.cari) params.set('cari', filterLog.cari);
    const hasil = await adminRequest('GET', `/api/admin/logs?${params.toString()}`);
    if (id !== nomorPermintaanLog || bagianAktif !== 'log') return;
    if (sesiHabis(hasil)) return;
    if (!hasil.ok) {
        $('hasilLog').innerHTML =
            `<p class="adm-peringatan">${escapeHTML(pesanAdminRequest(hasil, 'Log tidak bisa dimuat.'))}</p>`;
        return;
    }

    const data = hasil.body.data || {};
    const items = Array.isArray(data.items) ? data.items : [];
    const total = Math.max(0, Number(data.total) || 0);
    const halaman = Math.max(1, Number(data.halaman) || 1);
    const jumlahHalaman = Math.max(0, Number(data.jumlah_halaman) || 0);
    const baris = items.map(r => {
        const jenis = Object.prototype.hasOwnProperty.call(JENIS_LOG, r.jenis)
            ? JENIS_LOG[r.jenis]
            : String(r.jenis || '—');
        const level = Object.prototype.hasOwnProperty.call(LABEL_LEVEL_LOG, r.level)
            ? r.level
            : 'info';
        return `
            <tr>
                <td class="adm-nowrap">${escapeHTML(formatWaktu(r.created_at))}</td>
                <td>${escapeHTML(jenis)}</td>
                <td><span class="adm-level ${level}">${escapeHTML(LABEL_LEVEL_LOG[level])}</span></td>
                <td>${escapeHTML(r.ringkas || '')}</td>
                <td>${escapeHTML(r.peserta || '—')}</td>
            </tr>`;
    }).join('');
    const adaSaringan = filterLog.jenis !== 'semua' || Boolean(filterLog.cari);
    const kosong = adaSaringan ? 'Nggak ada log yang cocok.' : 'Belum ada log.';
    const awal = total ? (halaman - 1) * PER_HALAMAN_LOG + 1 : 0;
    const akhir = total ? awal + items.length - 1 : 0;
    $('hasilLog').innerHTML = `
        <section class="adm-kartu adm-tabel-wadah">
            <table class="adm-tabel">
                <thead><tr><th scope="col">Waktu</th><th scope="col">Jenis</th><th scope="col">Level</th><th scope="col">Ringkasan</th><th scope="col">Peserta</th></tr></thead>
                <tbody>${baris || `<tr><td colspan="5" class="adm-kosong">${escapeHTML(kosong)}</td></tr>`}</tbody>
            </table>
        </section>
        <div class="adm-halaman">
            <span>Menampilkan ${escapeHTML(String(awal))}–${escapeHTML(String(akhir))} dari ${escapeHTML(String(total))}${jumlahHalaman ? ` · Halaman ${escapeHTML(String(halaman))} dari ${escapeHTML(String(jumlahHalaman))}` : ''}</span>
            <div>
                <button type="button" class="btn btn-outline" data-aksi="log-sebelum"${halaman <= 1 ? ' disabled' : ''}>‹ Sebelumnya</button>
                <button type="button" class="btn btn-outline" data-aksi="log-berikut"${halaman >= jumlahHalaman ? ' disabled' : ''}>Berikutnya ›</button>
            </div>
        </div>`;
    filterLog.halaman = halaman;
    if (fokusAksi) {
        const tombol = $('hasilLog').querySelector(`[data-aksi="${fokusAksi}"]`);
        if (tombol && !tombol.disabled) tombol.focus();
    }
}

/* ---------- AD3 · Masukan ---------- */
async function renderMasukan() {
    const aksi = '<button type="button" class="btn btn-outline" data-aksi="csv-feedback">Unduh CSV Masukan</button>';
    isiBagian(kepala('Masukan', 'Responden tampil sebagai P01, P02, … tanpa nama.', aksi) + memuat());
    const hasil = await adminRequest('GET', `/api/admin/feedback?limit=${LIMIT_MASUKAN}`);
    if (bagianAktif !== 'masukan') return;
    if (sesiHabis(hasil)) return;
    if (!hasil.ok) {
        isiBagian(kepala('Masukan', 'Responden tampil sebagai P01, P02, … tanpa nama.', aksi) +
            `<p class="adm-peringatan">${escapeHTML(pesanError(hasil))}</p>`);
        return;
    }
    dataMasukan = Array.isArray(hasil.body.data) ? hasil.body.data : [];
    isiBagian(kepala('Masukan', 'Responden tampil sebagai P01, P02, … tanpa nama.', aksi) + `
        <label class="sr-only" for="cariMasukan">Cari kata di masukan</label>
        <input type="search" id="cariMasukan" class="adm-input adm-cari kiri" placeholder="Cari kata di masukan…" value="${escapeHTML(cariMasukan)}">
        <ul class="adm-daftar-masukan" id="daftarMasukan"></ul>
        ${dataMasukan.length >= LIMIT_MASUKAN ? `<p class="adm-catatan">Ditampilkan ${LIMIT_MASUKAN} masukan terbaru. Unduh CSV untuk data lengkap.</p>` : ''}
        <div class="adm-zona-hapus">
            <button type="button" class="btn btn-outline adm-hapus" data-aksi="kosongkan-feedback"${dataMasukan.length ? '' : ' disabled'}>Kosongkan masukan</button>
            <span>Butuh konfirmasi. Unduh CSV dulu kalau masih dibutuhkan.</span>
        </div>`);
    isiDaftarMasukan();
    $('cariMasukan').addEventListener('input', (e) => {
        cariMasukan = e.target.value;
        isiDaftarMasukan();
    });
}

function isiDaftarMasukan() {
    const cari = cariMasukan.trim().toLowerCase();
    const cocok = dataMasukan.filter(m => !cari || String(m.pesan || '').toLowerCase().includes(cari));
    $('daftarMasukan').innerHTML = cocok.length ? cocok.map(m => `
        <li class="adm-kartu adm-masukan">
            <div class="adm-masukan-kepala">
                <strong>${escapeHTML(m.kode_responden)}</strong>
                <span>${escapeHTML(formatWaktu(m.waktu_input))}</span>
                <span class="adm-skor">Skor ${Number(m.skor) || 0}</span>
            </div>
            <p>${escapeHTML(m.pesan)}</p>
        </li>`).join('')
        : `<li class="adm-kosong">${dataMasukan.length ? 'Nggak ada masukan yang cocok.' : 'Belum ada masukan dari peserta.'}</li>`;
}

/* ---------- AD4 · Papan peringkat ---------- */
async function renderPeringkat() {
    const aksi = '<button type="button" class="btn btn-outline" data-aksi="csv-scores">Unduh CSV Skor</button>';
    const sub = 'Urutan sama dengan Beranda. Nama peserta disamarkan; admin dapat menghapus satu entri.';
    isiBagian(kepala('Papan peringkat', sub, aksi) + memuat());
    const hasil = await adminRequest('GET', '/api/admin/scores?limit=999');
    if (bagianAktif !== 'peringkat') return;
    if (sesiHabis(hasil)) return;
    const data = hasil.ok && Array.isArray(hasil.body.data) ? hasil.body.data : [];
    const baris = data.map((r, i) => {
        const detik = detikMain(r.time);
        const curiga = detik !== null && detik < BATAS_WAKTU_WAJAR;
        return `
            <tr>
                <td>${escapeHTML(String(i + 1))}</td>
                <td>${escapeHTML(r.participant_code || '—')}</td>
                <td>${escapeHTML(r.masked_name)}</td>
                <td>${escapeHTML(String(r.score))}</td>
                <td class="adm-nowrap">${escapeHTML(formatWaktuMain(r.time))}</td>
                <td>${badgeKebiasaan(r.risk)}${curiga ? ' <span class="adm-badge curiga">Waktu nggak wajar</span>' : ''}</td>
                <td><button type="button" class="btn btn-ghost btn-sm" data-aksi="hapus-entri" data-id="${escapeHTML(String(r.id))}" data-kode="${escapeHTML(r.participant_code || '')}" data-nama="${escapeHTML(r.masked_name || '')}" data-skor="${escapeHTML(String(r.score))}">Hapus</button></td>
            </tr>`;
    }).join('');
    isiBagian(kepala('Papan peringkat', sub, aksi) + `
        ${hasil.ok ? '' : `<p class="adm-peringatan">${escapeHTML(pesanAdminRequest(hasil, 'Papan peringkat tidak bisa dimuat.'))}</p>`}
        <section class="adm-kartu adm-tabel-wadah">
            <table class="adm-tabel">
                <thead><tr><th scope="col">#</th><th scope="col">Peserta</th><th scope="col">Nama disamarkan</th><th scope="col">Skor</th><th scope="col">Waktu</th><th scope="col">Kebiasaan aman</th><th scope="col"><span class="sr-only">Aksi</span></th></tr></thead>
                <tbody>${baris || '<tr><td colspan="7" class="adm-kosong">Papan peringkat masih kosong.</td></tr>'}</tbody>
            </table>
        </section>
        <div class="adm-zona-hapus">
            <button type="button" class="btn btn-outline adm-hapus" data-aksi="kosongkan-scores"${data.length ? '' : ' disabled'}>Kosongkan papan peringkat</button>
            <span>Nomor peserta mulai lagi dari peserta-001. Butuh konfirmasi.</span>
        </div>`);
}

function konfirmasiHapusEntri(id, kode, nama, skor) {
    const identitas = kode
        ? `<strong>${escapeHTML(kode)} (${escapeHTML(nama || '—')})</strong>`
        : `<strong>${escapeHTML(nama || 'Entri lama')}</strong>`;
    konfirmasi({
        judul: 'Hapus entri?',
        teks: `Entri ${identitas}, skor <strong>${escapeHTML(skor)}</strong> akan dihapus dari papan peringkat.`,
        tombol: 'Ya, hapus entri',
        lalu: async () => {
            const hasil = await adminRequest('DELETE', `/api/admin/scores/${encodeURIComponent(id)}`);
            if (sesiHabis(hasil)) return;
            if (!hasil.ok) return toastGagal(pesanAdminRequest(hasil, 'Entri tidak bisa dihapus.'));
            toastAman(`${kode || nama || 'Entri'} berhasil dihapus.`);
            if (bagianAktif === 'peringkat') await renderPeringkat();
        }
    });
}

/* ---------- AD5 · Sistem ---------- */
function renderSistem() {
    const kartu = CONTOH_SISTEM.map(([status, nama, nilai, ket]) => `
        <section class="adm-kartu adm-status">
            <h2><span class="adm-titik ${status}" aria-hidden="true"></span>${nama}</h2>
            <strong>${nilai}</strong>
            <p>${ket}</p>
        </section>`).join('');
    isiBagian(kepala('Sistem', `Status server dan mode demo. ${tagContoh} Semua angka di halaman ini masih rekaan.`) + `
        <div class="adm-grid-status">${kartu}</div>
        <div class="adm-grid-dua">
            <section class="adm-kartu">
                <div class="adm-baris-saklar">
                    <div>
                        <h2 id="judulDemo">Mode demo</h2>
                        <p class="adm-catatan">Data yang masuk selama mode demo diberi tanda "demo" supaya nggak tercampur data user testing.</p>
                    </div>
                    <button type="button" class="adm-saklar" role="switch" aria-checked="${modeDemo}" aria-labelledby="judulDemo" data-aksi="mode-demo"><i></i></button>
                </div>
                <div class="adm-zona-hapus">
                    <button type="button" class="btn btn-outline adm-hapus" data-aksi="reset-demo">Reset data demo</button>
                    <span>Hapus data bertanda demo saja.</span>
                </div>
            </section>
            <section class="adm-kartu">
                <h2>Riwayat aksi admin</h2>
                <ul class="adm-daftar-baris riwayat">${riwayatAksi.slice(0, 6).map(([w, t]) => `<li><span class="adm-nowrap">${escapeHTML(w)}</span><span>${escapeHTML(t)}</span></li>`).join('')}</ul>
            </section>
        </div>`);
}

function aturModeDemo() {
    modeDemo = !modeDemo;
    catatAksi(`Mode demo ${modeDemo ? 'dinyalakan' : 'dimatikan'} (contoh)`);
    renderSistem();
    document.querySelector('[data-aksi="mode-demo"]').focus();
    showToastNotification(`<strong>Contoh, belum tersambung server.</strong> Mode demo ${modeDemo ? 'nyala' : 'mati'} di halaman ini saja.`);
}

function konfirmasiResetDemo() {
    konfirmasi({
        judul: 'Reset data demo?',
        teks: 'Semua data bertanda demo dihapus. Data user testing nggak ikut terhapus.',
        tombol: 'Ya, reset data demo',
        lalu: async () => {
            catatAksi('Data demo direset (contoh)');
            if (bagianAktif === 'sistem') renderSistem();
            showToastNotification('<strong>Contoh, belum tersambung server.</strong> Belum ada data yang dihapus.');
        }
    });
}

/* ---------- Event ---------- */
function aksiIsi(e) {
    const chip = e.target.closest('.adm-chip');
    if (chip) {
        filterLog.jenis = chip.dataset.jenis;
        filterLog.halaman = 1;
        document.querySelectorAll('.adm-chip').forEach(tombol => {
            tombol.setAttribute('aria-pressed', String(tombol.dataset.jenis === filterLog.jenis));
        });
        clearTimeout(timerCariLog);
        timerCariLog = null;
        muatLog(++nomorPermintaanLog);
        return;
    }
    const t = e.target.closest('[data-aksi]');
    if (!t) return;
    const aksi = t.dataset.aksi;
    if (aksi === 'csv-feedback') unduhCSV('feedback');
    else if (aksi === 'csv-scores') unduhCSV('scores');
    else if (aksi === 'kosongkan-feedback') konfirmasiKosongkan('feedback');
    else if (aksi === 'kosongkan-scores') konfirmasiKosongkan('scores');
    else if (aksi === 'hapus-entri') konfirmasiHapusEntri(t.dataset.id, t.dataset.kode, t.dataset.nama, t.dataset.skor);
    else if (aksi === 'mode-demo') aturModeDemo();
    else if (aksi === 'reset-demo') konfirmasiResetDemo();
    else if (aksi === 'csv-log') unduhCSV('logs');
    else if (aksi === 'log-sebelum' || aksi === 'log-berikut') {
        filterLog.halaman = Math.max(1, filterLog.halaman + (aksi === 'log-berikut' ? 1 : -1));
        clearTimeout(timerCariLog);
        timerCariLog = null;
        muatLog(++nomorPermintaanLog, aksi);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const pw = $('adminPassword');
    ['focus', 'pointerdown'].forEach(ev => pw.addEventListener(ev, () => pw.removeAttribute('readonly')));
    $('formMasuk').addEventListener('submit', kirimMasuk);
    $('tombolTampilkan').addEventListener('click', tombolTampilkan);
    $('tombolKeluar').addEventListener('click', keluar);
    document.querySelectorAll('.adm-menu button').forEach(b => b.addEventListener('click', () => pilihBagian(b.dataset.bagian)));
    $('isiAdmin').addEventListener('click', aksiIsi);
    window.addEventListener('hashchange', () => {
        const nama = location.hash.slice(1);
        if (!$('layarAdmin').hidden && BAGIAN[nama] && nama !== bagianAktif) pilihBagian(nama);
    });
    cekAwal();
});
