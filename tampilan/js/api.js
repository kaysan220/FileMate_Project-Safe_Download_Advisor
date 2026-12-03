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

/** POST JSON yang butuh pesan error dari server. Mengembalikan {ok, status, body}. */
async function apiKirimJSON(url, data) {
    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        let body = {};
        try { body = await res.json(); } catch (e) { body = {}; }
        return { ok: res.ok, status: res.status, body: body || {} };
    } catch (err) {
        return { ok: false, status: 0, body: { message: 'Server tidak dapat dihubungi. Pastikan server Python berjalan.' } };
    }
}
