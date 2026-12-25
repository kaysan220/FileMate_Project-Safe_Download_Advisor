/* =========================================================
   GAME.JS — Alur Lab Simulasi: nama (S0), prolog, peta, workspace, hasil

   Kunci jawaban & skor HANYA ada di server (/api/session/*):
     GET  /api/session/next-participant -> pratinjau nomor peserta di form nama
     POST /api/session/start            -> 3 skenario TANPA kunci jawaban + nomor peserta
     POST /api/session/<sid>/cancel     -> keluar sebelum selesai: nomor peserta dilepas
     POST /api/session/<sid>/inspect    -> bukti X-Ray 1 file (setelah diperiksa)
     POST /api/session/<sid>/report     -> laporan file tanpa menetapkan keputusan
     POST /api/session/<sid>/leave      -> menutup workspace aktif; file tanpa keputusan tetap netral
     POST /api/session/<sid>/decide     -> benar/salah, skor terbaru, ending kasus
     POST /api/session/<sid>/hint       -> teks hint (penalti dihitung server)
     POST /api/session/<sid>/finish     -> skor akhir (dibaca result.js)
   Browser hanya menampilkan hasil dari server.
   Teks umum dimuat dari endpoint baca-saja sebelum simulasi ditampilkan.
   ========================================================= */

let sessionId = null;
let sessionScenarios = {};
let teksUmum = null;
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
        showToastNotification(`<strong class="toast-judul bahaya">${escapeHTML(pesan)}</strong>`);
    }
    return null;
}

function showSessionExpired(pesan) {
    clearInterval(sessionTimerInterval);
    const closeBtn = document.getElementById('modalCloseBtn');
    if (closeBtn) closeBtn.style.display = 'none';
    document.getElementById('modalTitle').textContent = 'Sesi simulasi berakhir';
    document.getElementById('modalContent').innerHTML = `
        <p class="modal-teks">${escapeHTML(pesan)}</p>
        <p class="modal-teks">Sesi simulasi berlaku 1 jam dan hilang kalau server dinyalakan ulang. Silakan mulai sesi baru.</p>
        <div class="modal-aksi">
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
    const busyTarget = document.getElementById('workspacePanel') || document.getElementById('sim');
    if (busyTarget) busyTarget.setAttribute('aria-busy', 'true');
    try {
        return await fn();
    } finally {
        gameRequestBusy = false;
        if (busyTarget) busyTarget.removeAttribute('aria-busy');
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
    document.getElementById('hudHari').innerHTML = teksUmum.hari.map((h, i) =>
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
    const k = teksUmum.keluarSimulasi;
    if (await tanyaDialog({ judul: k.judul, teks: k.teks, batal: k.batal, ya: k.keluar })) {
        cancelActiveSession();
        proceedNavigation('index.html');
    }
}

// =========================================================
// S0: NAMA PANGGILAN
// =========================================================
function tampilkanLayarNama() {
    const t = teksUmum.nama;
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
    const inp = document.getElementById('startAgentInput');
    inp.value = '';
    updateLiveMaskedPreview('');
    gantiLayar('nama');
    aturLatar('nama');
    loadNextParticipantCode();
    setTimeout(() => inp.focus(), 60);
}

/** Pratinjau nomor peserta; nomor baru benar-benar dipesan saat klik Mulai. */
async function loadNextParticipantCode() {
    const el = document.getElementById('nextParticipantCode');
    if (!el) return;
    const hasil = await apiFetchJSON('/api/session/next-participant');
    const kode = hasil && hasil.data ? hasil.data.participant_code : null;
    kodePesertaBerikut = kode || (hasil ? 'Kuota penuh' : '–');
    updateLiveMaskedPreview(document.getElementById('startAgentInput').value);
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

let kodePesertaBerikut = '–';

/** Pratinjau berisi "—" dan tombol Mulai nonaktif selama kolom nama kosong. */
function updateLiveMaskedPreview(val) {
    const ada = (val || '').trim() !== '';
    document.getElementById('liveMaskedPreview').textContent = ada ? maskAgentName(val) : '—';
    document.getElementById('nextParticipantCode').textContent = ada ? kodePesertaBerikut : '—';
    document.getElementById('btnStartAgent').disabled = !ada || gameRequestBusy;
    document.getElementById('startAgentError').textContent = '';
}

function suaraNyala() {
    return window.Suara ? window.Suara.nyala() : false;
}
function aturTombolSuara() {
    const nyala = suaraNyala();
    const t = teksUmum.suara;
    document.querySelectorAll('[data-suara]').forEach(b => {
        b.setAttribute('aria-pressed', String(nyala));
        const teks = b.querySelector('.suara-teks');
        if (teks) teks.textContent = nyala ? t.nyala : t.mati;
    });
}
function tukarSuara() {
    if (window.Suara) window.Suara.aturNyala(!suaraNyala());
    aturTombolSuara();
}

async function confirmStartAgentSession() {
    if (gameRequestBusy) return;
    const inp = document.getElementById('startAgentInput');
    const btn = document.getElementById('btnStartAgent');
    const err = document.getElementById('startAgentError');
    const rawVal = (inp ? inp.value.trim() : '').replace(/[<>"'&]/g, '');
    // Nama wajib diisi & minimal mengandung 1 huruf (bukan hanya angka/simbol)
    if (!/\p{L}/u.test(rawVal)) {
        if (err) err.textContent = teksUmum.nama.kosong;
        if (inp) inp.focus();
        return;
    }
    currentAgentRawName = rawVal;
    currentAgentMaskedName = maskAgentName(currentAgentRawName);

    // Nama disimpan hanya untuk mengisi otomatis form & dikirim saat menyimpan skor
    localStorage.setItem('filemate_agent_raw', currentAgentRawName);
    localStorage.setItem('filemate_agent_masked', currentAgentMaskedName);

    if (window.Suara) window.Suara.buka();
    gameRequestBusy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan hari...'; }
    if (err) err.textContent = '';
    const hasil = await apiKirimJSON('/api/session/start', { username: currentAgentRawName });
    gameRequestBusy = false;

    if (!hasil.ok || !hasil.body.data) {
        if (btn) { btn.disabled = false; btn.textContent = teksUmum.nama.tombol; }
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
        <p class="modal-teks teks-bahaya">${escapeHTML(pesan || 'Peserta sudah maksimal 999, harap reset jumlah peserta.')}</p>
        <p class="modal-teks">Minta admin mengosongkan papan peringkat dari halaman maintainer. Langkah ini menghapus semua skor di database dan mengembalikan nomor peserta dari nol (peserta-001). Setelah itu, coba mulai simulasi lagi.</p>
        <div class="modal-aksi">
            <button type="button" class="btn btn-ghost btn-sm" onclick="proceedNavigation('index.html')">Ke beranda</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="closeModal(); tampilkanLayarNama();">Coba lagi</button>
        </div>
    `;
    document.getElementById('modalBackdrop').classList.add('open');
}

// =========================================================
// PROLOG P1–P6
// =========================================================
const PROLOG_JEDA = 1400;
const PROLOG_KETIK = 35;
const PROLOG_JEMBATAN = 1700;
let prologTimer = null;

function bunyi(nama, opsi) { if (window.Suara) window.Suara.putar(nama, opsi); }
function bunyiBerhenti(nama) { if (window.Suara) window.Suara.berhenti(nama); }

function adeganProlog(a) {
    const aset = '../tampilan/aset/peta/';
    const klik = a.lanjut === 'klik' ? `<span class="prolog-klik" aria-hidden="true">${escapeHTML(teksUmum.prologKlik)}</span>` : '';
    // Teks utuh untuk pembaca layar; huruf yang belum diketik tetap memakan tempat supaya kotak tidak melebar-lebar
    const isiNarasi = a.ketik === false
        ? `<span>${escapeHTML(a.narasi || '')}</span>`
        : `<span class="ws-suara">${escapeHTML(a.narasi || '')}</span><span aria-hidden="true"><span class="ketik-isi"></span><span class="ketik-sisa">${escapeHTML(a.narasi || '')}</span></span>`;
    const narasi = a.narasi ? `<p class="prolog-narasi${a.jenis === 'notifikasi' ? ' gelap' : ''}${a.atas ? ' atas' : ''}">
        <span class="narasi-teks">${isiNarasi}</span>${klik}</p>` : '';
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
                <strong>${escapeHTML(k.jam)}</strong><span>${escapeHTML(k.teks)}</span></li>`).join('')}</ol>
            ${klik}</div>`;
    }
    if (a.jenis === 'jembatan') {
        return `<div class="adegan adegan-jembatan">
            <svg class="jembatan-jam" viewBox="0 0 180 180" aria-hidden="true">
                <circle cx="90" cy="90" r="86" fill="none" stroke="#5E8E99" stroke-width="2" stroke-dasharray="3 7"/>
                <circle cx="90" cy="90" r="70" fill="#FFFFFF" stroke="#0A6985" stroke-width="5"/>
                <line class="jarum-jam" x1="90" y1="90" x2="90" y2="54" stroke="#1B2733" stroke-width="6" stroke-linecap="round"/>
                <line class="jarum-menit" x1="90" y1="90" x2="90" y2="34" stroke="#0A6985" stroke-width="4" stroke-linecap="round"/>
                <circle cx="90" cy="90" r="6" fill="#1B2733"/>
            </svg>
            <p class="jembatan-waktu">${escapeHTML(a.dari)} <span aria-label="sampai">→</span> ${escapeHTML(a.ke)}</p>
            ${narasi}</div>`;
    }
    const layar = a.jenis === 'alarm'
        ? `<p class="hp-label">${escapeHTML(a.label)}</p>
           <p class="hp-jam">${escapeHTML(a.jam)}</p><p class="hp-hari">${escapeHTML(a.hari)}</p>
           <div class="hp-aksi">
               ${a.tanpaTunda ? '' : `<button type="button" class="hp-tombol" data-aksi="tunda">${escapeHTML(a.tunda)}</button>`}
               <button type="button" class="hp-tombol utama" data-aksi="matikan">${escapeHTML(a.matikan)}</button>
           </div>`
        : `<p class="hp-jam kecil">${escapeHTML(a.jam)}</p>
           <button type="button" class="hp-notif" data-aksi="notif">
               <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect width="18" height="18" rx="4" fill="#1F3B73"/><path d="M4 6h10v6H4z M4 6l5 3.5L14 6" fill="none" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>
               <span><small>${escapeHTML(a.app)}</small>${escapeHTML(a.isi)}</span></button>
           <span class="hp-ajakan" aria-hidden="true">${escapeHTML(a.ajakan)}</span>`;
    return `<div class="adegan adegan-hp ${a.jenis}">
        <div class="hp-besar"><img src="${aset}hp.png" alt=""><div class="hp-besar-layar">${layar}</div></div>
        ${a.jenis === 'alarm' ? '<i class="getar-hp kiri" aria-hidden="true"></i><i class="getar-hp kanan" aria-hidden="true"></i>' : ''}
        ${narasi}</div>`;
}

function mulaiProlog(selesai) {
    const t = teksUmum;
    const adegan = t.prolog;
    const layarProlog = document.getElementById('layarProlog');
    const wadah = document.getElementById('prologAdegan');
    const lewati = document.getElementById('tombolLewati');
    const titik = document.getElementById('prologTitik');
    let i = 0;
    let a = null;
    let ketik = null;
    let sudahTunda = false;
    titik.innerHTML = adegan.map(() => '<li></li>').join('');
    const hentikanKetik = () => { if (ketik) { clearTimeout(ketik.timer); ketik = null; } };
    const akhiri = () => {
        clearTimeout(prologTimer);
        hentikanKetik();
        bunyiBerhenti('alarm');
        document.removeEventListener('keydown', tombolKunci);
        wadah.innerHTML = '';
        wadah.onclick = lewati.onclick = null;
        selesai();
    };
    const maju = () => { i++; i < adegan.length ? tampil(adegan[i]) : akhiri(); };
    // Teks selesai: adegan otomatis jalan sendiri, adegan klik menampilkan "Klik untuk lanjut"
    const teksSelesai = () => {
        clearTimeout(prologTimer);
        if (a.lanjut === 'otomatis') prologTimer = setTimeout(maju, a.jenis === 'jembatan' ? PROLOG_JEMBATAN : PROLOG_JEDA);
        if (a.lanjut === 'klik') wadah.lastElementChild.classList.add('siap-lanjut');
    };
    const ketikSemua = () => {
        if (!ketik) return;
        ketik.isi.textContent = ketik.teks.join('');
        ketik.sisa.textContent = '';
        hentikanKetik();
        teksSelesai();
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
            else { ketik = null; teksSelesai(); }
        };
        ketik.timer = setTimeout(langkah, 450);
    };
    const latarAdegan = x => x.jenis === 'kamar' ? (x.terang ? 'prolog-kamar-terang' : 'prolog-kamar')
        : x.jenis === 'jadwal' ? 'polos' : x.jenis === 'jembatan' ? 'prolog-jembatan' : 'prolog-hp';
    const tampil = adeganBaru => {
        a = adeganBaru;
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
        aturLatar(latarAdegan(a));
        [...titik.children].forEach((li, n) => li.classList.toggle('aktif', n === i));
        if (a.getar) bunyi('getar');
        if (a.jenis === 'alarm') bunyi('alarm', { ulang: true });
        if (a.jenis === 'notifikasi') bunyi('notif-email');
        // Adegan bertombol: fokus ke tombol utamanya; adegan lain: fokus ke panggung supaya Enter/Spasi jalan
        const utama = baru.querySelector('[data-aksi="matikan"], [data-aksi="notif"]');
        (utama || layarProlog).focus({ preventScroll: true });
        if (baru.querySelector('.ketik-isi')) mulaiKetik(baru);
        // Jadwal menunggu kartu terakhir selesai masuk sebelum menawarkan lanjut
        else prologTimer = setTimeout(teksSelesai, a.jenis === 'jadwal' && !gerakDikurangi() ? 900 : 0);
    };
    const lanjutKlik = () => {
        if (ketik) return ketikSemua();
        if (a.lanjut !== 'tombol') maju();
    };
    const aksi = nama => {
        if (nama === 'notif') return akhiri();
        bunyiBerhenti('alarm');
        if (nama === 'tunda' && !sudahTunda) {
            sudahTunda = true;
            tampil({ ...adegan[i], ...t.prologTunda, tanpaTunda: true, atas: true });
        } else if (nama === 'matikan') maju();
    };
    function tombolKunci(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('button, a, input, textarea, select')) return;
        if (document.getElementById('sim').dataset.layar !== 'prolog') return;
        e.preventDefault();
        lanjutKlik();
    }
    lewati.textContent = t.lewatiProlog;
    lewati.onclick = akhiri;
    // Klik saat teks diketik = teks langsung penuh; adegan bertombol hanya lanjut lewat tombolnya
    wadah.onclick = e => {
        const b = e.target.closest('[data-aksi]');
        if (b) return aksi(b.dataset.aksi);
        lanjutKlik();
    };
    document.addEventListener('keydown', tombolKunci);
    gantiLayar('prolog');
    tampil(adegan[0]);
}

// =========================================================
// M0: MINTA HP DIPUTAR
// =========================================================
function initLayarPutar() {
    const t = teksUmum.putar;
    document.getElementById('putarJudul').textContent = t.judul;
    document.getElementById('putarTeks').textContent = t.teks;
    const tombol = document.getElementById('tombolPutar');
    tombol.textContent = t.tombol;
    // Pemain yang tetap tegak memakai tampilan sempit (daftar tempat), bukan peta lebar
    tombol.onclick = () => document.getElementById('sim').classList.add('putar-dilewati');
}

async function confirmRestartSimulation(targetUrl = 'play.html') {
    if (!document.getElementById('dialogKeluar')) {
        proceedNavigation(targetUrl);
        return;
    }
    const k = targetUrl === 'play.html' ? teksUmum.mulaiUlang : teksUmum.keluarSimulasi;
    if (await tanyaDialog({ judul: k.judul, teks: k.teks, batal: k.batal, ya: k.keluar })) {
        proceedNavigation(targetUrl);
    }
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
    document.querySelectorAll('[data-suara]').forEach(b => b.addEventListener('click', tukarSuara));
    aturTombolSuara();
    initLayarPutar();
    tampilkanLayarNama();
}

function switchScenario(num) {
    activeStage = num;
    const c = sessionScenarios[num];

    // Ketiga kasus memakai workspace_<jenis>.js
    const ws = { chat: WorkspaceChat, email: WorkspaceEmail, browser: WorkspaceBrowser }[c.workspace.jenis];
    const panel = document.getElementById('workspacePanel');
    panel.classList.remove('ws-baru');
    panel.dataset.jenis = c.workspace.jenis;
    panel.scrollTop = 0;
    document.getElementById('wsLayar').innerHTML = '';
    gantiLayar('kerja');
    const semua = Object.values(sessionScenarios);
    Peta.tampilkan(c, num, semua, () => ws.mulai(c, num, semua.length));
}

/** Layar antara saat bagian hari berganti; tempat baru disiapkan di belakangnya saat layar tertutup penuh. */
function transisiHari(dari, ke, ganti) {
    const tujuan = TAMPILAN_UI.tempat[ke.workspace.jenis];
    const el = document.createElement('div');
    el.className = 'transisi-hari';
    el.dataset.dari = TAMPILAN_UI.tempat[dari.workspace.jenis].bagian;
    el.dataset.ke = tujuan.bagian;
    el.setAttribute('role', 'status');
    el.innerHTML = `<div class="th-langit"></div>
        <p class="th-judul">${escapeHTML(teksUmum.hari[tujuan.bagian])}</p><p class="th-waktu">${escapeHTML(ke.workspace.waktu.split(', ').pop())} · ${escapeHTML(ke.workspace.tempat.nama)}</p>`;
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
        document.getElementById('modalTitle').textContent = sudahPernah ? 'Petunjuk' : 'Petunjuk (−5 skor)';
        document.getElementById('modalContent').innerHTML = `
            <div class="petunjuk-kotak">
                <p class="petunjuk-dari">Pesan dari ${escapeHTML(c.hint.author)}</p>
                <p>${escapeHTML(c.hint.text)}</p>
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

/** Penutup kasus gaya Figma (Kpen/Hpen/Rpen), tampil di atas adegan dalam wadah. */
function tampilkanPenutupHari({ wadah, judul, teks, bahaya, signs, berita, filemate, lanjut }) {
    const t = teksUmum.penutupHari;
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
    const fm = filemate && Array.isArray(filemate.checks) ? filemate : null;
    const namaAturan = t.filemate.aturan;
    const cocok = fm ? fm.checks.filter(c => c.status === 'cocok')
        .map(c => `${namaAturan[c.rule] || c.rule} (${Number(c.weight)})`).join(' · ') : '';
    const lainnya = fm ? fm.checks.filter(c => c.status !== 'cocok')
        .map(c => `${namaAturan[c.rule] || c.rule}: ${c.reason}`).join(' · ') : '';
    const kotakFileMate = fm ? `
        <div class="ph-filemate">
            <p class="ph-fm-kepala"><strong>${escapeHTML(t.filemate.judul)}</strong><span class="ph-fm-risiko ${fm.risk_category.toLowerCase()}">${escapeHTML(t.filemate.risiko[fm.risk_category])} · ${Number(fm.risk_score)}</span></p>
            <p class="ph-fm-file">${escapeHTML(fm.file)}</p>
            <p class="ph-fm-cocok">${escapeHTML(t.filemate.cocok)}: ${escapeHTML(cocok || 'Tidak ada')} · ${escapeHTML(lainnya || 'Semua tanda cocok')}</p>
            <p class="ph-fm-contoh">${escapeHTML(t.filemate.penjelasan)}: ${escapeHTML(fm.checks.map(c => c.reason).join(' '))}</p>
        </div>` : '';
    wadah.insertAdjacentHTML('beforeend', `
        <div class="ph-latar">
            <section class="penutup-hari" role="dialog" aria-modal="true" aria-labelledby="phJudul">
                <h2 id="phJudul" tabindex="-1" class="${bahaya ? 'bahaya' : ''}">${escapeHTML(judul || 'Kasus selesai')}</h2>
                ${teks ? `<p class="ph-teks">${escapeHTML(teks)}</p>` : ''}
                <h3>${escapeHTML(t.tanda)}</h3>
                <ul class="ph-tanda">${baris}</ul>
                ${kotakFileMate}
                ${kartuBerita}
                <button type="button" class="btn btn-primary" data-aksi="lanjut-hari">${escapeHTML(lanjut)}</button>
            </section>
        </div>`);
    const kartu = wadah.querySelector('.penutup-hari');
    kartu.querySelector('[data-aksi="lanjut-hari"]').onclick = e => { e.stopPropagation(); nextScenario(); };
    document.getElementById('phJudul').focus({ preventScroll: true });
    bunyi('ting');
}

function nextScenario() {
    if (!ensureSessionStarted()) return;
    const currentFiles = sessionScenarios[activeStage].files;
    const allAnswered = currentFiles.every(f => f.status !== undefined && f.status !== null);

    if (!allAnswered) {
        document.getElementById('modalTitle').textContent = 'Masih ada file yang belum diputuskan';
        document.getElementById('modalContent').innerHTML = `<p class="modal-teks">Putuskan dulu semua file di tempat ini, dibuka atau dihapus, sebelum lanjut.</p>`;
        document.getElementById('modalBackdrop').classList.add('open');
        return;
    }

    if (activeStage < 3) {
        if (document.querySelector('.transisi-hari')) return;
        const berikut = activeStage + 1;
        transisiHari(sessionScenarios[activeStage], sessionScenarios[berikut], () => switchScenario(berikut));
    } else {
        if (sessionFinished) return;
        // Server menghitung skor akhir; result.js mengambilnya lewat /api/session/<sid>/result
        withGameLock(async () => {
            const data = await sessionRequest('finish');
            if (!data) return;
            clearInterval(sessionTimerInterval);
            sessionFinished = true;
            isNavigatingIntentionally = true;
            const t = teksUmum.selesai;
            const el = document.createElement('div');
            el.className = 'hari-selesai';
            el.setAttribute('role', 'status');
            el.innerHTML = `<p class="hs-judul">${escapeHTML(t.judul)}</p><p class="hs-teks">${escapeHTML(t.teks)}</p>`;
            document.getElementById('sim').append(el);
            bunyi('ting');
            setTimeout(() => { window.location.href = 'result.html'; }, gerakDikurangi() ? 900 : 1800);
        });
    }
}

async function muatTeksUmum() {
    const sim = document.getElementById('sim');
    const status = document.getElementById('simLoading');
    try {
        const response = await fetch('/api/simulation/texts', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (body.status !== 'ok' || !body.data) throw new Error('Respons teks umum tidak valid.');
        teksUmum = body.data;
        status.hidden = true;
        sim.hidden = false;
        initSandboxSession();
    } catch (error) {
        console.error('Teks simulasi gagal dimuat.', error);
        status.setAttribute('role', 'alert');
        status.textContent = 'Teks simulasi gagal dimuat. Periksa server, lalu muat ulang halaman.';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('sim')) muatTeksUmum();
});