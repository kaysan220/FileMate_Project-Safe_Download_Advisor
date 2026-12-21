/* =========================================================
   GUIDE.JS — Khusus page/guide.html
   - Tab OS (switchGuideOS) & salin perintah (copyGuideCommand), dipanggil dari HTML
   - Command builder: argumen perintah mengikuti nama file pengguna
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
        const aktif = btn.getAttribute('data-os') === osKey;
        btn.classList.toggle('active', aktif);
        btn.setAttribute('aria-pressed', aktif);
    });
    document.querySelectorAll('.os-pane').forEach(pane => {
        pane.classList.toggle('active', pane.getAttribute('data-os-pane') === osKey);
    });
    // Tab iOS tanpa terminal: teks bersama bertanda .hide-on-ios disembunyikan lewat CSS
    document.body.setAttribute('data-guide-os', osKey);
    triggerGuideArgFlash();
}

// =========================================================
// TAB iOS (iPhone): pintasan SHA-256, checklist, & wizard darurat
// =========================================================
// Isi dengan link iCloud pintasan "Cek SHA-256" (https://www.icloud.com/shortcuts/...)
// setelah pintasannya dibuat & dibagikan dari iPhone. Selama kosong, tombol
// membuka petunjuk merakit pintasan sendiri.
const IOS_SHORTCUT_URL = '';
const IOS_CHECKLIST_KEY = 'filemate_ios_checklist';
let iosWizardStep = 1;
const IOS_WIZARD_TOTAL = 6;
const IOS_WIZARD_LANGKAH_LEWATI = 4; // langkah kalender spam boleh dilewati

function iosTambahPintasan() {
    if (IOS_SHORTCUT_URL) {
        window.open(IOS_SHORTCUT_URL, '_blank', 'noopener');
        return;
    }
    const rakit = document.getElementById('iosRakitPintasan');
    if (rakit) {
        rakit.open = true;
        rakit.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showToastNotification(`
        <strong style="color: var(--accent); display: block; margin-bottom: 2px;">Link pintasan belum tersedia</strong>
        <span style="color: var(--text-secondary);">Rakit sendiri lewat aplikasi Pintasan: Pilih File &rsaquo; Buat Hash (SHA256) &rsaquo; Tampilkan Hasil.</span>
    `);
}

function iosChecklistUpdate() {
    const items = document.querySelectorAll('.ios-check-item');
    if (!items.length) return;
    const status = [];
    items.forEach(item => {
        const cek = item.querySelector('input[type="checkbox"]');
        const done = !!(cek && cek.checked);
        item.classList.toggle('done', done);
        status.push(done);
    });
    const selesai = status.filter(Boolean).length;
    const fill = document.getElementById('iosChecklistFill');
    const teks = document.getElementById('iosChecklistText');
    const pesan = document.getElementById('iosChecklistDone');
    if (fill) fill.style.width = `${(selesai / items.length) * 100}%`;
    if (teks) teks.textContent = `${selesai}/${items.length} selesai`;
    if (pesan) pesan.classList.toggle('show', selesai === items.length);
    try { localStorage.setItem(IOS_CHECKLIST_KEY, JSON.stringify(status)); } catch (e) { /* mode privat */ }
}

function iosChecklistMuat() {
    let status = [];
    try { status = JSON.parse(localStorage.getItem(IOS_CHECKLIST_KEY) || '[]'); } catch (e) { status = []; }
    document.querySelectorAll('.ios-check-item').forEach((item, idx) => {
        const cek = item.querySelector('input[type="checkbox"]');
        if (cek) cek.checked = status[idx] === true;
    });
    iosChecklistUpdate();
}

function iosWizardTampilkan() {
    const wizard = document.getElementById('iosWizard');
    if (!wizard) return;
    const selesai = iosWizardStep > IOS_WIZARD_TOTAL;
    wizard.querySelectorAll('.ios-wizard-step').forEach(el => {
        const key = el.getAttribute('data-ios-step');
        el.classList.toggle('active', selesai ? key === 'done' : key === String(iosWizardStep));
    });
    const tampil = (id, ya) => { const el = document.getElementById(id); if (el) el.style.display = ya ? '' : 'none'; };
    const hitung = document.getElementById('iosWizardCount');
    if (hitung) hitung.textContent = selesai ? 'Selesai' : `Langkah ${iosWizardStep} dari ${IOS_WIZARD_TOTAL}`;
    tampil('iosWizardBack', !selesai && iosWizardStep > 1);
    tampil('iosWizardSkip', !selesai && iosWizardStep === IOS_WIZARD_LANGKAH_LEWATI);
    tampil('iosWizardNext', !selesai);
    tampil('iosWizardRestart', selesai);
}

function iosWizardGeser(arah) {
    iosWizardStep = Math.max(1, Math.min(IOS_WIZARD_TOTAL + 1, iosWizardStep + arah));
    iosWizardTampilkan();
}

function iosWizardMulaiUlang() {
    iosWizardStep = 1;
    iosWizardTampilkan();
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
            <span style="color: var(--text-secondary);">Ganti argumen <code class="mono" style="color: var(--text-primary);">${escapeHTML(targetFileExample)}</code> atau isi nama berkasmu di awal bagian teknis.</span>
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
        <h3>Sesuaikan Seluruh Perintah Terminal dengan Nama File Aslimu</h3>
        <p>
            Pilih berkas dari perangkatmu atau ketik namanya di bawah ini. Seluruh sintaks perintah <strong>Windows PowerShell/CMD</strong>, <strong>macOS</strong>, <strong>Linux</strong>, dan <strong>Android (Termux)</strong> di halaman ini akan otomatis mengikat nama berkas tersebut!
        </p>
        <div class="cmd-gen-controls">
            <input type="text" id="customGuideFileName" class="cmd-gen-input" aria-label="Nama berkas target" placeholder="Ketik nama berkas target (misal: Kontrak Kerja 2026.pdf)..." oninput="applyCustomGuideFileName(this.value)">
            <input type="file" id="customGuideFilePicker" style="display: none;" onchange="if(this.files[0]) { document.getElementById('customGuideFileName').value = this.files[0].name; applyCustomGuideFileName(this.files[0].name); }">
            <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('customGuideFilePicker').click()">
                Pilih Berkas Lokal
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('customGuideFileName').value=''; applyCustomGuideFileName('');">
                Reset Argumen
            </button>
        </div>
        <div id="customGuideStatus" role="status" style="display: none;"></div>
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
            return;
        }
        if (/^\d+$/.test(orig.trim())) return;

        const quoted = currentCustomGuideFile.includes(' ')
            ? `"${currentCustomGuideFile}"`
            : currentCustomGuideFile;

        // Argumen "<hash SHA-256>  <nama file>" (validasi sha256sum -c): ganti nama filenya saja
        if (/^[0-9a-f]{64}  /.test(orig)) {
            el.textContent = orig.slice(0, 66) + currentCustomGuideFile;
        } else if (orig.startsWith('.\\')) {
            el.textContent = currentCustomGuideFile.includes(' ')
                ? `".\\${currentCustomGuideFile}"`
                : `.\\${currentCustomGuideFile}`;
        } else {
            el.textContent = quoted;
        }
    });

    triggerGuideArgFlash();

    if (statusEl) {
        if (currentCustomGuideFile) {
            statusEl.style.display = 'block';
            statusEl.innerHTML = `Seluruh perintah Windows, macOS, Linux, & Android kini diarahkan ke "${escapeHTML(currentCustomGuideFile)}"`;
        } else {
            statusEl.style.display = 'none';
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initGuideCommandGenerator();
    iosChecklistMuat();
    iosWizardTampilkan();
});
