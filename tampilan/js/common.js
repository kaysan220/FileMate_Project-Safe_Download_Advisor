/* =========================================================
   COMMON.JS — Dipakai SEMUA halaman
   - escapeHTML (wajib sebelum memasukkan data ke DOM)
   - Tema terang/gelap, konfirmasi keluar dari play.html, toast
   - Modal profil tim (data dari team_data.js) & closeModal
   Kode khusus halaman ada di dashboard.js, guide.js, forensic_desk.js.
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

function openTeamCredits() {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop || typeof SATGAS_TEAM === 'undefined') return;

    document.getElementById('modalTitle').innerHTML = `
        <span style="display:inline-flex;align-items:center;gap:8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Profil Tim Pengembang — Satgas Salah Download
        </span>
    `;
    let cardsHtml = '';
    SATGAS_TEAM.forEach(m => {
        const cleanIg = (m.instagram || '').replace('@', '');
        cardsHtml += `
            <div class="member-card">
                <span class="role-badge">${escapeHTML(m.badge)}</span>
                <strong style="display: block; font-size: 0.96rem;">${escapeHTML(m.name)}</strong>
                <a href="https://instagram.com/${encodeURIComponent(cleanIg)}" target="_blank" rel="noopener noreferrer" class="mono" style="font-size: 0.78rem; color: var(--accent); text-decoration: none; display: inline-block; margin-top: 2px;">
                    Instagram: ${escapeHTML(m.instagram)} &nearr;
                </a>
                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 6px;">${escapeHTML(m.specialty)}</p>
            </div>
        `;
    });

    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.88rem; color: var(--text-secondary);">
            Aplikasi <strong>FileMate (Safe Download Advisor)</strong> dirancang oleh <strong>Kelompok 6</strong> sebagai Mini PBL Program Studi Rekayasa Keamanan Siber Politeknik Negeri Batam.
        </p>
        <div class="team-grid">${cardsHtml}</div>
    `;
    backdrop.classList.add('open');
}

function closeModal() {
    const backdrop = document.getElementById('modalBackdrop');
    if (!backdrop) return;
    backdrop.classList.remove('open');
    // Password menu Satgas tidak boleh tertinggal di kolom tersembunyi (lihat admin.js)
    backdrop.querySelectorAll('.pin-input-clean').forEach(el => { el.value = ''; });
}

// Tanda per aturan dari server, dipakai penutup kasus dan halaman hasil
const NAMA_TANDA = { sumber: 'Sumber', jenis: 'Jenis file', checksum: 'Kode file' };

function statusTanda({ found, total }) {
    if (!total) return '<span class="status-tanda"><i class="titik netral" aria-hidden="true"></i>Tidak berlaku</span>';
    const sudah = found === total;
    const rinci = !sudah && total > 1 ? `<small>${Number(found)} dari ${Number(total)} dicek</small>` : '';
    return `<span class="status-tanda"><i class="titik ${sudah ? 'benar' : 'lewat'}" aria-hidden="true"></i>${sudah ? 'Sudah' : 'Terlewat'}</span>${rinci}`;
}

document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    guardNavbarOnPlay();
});
