/* =========================================================
   API.JS — Wrapper Fetch ke Backend Python Flask
   ========================================================= */

// Key lama dari versi yang menyimpan leaderboard, masukan & hasil game di browser.
// Data itu sekarang HANYA ada di server, jadi salinan lama dibersihkan.
try {
    ['filemate_leaderboard', 'filemate_feedbacks', 'filemate_final_score', 'filemate_seconds',
     'filemate_mistakes', 'filemate_history', 'filemate_session_saved']
        .forEach(k => localStorage.removeItem(k));
} catch (e) { /* abaikan (mode privat / storage diblokir) */ }

/** GET/POST sederhana: mengembalikan JSON, atau null jika gagal. */
async function apiFetchJSON(url, options = {}) {
    try {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json' },
            ...options
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
    } catch (err) {
        return null;
    }
}

/** Kirim JSON dan kembalikan status serta body respons. */
async function apiKirimJSON(url, data, requestOptions = {}) {
    try {
        const fetchOptions = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        };
        if (requestOptions && requestOptions.signal) {
            fetchOptions.signal = requestOptions.signal;
        }
        const res = await fetch(url, fetchOptions);
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        return { ok: res.ok, status: res.status, body: body || {} };
    } catch (err) {
        const wasAborted = requestOptions && requestOptions.signal && requestOptions.signal.aborted;
        return {
            ok: false,
            status: 0,
            body: { message: 'Server tidak dapat dihubungi. Pastikan server Python berjalan.' },
            errorCode: wasAborted ? 'request_aborted' : 'network_error'
        };
    }
}

// Tahap 2 dan 3 FileMate Check. Endpoint ini belum ada (TODO Kaysan #20, #21).
const ENDPOINT_CEK = {
    'reputasi-file': '/api/cek/reputasi-file',
    'reputasi-link': '/api/cek/reputasi-link',
    'pindai': '/api/cek/pindai',
    'sandbox': '/api/cek/sandbox'
};

/** Satu pintu ke tahap 2/3. Mengembalikan {ok, contoh, data}.
 *  CONTOH — menunggu backend: belum memanggil ENDPOINT_CEK, jawaban `contoh` dikembalikan apa adanya. */
async function cekLanjut(jenis, data, contoh) {
    if (!ENDPOINT_CEK[jenis]) return { ok: false };
    await new Promise(r => setTimeout(r, 700));
    if (navigator.onLine === false) return { ok: false };
    return { ok: true, contoh: true, data: contoh };
}
