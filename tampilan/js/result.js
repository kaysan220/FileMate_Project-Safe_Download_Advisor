/* =========================================================
   RESULT.JS — Hasil Akhir dari Server & Simpan Skor Agen

   Semua data hasil berasal dari server (dihitung saat /finish di game.js):
     GET  /api/session/<sid>/result    -> skor, kategori, diagnosis, riwayat
     POST /api/session/<sid>/save      {username} -> simpan 1x ke leaderboard
     POST /api/session/<sid>/feedback  {message}  -> masukan 1x per sesi
   Browser hanya menyimpan ID sesi (filemate_session_id) & nama panggilan.
   ========================================================= */

let resultSessionId = null;
let currentMaskedUser = 'A****M';   // nama pseudo yang tersimpan di database
let currentParticipantCode = '';    // peserta-001 dst. — nama yang tampil di Papan Peringkat
let currentRawUser = 'Anonim';
let finalSessionScore = 0;
let scoreSaveStatus = 'pending'; // pending | saved | failed
let feedbackAlreadySent = false;
const FEEDBACK_MAKS_KARAKTER = 300; // sama dengan MAKS_PANJANG_PESAN di backend/app/common/kiriman.py

function confirmRestartSimulation(targetUrl = 'play.html') {
    window.location.href = targetUrl;
}

function namaPapanPeringkat() {
    return currentParticipantCode || currentMaskedUser;
}

function setSaveStatusText(html, warna) {
    const el = document.getElementById('saveStatusText');
    if (el) {
        el.innerHTML = html;
        if (warna) el.style.color = warna;
    }
}

function showResultUnavailable(pesan) {
    document.getElementById('displayScore').textContent = '– / 100';
    document.getElementById('riskCategoryBadge').innerHTML = '';
    document.getElementById('diagnosisText').textContent = pesan;
    document.getElementById('historyReviewList').innerHTML =
        `<span style="font-size: 0.82rem; color: var(--text-muted);">Belum ada riwayat simulasi. Klik <strong>Main Lagi</strong> untuk memulai sesi baru.</span>`;
    setSaveStatusText('Belum ada skor yang bisa disimpan.', 'var(--text-muted)');
    const btn = document.getElementById('btnOpenFeedback');
    if (btn) btn.style.display = 'none';
}

async function saveScoreToLeaderboard() {
    const hasil = await apiKirimJSON(`/api/session/${encodeURIComponent(resultSessionId)}/save`, {
        username: currentRawUser
    });
    // 409 = sesi ini sudah pernah disimpan (mis. halaman di-refresh) -> tetap dianggap tersimpan
    if (hasil.ok || hasil.status === 409) {
        scoreSaveStatus = 'saved';
        if (hasil.ok && hasil.body.data) {
            currentMaskedUser = hasil.body.data.masked_name || currentMaskedUser;
            currentParticipantCode = hasil.body.data.participant_code || currentParticipantCode;
        }
        setSaveStatusText(`Skor <span class="mono">${escapeHTML(namaPapanPeringkat())}</span> Telah Tercatat di Papan Peringkat!`);
        return;
    }
    scoreSaveStatus = 'failed';
    const pesan = hasil.body.message || `Skor gagal disimpan ke server (HTTP ${hasil.status}).`;
    setSaveStatusText(`Skor belum tersimpan: ${escapeHTML(pesan)}`, 'var(--danger)');
    showToastNotification(`<strong style="color: var(--danger);">${escapeHTML(pesan)}</strong>`);
}

async function initResultPage() {
    const scoreEl = document.getElementById('displayScore');
    if (!scoreEl) return;

    currentRawUser = localStorage.getItem('filemate_agent_raw') || 'Anonim';
    resultSessionId = localStorage.getItem('filemate_session_id');
    if (!resultSessionId) {
        showResultUnavailable('Belum ada hasil simulasi. Mainkan simulasi terlebih dahulu.');
        return;
    }

    scoreEl.textContent = '… / 100';
    const hasil = await apiFetchJSON(`/api/session/${encodeURIComponent(resultSessionId)}/result`);
    const r = hasil && hasil.data;
    if (!r) {
        showResultUnavailable('Hasil simulasi tidak ditemukan atau sudah kedaluwarsa (berlaku 1 jam, hilang jika server dinyalakan ulang). Silakan main lagi.');
        return;
    }

    finalSessionScore = Number(r.score) || 0;
    feedbackAlreadySent = !!r.feedback_sent;
    currentMaskedUser = r.masked_name || localStorage.getItem('filemate_agent_masked') || 'A****M';
    currentParticipantCode = r.participant_code || '';

    scoreEl.textContent = `${finalSessionScore} / 100`;
    const kategori = r.risk_category;
    const badgeColor = kategori === 'TINGGI' ? 'var(--danger)' : (kategori === 'SEDANG' ? 'var(--warning)' : 'var(--safe)');
    document.getElementById('riskCategoryBadge').innerHTML =
        `Kategori Risiko Perilaku: <strong style="color: ${badgeColor};">${escapeHTML(kategori)}</strong>` +
        `<span style="color: var(--text-muted); font-size: 0.82rem;"> · Waktu ${escapeHTML(r.time)}</span>`;

    const mistakes = r.mistakes || {};
    let diag = "Luar biasa! Kamu selalu memeriksa struktur ekstensi, magic bytes, dan checksum SHA-256 sebelum membuka file.";
    if (mistakes.SPOOFING > 0) {
        diag = "Kamu masih rentan terkecoh oleh penyamaran ekstensi ganda atau file gambar (.jpg) yang memiliki header program eksekusi.";
    } else if (mistakes.HASH > 0) {
        diag = "Kamu kurang teliti mencocokkan nilai integritas SHA-256 dengan checksum resmi developer.";
    } else if (mistakes.FATIGUE > 0) {
        diag = "Kamu mengalami penurunan ketelitian (Awareness Fatigue) saat memeriksa banyak file sekaligus.";
    }
    // Menebak tanpa memeriksa tidak mengurangi skor, hanya dicatat di sini
    const impulsif = Number(mistakes.IMPULSIVE) || 0;
    if (impulsif > 0) {
        const catatan = `${impulsif} file kamu putuskan tanpa diperiksa.`;
        const tanpaSalah = !(mistakes.SPOOFING > 0 || mistakes.HASH > 0 || mistakes.FATIGUE > 0);
        diag = tanpaSalah ? `Keputusanmu tepat, tapi ${catatan}` : `${diag} Selain itu, ${catatan}`;
    }
    document.getElementById('diagnosisText').textContent = diag;

    const historyLog = Array.isArray(r.history) ? r.history : [];
    const histContainer = document.getElementById('historyReviewList');
    if (historyLog.length === 0) {
        histContainer.innerHTML = `<span style="font-size: 0.82rem; color: var(--text-muted);">Belum ada riwayat simulasi.</span>`;
    } else {
        histContainer.innerHTML = historyLog.map(h => `
            <div style="display: flex; justify-content: space-between; padding: 8px 12px; background: var(--bg-subtle); border-radius: 6px; font-size: 0.82rem;">
                <span class="mono">Kasus ${Number(h.stage) || 0}: <strong>${escapeHTML(h.file)}</strong></span>
                <span style="color: ${h.correct ? 'var(--safe)' : 'var(--danger)'}; font-weight: 600;">${escapeHTML(h.note)}</span>
            </div>
        `).join('');
    }

    if (r.saved) {
        scoreSaveStatus = 'saved';
        setSaveStatusText(`Skor <span class="mono">${escapeHTML(namaPapanPeringkat())}</span> Telah Tercatat di Papan Peringkat!`);
    } else {
        setSaveStatusText('Menyimpan skor ke Papan Peringkat...');
        await saveScoreToLeaderboard();
    }
}

function openFeedbackModalManual() {
    if (feedbackAlreadySent) {
        showToastNotification(`<strong style="color: var(--safe);">Terima kasih! Masukanmu untuk sesi ini sudah kami terima.</strong>`);
        return;
    }
    document.getElementById('modalTitle').innerHTML = `
        <span style="display:inline-flex;align-items:center;gap:8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            Bantu Kami Lebih Baik! (${escapeHTML(namaPapanPeringkat())})
        </span>
    `;
    const statusSkor = scoreSaveStatus === 'saved'
        ? `Skormu (<strong>${finalSessionScore} Pts</strong>) sudah tercatat di Papan Peringkat!`
        : (scoreSaveStatus === 'failed'
            ? `Skormu (<strong>${finalSessionScore} Pts</strong>) belum berhasil tersimpan di server.`
            : `Skormu (<strong>${finalSessionScore} Pts</strong>) sedang disimpan ke Papan Peringkat.`);
    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 12px;">
            ${statusSkor} Boleh berikan <strong>saran atau masukanmu</strong> mengenai simulasi FileMate ini?
        </p>
        <textarea id="userFeedbackInput" rows="4" maxlength="${FEEDBACK_MAKS_KARAKTER}" placeholder="Tulis saran atau masukanmu di sini (misal: tampilannya mudah dipahami, atau tambahkan variasi soal lain)..." oninput="updateFeedbackCounter()" aria-describedby="feedbackCharCounter" style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-subtle); color: var(--text-primary); font-family: inherit; font-size: 0.88rem; resize: vertical;"></textarea>
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-top: 6px;">
            <div id="feedbackErrorMsg" style="color: var(--danger); font-size: 0.78rem; min-height: 18px; font-weight: 500;"></div>
            <div id="feedbackCharCounter" class="mono" aria-live="polite" style="font-size: 0.76rem; color: var(--text-muted); white-space: nowrap;"></div>
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px;">
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>
            <button class="btn btn-primary btn-sm" onclick="submitUserFeedback()">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                Kirim Masukan &amp; Ke Beranda
            </button>
        </div>
    `;
    document.getElementById('modalBackdrop').classList.add('open');
    updateFeedbackCounter();
}

// Penghitung karakter masukan: "120 / 300 · sisa 180 karakter"
function updateFeedbackCounter() {
    const input = document.getElementById('userFeedbackInput');
    const counter = document.getElementById('feedbackCharCounter');
    if (!input || !counter) return;
    const terpakai = input.value.length;
    const sisa = Math.max(0, FEEDBACK_MAKS_KARAKTER - terpakai);
    counter.textContent = `${terpakai} / ${FEEDBACK_MAKS_KARAKTER} · sisa ${sisa} karakter`;
    counter.style.color = sisa === 0
        ? 'var(--danger)'
        : (sisa <= 30 ? 'var(--warning)' : 'var(--text-muted)');
}

async function submitUserFeedback() {
    const rawMsg = document.getElementById('userFeedbackInput').value.trim();
    const cleanMsg = rawMsg.replace(/[<>]/g, '');
    if (!cleanMsg) {
        window.location.href = 'index.html';
        return;
    }

    const tombol = document.querySelectorAll('#modalContent button');
    tombol.forEach(b => { b.disabled = true; });
    // Inisial & skor diambil server dari sesi; browser hanya mengirim isi pesan
    const hasil = await apiKirimJSON(`/api/session/${encodeURIComponent(resultSessionId)}/feedback`, {
        message: cleanMsg
    });
    if (hasil.ok || hasil.status === 409) {
        feedbackAlreadySent = true;
        window.location.href = 'index.html';
        return;
    }
    // Gagal: modal tetap terbuka agar masukan tidak hilang & bisa dicoba lagi
    tombol.forEach(b => { b.disabled = false; });
    const err = document.getElementById('feedbackErrorMsg');
    if (err) err.textContent = hasil.body.message || `Masukan gagal dikirim (HTTP ${hasil.status}).`;
}

document.addEventListener('DOMContentLoaded', () => {
    initResultPage();
});
