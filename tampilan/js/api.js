// Pembungkus fetch ke backend Flask.

// Key lama dari versi yang menyimpan data di browser; datanya sekarang hanya di server.
try {
    ['filemate_leaderboard', 'filemate_feedbacks', 'filemate_final_score', 'filemate_seconds',
     'filemate_mistakes', 'filemate_history', 'filemate_session_saved']
        .forEach(k => localStorage.removeItem(k));
} catch (e) { /* abaikan (mode privat / storage diblokir) */ }

// Untuk layar yang perlu membedakan error API dari error koneksi.
async function apiFetchJSONDetailed(url, options = {}) {
    try {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json' },
            ...options
        });
        let body;
        try {
            body = await res.json();
        } catch (err) {
            return { ok: false, status: res.status, body: null, errorCode: 'invalid_json' };
        }
        return { ok: res.ok, status: res.status, body: body || {}, errorCode: res.ok ? null : 'http_error' };
    } catch (err) {
        return { ok: false, status: 0, body: null, errorCode: 'network_error' };
    }
}

// Null kalau gagal.
async function apiFetchJSON(url, options = {}) {
    const hasil = await apiFetchJSONDetailed(url, options);
    return hasil.ok ? hasil.body : null;
}

// Status ikut dikembalikan supaya pemanggil bisa membedakan 4xx.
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

// Multipart khusus pindai; filename dibuat generik dan browser mengatur boundary.
async function apiKirimPindai(url, bagian, requestOptions = {}) {
    try {
        const formData = new FormData();
        bagian.forEach((item, index) => {
            const isi = item && Object.prototype.hasOwnProperty.call(item, 'isi') ? item.isi : item;
            formData.append('bagian', isi, `bagian-${index + 1}`);
        });
        const fetchOptions = { method: 'POST', body: formData };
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

// Tahap lanjutan FileMate Check. Tidak ada fallback contoh untuk hasil layanan.
const ENDPOINT_CEK = {
    'reputasi-file': '/api/cek/reputasi-file',
    'reputasi-link': '/api/cek/reputasi-link',
    'pindai': '/api/cek/pindai',
    'sandbox': '/api/cek/sandbox'
};

// Satu pintu ke tahap 2/3; hasil hanya berasal dari respons backend.
async function cekLanjut(jenis, data) {
    const endpoint = ENDPOINT_CEK[jenis];
    if (!endpoint) return { ok: false, errorCode: 'unsupported_endpoint' };
    const hasil = jenis === 'pindai'
        ? await apiKirimPindai(endpoint, data.bagian)
        : await apiKirimJSON(endpoint, data);
    if (!hasil.ok) {
        return {
            ok: false,
            status: hasil.status,
            errorCode: hasil.errorCode || (hasil.status ? 'http_error' : 'network_error')
        };
    }
    if (hasil.body.status !== 'ok' || !hasil.body.data || typeof hasil.body.data !== 'object') {
        return { ok: false, status: hasil.status, errorCode: 'invalid_response' };
    }
    return { ok: true, data: hasil.body.data };
}
