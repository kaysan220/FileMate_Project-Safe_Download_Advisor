/* =========================================================
   DASHBOARD.JS — Khusus page/dashboard.html
   - Animasi scroll reveal
   - Hero split X-Ray curtain (switchHeroEvidence dipanggil dari HTML)
   - Statistik dashboard dari GET /api/dashboard-stats (server mati -> "–")
   Butuh: common.js (escapeHTML), api.js (apiFetchJSON)
   ========================================================= */

// =========================================================
// 0A. ANIMASI SCROLL REVEAL OTOMATIS PADA DASHBOARD.HTML
// =========================================================
function initDashboardScrollReveal() {
    if (!document.querySelector('.dash-hero')) return;

    const singleTargets = document.querySelectorAll(
        '.dash-hero > div:first-child, .hero-dossier-card, .dash-section-label, .dash-section-title, .dash-prose, .dash-firewall'
    );
    singleTargets.forEach((el, idx) => {
        el.classList.add('scroll-reveal-init');
        if (idx < 2) el.style.transitionDelay = `${idx * 90}ms`;
    });

    document.querySelectorAll('#dashStats .stat-tile').forEach((tile, idx) => {
        tile.classList.add('scroll-reveal-init');
        tile.style.transitionDelay = `${idx * 70}ms`;
    });

    document.querySelectorAll('.dash-cards').forEach(group => {
        group.querySelectorAll('.dash-card').forEach((card, idx) => {
            card.classList.add('scroll-reveal-init');
            card.style.transitionDelay = `${idx * 95}ms`;
        });
    });

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('scroll-reveal-visible');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.14, rootMargin: '0px 0px -30px 0px' });

    document.querySelectorAll('.scroll-reveal-init').forEach(el => observer.observe(el));
}

// =========================================================
// 0B. HERO INTERACTIVE SPLIT-X-RAY CURTAIN (dashboard.html)
// =========================================================
const HERO_EVIDENCE_CASES = [
    {
        outerTitle: 'PDF DOCUMENT',
        outerFile: 'Kontrak_Magang_2026.pdf',
        outerSub: 'Lampiran Email HRD (Tampak Normal)',
        innerHeader: 'DISGUISE: 4D 5A (PE32 .EXE)',
        innerPayload: 'REAL NAME: Kontrak_Magang_2026.pdf.exe',
        stamp: 'DISGUISE DETECTED',
        metaOuter: 'Kontrak_Magang.pdf',
        metaInner: '4D 5A (PE32 .EXE)',
        metaPerm: '-rwxr-xr-x'
    },
    {
        outerTitle: 'ZIP ARCHIVE',
        outerFile: 'Patch_Update_v2.zip',
        outerSub: 'Ukuran & Nama Identik dengan Rilis Resmi',
        innerHeader: 'SHA-256 MISMATCH (TAMPERED)',
        innerPayload: 'PAYLOAD: Trojan Stealer Injected',
        stamp: 'SEAL CORRUPTED',
        metaOuter: 'Patch_Update_v2.zip',
        metaInner: 'SHA-256 MISMATCH',
        metaPerm: '-rw-r--r--'
    },
    {
        outerTitle: 'JPEG IMAGE',
        outerFile: 'Denah_Ruangan_Kantor.jpg',
        outerSub: 'Foto Lampiran Grup Kelas / Kantor',
        innerHeader: 'BINARY HEADER: 4D 5A (MZ EXEC)',
        innerPayload: 'ALERT: Malware Berkedok Gambar .JPG',
        stamp: 'PAYLOAD DETECTED',
        metaOuter: 'Denah_Ruangan.jpg',
        metaInner: '4D 5A (MZ EXEC)',
        metaPerm: '-rwxr-xr-x'
    }
];

let currentHeroSplitPct = 75;

function updateHeroStampBySplit(splitPct) {
    const stampEl = document.getElementById('heroDossierStamp');
    if (!stampEl) return;
    if (splitPct <= 50) {
        stampEl.classList.add('stamped');
    } else {
        stampEl.classList.remove('stamped');
    }
}

function switchHeroEvidence(index) {
    const stage = document.getElementById('heroCurtainStage');
    if (!stage) return;
    const item = HERO_EVIDENCE_CASES[index] || HERO_EVIDENCE_CASES[0];

    document.querySelectorAll('.ev-tab').forEach((btn, idx) => {
        btn.classList.toggle('active', idx === index);
    });

    const normalEl = document.getElementById('heroLayerNormal');
    const xrayEl = document.getElementById('heroLayerXray');
    const stampEl = document.getElementById('heroDossierStamp');

    if (normalEl) {
        normalEl.innerHTML = `
            <svg width="360" height="190" viewBox="0 0 360 190" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="34" y="14" width="292" height="162" rx="6" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2"/>
                <rect x="52" y="30" width="135" height="22" rx="4" fill="#0F172A"/>
                <text x="62" y="45" fill="#38BDF8" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${escapeHTML(item.outerTitle)}</text>
                <rect x="52" y="64" width="210" height="8" rx="4" fill="#94A3B8"/>
                <rect x="52" y="80" width="175" height="8" rx="4" fill="#CBD5E1"/>
                <rect x="52" y="96" width="235" height="8" rx="4" fill="#CBD5E1"/>
                <rect x="52" y="122" width="256" height="36" rx="4" fill="#F8FAFC" stroke="#CBD5E1"/>
                <text x="62" y="139" fill="#0F172A" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${escapeHTML(item.outerFile)}</text>
                <text x="62" y="152" fill="#64748B" font-family="Inter, sans-serif" font-size="9">${escapeHTML(item.outerSub)}</text>
            </svg>
        `;
    }

    if (xrayEl) {
        xrayEl.innerHTML = `
            <svg width="360" height="190" viewBox="0 0 360 190" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="34" y="14" width="292" height="162" rx="6" fill="#140408" stroke="#EF4444" stroke-width="2" stroke-dasharray="6 4"/>
                <path d="M48 45H120L140 65H220L240 45H310" stroke="#DC2626" stroke-width="1.6" opacity="0.7"/>
                <path d="M48 145H110L135 120H230L250 145H310" stroke="#DC2626" stroke-width="1.6" opacity="0.7"/>
                <rect x="146" y="58" width="68" height="68" rx="8" fill="#450A0A" stroke="#F87171" stroke-width="2"/>
                <polygon points="180,68 200,106 160,106" fill="none" stroke="#F87171" stroke-width="2"/>
                <line x1="180" y1="82" x2="180" y2="95" stroke="#F87171" stroke-width="2.2"/>
                <circle cx="180" cy="101" r="2" fill="#F87171"/>
                <rect x="48" y="24" width="264" height="22" rx="4" fill="rgba(220,38,38,0.22)"/>
                <text x="58" y="39" fill="#FCA5A5" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${escapeHTML(item.innerHeader)}</text>
                <rect x="48" y="140" width="264" height="22" rx="4" fill="rgba(220,38,38,0.25)"/>
                <text x="58" y="155" fill="#F87171" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700">${escapeHTML(item.innerPayload)}</text>
            </svg>
        `;
    }

    if (stampEl) stampEl.textContent = item.stamp;
    const mOut = document.getElementById('heroMetaOuter');
    const mIn = document.getElementById('heroMetaInner');
    const mPerm = document.getElementById('heroMetaPerm');
    if (mOut) mOut.textContent = item.metaOuter;
    if (mIn) mIn.textContent = item.metaInner;
    if (mPerm) mPerm.textContent = item.metaPerm;

    updateHeroStampBySplit(currentHeroSplitPct);
}

function initHeroSplitCurtain() {
    const stage = document.getElementById('heroCurtainStage');
    if (!stage) return;

    currentHeroSplitPct = 75;
    stage.style.setProperty('--split-pos', '75%');
    switchHeroEvidence(0);

    const updateSplit = (clientX) => {
        const rect = stage.getBoundingClientRect();
        const pct = Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100));
        currentHeroSplitPct = pct;
        stage.style.setProperty('--split-pos', `${pct.toFixed(1)}%`);
        updateHeroStampBySplit(pct);
    };

    stage.addEventListener('pointermove', (e) => updateSplit(e.clientX));
    stage.addEventListener('pointerdown', (e) => updateSplit(e.clientX));
}

// =========================================================
// STATISTIK DASHBOARD
// =========================================================
function hitungStatistikLokal() {
    // Bank soal & skor hanya ada di server -> semua angka tampil "–" jika server mati
    return {
        total_skenario: '–',
        total_file: '–',
        total_malware: '–',
        total_aman: '–',
        total_sesi: '–',
        rata_rata_skor: '–'
    };
}

function animateCounterValue(id, targetVal) {
    const el = document.getElementById(id);
    if (!el) return;
    if (targetVal === '–' || isNaN(Number(targetVal))) {
        el.textContent = targetVal;
        return;
    }
    const finalNum = Number(targetVal);
    let current = 0;
    const step = Math.max(1, Math.ceil(finalNum / 16));
    const timer = setInterval(() => {
        current += step;
        if (current >= finalNum) {
            el.textContent = finalNum;
            clearInterval(timer);
        } else {
            el.textContent = current;
        }
    }, 30);
}

function tampilkanStatistik(st) {
    animateCounterValue('statSkenario', st.total_skenario);
    animateCounterValue('statFile', st.total_file);
    animateCounterValue('statMalware', st.total_malware);
    animateCounterValue('statAman', st.total_aman);
    animateCounterValue('statSesi', st.total_sesi);
    animateCounterValue('statRataSkor', st.total_sesi ? st.rata_rata_skor : '–');
}

async function renderDashboardStats() {
    const statsEl = document.getElementById('dashStats');
    if (!statsEl) return;

    let finalStats = hitungStatistikLokal();
    if (typeof apiFetchJSON === 'function') {
        const remoteStats = await apiFetchJSON('/api/dashboard-stats');
        if (remoteStats) finalStats = remoteStats;
    }

    let counted = false;
    const obs = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && !counted) {
            counted = true;
            tampilkanStatistik(finalStats);
            obs.disconnect();
        }
    }, { threshold: 0.2 });
    obs.observe(statsEl);
}

document.addEventListener('DOMContentLoaded', () => {
    initDashboardScrollReveal();
    renderDashboardStats();
    initHeroSplitCurtain();
});
