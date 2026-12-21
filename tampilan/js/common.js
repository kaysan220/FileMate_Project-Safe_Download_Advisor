/* =========================================================
   COMMON.JS — Dipakai SEMUA halaman
   - escapeHTML (wajib sebelum memasukkan data ke DOM)
   - Tema terang/gelap, tombol Dashboard di navbar, toast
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

function getThemeButtonHTML(theme) {
    if (theme === 'dark') {
        return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg> Light`;
    }
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> Dark`;
}

function initTheme() {
    const saved = localStorage.getItem('filemate_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    const btn = document.getElementById('themeToggle');
    if (btn) btn.innerHTML = getThemeButtonHTML(saved);
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('filemate_theme', next);
    const btn = document.getElementById('themeToggle');
    if (btn) btn.innerHTML = getThemeButtonHTML(next);
}

function ensureDashboardNavButton() {
    const navActions = document.querySelector('.nav-actions');
    if (!navActions) return;

    const currentPath = window.location.pathname.toLowerCase();
    const isDashboard = currentPath.endsWith('dashboard.html');
    const hasDashLink = Array.from(navActions.querySelectorAll('a')).some(a =>
        (a.getAttribute('href') || '').includes('dashboard.html')
    );

    if (!isDashboard && !hasDashLink) {
        const dashBtn = document.createElement('a');
        dashBtn.href = 'dashboard.html';
        dashBtn.className = 'btn btn-ghost btn-sm';
        dashBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> Dashboard`;

        if (currentPath.endsWith('play.html')) {
            dashBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof confirmRestartSimulation === 'function') {
                    confirmRestartSimulation('dashboard.html');
                } else {
                    window.location.href = 'dashboard.html';
                }
            });
        }
        navActions.insertBefore(dashBtn, navActions.firstChild);
    }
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
    ensureDashboardNavButton();
});
