/* =========================================================
   COMMON.JS — Dipakai SEMUA halaman
   - escapeHTML (wajib sebelum memasukkan data ke DOM)
   - Tema terang/gelap, konfirmasi keluar dari play.html, toast
   - Modal profil tim (data dari team_data.js) & closeModal
   Kode khusus halaman ada di guide.js, inspector.js, leaderboard.js, game.js.
   ========================================================= */

function escapeHTML(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

const THEME_KEY = 'filemate_theme';
const SUN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

function getSavedTheme() {
    try {
        const t = localStorage.getItem(THEME_KEY);
        return t === 'light' || t === 'dark' ? t : null;
    } catch (e) {
        return null;
    }
}

function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('themeToggle');
    if (!btn) return;
    const dark = theme === 'dark';
    btn.innerHTML = `${dark ? MOON_ICON : SUN_ICON}<span>${dark ? 'Gelap' : 'Terang'}</span>`;
    btn.setAttribute('aria-label', `Tema ${dark ? 'gelap' : 'terang'}. Ganti ke tema ${dark ? 'terang' : 'gelap'}`);
}

function initTheme() {
    applyTheme(getSavedTheme() || getSystemTheme());
    if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
            if (!getSavedTheme()) applyTheme(getSystemTheme());
        });
    }
}

function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* mode privat */ }
}

// Keluar dari play.html lewat navbar harus dikonfirmasi dulu, supaya sesi tidak hilang tanpa sengaja
function guardNavbarOnPlay() {
    if (!window.location.pathname.toLowerCase().endsWith('play.html')) return;
    document.querySelectorAll('.navbar a[href]').forEach(a => {
        const href = a.getAttribute('href');
        if (href === 'play.html') return;
        a.addEventListener('click', (e) => {
            if (typeof confirmRestartSimulation !== 'function') return;
            e.preventDefault();
            confirmRestartSimulation(href);
        });
    });
}

let toastTimer = null;
function showToastNotification(htmlMessage) {
    let toast = document.getElementById('filemateToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'filemateToast';
        toast.className = 'toast-notify';
        document.body.appendChild(toast);
    }
    toast.innerHTML = htmlMessage;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, 4000);
}

const WARNA_PERAN = ['accent', 'safe', 'warning', 'ungu'];
let pembukaModal = null;

function openTeamCredits() {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop || typeof SATGAS_TEAM === 'undefined') return;

    pembukaModal = document.activeElement;
    document.getElementById('modalCard').classList.add('modal-tim');
    document.getElementById('modalTitle').innerHTML = `
        <span class="judul-tim">
            <img src="../tampilan/aset/logo/logo-transparency.png" alt="" width="34" height="40">
            <span>Tim Satgas Salah Download
                <small>Kelompok 6 · Mini PBL Rekayasa Keamanan Siber, Politeknik Negeri Batam</small>
            </span>
        </span>
    `;
    const cardsHtml = SATGAS_TEAM.map(m => {
        const cleanIg = (m.instagram || '').replace('@', '');
        const warna = WARNA_PERAN.includes(m.warna) ? m.warna : 'accent';
        return `
            <div class="member-card">
                <strong>${escapeHTML(m.name)}</strong>
                <span class="peran ${warna}">${escapeHTML(m.badge)}</span>
                <a class="ig-pill" href="https://instagram.com/${encodeURIComponent(cleanIg)}" target="_blank" rel="noopener noreferrer">Instagram ${escapeHTML(m.instagram)}<span class="sr-only"> (tab baru)</span></a>
                <p>${escapeHTML(m.specialty)}</p>
            </div>
        `;
    }).join('');

    document.getElementById('modalContent').innerHTML = `
        <p class="tim-intro">FileMate (Safe Download Advisor) dirancang dan dibangun oleh empat anggota berikut.</p>
        <div class="team-grid">${cardsHtml}</div>
        <p class="catatan-tim">Dibuat untuk tugas kuliah. Semua skenario dan data di FileMate adalah dummy.</p>
    `;
    backdrop.classList.add('open');
    const tutup = backdrop.querySelector('.tombol-tutup');
    if (tutup) tutup.focus();
}

function closeModal() {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop) return;
    backdrop.classList.remove('open');
    const card = document.getElementById('modalCard');
    if (card) card.classList.remove('modal-tim');
    // Password menu Satgas tidak boleh tertinggal di kolom tersembunyi (lihat admin.js)
    backdrop.querySelectorAll('.pin-input-clean').forEach(el => { el.value = ''; });
    if (pembukaModal && document.contains(pembukaModal)) pembukaModal.focus();
    pembukaModal = null;
}

// Esc hanya menutup modal yang tombol tutupnya tampil; modal wajib di play.html menyembunyikannya
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const backdrop = document.getElementById('modalBackdrop');
    const tutup = backdrop && backdrop.querySelector('.tombol-tutup');
    if (backdrop && backdrop.classList.contains('open') && tutup && tutup.offsetParent !== null) closeModal();
});

// Tanda per aturan dari server, dipakai penutup kasus dan halaman hasil
const NAMA_TANDA = { sumber: 'Sumber', jenis: 'Jenis file', checksum: 'Kode file' };

// Bagian besar bertanda data-muncul tampil sekali saat pertama kali digulir ke layar
function initMunculGulir() {
    const daftar = document.querySelectorAll('[data-muncul]');
    if (!daftar.length || !('IntersectionObserver' in window)
        || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pengamat = new IntersectionObserver(entri => entri.forEach(e => {
        if (!e.isIntersecting) return;
        e.target.classList.add('scroll-reveal-visible');
        pengamat.unobserve(e.target);
    }), { rootMargin: '0px 0px -10% 0px' });
    daftar.forEach(el => { el.classList.add('scroll-reveal-init'); pengamat.observe(el); });
}

document.addEventListener('DOMContentLoaded', () => {
    initMunculGulir();
    initTheme();
    guardNavbarOnPlay();
});
