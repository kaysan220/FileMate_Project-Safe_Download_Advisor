/* =========================================================
   RESULT.JS — Hasil Akhir dari Server & Simpan Skor Agen

   Semua data hasil berasal dari server (dihitung saat /finish di game.js):
     GET  /api/session/<sid>/result    -> skor, kategori, ringkasan kasus, riwayat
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

function setSaveStatusText(teks) {
    const el = document.getElementById('saveStatusText');
    if (el) el.textContent = teks;
}

function showResultUnavailable(pesan) {
    document.getElementById('displayScore').textContent = '– / 100';
    document.getElementById('riskCategoryBadge').textContent = '';
    document.getElementById('hasilPesan').textContent = pesan;
    setSaveStatusText('Belum ada skor yang bisa disimpan.');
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
        setSaveStatusText(`Skormu tercatat di papan peringkat sebagai ${namaPapanPeringkat()}.`);
        return;
    }
    scoreSaveStatus = 'failed';
    const pesan = hasil.body.message || `Skor gagal disimpan ke server (HTTP ${hasil.status}).`;
    setSaveStatusText(`Skor belum tersimpan: ${pesan}`);
    showToastNotification(`<strong style="color: var(--danger);">${escapeHTML(pesan)}</strong>`);
}

const RISIKO_PERILAKU = {
    RENDAH: ['Rendah', 'var(--safe)'],
    SEDANG: ['Sedang', 'var(--warning)'],
    TINGGI: ['Tinggi', 'var(--danger)']
};

// [kebiasaan, cara melatihnya, bagian Panduan]
const KEBIASAAN = {
    sumber: ['Cek dulu siapa pengirimnya', 'Lihat alamat atau nomor lengkapnya. Kalau ragu, tanya orangnya lewat jalur lain.', '#sumber'],
    jenis: ['Lihat dulu jenis filenya', 'Buka properti file. Undangan dan tagihan seharusnya dokumen, bukan aplikasi.', '#jenis-file'],
    checksum: ['Cocokkan dulu kode filenya', 'Sebelum memasang aplikasi, bandingkan kodenya dengan yang ada di situs resmi.', '#checksum'],
    impulsif: ['Periksa dulu sebelum memutuskan', 'Lihat pengirim atau properti setiap file, termasuk yang kelihatannya aman.', '']
};

const NAMA_KASUS = { FATIGUE: 'Email kantor', SPOOFING: 'Chat undangan', HASH: 'Tutorial aplikasi' };

function isiKebiasaan(r) {
    const tanpaCek = Number((r.mistakes || {}).IMPULSIVE) || 0;
    const k = KEBIASAAN[r.weakest_rule] || (tanpaCek ? KEBIASAAN.impulsif : null);
    if (!k) return '<p>Kamu ngecek semua tanda.</p><a class="btn btn-ghost" href="guide.html">Buka Panduan</a>';
    const catatan = tanpaCek ? ` ${tanpaCek} file kamu putuskan tanpa diperiksa.` : '';
    return `<p><strong>${k[0]}</strong></p><p>${k[1]}${catatan}</p>
        <a class="btn btn-ghost" href="guide.html${k[2]}">Pelajari di Panduan</a>`;
}

function barisTanda(s) {
    return `<tr><th scope="row">${escapeHTML(NAMA_KASUS[s.type] || s.title)}</th>${Object.keys(NAMA_TANDA)
        .map(nama => `<td>${statusTanda(s.signs[nama])}</td>`).join('')}</tr>`;
}

function rincianKasus(s, i, history) {
    const daftar = history.filter(h => h.stage === i + 1);
    return `<h3>${escapeHTML(NAMA_KASUS[s.type] || s.title)}</h3>
        <p class="hasil-ket">Risiko file: ${Number(s.high_risk_files)} dari ${Number(s.files_total)} berisiko tinggi</p>
        <ul class="hasil-daftar">${daftar.map(barisFile).join('')}</ul>`;
}

function barisFile(h) {
    const akibat = h.userAction === 'Dibuka'
        ? (h.correct ? 'Dibuka, filenya aman' : 'Dibuka, ternyata jebakan (-15)')
        : (h.correct ? 'Dihapus, memang jebakan' : 'Dihapus, padahal aman (-5)');
    return `<li>
        <strong>${escapeHTML(h.file)}</strong>
        <span class="hasil-putusan"><i class="titik ${h.correct ? 'benar' : 'salah'}" aria-hidden="true"></i>${akibat}</span>
    </li>`;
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
    const [nama, warna] = RISIKO_PERILAKU[r.risk_category] || [r.risk_category, 'var(--text-muted)'];
    document.getElementById('riskCategoryBadge').innerHTML =
        `<i class="titik" style="background: ${warna};" aria-hidden="true"></i>Risiko perilaku: <strong>${escapeHTML(nama)}</strong>` +
        `<span class="hasil-ket"> · Waktu ${escapeHTML(r.time)}</span>`;

    // Server versi lama belum mengirim data tanda
    const lengkap = r.weakest_rule !== undefined && r.scenarios.every(s => s.signs);
    if (lengkap) {
        document.getElementById('weakestRule').innerHTML = isiKebiasaan(r);
        document.querySelector('#tabelTanda tbody').innerHTML = r.scenarios.map(barisTanda).join('');
        document.getElementById('historyReviewList').innerHTML = r.scenarios.map((s, i) => rincianKasus(s, i, r.history)).join('');
        ['hasilTerlemah', 'hasilKasus', 'hasilRincian'].forEach(id => { document.getElementById(id).hidden = false; });
    } else {
        document.getElementById('hasilPesan').textContent = 'Rincian tanda belum tersedia untuk sesi ini. Nyalakan ulang server simulasi, lalu main lagi.';
    }

    if (r.saved) {
        scoreSaveStatus = 'saved';
        setSaveStatusText(`Skormu tercatat di papan peringkat sebagai ${namaPapanPeringkat()}.`);
    } else {
        setSaveStatusText('Menyimpan skor ke papan peringkat...');
        await saveScoreToLeaderboard();
    }
}

function openFeedbackModalManual() {
    if (feedbackAlreadySent) {
        showToastNotification(`<strong style="color: var(--safe);">Terima kasih! Masukanmu untuk sesi ini sudah kami terima.</strong>`);
        return;
    }
    document.getElementById('modalTitle').textContent = 'Beri masukan';
    const statusSkor = scoreSaveStatus === 'saved'
        ? `Skormu (<strong>${finalSessionScore}</strong>) sudah tercatat di papan peringkat.`
        : (scoreSaveStatus === 'failed'
            ? `Skormu (<strong>${finalSessionScore}</strong>) belum berhasil tersimpan di server.`
            : `Skormu (<strong>${finalSessionScore}</strong>) sedang disimpan ke papan peringkat.`);
    document.getElementById('modalContent').innerHTML = `
        <p style="font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 12px;">
            ${statusSkor} Boleh berikan <strong>saran atau masukanmu</strong> mengenai simulasi FileMate ini?
        </p>
        <textarea id="userFeedbackInput" rows="4" maxlength="${FEEDBACK_MAKS_KARAKTER}" placeholder="Tulis saran atau masukanmu di sini (misal: tampilannya mudah dipahami, atau tambahkan variasi soal lain)..." oninput="updateFeedbackCounter()" aria-describedby="feedbackCharCounter" style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-subtle); color: var(--text-primary); font-family: inherit; font-size: 0.88rem; resize: vertical;"></textarea>
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-top: 6px;">
            <div id="feedbackErrorMsg" style="color: var(--danger); font-size: 0.78rem; min-height: 18px; font-weight: 500;"></div>
            <div id="feedbackCharCounter" aria-live="polite" style="font-size: 0.76rem; color: var(--text-muted); white-space: nowrap;"></div>
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px;">
            <button class="btn btn-ghost btn-sm" onclick="closeModal()">Tutup</button>
            <button class="btn btn-primary btn-sm" onclick="submitUserFeedback()">
                Kirim masukan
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
