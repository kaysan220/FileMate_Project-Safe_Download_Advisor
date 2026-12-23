/* Request helper untuk API. */

// Hapus data lokal dari versi lama.
try {
    ['filemate_leaderboard', 'filemate_feedbacks', 'filemate_final_score', 'filemate_seconds',
     'filemate_mistakes', 'filemate_history', 'filemate_session_saved']
        .forEach(k => localStorage.removeItem(k));
} catch (e) { /* Storage tidak tersedia. */ }

/** Ambil JSON; null jika request gagal. */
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
