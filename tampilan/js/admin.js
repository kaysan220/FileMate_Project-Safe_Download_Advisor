/* =========================================================
   ADMIN.JS — Menu Maintainer Tim Satgas (Ctrl + Shift + L) — 0% Emoji

   Semua data & pengecekan password ada di SERVER (/api/admin/*):
<<<<<<< HEAD
     GET  /api/admin/status                 -> sudah ada password? sedang ditunda?
     POST /api/admin/setup    {password_hash}                      (pertama kali)
     POST /api/admin/login    {password_hash}
     POST /api/admin/recovery {recovery_hash}                      (lupa password, langkah 1)
     POST /api/admin/reset    {recovery_hash, new_password_hash}   (lupa password, langkah 2)
=======
     GET  /api/admin/status                 -> password sudah diatur? sedang ditunda / diblokir?
     POST /api/admin/login    {password_hash}
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
     POST /api/admin/logout
     GET  /api/admin/feedback?limit=        -> daftar masukan responden
     GET  /api/admin/export/<scores|feedback> -> unduh CSV
     POST /api/admin/clear/<scores|feedback>  -> kosongkan data di server
                                                (scores juga mereset nomor peserta ke peserta-001)

<<<<<<< HEAD
=======
   Web HANYA bisa login. Membuat / mengganti / lupa password dilakukan tim
   backend langsung di server: python backend/atur_password_admin.py
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
   Browser hanya mengirim SHA-256(password), tidak pernah password asli.
   Login berhasil -> server memberi cookie sesi (HttpOnly, tidak bisa dibaca JS).
   Sesi habis (401) -> otomatis kembali ke form login.
   ========================================================= */

const ADMIN_SVGS = {
    lock: `<svg class="svg-inline" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    tool: `<svg class="svg-inline" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
    trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
    download: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    logout: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
    mata: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    mataTutup: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
    alert: `<svg class="svg-inline" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
};

<<<<<<< HEAD
const ADMIN_MIN_PANJANG_PASSWORD = 8;
=======
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
const ADMIN_LIMIT_FEEDBACK = 200;
const ADMIN_JENIS_DATA = {
    scores: { label: 'Papan Peringkat (Leaderboard)', pendek: 'Leaderboard', csv: 'CSV Skor' },
    feedback: { label: 'Saran & Masukan Responden', pendek: 'Masukan', csv: 'CSV Masukan' }
};

// ---------------------------------------------------------
// Utilitas: SHA-256 & request ke server
// ---------------------------------------------------------
async function adminSha256Hex(teks) {
    const data = new TextEncoder().encode(String(teks));
    // crypto.subtle hanya ada di HTTPS / localhost. Server HTTP biasa -> pakai versi JS.
    if (window.crypto && window.crypto.subtle) {
        const buf = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return adminSha256Fallback(data);
}

function adminSha256Fallback(bytes) {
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

/** Mengembalikan {ok, status, body}. body = JSON dari server (atau {} jika bukan JSON). */
async function adminRequest(method, url, data) {
    const opsi = { method, credentials: 'same-origin', headers: {} };
    if (data !== undefined) {
        opsi.headers['Content-Type'] = 'application/json';
        opsi.body = JSON.stringify(data);
    }
    try {
        const res = await fetch(url, opsi);
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        return { ok: res.ok, status: res.status, body: body || {} };
    } catch (err) {
        return { ok: false, status: 0, body: { message: 'Server tidak dapat dihubungi. Pastikan server Python berjalan.' } };
    }
}

function adminPesanError(hasil, cadangan) {
    return (hasil && hasil.body && hasil.body.message) || cadangan || `Terjadi kesalahan (HTTP ${hasil ? hasil.status : '?'}).`;
}

// ---------------------------------------------------------
// Utilitas tampilan modal
// ---------------------------------------------------------
function adminBukaModal(judulHtml, isiHtml) {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop) return false;
    adminKosongkanPassword(); // isi lama dihapus dulu agar browser tidak menawarkan "simpan password"
    document.getElementById('modalTitle').innerHTML = judulHtml;
    document.getElementById('modalContent').innerHTML = isiHtml;
    backdrop.classList.add('open');
    // Jaga-jaga jika browser tetap menyisipkan password tersimpan saat kolom baru muncul
    setTimeout(adminKosongkanPassword, 30);
    return true;
}

/** Mengosongkan semua kolom password di modal (termasuk yang sedang ditampilkan sebagai teks). */
function adminKosongkanPassword() {
    document.querySelectorAll('#modalContent .pin-input-clean').forEach(el => { el.value = ''; });
}

function adminFokus(id) {
    setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.focus();
    }, 60);
}

function adminTampilkanError(pesan) {
    const err = document.getElementById('adminErrorMsg');
    if (err) err.textContent = pesan;
    const card = document.getElementById('modalCard');
    if (card) {
        card.classList.remove('shake-error');
        void card.offsetWidth;
        card.classList.add('shake-error');
    }
}

function adminSetSibuk(sibuk) {
    document.querySelectorAll('#modalContent button, #modalContent input').forEach(el => { el.disabled = sibuk; });
}

// Kolom password SELALU kosong setiap menu dibuka (tidak diisi otomatis oleh browser):
//   - autocomplete="new-password": Chrome/Edge/Firefox tidak mengisi password tersimpan
//     (autocomplete="off" diabaikan browser untuk kolom password)
//   - readonly sampai kolom difokus/disentuh: autofill saat kolom muncul ditolak
//   - name acak + data-*-ignore: password manager pihak ketiga (LastPass, 1Password,
//     Bitwarden) tidak mengenali kolom ini sebagai form login
//   - adminKosongkanPassword() dipanggil saat modal dibuka, berganti tampilan, & ditutup
function adminInputPassword(id, placeholder, onEnter) {
    const nama = `fm-${id}-${Math.random().toString(36).slice(2, 8)}`;
    return `
        <div class="password-field" style="margin-bottom: 8px;">
            <input type="password" id="${id}" name="${nama}" class="pin-input-clean" placeholder="${placeholder}"
                autocomplete="new-password" autocapitalize="off" spellcheck="false" readonly
                data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other"
                onfocus="this.removeAttribute('readonly')" onpointerdown="this.removeAttribute('readonly')"${onEnter ? ` onkeydown="if(event.key==='Enter') ${onEnter}"` : ''}>
            <button type="button" class="password-toggle" onclick="adminToggleLihatPassword('${id}', this)" aria-label="Tampilkan password" aria-pressed="false" title="Tampilkan password">${ADMIN_SVGS.mata}</button>
        </div>
    `;
}

// Tombol mata: tampilkan / sembunyikan isi kolom password
function adminToggleLihatPassword(id, tombol) {
    const input = document.getElementById(id);
    if (!input) return;
    const tampil = input.type === 'password';
    input.type = tampil ? 'text' : 'password';
    tombol.innerHTML = tampil ? ADMIN_SVGS.mataTutup : ADMIN_SVGS.mata;
    const label = tampil ? 'Sembunyikan password' : 'Tampilkan password';
    tombol.setAttribute('aria-label', label);
    tombol.setAttribute('aria-pressed', String(tampil));
    tombol.title = label;
    input.focus();
}

function adminFooter(tombolHtml) {
    return `
        <div id="adminErrorMsg" style="color: var(--danger); font-size: 0.78rem; margin-top: 2px; min-height: 18px; font-weight: 500;"></div>
        <div style="display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border-color);">
            ${tombolHtml}
        </div>
    `;
}

function adminFormatDurasi(detik) {
    detik = Number(detik) || 0;
    if (detik >= 3600) return `${Math.ceil(detik / 3600)} jam`;
    if (detik >= 60) return `${Math.ceil(detik / 60)} menit`;
    return `${detik} detik`;
}

// ---------------------------------------------------------
// 1. Pintu masuk: Ctrl + Shift + L
// ---------------------------------------------------------
function initSecretMaintainerTrigger() {
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
            e.preventDefault();
            promptMaintainerAccess();
        }
    });
}

async function promptMaintainerAccess() {
    // Setiap kali menu dibuka, sesi lama ditutup -> password selalu diminta ulang.
    await adminRequest('POST', '/api/admin/logout');

    const hasil = await adminRequest('GET', '/api/admin/status');
    const info = hasil.body.data || hasil.body;

    if (!hasil.ok) {
        // 429 = sedang ditunda karena terlalu banyak password salah
        if (hasil.status === 429) return adminTampilkanTerkunci(hasil.body);
<<<<<<< HEAD
        return adminBukaModal(`${ADMIN_SVGS.alert} Menu Satgas`, `
            <p style="font-size: 0.86rem; color: var(--text-secondary);">${escapeHTML(adminPesanError(hasil))}</p>
            ${adminFooter(`<button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>`)}
        `);
    }

    adminCadanganTersedia = !!info.has_recovery;
    if (!info.has_password) return adminTampilkanSetup();
    if (info.require_recovery) return adminTampilkanTerkunci(info);
    return adminTampilkanLogin(info);
}

// ---------------------------------------------------------
// 2. Buat password pertama kali
// ---------------------------------------------------------
function adminTampilkanSetup() {
    adminBukaModal(`${ADMIN_SVGS.lock} Buat Password Maintainer`, `
        <p style="font-size: 0.86rem; color: var(--text-secondary); margin-bottom: 12px;">
            Server ini belum punya password maintainer. Buat password baru (minimal ${ADMIN_MIN_PANJANG_PASSWORD} karakter).
            Password disimpan di server dalam bentuk hash, bukan teks asli.
        </p>
        ${adminInputPassword('adminPwBaru', 'Password baru...')}
        ${adminInputPassword('adminPwUlang', 'Ulangi password baru...', 'adminKirimSetup()')}
        ${adminFooter(`
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary btn-sm" onclick="adminKirimSetup()">Simpan Password</button>
        `)}
    `);
    adminFokus('adminPwBaru');
}

function adminCekPasswordBaru(baru, ulang) {
    if (baru.length < ADMIN_MIN_PANJANG_PASSWORD) return `Password minimal ${ADMIN_MIN_PANJANG_PASSWORD} karakter.`;
    if (baru !== ulang) return 'Kedua password tidak sama.';
    return '';
}

async function adminKirimSetup() {
    const baru = document.getElementById('adminPwBaru').value;
    const ulang = document.getElementById('adminPwUlang').value;
    const salah = adminCekPasswordBaru(baru, ulang);
    if (salah) return adminTampilkanError(salah);

    adminSetSibuk(true);
    const hasil = await adminRequest('POST', '/api/admin/setup', { password_hash: await adminSha256Hex(baru) });
    if (hasil.ok) {
        showToastNotification(`<strong style="color: var(--safe);">Password maintainer berhasil dibuat.</strong>`);
        return openFeedbackViewer();
    }
    adminSetSibuk(false);
    if (hasil.status === 409) return promptMaintainerAccess(); // sudah dibuat orang lain -> ke form login
    adminTampilkanError(adminPesanError(hasil));
}

// ---------------------------------------------------------
// 3. Login
// ---------------------------------------------------------
function adminTampilkanLogin(info) {
    adminCadanganTersedia = !!(info && info.has_recovery);
    const tombolLupa = `<button class="btn btn-ghost btn-sm" style="margin-right: auto;" onclick="adminTampilkanReset()">Lupa password?</button>`;
    adminBukaModal(`${ADMIN_SVGS.lock} Akses Maintainer Tim Satgas`, `
        <p style="font-size: 0.86rem; color: var(--text-secondary); margin-bottom: 12px;">
            Masukkan password maintainer untuk melihat rekap masukan responden dan mengelola data di server.
        </p>
        ${adminInputPassword('adminPwLogin', 'Password maintainer...', 'adminKirimLogin()')}
        ${adminFooter(`
            ${tombolLupa}
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary btn-sm" onclick="adminKirimLogin()">Masuk</button>
        `)}
    `);
    adminFokus('adminPwLogin');
}

async function adminKirimLogin() {
    const input = document.getElementById('adminPwLogin');
    if (!input || !input.value) return adminTampilkanError('Password belum diisi.');

    adminSetSibuk(true);
    const hasil = await adminRequest('POST', '/api/admin/login', { password_hash: await adminSha256Hex(input.value) });
    if (hasil.ok) return openFeedbackViewer();

    adminSetSibuk(false);
    // 423 = wajib password cadangan, 429 = ditunda sementara
    if (hasil.status === 423 || hasil.status === 429) return adminTampilkanTerkunci(hasil.body);
    if (hasil.status === 409) return adminTampilkanSetup(); // password belum pernah dibuat
    input.value = '';
    input.focus();
    adminTampilkanError(adminPesanError(hasil));
}

// ---------------------------------------------------------
// 4. Ditunda / wajib password cadangan
// ---------------------------------------------------------
function adminTampilkanTerkunci(info) {
    info = info || {};
    const wajibCadangan = !!info.require_recovery;
    const pesan = info.message || (wajibCadangan
        ? 'Login password ditutup karena terlalu banyak percobaan salah. Gunakan password cadangan.'
        : `Terlalu banyak password salah. Coba lagi dalam ${adminFormatDurasi(info.retry_after)}.`);

    adminBukaModal(`${ADMIN_SVGS.alert} Akses Maintainer Ditunda`, `
        <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55;">${escapeHTML(pesan)}</p>
        ${adminFooter(`
            ${wajibCadangan ? `<button class="btn btn-primary btn-sm" onclick="adminTampilkanReset()">Pakai Password Cadangan</button>` : ''}
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>
        `)}
    `);
}

// ---------------------------------------------------------
// 5. Lupa password -> atur ulang (2 langkah)
//    Langkah 1: verifikasi password cadangan tim  (POST /api/admin/recovery)
//    Langkah 2: buat password maintainer baru     (POST /api/admin/reset)
//    Server menyimpan password baru sebagai hash PBKDF2 + salt (bukan teks asli).
// ---------------------------------------------------------
let adminCadanganTersedia = true;   // diisi dari /api/admin/status (has_recovery)
let adminRecoveryHashSementara = ''; // SHA-256 password cadangan, hanya selama langkah 2

function adminTampilkanReset() {
    adminRecoveryHashSementara = '';
    if (!adminCadanganTersedia) {
        return adminBukaModal(`${ADMIN_SVGS.alert} Lupa Password Maintainer`, `
            <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55;">
                Fitur atur ulang password belum aktif karena <strong>password cadangan tim</strong> belum diatur di server.
                Minta tim backend menjalankan perintah berikut di server, lalu restart server Python:
            </p>
            <pre class="mono" style="margin-top: 10px; padding: 10px 12px; background: var(--bg-subtle); border: 1px solid var(--border-color); border-radius: 8px; font-size: 0.8rem; white-space: pre-wrap;">python backend/atur_password_cadangan.py</pre>
            ${adminFooter(`<button class="btn btn-ghost btn-sm" onclick="promptMaintainerAccess()">Kembali</button>`)}
        `);
    }
    adminBukaModal(`${ADMIN_SVGS.lock} Lupa Password — Langkah 1 dari 2`, `
        <p style="font-size: 0.86rem; color: var(--text-secondary); margin-bottom: 12px;">
            Masukkan <strong>password cadangan tim</strong> untuk membuktikan bahwa kamu anggota Tim Satgas.
            Password cadangan hanya disimpan di server dalam bentuk hash.
        </p>
        ${adminInputPassword('adminPwCadangan', 'Password cadangan tim...', 'adminKirimCadangan()')}
        ${adminFooter(`
            <button class="btn btn-ghost btn-sm" onclick="promptMaintainerAccess()">Kembali</button>
            <button class="btn btn-primary btn-sm" onclick="adminKirimCadangan()">Verifikasi</button>
        `)}
    `);
    adminFokus('adminPwCadangan');
}

async function adminKirimCadangan() {
    const input = document.getElementById('adminPwCadangan');
    if (!input || !input.value) return adminTampilkanError('Password cadangan belum diisi.');

    adminSetSibuk(true);
    const recoveryHash = await adminSha256Hex(input.value);
    const hasil = await adminRequest('POST', '/api/admin/recovery', { recovery_hash: recoveryHash });
    if (hasil.ok) {
        adminRecoveryHashSementara = recoveryHash;
        return adminTampilkanPasswordBaru();
    }
    adminSetSibuk(false);
    if (hasil.status === 503) {
        adminCadanganTersedia = false;
        return adminTampilkanReset();
    }
    input.value = '';
    input.focus();
    adminTampilkanError(adminPesanError(hasil));
}

function adminTampilkanPasswordBaru() {
    if (!adminRecoveryHashSementara) return adminTampilkanReset();
    adminBukaModal(`${ADMIN_SVGS.lock} Lupa Password — Langkah 2 dari 2`, `
        <p style="font-size: 0.86rem; color: var(--safe); margin-bottom: 8px; font-weight: 600;">
            Password cadangan terverifikasi.
        </p>
        <p style="font-size: 0.86rem; color: var(--text-secondary); margin-bottom: 12px;">
            Buat password maintainer baru (minimal ${ADMIN_MIN_PANJANG_PASSWORD} karakter). Password lama tidak berlaku lagi,
            dan password baru disimpan di server dalam bentuk hash, bukan teks asli.
        </p>
        ${adminInputPassword('adminPwBaru', 'Password baru...')}
        ${adminInputPassword('adminPwUlang', 'Ulangi password baru...', 'adminKirimReset()')}
        ${adminFooter(`
            <button class="btn btn-ghost btn-sm" onclick="adminTampilkanReset()">Kembali</button>
            <button class="btn btn-primary btn-sm" onclick="adminKirimReset()">Simpan Password Baru</button>
        `)}
    `);
    adminFokus('adminPwBaru');
}

async function adminKirimReset() {
    if (!adminRecoveryHashSementara) return adminTampilkanReset();
    const baru = document.getElementById('adminPwBaru').value;
    const ulang = document.getElementById('adminPwUlang').value;
    const salah = adminCekPasswordBaru(baru, ulang);
    if (salah) return adminTampilkanError(salah);

    adminSetSibuk(true);
    const hasil = await adminRequest('POST', '/api/admin/reset', {
        recovery_hash: adminRecoveryHashSementara,
        new_password_hash: await adminSha256Hex(baru)
    });
    if (hasil.ok) {
        adminRecoveryHashSementara = '';
        showToastNotification(`<strong style="color: var(--safe);">Password maintainer berhasil diatur ulang.</strong>`);
        return openFeedbackViewer();
    }
    adminSetSibuk(false);
    // 401 = password cadangan sudah diganti di server -> ulangi langkah 1
    if (hasil.status === 401 || hasil.status === 503) {
        adminRecoveryHashSementara = '';
        showToastNotification(`<strong style="color: var(--warning);">${escapeHTML(adminPesanError(hasil))}</strong>`);
        return adminTampilkanReset();
    }
    adminTampilkanError(adminPesanError(hasil));
}

// ---------------------------------------------------------
// 6. Menu Satgas (WAJIB login) — data diambil dari server
// ---------------------------------------------------------
async function adminSesiHabis(hasil) {
    // 401 = sesi berakhir / belum login, 429 = ditunda -> sesi dicabut server
    if (hasil.status === 401 || hasil.status === 429) {
        showToastNotification(`<strong style="color: var(--warning);">${escapeHTML(adminPesanError(hasil))}</strong>`);
        await promptMaintainerAccess();
        return true;
    }
    return false;
}

async function openFeedbackViewer() {
    adminBukaModal(`${ADMIN_SVGS.tool} Menu Satgas — Rekap Masukan`, `
        <p style="font-size: 0.86rem; color: var(--text-muted); padding: 12px 0;">Memuat data dari server...</p>
    `);

    const hasil = await adminRequest('GET', `/api/admin/feedback?limit=${ADMIN_LIMIT_FEEDBACK}`);
    if (await adminSesiHabis(hasil)) return;
    if (!hasil.ok) {
        return adminBukaModal(`${ADMIN_SVGS.alert} Menu Satgas`, `
            <p style="font-size: 0.86rem; color: var(--text-secondary);">${escapeHTML(adminPesanError(hasil))}</p>
            ${adminFooter(`
                <button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>
                <button class="btn btn-primary btn-sm" onclick="openFeedbackViewer()">Coba Lagi</button>
            `)}
        `);
    }

=======
        return adminTampilkanPesan(adminPesanError(hasil));
    }

    if (!info.has_password) return adminTampilkanPesan('Password admin belum diatur di server. Hubungi tim backend.');
    if (info.blocked) return adminTampilkanTerkunci(info);
    return adminTampilkanLogin();
}

/** Modal berisi satu pesan + tombol Tutup (error server, password belum diatur, dll). */
function adminTampilkanPesan(pesan) {
    return adminBukaModal(`${ADMIN_SVGS.alert} Menu Satgas`, `
        <p style="font-size: 0.86rem; color: var(--text-secondary); line-height: 1.55;">${escapeHTML(pesan)}</p>
        ${adminFooter(`<button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>`)}
    `);
}

// ---------------------------------------------------------
// 2. Login — satu-satunya form password di web.
//    Password hanya bisa dibuat / diganti / di-reset oleh tim backend
//    langsung di server (python backend/atur_password_admin.py).
// ---------------------------------------------------------
function adminTampilkanLogin() {
    adminBukaModal(`${ADMIN_SVGS.lock} Akses Maintainer Tim Satgas`, `
        <p style="font-size: 0.86rem; color: var(--text-secondary); margin-bottom: 12px;">
            Masukkan password maintainer untuk melihat rekap masukan responden dan mengelola data di server.
        </p>
        ${adminInputPassword('adminPwLogin', 'Password maintainer...', 'adminKirimLogin()')}
        ${adminFooter(`
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary btn-sm" onclick="adminKirimLogin()">Masuk</button>
        `)}
    `);
    adminFokus('adminPwLogin');
}

async function adminKirimLogin() {
    const input = document.getElementById('adminPwLogin');
    if (!input || !input.value) return adminTampilkanError('Password belum diisi.');

    adminSetSibuk(true);
    const hasil = await adminRequest('POST', '/api/admin/login', { password_hash: await adminSha256Hex(input.value) });
    if (hasil.ok) return openFeedbackViewer();

    adminSetSibuk(false);
    // 423 = IP ini diblokir, 429 = ditunda sementara
    if (hasil.status === 423 || hasil.status === 429) return adminTampilkanTerkunci(hasil.body);
    if (hasil.status === 503) return adminTampilkanPesan(adminPesanError(hasil)); // password belum diatur
    input.value = '';
    input.focus();
    adminTampilkanError(adminPesanError(hasil));
}

// ---------------------------------------------------------
// 3. Ditunda (sementara) / diblokir (dibuka tim backend di server)
// ---------------------------------------------------------
function adminTampilkanTerkunci(info) {
    info = info || {};
    const pesan = info.message || (info.blocked
        ? 'Akses dari perangkat/jaringan ini diblokir karena terlalu banyak password salah. Hubungi tim backend untuk membukanya.'
        : `Terlalu banyak password salah. Coba lagi dalam ${adminFormatDurasi(info.retry_after)}.`);

    adminBukaModal(`${ADMIN_SVGS.alert} Akses Maintainer Ditunda`, `
        <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55;">${escapeHTML(pesan)}</p>
        ${adminFooter(`<button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>`)}
    `);
}

// ---------------------------------------------------------
// 4. Menu Satgas (WAJIB login) — data diambil dari server
// ---------------------------------------------------------
async function adminSesiHabis(hasil) {
    // 401 = sesi berakhir / belum login, 429 = ditunda -> sesi dicabut server
    if (hasil.status === 401 || hasil.status === 429) {
        showToastNotification(`<strong style="color: var(--warning);">${escapeHTML(adminPesanError(hasil))}</strong>`);
        await promptMaintainerAccess();
        return true;
    }
    return false;
}

async function openFeedbackViewer() {
    adminBukaModal(`${ADMIN_SVGS.tool} Menu Satgas — Rekap Masukan`, `
        <p style="font-size: 0.86rem; color: var(--text-muted); padding: 12px 0;">Memuat data dari server...</p>
    `);

    const hasil = await adminRequest('GET', `/api/admin/feedback?limit=${ADMIN_LIMIT_FEEDBACK}`);
    if (await adminSesiHabis(hasil)) return;
    if (!hasil.ok) {
        return adminBukaModal(`${ADMIN_SVGS.alert} Menu Satgas`, `
            <p style="font-size: 0.86rem; color: var(--text-secondary);">${escapeHTML(adminPesanError(hasil))}</p>
            ${adminFooter(`
                <button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>
                <button class="btn btn-primary btn-sm" onclick="openFeedbackViewer()">Coba Lagi</button>
            `)}
        `);
    }

>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
    const feedbacks = Array.isArray(hasil.body.data) ? hasil.body.data : [];
    let listHtml = '';
    if (feedbacks.length === 0) {
        listHtml = `<p style="font-size: 0.88rem; color: var(--text-muted); padding: 12px 0;">Belum ada saran/masukan dari pengguna.</p>`;
    } else {
        feedbacks.forEach((fb) => {
            listHtml += `
                <div style="padding: 10px 12px; background: var(--bg-subtle); border-radius: 8px; border: 1px solid var(--border-color); margin-bottom: 8px; font-size: 0.85rem;">
                    <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; color: var(--text-muted); font-size: 0.76rem; margin-bottom: 4px;">
                        <span>Responden ${escapeHTML(fb.kode_responden)} (<strong class="mono" style="color: var(--accent);">${escapeHTML(fb.inisial_anonim)}</strong> — Skor: ${Number(fb.skor) || 0})</span>
                        <span class="mono">${escapeHTML(adminFormatWaktu(fb.waktu_input))}</span>
                    </div>
                    <div style="color: var(--text-primary); word-break: break-word;">"${escapeHTML(fb.pesan)}"</div>
                </div>
            `;
        });
    }
    const catatanBatas = feedbacks.length >= ADMIN_LIMIT_FEEDBACK
        ? ` Ditampilkan ${ADMIN_LIMIT_FEEDBACK} masukan terbaru; unduh CSV untuk data lengkap.`
        : '';

    adminBukaModal(`${ADMIN_SVGS.tool} Menu Satgas — Rekap Masukan (${feedbacks.length})`, `
        <p style="font-size: 0.84rem; color: var(--text-secondary); margin-bottom: 12px;">
            Data diambil langsung dari server.${catatanBatas}
        </p>
        <div style="max-height: 240px; overflow-y: auto; margin-bottom: 14px; padding-right: 4px;">
            ${listHtml}
        </div>
        <div class="maintainer-footer-actions">
            <div class="maintainer-reset-group">
                <button type="button" class="btn btn-danger btn-sm" onclick="adminKonfirmasiKosongkan('scores')">${ADMIN_SVGS.trash} Reset Leaderboard</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="adminKonfirmasiKosongkan('feedback')">${ADMIN_SVGS.trash} Reset Masukan</button>
            </div>
            <div class="maintainer-reset-group">
                <button type="button" class="btn btn-primary btn-sm" onclick="adminUnduhCSV('scores')">${ADMIN_SVGS.download} Unduh CSV Skor</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="adminUnduhCSV('feedback')">${ADMIN_SVGS.download} Unduh CSV Masukan</button>
                <button type="button" class="btn btn-ghost btn-sm" onclick="adminKeluar()">${ADMIN_SVGS.logout} Keluar</button>
            </div>
        </div>
    `);
}

// "2026-12-01 14:30:05" -> "14:30:05 · 01-12-2026" (jam:menit:detik · tanggal-bulan-tahun)
function adminFormatWaktu(teks) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(String(teks || '').trim());
    return m ? `${m[4]} · ${m[3]}-${m[2]}-${m[1]}` : String(teks || '');
}

// ---------------------------------------------------------
<<<<<<< HEAD
// 7. Unduh CSV dari server
=======
// 5. Unduh CSV dari server
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
// ---------------------------------------------------------
async function adminUnduhCSV(jenis) {
    let res;
    try {
        res = await fetch(`/api/admin/export/${encodeURIComponent(jenis)}`, { credentials: 'same-origin' });
    } catch (err) {
        return showToastNotification(`<strong style="color: var(--danger);">Server tidak dapat dihubungi.</strong>`);
    }
    if (!res.ok) {
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        const hasil = { ok: false, status: res.status, body };
        if (await adminSesiHabis(hasil)) return;
        return showToastNotification(`<strong style="color: var(--danger);">${escapeHTML(adminPesanError(hasil))}</strong>`);
    }

    const cocok = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') || '');
    const namaFile = cocok ? cocok[1] : (jenis === 'scores' ? 'hasil.csv' : 'feedback_user.csv');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = namaFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToastNotification(`<strong style="color: var(--safe);">${escapeHTML(ADMIN_JENIS_DATA[jenis].csv)} berhasil diunduh.</strong>`);
}

// ---------------------------------------------------------
<<<<<<< HEAD
// 8. Kosongkan data di server (Reset Leaderboard / Reset Masukan)
=======
// 6. Kosongkan data di server (Reset Leaderboard / Reset Masukan)
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
// ---------------------------------------------------------
function adminKonfirmasiKosongkan(jenis) {
    const info = ADMIN_JENIS_DATA[jenis];
    if (!info) return;
    const lainnya = jenis === 'scores' ? ADMIN_JENIS_DATA.feedback.label : ADMIN_JENIS_DATA.scores.label;
    // Reset Leaderboard = reset semua dari nol: skor di database dihapus + nomor peserta kembali ke peserta-001
    const isiKonfirmasi = `Apakah kamu yakin ingin menghapus seluruh data <strong>${escapeHTML(info.label)}</strong> di server?
            Data yang sudah dihapus tidak bisa dikembalikan, jadi unduh CSV-nya dulu jika masih dibutuhkan.` +
        (jenis === 'scores'
            ? `<br>Jumlah peserta juga direset dari nol, peserta berikutnya mulai lagi dari <strong class="mono">peserta-001</strong>.`
            : '');
    adminBukaModal(`${ADMIN_SVGS.alert} Konfirmasi Reset ${info.pendek}`, `
        <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55;">
            ${isiKonfirmasi}<br>
            <span style="font-size: 0.8rem; color: var(--text-muted);">(Catatan: data ${escapeHTML(lainnya)} tidak ikut terhapus).</span>
        </p>
        ${adminFooter(`
            <button type="button" class="btn btn-ghost btn-sm" onclick="openFeedbackViewer()">Batal</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="adminKosongkan('${jenis}')">Ya, Hapus ${escapeHTML(info.pendek)}</button>
        `)}
    `);
}

async function adminKosongkan(jenis) {
    const info = ADMIN_JENIS_DATA[jenis];
    if (!info) return;
    adminSetSibuk(true);
    const hasil = await adminRequest('POST', `/api/admin/clear/${encodeURIComponent(jenis)}`);
    if (await adminSesiHabis(hasil)) return;
    if (!hasil.ok) {
        adminSetSibuk(false);
        return adminTampilkanError(adminPesanError(hasil));
    }

    if (jenis === 'scores' && typeof renderHomeLeaderboard === 'function') renderHomeLeaderboard();
    const jumlah = Number(hasil.body.data && hasil.body.data.deleted) || 0;
    const pesan = `${info.pendek} di server berhasil dikosongkan (${jumlah} data dihapus).` +
        (jenis === 'scores' ? ' Jumlah peserta kembali ke nol (berikutnya peserta-001).' : '');
    showToastNotification(`<strong style="color: var(--safe);">${escapeHTML(pesan)}</strong>`);
    openFeedbackViewer();
}

// ---------------------------------------------------------
<<<<<<< HEAD
// 9. Keluar
=======
// 7. Keluar
>>>>>>> ef9141458ae9f838c29f69d03a19df3667ffc587
// ---------------------------------------------------------
async function adminKeluar() {
    await adminRequest('POST', '/api/admin/logout');
    if (typeof closeModal === 'function') closeModal();
    showToastNotification(`<strong style="color: var(--safe);">Kamu sudah keluar dari Menu Satgas.</strong>`);
}

document.addEventListener('DOMContentLoaded', () => {
    initSecretMaintainerTrigger();
});
