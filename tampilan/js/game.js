/* =========================================================
   GAME.JS — Alur Lab Simulasi: nama (S0), prolog, peta, workspace, hasil

   Kunci jawaban & skor HANYA ada di server (/api/session/*):
     GET  /api/session/next-participant -> pratinjau nomor peserta di form nama
     POST /api/session/start            -> 3 skenario TANPA kunci jawaban + nomor peserta
     POST /api/session/<sid>/cancel     -> keluar sebelum selesai: nomor peserta dilepas
     POST /api/session/<sid>/inspect    -> bukti X-Ray 1 file (setelah diperiksa)
     POST /api/session/<sid>/decide     -> benar/salah, skor terbaru, ending kasus
     POST /api/session/<sid>/hint       -> teks hint (penalti dihitung server)
     POST /api/session/<sid>/finish     -> skor akhir (dibaca result.js)
   Browser hanya menampilkan hasil dari server.
   Teks layar S0, prolog, dan dialog: TAMPILAN_SEMENTARA (data_tampilan_sementara.js).
   ========================================================= */

let sessionId = null;
let sessionScenarios = {};
let activeStage = 1;
let currentScore = 100;
let secondsElapsed = 0;
let sessionTimerInterval = null;
let currentAgentRawName = '';
let currentAgentMaskedName = 'A****M';
let currentParticipantCode = '';   // peserta-001 dst. (dipesan server saat mulai, dilepas bila batal)
let sessionFinished = false;       // true setelah /finish -> sesi tidak dibatalkan saat pindah halaman
let isNavigatingIntentionally = false;
let gameRequestBusy = false;

function maskAgentName(raw) {
    const clean = String(raw || '').trim().replace(/[<>"'&]/g, '');
    if (!clean) return 'A****M';
    return clean.length > 1
        ? `${clean[0].toUpperCase()}****${clean[clean.length - 1].toUpperCase()}`
        : `${clean.toUpperCase()}****`;
}

// =========================================================
// KONEKSI KE SERVER SESI SIMULASI
// =========================================================
/** POST ke /api/session/<sid>/<aksi>. Mengembalikan data, atau null jika gagal (pesan sudah ditampilkan). */
async function sessionRequest(aksi, data = {}) {
    const hasil = await apiKirimJSON(`/api/session/${encodeURIComponent(sessionId)}/${aksi}`, data);
    if (hasil.ok) return hasil.body.data;

    const pesan = hasil.body.message || `Permintaan ke server gagal (HTTP ${hasil.status}).`;
    if (hasil.status === 404 && /sesi/i.test(pesan)) {
        showSessionExpired(pesan);
    } else {
        showToastNotification(`<strong style="color: var(--danger);">${escapeHTML(pesan)}</strong>`);
    }
    return null;
}

function showSessionExpired(pesan) {
    clearInterval(sessionTimerInterval);
    const closeBtn = document.getElementById('modalCloseBtn');
    if (closeBtn) closeBtn.style.display = 'none';
    document.getElementById('modalTitle').textContent = 'Sesi simulasi berakhir';
    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.9rem; color: var(--text-secondary); line-height: 1.6;">
            ${escapeHTML(pesan)}<br><br>
            Sesi simulasi berlaku 1 jam dan akan hilang jika server dinyalakan ulang. Silakan mulai sesi baru.
        </p>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-color);">
            <button type="button" class="btn btn-ghost btn-sm" onclick="proceedNavigation('index.html')">Ke beranda</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="proceedNavigation('play.html')">Mulai sesi baru</button>
        </div>
    `;
    document.getElementById('modalBackdrop').classList.add('open');
}

/** Mencegah klik ganda selama menunggu jawaban server. */
async function withGameLock(fn) {
    if (gameRequestBusy) return;
    gameRequestBusy = true;
    try {
        await fn();
    } finally {
        gameRequestBusy = false;
    }
}

function startSessionTimer() {
    clearInterval(sessionTimerInterval);
    sessionTimerInterval = setInterval(() => { secondsElapsed++; }, 1000);
}

// =========================================================
// PANGGUNG: layar aktif, HUD, dialog
// =========================================================
function gantiLayar(nama) {
    document.getElementById('sim').dataset.layar = nama;
}

/** Warna perpanjangan di luar safe area 16:9 (aturan [data-latar] di peta.css). */
function aturLatar(nama) {
    document.getElementById('sim').dataset.latar = nama;
}

const gerakDikurangi = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Dipanggil peta.js; workspace tetap boleh menimpa #wsWaktu dengan jam dari skenario. */
function aturHud(tempat) {
    aturJamHud(tempat.waktu);
    document.getElementById('hudTempat').textContent = tempat.nama;
    document.getElementById('hudHari').innerHTML = TAMPILAN_SEMENTARA.hari.map((h, i) =>
        `<li${i === tempat.bagian ? ' aria-current="step"' : ''}>${escapeHTML(h)}</li>`).join('');
}

/** Angka jam yang berubah bergulir masuk; panjang teks berbeda atau gerak dikurangi langsung diganti. */
function aturJamHud(teks) {
    const el = document.getElementById('wsWaktu');
    const lama = el.textContent;
    if (lama === teks) return;
    if (!lama || lama.length !== teks.length || gerakDikurangi()) { el.textContent = teks; return; }
    el.innerHTML = [...teks].map((c, i) => c === lama[i] ? escapeHTML(c) : `<span class="jam-ganti">${escapeHTML(c)}</span>`).join('');
}

/** Dialog di atas panggung. Hasilnya true kalau pemain memilih tombol "ya". */
function tanyaDialog({ judul, teks, batal, ya }) {
    const latar = document.getElementById('dialogKeluar');
    const asal = document.activeElement;
    document.getElementById('keluarJudul').textContent = judul;
    document.getElementById('keluarTeks').textContent = teks;
    const [tBatal, tYa] = latar.querySelectorAll('[data-pilih]');
    tBatal.textContent = batal;
    tYa.textContent = ya;
    latar.hidden = false;
    tBatal.focus();
    return new Promise(selesai => {
        const tutup = hasil => {
            latar.hidden = true;
            latar.onclick = latar.onkeydown = null;
            if (asal && document.contains(asal)) asal.focus();
            selesai(hasil);
        };
        latar.onclick = e => {
            const b = e.target.closest('[data-pilih]');
            if (b) tutup(b.dataset.pilih === 'ya');
            else if (e.target === latar) tutup(false);
        };
        latar.onkeydown = e => {
            if (e.key === 'Escape') { e.preventDefault(); tutup(false); }
            if (e.key === 'Tab') {   // fokus tetap di dalam dialog
                e.preventDefault();
                (document.activeElement === tBatal ? tYa : tBatal).focus();
            }
        };
    });
}

async function bukaKeluarSimulasi() {
    const k = TAMPILAN_SEMENTARA.keluarSimulasi;
    if (await tanyaDialog({ judul: k.judul, teks: k.teks, batal: k.batal, ya: k.keluar })) {
        cancelActiveSession();
        proceedNavigation('index.html');
    }
}

// =========================================================
// S0: NAMA PANGGILAN
// =========================================================
function tampilkanLayarNama() {
    const t = TAMPILAN_SEMENTARA.nama;
    const isi = (id, teks) => { document.getElementById(id).textContent = teks; };
    isi('namaJudul', t.judul);
    isi('namaTeks', t.teks);
    isi('namaLabel', t.label);
    isi('namaPetunjuk', t.petunjuk);
    isi('namaDisimpan', t.disimpan);
    isi('namaPeringkat', t.peringkat);
    isi('namaCatatan', t.catatan);
    isi('namaKembali', t.kembali);
    isi('btnStartAgent', t.tombol);
    isi('startAgentError', '');
    isi('liveMaskedPreview', maskAgentName('Anonim'));
    const inp = document.getElementById('startAgentInput');
    inp.value = '';
    document.getElementById('btnStartAgent').disabled = false;
    gantiLayar('nama');
    aturLatar('polos');
    loadNextParticipantCode();
    setTimeout(() => inp.focus(), 60);
}

/** Pratinjau nomor peserta; nomor baru benar-benar dipesan saat klik Mulai. */
async function loadNextParticipantCode() {
    const el = document.getElementById('nextParticipantCode');
    if (!el) return;
    const hasil = await apiFetchJSON('/api/session/next-participant');
    const kode = hasil && hasil.data ? hasil.data.participant_code : null;
    el.textContent = kode || (hasil ? 'Kuota penuh' : '–');
}

/** Pemain keluar/refresh/tutup tab sebelum selesai -> nomor pesertanya dilepas di server. */
function cancelActiveSession() {
    if (!sessionId || sessionFinished) return;
    const sid = sessionId;
    sessionId = null;
    try {
        fetch(`/api/session/${encodeURIComponent(sid)}/cancel`, { method: 'POST', keepalive: true });
    } catch (e) { /* abaikan; sesi tetap kedaluwarsa sendiri setelah 1 jam */ }
}

function updateLiveMaskedPreview(val) {
    const prev = document.getElementById('liveMaskedPreview');
    if (prev) prev.textContent = maskAgentName(val || 'Anonim');
    const err = document.getElementById('startAgentError');
    if (err) err.textContent = '';
}

async function confirmStartAgentSession() {
    if (gameRequestBusy) return;
    const inp = document.getElementById('startAgentInput');
    const btn = document.getElementById('btnStartAgent');
    const err = document.getElementById('startAgentError');
    const rawVal = (inp ? inp.value.trim() : '').replace(/[<>"'&]/g, '');
    // Nama wajib diisi & minimal mengandung 1 huruf (bukan hanya angka/simbol)
    if (!/\p{L}/u.test(rawVal)) {
        if (err) err.textContent = TAMPILAN_SEMENTARA.nama.kosong;
        if (inp) inp.focus();
        return;
    }
    currentAgentRawName = rawVal;
    currentAgentMaskedName = maskAgentName(currentAgentRawName);

    // Nama disimpan hanya untuk mengisi otomatis form & dikirim saat menyimpan skor
    localStorage.setItem('filemate_agent_raw', currentAgentRawName);
    localStorage.setItem('filemate_agent_masked', currentAgentMaskedName);

    gameRequestBusy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan hari...'; }
    if (err) err.textContent = '';
    const hasil = await apiKirimJSON('/api/session/start', { username: currentAgentRawName });
    gameRequestBusy = false;

    if (!hasil.ok || !hasil.body.data) {
        if (btn) { btn.disabled = false; btn.textContent = TAMPILAN_SEMENTARA.nama.tombol; }
        // 409 = nomor peserta sudah mencapai 999 -> popup, admin harus reset jumlah peserta
        if (hasil.status === 409) {
            showParticipantLimitPopup(hasil.body.message);
            return;
        }
        if (err) err.textContent = hasil.body.message || 'Gagal memulai sesi. Pastikan server Python berjalan.';
        return;
    }

    const data = hasil.body.data;
    sessionId = data.session_id;
    sessionFinished = false;
    currentParticipantCode = data.participant_code || '';
    localStorage.setItem('filemate_session_id', sessionId);
    sessionScenarios = {};
    data.scenarios.forEach((scen, index) => {
        scen.files.forEach(f => { f.inspected = false; f.status = null; });
        sessionScenarios[index + 1] = scen;
    });
    setScore(data.current_score);
    startSessionTimer();
    mulaiProlog(() => switchScenario(1));
}

function showParticipantLimitPopup(pesan) {
    document.getElementById('modalTitle').textContent = 'Kuota peserta penuh';
    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.9rem; color: var(--text-secondary); line-height: 1.6;">
            <strong style="color: var(--danger-text);">${escapeHTML(pesan || 'Peserta sudah maksimal 999, harap reset jumlah peserta.')}</strong><br><br>
            Hubungi admin untuk menekan <strong>Reset Leaderboard</strong> di Menu Satgas. Reset ini menghapus semua skor di database dan mengembalikan nomor peserta dari nol (peserta-001). Setelah itu, coba mulai simulasi lagi.
        </p>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-color);">
            <button type="button" class="btn btn-ghost btn-sm" onclick="proceedNavigation('index.html')">Ke beranda</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="closeModal(); tampilkanLayarNama();">Coba lagi</button>
        </div>
    `;
    document.getElementById('modalBackdrop').classList.add('open');
}

// =========================================================
// PROLOG P1–P5
// =========================================================
const PROLOG_JEDA = 3200;
const PROLOG_KETIK = 35;
let prologTimer = null;

function adeganProlog(a) {
    const aset = '../tampilan/aset/peta/';
    // Teks utuh untuk pembaca layar; huruf yang belum diketik tetap memakan tempat supaya kotak tidak melebar-lebar
    const narasi = a.narasi ? `<p class="prolog-narasi${a.jenis === 'notifikasi' ? ' gelap' : ''}">
        <span class="ws-suara">${escapeHTML(a.narasi)}</span><span aria-hidden="true"><span class="ketik-isi"></span><span class="ketik-sisa">${escapeHTML(a.narasi)}</span></span></p>` : '';
    if (a.jenis === 'kamar') {
        return `<div class="adegan adegan-kamar${a.terang ? ' terang' : ''}">
            <img class="adegan-latar" src="${aset}kamar_pagi.svg" alt="Kamar tidur di pagi hari">
            <img class="prolog-hp${a.getar ? ' bergetar' : ''}" src="${aset}hp.png" alt="">
            ${a.getar ? '<i class="getar kiri" aria-hidden="true"></i><i class="getar kanan" aria-hidden="true"></i>' : ''}
            ${narasi}</div>`;
    }
    if (a.jenis === 'jadwal') {
        return `<div class="adegan adegan-jadwal">
            <h2>${escapeHTML(a.judul)}</h2>
            <ol>${a.kartu.map(k => `<li>
                <span class="jadwal-gambar${k.malam ? ' malam' : ''}"><img src="${aset}${k.gambar}" alt=""></span>
                <strong>${escapeHTML(k.jam)}</strong><span>${escapeHTML(k.teks)}</span></li>`).join('')}</ol></div>`;
    }
    const layar = a.jenis === 'alarm'
        ? `<p class="hp-jam">${escapeHTML(a.jam)}</p><p class="hp-hari">${escapeHTML(a.hari)}</p>
           <span class="hp-alarm">${escapeHTML(a.tombol)}</span>`
        : `<p class="hp-jam kecil">${escapeHTML(a.jam)}</p>
           <button type="button" class="hp-notif" data-lewati>
               <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect width="18" height="18" rx="4" fill="#1F3B73"/><path d="M4 6h10v6H4z M4 6l5 3.5L14 6" fill="none" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>
               <span><small>${escapeHTML(a.app)}</small>${escapeHTML(a.isi)}</span></button>`;
    return `<div class="adegan adegan-hp ${a.jenis}">
        <div class="hp-besar"><img src="${aset}hp.png" alt=""><div class="hp-besar-layar">${layar}</div></div>
        ${narasi}</div>`;
}

function mulaiProlog(selesai) {
    const adegan = TAMPILAN_SEMENTARA.prolog;
    const wadah = document.getElementById('prologAdegan');
    const lewati = document.getElementById('tombolLewati');
    let i = 0;
    let ketik = null;
    const hentikanKetik = () => { if (ketik) { clearTimeout(ketik.timer); ketik = null; } };
    const akhiri = () => {
        clearTimeout(prologTimer);
        hentikanKetik();
        wadah.innerHTML = '';
        wadah.onclick = lewati.onclick = null;
        selesai();
    };
    const maju = () => { i++; i < adegan.length ? tampil() : akhiri(); };
    const tungguLalu = () => { clearTimeout(prologTimer); prologTimer = setTimeout(maju, PROLOG_JEDA); };
    const ketikSemua = () => {
        if (!ketik) return;
        ketik.isi.textContent = ketik.teks.join('');
        ketik.sisa.textContent = '';
        hentikanKetik();
        tungguLalu();
    };
    const mulaiKetik = adeganBaru => {
        const isi = adeganBaru.querySelector('.ketik-isi');
        const sisa = adeganBaru.querySelector('.ketik-sisa');
        ketik = { isi, sisa, teks: Array.from(sisa.textContent), n: 0 };
        if (gerakDikurangi()) return ketikSemua();
        const langkah = () => {
            const k = ketik;
            k.n++;
            k.isi.textContent = k.teks.slice(0, k.n).join('');
            k.sisa.textContent = k.teks.slice(k.n).join('');
            if (k.n < k.teks.length) k.timer = setTimeout(langkah, PROLOG_KETIK);
            else { ketik = null; tungguLalu(); }
        };
        ketik.timer = setTimeout(langkah, 450);
    };
    const tampil = () => {
        const a = adegan[i];
        hentikanKetik();
        clearTimeout(prologTimer);
        // Adegan lama tetap di bawah sampai adegan baru selesai masuk
        [...wadah.children].slice(0, -1).forEach(el => el.remove());
        const lama = wadah.firstElementChild;
        if (lama && !gerakDikurangi()) {
            lama.classList.add('keluar');
            lama.setAttribute('aria-hidden', 'true');
            setTimeout(() => lama.remove(), 1000);
        } else if (lama) lama.remove();
        wadah.insertAdjacentHTML('beforeend', adeganProlog(a));
        const baru = wadah.lastElementChild;
        aturLatar(a.jenis === 'kamar' ? (a.terang ? 'prolog-kamar-terang' : 'prolog-kamar') : a.jenis === 'jadwal' ? 'polos' : 'prolog-hp');
        baru.querySelector('.ketik-isi') ? mulaiKetik(baru) : tungguLalu();
    };
    lewati.textContent = TAMPILAN_SEMENTARA.lewatiProlog;
    lewati.onclick = akhiri;
    // Klik pertama melengkapi narasi yang sedang diketik, klik berikutnya lanjut; notifikasi email di P5 langsung ke peta
    wadah.onclick = e => {
        if (e.target.closest('[data-lewati]')) return akhiri();
        ketik ? ketikSemua() : maju();
    };
    gantiLayar('prolog');
    tampil();
    lewati.focus({ preventScroll: true });
}

// =========================================================
// M0: MINTA HP DIPUTAR
// =========================================================
function initLayarPutar() {
    const t = TAMPILAN_SEMENTARA.putar;
    document.getElementById('putarJudul').textContent = t.judul;
    document.getElementById('putarTeks').textContent = t.teks;
    const tombol = document.getElementById('tombolPutar');
    tombol.textContent = t.tombol;
    // Pemain yang tetap tegak memakai tampilan sempit (daftar tempat), bukan peta lebar
    tombol.onclick = () => document.getElementById('sim').classList.add('putar-dilewati');
}

function confirmRestartSimulation(targetUrl = 'play.html') {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop) {
        isNavigatingIntentionally = true;
        window.location.href = targetUrl;
        return;
    }
    const closeBtn = document.getElementById('modalCloseBtn');
    if (closeBtn) closeBtn.style.display = '';

    const isLeaving = targetUrl !== 'play.html';
    document.getElementById('modalTitle').innerHTML = isLeaving ? `Tinggalkan Sesi Simulasi?` : `Mulai Ulang Sesi Simulasi?`;
    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55;">
            ${isLeaving
                ? `Sesi simulasi kamu sedang berjalan. Jika kamu keluar sekarang, progres dan skor pada sesi ini akan di-reset dari awal.`
                : `Skor sesi saat ini akan dikembalikan ke <strong>100 Pts</strong> dan urutan skenario beserta file akan diacak ulang.`}
        </p>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-color);">
            <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal()">Batal</button>
            <button type="button" class="btn ${isLeaving ? 'btn-danger' : 'btn-primary'} btn-sm" onclick="proceedNavigation('${escapeHTML(targetUrl)}')">
                ${isLeaving ? 'Ya, Keluar Sesi' : 'Ya, Mulai Ulang'}
            </button>
        </div>
    `;
    backdrop.classList.add('open');
}

function proceedNavigation(url) {
    isNavigatingIntentionally = true;
    window.location.href = url;
}

function initSandboxSession() {
    if (!document.getElementById('sim')) return;

    document.addEventListener('keydown', (e) => {
        if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))) {
            e.preventDefault();
            confirmRestartSimulation('play.html');
        }
    });

    // pagehide = keluar halaman (navigasi, refresh, tutup tab) -> batalkan sesi yang belum selesai
    window.addEventListener('pagehide', cancelActiveSession);

    window.addEventListener('beforeunload', (e) => {
        if (!isNavigatingIntentionally) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    document.getElementById('formNama').addEventListener('submit', e => {
        e.preventDefault();
        confirmStartAgentSession();
    });
    document.getElementById('startAgentInput').addEventListener('input', e => updateLiveMaskedPreview(e.target.value));
    initLayarPutar();
    tampilkanLayarNama();
}

function switchScenario(num) {
    activeStage = num;
    const c = sessionScenarios[num];

    // Ketiga kasus memakai workspace_<jenis>.js
    const ws = { chat: WorkspaceChat, email: WorkspaceEmail, browser: WorkspaceBrowser }[c.workspace.jenis];
    const panel = document.getElementById('workspacePanel');
    panel.classList.remove('ws-selesai', 'ws-baru');
    panel.dataset.jenis = c.workspace.jenis;
    panel.scrollTop = 0;
    document.getElementById('wsLayar').innerHTML = '';
    gantiLayar('kerja');
    const semua = Object.values(sessionScenarios);
    Peta.tampilkan(c, num, semua, () => ws.mulai(c, num, semua.length));
}

/** Layar antara saat bagian hari berganti; tempat baru disiapkan di belakangnya saat layar tertutup penuh. */
function transisiHari(dari, ke, ganti) {
    const t = TAMPILAN_SEMENTARA;
    const tujuan = t.tempat[ke.workspace.jenis];
    const el = document.createElement('div');
    el.className = 'transisi-hari';
    el.dataset.dari = t.tempat[dari.workspace.jenis].bagian;
    el.dataset.ke = tujuan.bagian;
    el.setAttribute('role', 'status');
    el.innerHTML = `<div class="th-langit"></div>
        <p class="th-judul">${escapeHTML(t.hari[tujuan.bagian])}</p><p class="th-waktu">${escapeHTML(tujuan.waktu)}</p>`;
    document.getElementById('sim').append(el);
    const tengah = gerakDikurangi() ? 0 : 700;
    setTimeout(ganti, tengah);
    setTimeout(() => el.remove(), gerakDikurangi() ? 900 : 1500);
}

/** Pemain wajib mengisi nama (= sesi dibuat di server) sebelum bisa berinteraksi. */
function ensureSessionStarted() {
    if (sessionId) return true;
    tampilkanLayarNama();
    return false;
}

function showHint() {
    if (!ensureSessionStarted()) return;
    withGameLock(async () => {
        const c = sessionScenarios[activeStage];
        // Penalti hint dihitung server 1x per kasus; membuka ulang tidak mengurangi skor lagi
        const sudahPernah = !!c.hint;
        if (!sudahPernah) {
            const data = await sessionRequest('hint', { scenario_id: c.id });
            if (!data) return;
            c.hint = { author: data.hint_author, text: data.hint_text };
            setScore(data.current_score);
        }
        document.getElementById('modalTitle').textContent = sudahPernah
            ? 'Bantuan Analis Satgas'
            : 'Bantuan Analis Satgas (-5 Pts)';
        document.getElementById('modalContent').innerHTML = `
            <div style="padding: 12px; background: var(--bg-subtle); border-radius: 8px; border-left: 3px solid var(--accent);">
                <div style="font-size: 0.78rem; color: var(--accent); font-weight: 700; margin-bottom: 4px;">
                    Pesan dari ${escapeHTML(c.hint.author)}:
                </div>
                <p style="font-size: 0.9rem;">"${escapeHTML(c.hint.text)}"</p>
            </div>
        `;
        document.getElementById('modalBackdrop').classList.add('open');
    });
}

/** Skor selalu berasal dari server (current_score), browser hanya menampilkan. */
function setScore(nilai) {
    currentScore = Math.max(0, Number(nilai) || 0);
    const elWs = document.getElementById('wsSkor');
    if (elWs) elWs.textContent = `Skor ${currentScore}`;
}

/** Menandai bagian yang berbeda dari dua teks. */
function tandaiBeda(asli, palsu) {
    let awal = 0, akhir = 0;
    while (awal < Math.min(asli.length, palsu.length) && asli[awal] === palsu[awal]) awal++;
    while (akhir < Math.min(asli.length, palsu.length) - awal && asli.at(-1 - akhir) === palsu.at(-1 - akhir)) akhir++;
    const potong = t => [t.slice(0, awal), t.slice(awal, t.length - akhir), t.slice(t.length - akhir)];
    const html = ([depan, beda, belakang]) => `${escapeHTML(depan)}${beda ? `<mark>${escapeHTML(beda)}</mark>` : ''}${escapeHTML(belakang)}`;
    const [x, y] = [potong(asli), potong(palsu)];
    const satuHuruf = x[1].length === 1 && y[1].length === 1 ? ` Huruf "${x[1]}" diganti "${y[1]}".` : '';
    return { asli: html(x), palsu: html(y), satuHuruf };
}

function buktiUtama({ asli, palsu, ket }) {
    const beda = tandaiBeda(asli[1], palsu[1]);
    return `<div class="bukti">
        <dl>
            <div><dt>${escapeHTML(asli[0])}</dt><dd>${beda.asli}</dd></div>
            <div><dt>${escapeHTML(palsu[0])}</dt><dd>${beda.palsu}</dd></div>
        </dl>
        <p>${escapeHTML(ket + beda.satuHuruf)}</p>
    </div>`;
}

function dampakSkor(kasus) {
    const jumlah = status => kasus.files.filter(f => f.status === status).length;
    const jebakan = jumlah('INFECTED'), aman = jumlah('FALSE_ALARM');
    const sebab = [];
    if (jebakan) sebab.push(`membuka ${jebakan} jebakan (-${jebakan * 15})`);
    if (aman) sebab.push(`menghapus ${aman} file aman (-${aman * 5})`);
    if (kasus.hint) sebab.push('memakai petunjuk (-5)');
    if (!sebab.length) return 'Skormu tidak berkurang di kasus ini.';
    const daftar = sebab.length > 1 ? `${sebab.slice(0, -1).join(', ')} dan ${sebab.at(-1)}` : sebab[0];
    return `Skormu berkurang karena ${daftar}.`;
}

/** Penutup kasus gaya Figma (Kpen/Hpen/Rpen), tampil di atas adegan dalam wadah. */
function tampilkanPenutupHari({ wadah, judul, teks, bahaya, signs, berita, lanjut }) {
    const t = TAMPILAN_SEMENTARA.penutupHari;
    const baris = Object.keys(NAMA_TANDA).map(nama => {
        const s = (signs && signs[nama]) || { found: 0, total: 0 };
        const [kelas, ikon, status] = !s.total ? ['na', 'n/a', 'Tidak berlaku']
            : s.found === s.total ? ['penuh', '✓', 'Sudah'] : s.found ? ['sebagian', '½', 'Sebagian'] : ['kosong', '–', 'Terlewat'];
        const ket = s.total ? `dicek di ${Number(s.found)} dari ${Number(s.total)} file` : t.tanpaKode;
        return `<li class="${kelas}"><span aria-hidden="true">${ikon}</span><strong>${NAMA_TANDA[nama]}<span class="ws-suara">: ${status}</span></strong><span>${escapeHTML(ket)}</span></li>`;
    }).join('');
    const kartuBerita = berita && /^https:\/\//.test(berita.url) ? `
        <div class="ph-berita">
            <h3>${escapeHTML(t.berita)}</h3>
            <p>${escapeHTML(berita.teks)}</p>
            <p class="ph-sumber">${escapeHTML(t.sumber)}: <a href="${escapeHTML(berita.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(berita.sumber)}</a></p>
        </div>` : '';
    wadah.insertAdjacentHTML('beforeend', `
        <div class="ph-latar">
            <section class="penutup-hari" role="dialog" aria-modal="true" aria-labelledby="phJudul">
                <h2 id="phJudul" tabindex="-1" class="${bahaya ? 'bahaya' : ''}">${escapeHTML(judul || 'Kasus selesai')}</h2>
                ${teks ? `<p class="ph-teks">${escapeHTML(teks)}</p>` : ''}
                <h3>${escapeHTML(t.tanda)}</h3>
                <ul class="ph-tanda">${baris}</ul>
                ${kartuBerita}
                <button type="button" class="btn btn-primary" data-aksi="lanjut-hari">${escapeHTML(lanjut)}</button>
            </section>
        </div>`);
    const kartu = wadah.querySelector('.penutup-hari');
    kartu.querySelector('[data-aksi="lanjut-hari"]').onclick = e => { e.stopPropagation(); nextScenario(); };
    document.getElementById('phJudul').focus({ preventScroll: true });
}

// Dipakai semua workspace; semua teks di-escape di sini. sudah === null berarti tanda tanpa label cek
function tampilkanPenutupKasus({ judul, bukti, signs, cerita, kelompok, tips, berita }) {
    const wadah = document.getElementById('wsPenutup');
    const kartuBerita = berita && /^https:\/\//.test(berita.url) ? `
        <h3>Ini pernah terjadi</h3>
        <p>${escapeHTML(berita.teks)} <a href="${escapeHTML(berita.url)}" target="_blank" rel="noopener noreferrer">Baca di ${escapeHTML(berita.sumber)}</a></p>
        <p class="penutup-catatan">Nama dan urutan waktu di simulasi ini disederhanakan.</p>` : '';
    wadah.innerHTML = `
        <h2 tabindex="-1" id="wsPenutupJudul">${escapeHTML(judul || 'Kasus selesai')}</h2>
        ${bukti ? buktiUtama(bukti) : ''}
        ${signs ? `<ul class="kotak-tanda" aria-label="Tanda yang kamu cek">${Object.keys(NAMA_TANDA).map(nama =>
            `<li><strong>${NAMA_TANDA[nama]}</strong>${statusTanda(signs[nama])}</li>`).join('')}</ul>` : ''}
        <p>${escapeHTML(dampakSkor(sessionScenarios[activeStage]))}</p>
        <details class="penutup-rincian">
            <summary>Lihat rincian</summary>
            <p>${cerita.filter(Boolean).map(escapeHTML).join(' ')}</p>
            ${kelompok.map(g => `
                <h3>${escapeHTML(g.judul || 'Tanda yang bisa kamu cek')}</h3>
                <ul class="tanda">${g.tanda.map(([tanya, fakta, sudah]) => `
                    <li><strong>${escapeHTML(tanya)}</strong><span>${escapeHTML(fakta)}</span>${sudah === null ? '' :
                        statusTanda({ found: sudah ? 1 : 0, total: 1 })}</li>`).join('')}
                </ul>`).join('')}
            ${tips ? `<h3>Di dunia nyata</h3><p>${escapeHTML(tips)}</p>` : ''}
            ${kartuBerita}
        </details>
        <button type="button" class="btn btn-primary" data-aksi="lanjut">Lanjut</button>`;
    wadah.onclick = e => { if (e.target.closest('[data-aksi="lanjut"]')) nextScenario(); };
    const panel = document.getElementById('workspacePanel');
    panel.classList.add('ws-selesai');
    panel.scrollTop = 0;
    document.getElementById('wsPenutupJudul').focus({ preventScroll: true });
}

function nextScenario() {
    if (!ensureSessionStarted()) return;
    const currentFiles = sessionScenarios[activeStage].files;
    const allAnswered = currentFiles.every(f => f.status !== undefined && f.status !== null);

    if (!allAnswered) {
        document.getElementById('modalTitle').textContent = 'Tindakan Belum Lengkap';
        document.getElementById('modalContent').innerHTML = `<p style="font-size: 0.9rem;">Selesaikan keputusan (<strong>Buka File</strong> atau <strong>Hapus File</strong>) pada seluruh file di folder ini sebelum lanjut!</p>`;
        document.getElementById('modalBackdrop').classList.add('open');
        return;
    }

    if (activeStage < 3) {
        if (document.querySelector('.transisi-hari')) return;
        const berikut = activeStage + 1;
        transisiHari(sessionScenarios[activeStage], sessionScenarios[berikut], () => switchScenario(berikut));
    } else {
        // Server menghitung skor akhir; result.js mengambilnya lewat /api/session/<sid>/result
        withGameLock(async () => {
            const btn = document.getElementById('btnNextStage');
            if (btn) btn.disabled = true;
            const data = await sessionRequest('finish');
            if (!data) {
                if (btn) btn.disabled = false;
                return;
            }
            clearInterval(sessionTimerInterval);
            sessionFinished = true;
            isNavigatingIntentionally = true;
            window.location.href = 'result.html';
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initSandboxSession();
});