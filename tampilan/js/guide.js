/* =========================================================
   GUIDE.JS — Khusus page/guide.html
   - Tab OS (switchGuideOS) & salin perintah (copyGuideCommand), dipanggil dari HTML
   - Command builder: argumen perintah mengikuti nama file pengguna
   - Animasi scroll reveal kartu panduan & tabel magic bytes
   Butuh: common.js (escapeHTML, showToastNotification)
   ========================================================= */

// =========================================================
// 3. MULTI-OS TAB SWITCHER, COMMAND GENERATOR, & GUIDE ANIMATIONS (guide.html)
// =========================================================
let currentCustomGuideFile = '';

function triggerGuideArgFlash() {
    document.querySelectorAll('.os-pane.active .cmd-arg').forEach(el => {
        el.classList.remove('arg-flash-active');
        void el.offsetWidth;
        el.classList.add('arg-flash-active');
    });
}

function switchGuideOS(osKey) {
    document.querySelectorAll('.os-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-os') === osKey);
    });
    document.querySelectorAll('.os-pane').forEach(pane => {
        pane.classList.toggle('active', pane.getAttribute('data-os-pane') === osKey);
    });
    triggerGuideArgFlash();
}

function copyGuideCommand(cmdText, targetFileExample) {
    let finalCmd = cmdText;
    if (currentCustomGuideFile && targetFileExample) {
        const formattedFile = currentCustomGuideFile.includes(' ')
            ? `"${currentCustomGuideFile}"`
            : currentCustomGuideFile;
        const winFormattedFile = currentCustomGuideFile.includes(' ')
            ? `".\\${currentCustomGuideFile}"`
            : `.\\${currentCustomGuideFile}`;

        if (targetFileExample.startsWith('.\\')) {
            finalCmd = cmdText.split(targetFileExample).join(winFormattedFile);
        } else {
            finalCmd = cmdText.split(targetFileExample).join(formattedFile);
        }
    }

    navigator.clipboard.writeText(finalCmd);

    if (typeof event !== 'undefined' && event && event.currentTarget) {
        const btn = event.currentTarget;
        if (!btn.getAttribute('data-orig-label')) {
            btn.setAttribute('data-orig-label', btn.innerHTML);
        }
        btn.classList.add('copied-active');
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Tersalin`;
        setTimeout(() => {
            btn.classList.remove('copied-active');
            btn.innerHTML = btn.getAttribute('data-orig-label') || 'Salin';
        }, 1400);
    }

    if (currentCustomGuideFile && targetFileExample) {
        showToastNotification(`
            <strong style="color: var(--safe); display: block; margin-bottom: 2px;">Perintah Kustom Disalin ke Clipboard</strong>
            <span style="color: var(--text-secondary);">Menggunakan target file: <code class="mono" style="color: var(--text-primary);">${escapeHTML(currentCustomGuideFile)}</code></span>
        `);
    } else if (targetFileExample) {
        showToastNotification(`
            <strong style="color: var(--accent); display: block; margin-bottom: 2px;">Perintah disalin ke clipboard</strong>
            <span style="color: var(--text-secondary);">Ganti argumen <code class="mono" style="color: var(--text-primary);">${escapeHTML(targetFileExample)}</code> atau gunakan <strong>Command Builder</strong> di bagian atas halaman.</span>
        `);
    } else {
        showToastNotification(`
            <strong style="color: var(--accent); display: block; margin-bottom: 2px;">Perintah disalin ke clipboard</strong>
            <span style="color: var(--text-secondary);">Siap dijalankan pada terminal di direktori target.</span>
        `);
    }
}

function initGuideCommandGenerator() {
    const firstGuideCard = document.querySelector('.guide-card');
    if (!firstGuideCard || document.getElementById('realCaseCmdGenerator')) return;

    document.querySelectorAll('.cmd-arg').forEach(el => {
        el.setAttribute('data-orig-arg', el.textContent);
    });

    const banner = document.createElement('div');
    banner.id = 'realCaseCmdGenerator';
    banner.className = 'cmd-generator-banner';
    banner.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <span class="mono" style="font-size: 0.74rem; font-weight: 700; color: var(--accent); text-transform: uppercase;">
                REAL-CASE CLI BUILDER // GENERATOR ARGUMEN TERMINAL OTOMATIS
            </span>
            <span class="mono" style="font-size: 0.72rem; color: var(--safe);">WINDOWS &bull; MACOS &bull; LINUX</span>
        </div>
        <h3 style="font-size: 1.08rem; margin-top: 4px;">Sesuaikan Seluruh Perintah Terminal dengan Nama File Aslimu</h3>
        <p style="font-size: 0.85rem; color: var(--text-secondary); margin-top: 4px;">
            Pilih berkas dari perangkatmu atau ketik namanya di bawah ini. Seluruh sintaks perintah <strong>Windows PowerShell/CMD</strong>, <strong>macOS</strong>, dan <strong>Linux</strong> di halaman ini akan otomatis mengikat nama berkas tersebut!
        </p>
        <div class="cmd-gen-controls">
            <input type="text" id="customGuideFileName" class="cmd-gen-input" placeholder="Ketik nama berkas target (misal: Kontrak Kerja 2026.pdf)..." oninput="applyCustomGuideFileName(this.value)">
            <input type="file" id="customGuideFilePicker" style="display: none;" onchange="if(this.files[0]) { document.getElementById('customGuideFileName').value = this.files[0].name; applyCustomGuideFileName(this.files[0].name); }">
            <button type="button" class="btn btn-primary btn-sm" onclick="document.getElementById('customGuideFilePicker').click()">
                Pilih Berkas Lokal
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('customGuideFileName').value=''; applyCustomGuideFileName('');">
                Reset Argumen
            </button>
        </div>
        <div id="customGuideStatus" class="mono" style="margin-top: 8px; font-size: 0.78rem; color: var(--safe); display: none;"></div>
    `;

    firstGuideCard.parentNode.insertBefore(banner, firstGuideCard);
}

function applyCustomGuideFileName(rawName) {
    currentCustomGuideFile = String(rawName || '').trim();
    const statusEl = document.getElementById('customGuideStatus');

    document.querySelectorAll('.cmd-arg').forEach(el => {
        const orig = el.getAttribute('data-orig-arg') || '';
        if (!currentCustomGuideFile) {
            el.textContent = orig;
            el.style.color = '';
            return;
        }
        if (/^\d+$/.test(orig.trim())) return;

        const quoted = currentCustomGuideFile.includes(' ')
            ? `"${currentCustomGuideFile}"`
            : currentCustomGuideFile;

        if (orig.includes('  Patch_Update_v2.zip')) {
            el.textContent = orig.replace('Patch_Update_v2.zip', currentCustomGuideFile);
        } else if (orig.startsWith('.\\')) {
            el.textContent = currentCustomGuideFile.includes(' ')
                ? `".\\${currentCustomGuideFile}"`
                : `.\\${currentCustomGuideFile}`;
        } else {
            el.textContent = quoted;
        }
        el.style.color = 'var(--safe)';
    });

    triggerGuideArgFlash();

    if (statusEl) {
        if (currentCustomGuideFile) {
            statusEl.style.display = 'block';
            statusEl.innerHTML = `[TARGET LOCKED]: Seluruh perintah Windows, macOS, & Linux kini diarahkan ke "${escapeHTML(currentCustomGuideFile)}"`;
        } else {
            statusEl.style.display = 'none';
        }
    }
}

function initGuidePageAnimations() {
    if (!document.querySelector('.guide-card')) return;

    const guideBlocks = document.querySelectorAll(
        'main.container > div:first-child, #globalOsBar, #realCaseCmdGenerator, .guide-card'
    );
    guideBlocks.forEach((el, idx) => {
        el.classList.add('scroll-reveal-init');
        if (idx < 4) {
            el.style.transitionDelay = `${idx * 75}ms`;
        }
    });

    const cardObs = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('scroll-reveal-visible');
                cardObs.unobserve(entry.target);
            }
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -24px 0px' });

    document.querySelectorAll('.scroll-reveal-init').forEach(el => cardObs.observe(el));

    const magicTable = document.querySelector('.magic-table');
    if (magicTable) {
        const rows = magicTable.querySelectorAll('tbody tr');
        rows.forEach((r, idx) => {
            r.classList.add('magic-row-init');
            r.style.transitionDelay = `${idx * 65}ms`;
        });

        const tableObs = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                rows.forEach(r => r.classList.add('magic-row-visible'));
                tableObs.disconnect();
            }
        }, { threshold: 0.2 });

        tableObs.observe(magicTable);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initGuideCommandGenerator();
    initGuidePageAnimations();
});
