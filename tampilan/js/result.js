// Semua hasil dari server; browser cuma menyimpan ID sesi dan nama panggilan.

let resultSessionId = null;
let currentMaskedUser = 'A****M';   // nama pseudo yang tersimpan di database
let currentParticipantCode = '';    // peserta-001 dst. — nama yang tampil di Papan Peringkat
let currentRawUser = 'Anonim';
let finalSessionScore = 0;
let scoreSaveStatus = 'pending'; // pending | saved | failed | ditolak
let feedbackAlreadySent = false;
const TEKS_TIDAK_MASUK = 'Hasil ini tidak masuk papan peringkat.';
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

function tampilkanTercatat() {
    const el = document.getElementById('saveStatusText');
    if (el) el.innerHTML = `Tercatat sebagai ${escapeHTML(namaPapanPeringkat())} · <a href="index.html#peringkat">Lihat di papan peringkat</a>`;
}

function showResultUnavailable(pesan) {
    document.getElementById('displayScore').textContent = '– / 100';
    const info = document.getElementById('hasilPesan');
    info.textContent = pesan;
    info.hidden = false;
    setSaveStatusText('Belum ada skor yang bisa disimpan.');
    const btn = document.getElementById('btnOpenFeedback');
    if (btn) btn.hidden = true;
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
        tampilkanTercatat();
        return;
    }
    scoreSaveStatus = 'failed';
    const pesan = hasil.body.message || `Skor gagal disimpan ke server (HTTP ${hasil.status}).`;
    setSaveStatusText(`Skor belum tersimpan: ${pesan}`);
    showToastNotification(`<strong class="toast-judul bahaya">${escapeHTML(pesan)}</strong>`);
}

// risk_category dari server tetap RENDAH/SEDANG/TINGGI; labelnya dibagi dengan papan peringkat
const LABEL_HASIL = LABEL_KEBIASAAN_AMAN;
const KELAS_HASIL = { RENDAH: 'baik', SEDANG: 'latihan', TINGGI: 'rawan' };

// [kebiasaan, cara melatihnya, bagian Panduan]
const KEBIASAAN = {
    sumber: ['Cek dulu siapa pengirimnya', 'Lihat alamat atau nomor lengkapnya. Kalau ragu, tanya orangnya lewat jalur lain.', '#sumber'],
    jenis: ['Lihat dulu jenis filenya', 'Buka properti file. Undangan dan tagihan seharusnya dokumen, bukan aplikasi.', '#jenis-file'],
    checksum: ['Cocokkan dulu kode filenya', 'Sebelum memasang aplikasi, bandingkan kodenya dengan yang ada di situs resmi.', '#checksum'],
    impulsif: ['Periksa dulu sebelum memutuskan', 'Lihat pengirim atau properti setiap file, termasuk yang kelihatannya aman.', '']
};

const NAMA_KASUS = { FATIGUE: 'Email kantor', SPOOFING: 'Chat undangan', HASH: 'Tutorial aplikasi' };

function formatWaktu(r) {
    const detik = Number(r.seconds);
    if (!Number.isFinite(detik)) return `Waktu ${r.time}`;
    const menit = Math.floor(detik / 60);
    return `Waktu ${menit ? `${menit} mnt ` : ''}${detik % 60} dtk`;
}

function kebiasaanTerlemah(r) {
    const tanpaCek = Number((r.mistakes || {}).IMPULSIVE) || 0;
    return KEBIASAAN[r.weakest_rule] || (tanpaCek ? KEBIASAAN.impulsif : null);
}

function isiKebiasaan(r) {
    const tanpaCek = Number((r.mistakes || {}).IMPULSIVE) || 0;
    const k = kebiasaanTerlemah(r);
    if (!k) return '<p class="hasil-latih-judul">Kamu ngecek semua tanda.</p><a class="btn btn-latih" href="guide.html">Buka Panduan</a>';
    const catatan = tanpaCek ? ` ${tanpaCek} file kamu putuskan tanpa diperiksa.` : '';
    return `<p class="hasil-latih-judul">${k[0]}</p><p class="hasil-latih-teks">${k[1]}${catatan}</p>
        <a class="btn btn-latih" href="guide.html${k[2]}">Pelajari di Panduan</a>`;
}

function selTanda(s, tidakDipakai) {
    const { found, total } = s || { found: 0, total: 0 };
    if (!total && tidakDipakai) return '<td class="tidak-berlaku tidak-dipakai">Tidak dipakai</td>';
    if (!total) return '<td class="tidak-berlaku">Tidak berlaku</td>';
    const kelas = found === total ? 'penuh' : found ? 'sebagian' : 'kosong';
    return `<td class="${kelas}">${Number(found)} dari ${Number(total)}</td>`;
}

function barisTanda(s) {
    const tidakDipakai = Number((s.counts || {}).unused) > 0;
    return `<tr><th scope="row">${escapeHTML(NAMA_KASUS[s.type] || s.title)}</th>${Object.keys(NAMA_TANDA)
        .map(nama => selTanda(s.signs[nama], tidakDipakai)).join('')}</tr>`;
}

function isiKeteranganTanda() {
    const ket = document.querySelector('#hasilKasus .hasil-ket');
    if (!ket) return;
    const adaTidakDipakai = document.querySelector('#tabelTanda .tidak-dipakai');
    ket.textContent = 'Tidak berlaku: bukan tanda di kasus itu.' + (adaTidakDipakai ? ' Tidak dipakai: filenya nggak kamu pakai.' : '');
}

function hitunganKasus(s) {
    const counts = s.counts;
    const angka = n => Number.isSafeInteger(Number(n)) && Number(n) >= 0;
    if (!counts || !angka(counts.deleted) || !angka(counts.opened) || !angka(counts.reported) || !angka(s.undecided_files)) {
        return '<p class="hasil-hitung">Jumlah file belum tersedia dari server.</p>';
    }
    // undecided_files ikut menghitung file yang dilaporkan tapi belum diputuskan
    const belum = Number(s.undecided_files);
    const lapor = Number(counts.reported);
    const terputus = angka(s.interrupted_files) ? Number(s.interrupted_files) : angka(counts.interrupted) ? Number(counts.interrupted) : 0;
    const tidakDipakai = angka(counts.unused) ? Number(counts.unused) : 0;
    const bagian = [`${Number(counts.deleted)} dihapus`, `${Number(counts.opened)} dibuka`];
    // Langganan setelah semua file diputuskan tidak mengubah tampilan
    if (s.subscribed && tidakDipakai) bagian.push('kamu memilih langganan resmi');
    if (tidakDipakai) bagian.push(`${tidakDipakai} tidak dipakai`);
    if (terputus) bagian.push(`${terputus} nggak sempat diputuskan`);
    if (belum) bagian.push(`${belum} belum diputuskan${lapor ? `, ${lapor} di antaranya sudah dilaporkan` : ''}`);
    else if (lapor) bagian.push(`${lapor} dilaporkan`);
    else if (!terputus && !tidakDipakai) bagian.push('0 belum diputuskan');
    return `<p class="hasil-hitung">${bagian.join(' · ')}</p>`;
}

function rincianKasus(s, i, history) {
    const daftar = history.filter(h => h.stage === i + 1);
    return `<h3>${escapeHTML(NAMA_KASUS[s.type] || s.title)}</h3>
        ${hitunganKasus(s)}
        <ul class="hasil-daftar">${daftar.map(barisFile).join('')}</ul>`;
}

// Cuma menampilkan jumlah dari server; potongan skornya tetap dihitung server
function barisPetunjuk(r) {
    const n = Number(r.hints_used);
    if (!Number.isSafeInteger(n) || n <= 0) return '';
    return `<p class="hasil-hitung">Petunjuk dipakai ${n} kali (−${n * 5})</p>`;
}

function barisFile(h) {
    const akibat = h.userAction === 'Dibuka'
        ? (h.correct ? 'Dibuka, filenya aman' : 'Dibuka, ternyata jebakan (−20)')
        : (h.correct ? 'Dihapus, memang jebakan' : 'Dihapus, padahal aman (−5)');
    return `<li>
        <strong><i class="titik ${h.correct ? 'benar' : 'salah'}" aria-hidden="true"></i>${escapeHTML(h.file)}</strong>
        <span class="hasil-putusan">${akibat}</span>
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

    const hasil = await apiFetchJSONDetailed(`/api/session/${encodeURIComponent(resultSessionId)}/result`, {
        cache: 'no-store'
    });
    if (!hasil.ok) {
        if (hasil.status === 404) {
            showResultUnavailable('Hasil simulasi tidak ditemukan atau sudah kedaluwarsa (berlaku 1 jam, hilang jika server dinyalakan ulang). Silakan main lagi.');
        } else if (hasil.status === 0) {
            showResultUnavailable('Tidak dapat terhubung ke server untuk memuat hasil. Periksa koneksi, lalu muat ulang halaman.');
        } else if (hasil.errorCode === 'invalid_json') {
            showResultUnavailable('Respons hasil dari server tidak valid. Coba muat ulang halaman.');
        } else {
            const pesan = hasil.body && hasil.body.message;
            showResultUnavailable(pesan || `Hasil gagal dimuat dari server (HTTP ${hasil.status}). Coba muat ulang halaman.`);
        }
        return;
    }
    const r = hasil.body && hasil.body.data;
    if (!r) {
        showResultUnavailable('Respons hasil dari server tidak valid. Coba muat ulang halaman.');
        return;
    }

    finalSessionScore = Number(r.score) || 0;
    feedbackAlreadySent = !!r.feedback_sent;
    currentMaskedUser = r.masked_name || localStorage.getItem('filemate_agent_masked') || 'A****M';
    currentParticipantCode = r.participant_code || '';

    const belumDiputuskan = Number(r.undecided_files) || 0;
    scoreEl.textContent = belumDiputuskan > 0 ? 'Belum lengkap' : `${finalSessionScore} / 100`;
    const label = document.getElementById('riskCategoryBadge');
    if (belumDiputuskan > 0) {
        label.textContent = `${belumDiputuskan} file belum diputuskan`;
        label.className = 'hasil-label';
    } else {
        const nama = LABEL_HASIL[r.risk_category] || r.risk_category;
        label.textContent = `Kebiasaan amanmu: ${nama}`;
        label.className = `hasil-label ${KELAS_HASIL[r.risk_category] || ''}`;
    }
    label.hidden = false;
    document.getElementById('hasilWaktu').textContent = formatWaktu(r);
    if (feedbackAlreadySent) tandaiMasukanTerkirim();

    // Server versi lama belum mengirim data tanda
    const lengkap = r.weakest_rule !== undefined && r.scenarios.every(s => s.signs);
    if (lengkap) {
        document.getElementById('judulLatih').textContent = kebiasaanTerlemah(r) ? 'Kebiasaan yang perlu dilatih' : 'Kebiasaan yang perlu dipertahankan';
        document.getElementById('weakestRule').innerHTML = isiKebiasaan(r);
        document.querySelector('#tabelTanda tbody').innerHTML = r.scenarios.map(barisTanda).join('');
        isiKeteranganTanda();
        document.getElementById('historyReviewList').innerHTML = r.scenarios.map((s, i) => rincianKasus(s, i, r.history)).join('') + barisPetunjuk(r);
        ['hasilTerlemah', 'hasilKasus', 'hasilRincian'].forEach(id => { document.getElementById(id).hidden = false; });
    } else {
        const info = document.getElementById('hasilPesan');
        info.textContent = 'Rincian tanda belum tersedia untuk sesi ini. Nyalakan ulang server simulasi, lalu main lagi.';
        info.hidden = false;
    }
    if (belumDiputuskan > 0) {
        const info = document.getElementById('hasilPesan');
        const pesan = `Skormu belum ditampilkan karena ${belumDiputuskan} file belum kamu putuskan. Main lagi dan putuskan semua file untuk melihat skormu.`;
        info.textContent = info.hidden ? pesan : `${pesan} ${info.textContent}`;
        info.hidden = false;
    }

    if (r.saved) {
        scoreSaveStatus = 'saved';
        tampilkanTercatat();
    } else if (belumDiputuskan > 0) {
        // Server pasti menolak, jadi /save tidak dipanggil
        scoreSaveStatus = 'ditolak';
        setSaveStatusText(TEKS_TIDAK_MASUK);
    } else {
        setSaveStatusText('Menyimpan skor ke papan peringkat...');
        await saveScoreToLeaderboard();
    }
}

function tandaiMasukanTerkirim() {
    feedbackAlreadySent = true;
    const btn = document.getElementById('btnOpenFeedback');
    if (!btn) return;
    btn.textContent = 'Masukan terkirim';
    btn.disabled = true;
}

function openFeedbackModalManual() {
    if (feedbackAlreadySent) return;
    document.getElementById('modalTitle').textContent = 'Beri masukan';
    const statusSkor = {
        saved: `Skormu (${finalSessionScore}) sudah tercatat.`,
        failed: `Skormu (${finalSessionScore}) belum berhasil tersimpan di server.`,
        ditolak: TEKS_TIDAK_MASUK
    }[scoreSaveStatus] || `Skormu (${finalSessionScore}) sedang disimpan.`;
    document.getElementById('modalContent').innerHTML = `
        <p class="masukan-teks" id="masukanTeks">${statusSkor} Boleh kasih saran atau masukan soal simulasi ini?</p>
        <label class="sr-only" for="userFeedbackInput">Saran atau masukan</label>
        <textarea id="userFeedbackInput" class="masukan-kolom" rows="5" maxlength="${FEEDBACK_MAKS_KARAKTER}" placeholder="Misalnya: tampilannya enak, tapi videonya bisa dipercepat..." oninput="updateFeedbackCounter()" aria-describedby="masukanTeks feedbackCharCounter"></textarea>
        <div class="masukan-bawah">
            <p id="feedbackErrorMsg" class="masukan-galat" role="alert"></p>
            <p id="feedbackCharCounter" class="masukan-hitung" aria-live="polite"></p>
        </div>
        <div class="masukan-aksi">
            <button type="button" class="btn btn-ghost" onclick="tutupMasukan()">Tutup</button>
            <button type="button" class="btn btn-primary" id="btnKirimMasukan" onclick="submitUserFeedback()" disabled>Kirim</button>
        </div>
    `;
    document.getElementById('modalBackdrop').classList.add('open');
    updateFeedbackCounter();
    document.getElementById('userFeedbackInput').focus();
}

function tutupMasukan() {
    closeModal();
    const btn = document.getElementById('btnOpenFeedback');
    // Tombol masukan sudah mati setelah terkirim, jadi fokus pindah ke Main lagi
    const tujuan = btn && !btn.disabled ? btn : document.getElementById('btnMainLagi');
    if (tujuan) tujuan.focus();
}

// Penghitung karakter masukan: "120 / 300 · sisa 180 karakter"
function updateFeedbackCounter() {
    const input = document.getElementById('userFeedbackInput');
    const counter = document.getElementById('feedbackCharCounter');
    if (!input || !counter) return;
    const terpakai = input.value.length;
    const sisa = Math.max(0, FEEDBACK_MAKS_KARAKTER - terpakai);
    counter.textContent = `${terpakai} / ${FEEDBACK_MAKS_KARAKTER} · sisa ${sisa} karakter`;
    counter.dataset.batas = sisa === 0 ? 'habis' : (sisa <= 30 ? 'hampir' : '');
    const kirim = document.getElementById('btnKirimMasukan');
    if (kirim) kirim.disabled = !input.value.trim();
}

async function submitUserFeedback() {
    const cleanMsg = document.getElementById('userFeedbackInput').value.trim().replace(/[<>]/g, '');
    if (!cleanMsg) return;

    const tombol = document.querySelectorAll('#modalContent button');
    tombol.forEach(b => { b.disabled = true; });
    // Inisial & skor diambil server dari sesi; browser hanya mengirim isi pesan
    const hasil = await apiKirimJSON(`/api/session/${encodeURIComponent(resultSessionId)}/feedback`, {
        message: cleanMsg
    });
    if (hasil.ok || hasil.status === 409) {
        tandaiMasukanTerkirim();
        tutupMasukan();
        showToastNotification(`<strong class="toast-judul aman">Terima kasih, masukanmu terkirim.</strong>`);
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
