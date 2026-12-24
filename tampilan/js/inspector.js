/* Pemindai file lokal. */

let lastScannedFileHash = '';
let lastScannedFileHashStatus = 'not_run';
let lastScannedFileHashMessage = 'Pilih berkas untuk menghitung hash.';
let currentRiskAnalyzers = [];
let currentRiskAnalysisStatus = 'unsupported';
let currentLocalAnalysisPending = false;
let currentVirusTotalReputation = null;
let currentRiskAssessment = null;
let currentFileScanGeneration = 0;

const INSPECTOR_HASH_LIMITS = Object.freeze({
    maxFileSizeBytes: 2 * 1024 * 1024 * 1024,
    chunkBytes: 1024 * 1024
});

const INSPECTOR_TIMEOUTS = Object.freeze({
    virusTotalLookupMs: 6500
});

function inspectorSetScanStatus(message, state = 'info') {
    const status = document.getElementById('liveScanStatus');
    const resultBox = document.getElementById('liveScanResult');
    const colors = {
        info: 'var(--text-secondary)',
        loading: 'var(--accent)',
        complete: 'var(--safe)',
        partial: 'var(--warning)',
        unsupported: 'var(--warning)',
        error: 'var(--danger)'
    };
    if (status) {
        status.textContent = message;
        status.style.color = colors[state] || colors.info;
    }
    if (resultBox && typeof resultBox.setAttribute === 'function') {
        resultBox.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
    }
}

function inspectorResolveAnalysisStatus(analyzers) {
    const statuses = analyzers
        .map(analyzer => analyzer && analyzer.status)
        .filter(status => ['completed', 'partial', 'unsupported', 'error'].includes(status));
    if (!statuses.length) return 'unsupported';
    if (statuses.includes('partial')) return 'partial';
    if (statuses.includes('completed')) {
        return statuses.some(status => status === 'unsupported' || status === 'error')
            ? 'partial'
            : 'completed';
    }
    if (statuses.includes('error')) return 'error';
    return 'unsupported';
}

function inspectorCreateSha256Result(status, message, value = null, error = null) {
    return {
        algorithm: 'SHA-256',
        status,
        value,
        message,
        error
    };
}

// Web Crypto digest() hanya menerima seluruh file dalam satu buffer, sehingga SHA-256
// dihitung inkremental per chunk agar file besar tidak perlu dimuat utuh ke memori.
const INSPECTOR_SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function inspectorSha256Create() {
    return {
        h: new Uint32Array([
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ]),
        block: new Uint8Array(64),
        blockLength: 0,
        totalBytes: 0,
        schedule: new Uint32Array(64)
    };
}

function inspectorSha256Compress(state, bytes, offset) {
    const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits));
    const w = state.schedule;
    for (let i = 0; i < 16; i++) {
        const j = offset + i * 4;
        w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }

    const h = state.h;
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (let i = 0; i < 64; i++) {
        const bigS1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + bigS1 + ch + INSPECTOR_SHA256_K[i] + w[i]) >>> 0;
        const bigS0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (bigS0 + maj) >>> 0;
        hh = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
}

function inspectorSha256Update(state, bytes) {
    let offset = 0;
    state.totalBytes += bytes.length;
    if (state.blockLength > 0) {
        const take = Math.min(64 - state.blockLength, bytes.length);
        state.block.set(bytes.subarray(0, take), state.blockLength);
        state.blockLength += take;
        offset = take;
        if (state.blockLength < 64) return;
        inspectorSha256Compress(state, state.block, 0);
        state.blockLength = 0;
    }
    for (; offset + 64 <= bytes.length; offset += 64) {
        inspectorSha256Compress(state, bytes, offset);
    }
    if (offset < bytes.length) {
        state.block.set(bytes.subarray(offset), 0);
        state.blockLength = bytes.length - offset;
    }
}

function inspectorSha256Finish(state) {
    const block = state.block;
    let length = state.blockLength;
    block[length++] = 0x80;
    if (length > 56) {
        block.fill(0, length);
        inspectorSha256Compress(state, block, 0);
        length = 0;
    }
    block.fill(0, length);
    const bitLengthHigh = Math.floor(state.totalBytes / 0x20000000);
    const bitLengthLow = (state.totalBytes * 8) >>> 0;
    for (let i = 0; i < 4; i++) {
        block[56 + i] = bitLengthHigh >>> (24 - i * 8);
        block[60 + i] = bitLengthLow >>> (24 - i * 8);
    }
    inspectorSha256Compress(state, block, 0);
    return Array.from(state.h, word => word.toString(16).padStart(8, '0')).join('');
}

function inspectorCreateSha256UnavailableResult() {
    const error = {
        code: 'HASH_UNAVAILABLE',
        analyzerId: 'sha256',
        message: 'File.slice() atau Blob.arrayBuffer() tidak tersedia pada browser ini.'
    };
    return inspectorCreateSha256Result('unsupported', error.message, null, error);
}

async function calculateFileSha256(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 0) {
        const error = {
            code: 'INVALID_FILE_INPUT',
            analyzerId: 'sha256',
            message: 'File yang dipilih tidak dapat dibaca untuk menghitung SHA-256.'
        };
        return inspectorCreateSha256Result('error', error.message, null, error);
    }

    if (file.size > INSPECTOR_HASH_LIMITS.maxFileSizeBytes) {
        return inspectorCreateSha256Result(
            'not_run',
            'Ukuran file melebihi batas hash browser 2 GiB; hash tidak dihitung.'
        );
    }

    if (typeof file.slice !== 'function') {
        return inspectorCreateSha256UnavailableResult();
    }

    const state = inspectorSha256Create();
    let offset = 0;
    try {
        while (offset < file.size) {
            const end = Math.min(offset + INSPECTOR_HASH_LIMITS.chunkBytes, file.size);
            let chunkBuffer;
            try {
                const chunk = file.slice(offset, end);
                if (!chunk || typeof chunk.arrayBuffer !== 'function') {
                    return inspectorCreateSha256UnavailableResult();
                }
                chunkBuffer = await chunk.arrayBuffer();
            } catch (error) {
                const readError = {
                    code: 'FILE_READ_FAILED',
                    analyzerId: 'sha256',
                    message: 'Byte file yang dipilih gagal dibaca untuk menghitung SHA-256.'
                };
                return inspectorCreateSha256Result('error', readError.message, null, readError);
            }
            if (!chunkBuffer || chunkBuffer.byteLength !== end - offset) {
                const error = {
                    code: 'FILE_READ_INCOMPLETE',
                    analyzerId: 'sha256',
                    message: 'Jumlah byte yang dibaca tidak sama dengan ukuran file yang dipilih.'
                };
                return inspectorCreateSha256Result('error', error.message, null, error);
            }
            inspectorSha256Update(state, new Uint8Array(chunkBuffer));
            offset = end;
        }
        return inspectorCreateSha256Result(
            'completed',
            'Hash dihitung dari byte file yang dipilih.',
            inspectorSha256Finish(state)
        );
    } catch (error) {
        const digestError = {
            code: 'HASH_COMPUTATION_FAILED',
            analyzerId: 'sha256',
            message: 'Perhitungan SHA-256 gagal untuk file ini.'
        };
        return inspectorCreateSha256Result('error', digestError.message, null, digestError);
    }
}

function setVirusTotalLookupHash(hash) {
    const button = document.getElementById('vtLookupBtn');
    const reputationButton = document.getElementById('vtReputationLookupBtn');
    if (reputationButton) {
        reputationButton.disabled = !hash;
        reputationButton.style.opacity = hash ? '' : '0.55';
    }
    if (!button) return;

    if (hash) {
        button.href = `https://www.virustotal.com/gui/search/${hash}`;
        button.removeAttribute('aria-disabled');
        button.removeAttribute('tabindex');
        button.style.opacity = '';
    } else {
        button.removeAttribute('href');
        button.setAttribute('aria-disabled', 'true');
        button.setAttribute('tabindex', '-1');
        button.style.opacity = '0.55';
    }
}

function renderSha256Result(result) {
    lastScannedFileHashStatus = result.status;
    lastScannedFileHashMessage = result.message;
    lastScannedFileHash = result.status === 'completed' ? result.value : '';

    const hashOutput = document.getElementById('liveHash');
    if (hashOutput) hashOutput.textContent = lastScannedFileHash;
    const statusOutput = document.getElementById('liveHashStatus');
    if (statusOutput) {
        statusOutput.textContent = `SHA-256 ${result.status}: ${result.message}`;
    }
    const copyButton = document.getElementById('copyHashBtn');
    if (copyButton) copyButton.disabled = result.status !== 'completed';

    setVirusTotalLookupHash(lastScannedFileHash);
    if (document.getElementById('manualOfficialHash')) checkManualHashMatch();
}

function inspectorCopyScannedHash() {
    const hash = lastScannedFileHash;
    if (!hash) return;
    const status = document.getElementById('liveHashStatus');
    if (typeof navigator === 'undefined'
        || !navigator.clipboard
        || typeof navigator.clipboard.writeText !== 'function') {
        if (status) status.textContent = 'Clipboard tidak tersedia; salin hash secara manual.';
        return;
    }
    navigator.clipboard.writeText(hash).then(() => {
        if (typeof showToastNotification === 'function') {
            showToastNotification('<strong style="color:var(--safe);">Kode SHA-256 berhasil disalin!</strong>');
        }
    }).catch(error => {
        if (typeof console !== 'undefined' && typeof console.error === 'function') {
            console.error('Gagal menyalin SHA-256 ke clipboard.', error);
        }
        if (status) status.textContent = 'Hash tidak dapat disalin otomatis; salin teks hash secara manual.';
    });
}

async function inspectorHandleFileReadFailure(file, code, status, message, generation) {
    if (generation !== currentFileScanGeneration) return null;
    const error = { code, analyzerId: 'file-reader', message };
    const identification = identifyFileSignature(file.name, [], file.size);
    document.getElementById('liveRealContent').textContent =
        'detected_type: unknown | Header: tidak dapat dibaca';
    document.getElementById('liveXrayName').textContent = file.name;
    renderIdentificationResult(identification);

    const sha256Result = await calculateFileSha256(file);
    if (generation !== currentFileScanGeneration) return null;
    renderSha256Result(sha256Result);
    currentRiskAnalyzers = [];
    currentLocalAnalysisPending = false;
    currentRiskAnalysisStatus = 'error';
    const riskAssessment = refreshLiveRiskAssessment();
    inspectorSetScanStatus(
        status === 'unsupported'
            ? `Pemindaian terbatas: ${message}`
            : `Pemindaian gagal: ${message}`,
        status === 'unsupported' ? 'unsupported' : 'error'
    );
    return {
        identification,
        peAnalysis: null,
        digitalSignatureAnalysis: null,
        metadataAnalysis: null,
        extendedFormatAnalysis: null,
        staticThreatAnalysis: null,
        sha256: {
            algorithm: sha256Result.algorithm,
            status: sha256Result.status,
            value: sha256Result.value,
            message: sha256Result.message
        },
        reputation: currentVirusTotalReputation || {
            provider: 'virustotal',
            status: 'not_requested',
            verdict: 'unknown',
            counts: null,
            checkedAt: null,
            reportUrl: null
        },
        risk: riskAssessment,
        errors: [error, ...(sha256Result.error ? [sha256Result.error] : [])],
        fileReadStatus: status
    };
}

const INSPECTOR_FORMATS = [
    {
        id: 'windows-mz',
        detectedType: 'application/x-dosexec',
        label: 'Header MZ (keluarga executable Windows/DOS)',
        executionType: 'executable',
        extensions: ['exe', 'dll', 'sys', 'scr', 'cpl', 'ocx', 'drv', 'com'],
        compatibleExtensions: [],
        signatures: [{ offset: 0, bytes: [0x4D, 0x5A], minSize: 64, confidence: 'medium' }]
    },
    {
        id: 'elf',
        detectedType: 'application/x-elf',
        label: 'File ELF (jenis binari belum diperinci)',
        executionType: 'unknown',
        extensions: ['elf', 'so', 'o', 'ko'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0x7F, 0x45, 0x4C, 0x46],
            minSize: bytes => bytes[4] === 1 ? 52 : 64,
            confidence: 'high',
            validate: bytes => (bytes[4] === 1 || bytes[4] === 2)
                && (bytes[5] === 1 || bytes[5] === 2)
                && bytes[6] === 1
        }]
    },
    {
        id: 'jpeg',
        detectedType: 'image/jpeg',
        label: 'Gambar JPEG',
        extensions: ['jpg', 'jpeg'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0xFF, 0xD8, 0xFF],
            minSize: 4,
            confidence: 'high',
            validate: bytes => bytes[3] >= 0xC0 && bytes[3] <= 0xFE
        }]
    },
    {
        id: 'png',
        detectedType: 'image/png',
        label: 'Gambar PNG',
        extensions: ['png'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
            minSize: 33,
            confidence: 'high',
            validate: bytes => bytes[8] === 0 && bytes[9] === 0 && bytes[10] === 0
                && bytes[11] === 13 && bytes[12] === 0x49 && bytes[13] === 0x48
                && bytes[14] === 0x44 && bytes[15] === 0x52
        }]
    },
    {
        id: 'gif',
        detectedType: 'image/gif',
        label: 'Gambar GIF',
        extensions: ['gif'],
        compatibleExtensions: [],
        signatures: [
            { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61], minSize: 13, confidence: 'high' },
            { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], minSize: 13, confidence: 'high' }
        ]
    },
    {
        id: 'pdf',
        detectedType: 'application/pdf',
        label: 'Dokumen PDF',
        extensions: ['pdf'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0x25, 0x50, 0x44, 0x46, 0x2D],
            minSize: 8,
            confidence: 'high',
            validate: bytes => bytes[5] >= 0x30 && bytes[5] <= 0x39
                && bytes[6] === 0x2E
                && bytes[7] >= 0x30 && bytes[7] <= 0x39
        }]
    },
    {
        id: 'zip',
        detectedType: 'application/zip',
        label: 'Container ZIP (subtipe belum diverifikasi)',
        extensions: ['zip'],
        compatibleExtensions: [
            'docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'pptm',
            'odt', 'ods', 'odp', 'apk', 'jar'
        ],
        signatures: [
            { offset: 0, bytes: [0x50, 0x4B, 0x03, 0x04], minSize: 30, confidence: 'high' },
            { offset: 0, bytes: [0x50, 0x4B, 0x05, 0x06], minSize: 22, confidence: 'high' }
        ]
    },
    {
        id: 'ole-compound',
        detectedType: 'application/x-ole-storage',
        label: 'Container OLE (subtipe belum diverifikasi)',
        extensions: ['cfb'],
        compatibleExtensions: ['doc', 'xls', 'ppt', 'msi'],
        signatures: [{
            offset: 0,
            bytes: [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1],
            minSize: 512,
            confidence: 'high'
        }]
    },
    {
        id: 'rar',
        detectedType: 'application/vnd.rar',
        label: 'Arsip RAR',
        extensions: ['rar'],
        compatibleExtensions: [],
        signatures: [
            { offset: 0, bytes: [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x00], minSize: 14, confidence: 'high' },
            { offset: 0, bytes: [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x01, 0x00], minSize: 16, confidence: 'high' }
        ]
    },
    {
        id: '7zip',
        detectedType: 'application/x-7z-compressed',
        label: 'Arsip 7z',
        extensions: ['7z'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C],
            minSize: 32,
            confidence: 'high',
            validate: bytes => bytes[6] === 0
        }]
    },
    {
        id: 'isobmff',
        detectedType: 'application/isobmff',
        label: 'Container ISO BMFF (subtipe belum diverifikasi)',
        extensions: [],
        compatibleExtensions: ['mp4', 'm4v', 'm4a', 'mov', '3gp'],
        signatures: [{
            offset: 4,
            bytes: [0x66, 0x74, 0x79, 0x70],
            minSize: 16,
            confidence: 'medium',
            validate: (bytes, fileSize) => {
                const boxSize = bytes[0] * 0x1000000 + (bytes[1] << 16)
                    + (bytes[2] << 8) + bytes[3];
                if (boxSize === 1) return fileSize < 24 ? 'truncated' : true;
                if (boxSize === 0) return true;
                if (boxSize < 16) return false;
                return boxSize > fileSize ? 'truncated' : true;
            }
        }]
    },
    {
        id: 'ebml',
        detectedType: 'application/ebml',
        label: 'Container EBML (MKV/WebM belum dapat dibedakan dari header)',
        extensions: [],
        compatibleExtensions: ['mkv', 'webm', 'mka', 'weba'],
        signatures: [{
            offset: 0,
            bytes: [0x1A, 0x45, 0xDF, 0xA3],
            minSize: 8,
            confidence: 'medium'
        }]
    },
    {
        id: 'mp3',
        detectedType: 'audio/mpeg',
        label: 'Audio MPEG (MP3)',
        extensions: ['mp3'],
        compatibleExtensions: [],
        signatures: [{
            offset: 0,
            bytes: [0x49, 0x44, 0x33],
            minSize: 10,
            confidence: 'high',
            validate: bytes => bytes[3] >= 2 && bytes[3] <= 4
                && bytes[4] !== 0xFF
                && bytes.slice(6, 10).every(byte => (byte & 0x80) === 0)
        }]
    }
];

const INSPECTOR_DECOY_EXTENSIONS = [
    'pdf', 'doc', 'docx', 'docm', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'pptm',
    'txt', 'jpg', 'jpeg', 'png', 'gif', 'mp3', 'mp4', 'mkv', 'zip', 'rar', '7z', 'csv'
];
const INSPECTOR_ACTIVE_EXTENSIONS = [
    'exe', 'msi', 'bat', 'vbs', 'scr', 'sh', 'cmd', 'ps1', 'com', 'pif',
    'dll', 'sys', 'cpl', 'ocx', 'drv', 'js', 'jse', 'wsf', 'wsh', 'hta',
    'jar', 'lnk', 'elf', 'so', 'o', 'ko'
];
const INSPECTOR_KNOWN_EXTENSIONS = [
    'exe', 'dll', 'sys', 'scr', 'cpl', 'ocx', 'drv', 'com', 'elf', 'so', 'o', 'ko',
    'jpg', 'jpeg', 'png', 'gif', 'pdf', 'zip', 'docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'pptm', 'odt',
    'ods', 'odp', 'apk', 'jar', 'cfb', 'doc', 'xls', 'ppt', 'msi', 'rar',
    '7z', 'mp4', 'm4v', 'm4a', 'mov', '3gp', 'mkv', 'webm', 'mka', 'weba', 'mp3',
    'txt', 'csv', 'bat', 'vbs', 'sh', 'cmd', 'ps1', 'pif', 'js', 'jse',
    'wsf', 'wsh', 'hta', 'lnk'
];

function inspectorMatchesAt(bytes, signature, offset) {
    if (bytes.length < offset + signature.length) return false;
    return signature.every((byte, index) => bytes[offset + index] === byte);
}

function inspectorMatchesPartial(bytes, signature, offset) {
    const available = bytes.length - offset;
    if (available <= 0 || available >= signature.length) return false;
    return signature.slice(0, available).every((byte, index) => bytes[offset + index] === byte);
}

function inspectorNameFacts(fileName) {
    const originalName = String(fileName || '').split(/[\\/]/).pop() || '';
    const normalizedName = originalName.trim().replace(/[. ]+$/g, '');
    const segments = normalizedName.split('.');
    const hasExtension = normalizedName.lastIndexOf('.') > 0;
    const extensionChain = hasExtension
        ? segments.slice(1).map(part => part.trim().toLowerCase()).filter(Boolean)
        : [];
    const claimedExtension = extensionChain.length
        ? extensionChain[extensionChain.length - 1]
        : null;
    const namePatterns = [];

    if (/[. ]+$/.test(originalName)) {
        namePatterns.push({ id: 'trailing_dot_or_space' });
    }

    if (claimedExtension && INSPECTOR_ACTIVE_EXTENSIONS.includes(claimedExtension)) {
        const misleadingExtension = extensionChain.slice(0, -1)
            .find(extension => INSPECTOR_DECOY_EXTENSIONS.includes(extension));
        if (misleadingExtension) {
            namePatterns.push({
                id: 'double_extension',
                misleadingExtension,
                activeExtension: claimedExtension
            });
        }
    }

    return { claimedExtension, extensionChain, namePatterns };
}

function inspectorMp3FrameMatches(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xFF || (bytes[1] & 0xE0) !== 0xE0) return false;
    const version = (bytes[1] >> 3) & 0x03;
    const layer = (bytes[1] >> 1) & 0x03;
    const bitrateIndex = (bytes[2] >> 4) & 0x0F;
    const sampleRateIndex = (bytes[2] >> 2) & 0x03;
    return version !== 1 && layer !== 0 && bitrateIndex !== 0 && bitrateIndex !== 0x0F
        && sampleRateIndex !== 0x03;
}

function inspectorMp3FrameIsPartial(bytes) {
    if (bytes.length === 0 || bytes[0] !== 0xFF) return false;
    if (bytes.length === 1) return true;
    if ((bytes[1] & 0xE0) !== 0xE0) return false;
    if (bytes.length === 2) return true;
    if (bytes.length === 3) {
        const version = (bytes[1] >> 3) & 0x03;
        const layer = (bytes[1] >> 1) & 0x03;
        const bitrateIndex = (bytes[2] >> 4) & 0x0F;
        const sampleRateIndex = (bytes[2] >> 2) & 0x03;
        return version !== 1 && layer !== 0 && bitrateIndex !== 0 && bitrateIndex !== 0x0F
            && sampleRateIndex !== 0x03;
    }
    return false;
}

function identifyFileSignature(fileName, rawBytes, fileSize) {
    const bytes = Array.from(rawBytes || []);
    const size = Number.isFinite(fileSize) ? Math.max(0, fileSize) : bytes.length;
    const nameFacts = inspectorNameFacts(fileName);
    const headerHex = bytes.slice(0, 8)
        .map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const baseResult = {
        status: 'unknown',
        detected_type: null,
        detectedTypeLabel: null,
        candidate_type: null,
        candidateLabel: null,
        headerStatus: size === 0 ? 'empty' : 'unrecognized',
        confidence: 'low',
        signature: null,
        headerHex,
        claimedExtension: nameFacts.claimedExtension,
        extensionMatch: 'unknown',
        namePatterns: nameFacts.namePatterns,
        executionType: null
    };

    if (size === 0) return baseResult;

    const matches = [];
    const partialMatches = [];
    const truncatedMatches = [];
    const invalidMatches = [];

    INSPECTOR_FORMATS.forEach(format => {
        format.signatures.forEach(signature => {
            if (!inspectorMatchesAt(bytes, signature.bytes, signature.offset)) {
                if (inspectorMatchesPartial(bytes, signature.bytes, signature.offset)) {
                    partialMatches.push({ format, signature, signatureComplete: false });
                }
                return;
            }

            const minimumSize = typeof signature.minSize === 'function'
                ? signature.minSize(bytes)
                : signature.minSize;
            const candidate = { format, signature, signatureComplete: true };

            if (size < minimumSize) {
                truncatedMatches.push(candidate);
                return;
            }

            const validation = signature.validate
                ? signature.validate(bytes, size)
                : true;
            if (validation === 'truncated') {
                truncatedMatches.push(candidate);
            } else if (validation) {
                matches.push(candidate);
            } else {
                invalidMatches.push(candidate);
            }
        });
    });

    if (inspectorMp3FrameMatches(bytes)) {
        matches.push({
            format: INSPECTOR_FORMATS.find(format => format.id === 'mp3'),
            signature: { offset: 0, bytes: bytes.slice(0, 4), confidence: 'high' },
            signatureComplete: true
        });
    } else if (inspectorMp3FrameIsPartial(bytes)) {
        partialMatches.push({
            format: INSPECTOR_FORMATS.find(format => format.id === 'mp3'),
            signature: { offset: 0, bytes: bytes.slice(0, 4), confidence: 'low' },
            signatureComplete: false
        });
    }

    const uniqueMatches = [];
    matches.forEach(candidate => {
        const existing = uniqueMatches.find(item => item.format.id === candidate.format.id);
        if (!existing) uniqueMatches.push(candidate);
        else if (candidate.signature.bytes.length > existing.signature.bytes.length) {
            existing.signature = candidate.signature;
        }
    });

    if (uniqueMatches.length > 1) {
        return {
            ...baseResult,
            headerStatus: 'ambiguous',
            candidateLabel: uniqueMatches.map(item => item.format.label).join(' / ')
        };
    }

    let selected = uniqueMatches[0] || null;
    let headerStatus = selected ? 'matched' : 'unrecognized';

    if (!selected && truncatedMatches.length) {
        selected = truncatedMatches.sort((a, b) => b.signature.bytes.length - a.signature.bytes.length)[0];
        headerStatus = 'truncated';
    } else if (!selected && partialMatches.length) {
        selected = partialMatches.sort((a, b) => b.signature.bytes.length - a.signature.bytes.length)[0];
        headerStatus = 'truncated';
    } else if (!selected && invalidMatches.length) {
        selected = invalidMatches.sort((a, b) => b.signature.bytes.length - a.signature.bytes.length)[0];
        headerStatus = 'invalid_header';
    }

    if (!selected) return baseResult;

    const isIdentified = headerStatus === 'matched'
        || (headerStatus === 'truncated' && selected.signatureComplete);
    const format = selected.format;
    const extensionMatch = headerStatus !== 'matched' || !nameFacts.claimedExtension
        ? 'unknown'
        : format.extensions.includes(nameFacts.claimedExtension)
            ? 'match'
            : format.compatibleExtensions.includes(nameFacts.claimedExtension)
                ? 'compatible'
                : INSPECTOR_KNOWN_EXTENSIONS.includes(nameFacts.claimedExtension)
                    ? 'mismatch'
                    : 'unknown';

    return {
        ...baseResult,
        status: isIdentified ? 'identified' : 'unknown',
        detected_type: isIdentified ? format.detectedType : null,
        detectedTypeLabel: isIdentified ? format.label : null,
        candidate_type: isIdentified ? null : format.detectedType,
        candidateLabel: isIdentified ? null : format.label,
        headerStatus,
        confidence: headerStatus === 'matched' ? selected.signature.confidence : 'low',
        signature: {
            offsetBytes: selected.signature.offset,
            hex: selected.signature.bytes
                .map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
        },
        extensionMatch,
        executionType: isIdentified ? format.executionType || null : null
    };
}

function renderIdentificationResult(identification) {
    const verdictEl = document.getElementById('liveVerdict');
    if (!verdictEl) return;

    let title;
    let message;
    let tone = 'accent';
    const detectedLabel = identification.detectedTypeLabel || identification.candidateLabel;
    const extension = identification.claimedExtension
        ? `.${identification.claimedExtension}`
        : 'tanpa ekstensi';

    if (identification.headerStatus === 'empty') {
        title = 'FILE KOSONG — TIPE BELUM DAPAT DIIDENTIFIKASI';
        message = 'Tidak ada byte untuk diperiksa. File kosong tidak dianggap aman maupun berbahaya.';
        tone = 'warning';
    } else if (identification.headerStatus === 'truncated') {
        title = 'HEADER TIDAK LENGKAP — IDENTIFIKASI BELUM PASTI';
        message = detectedLabel
            ? `Awalan signature mengarah ke ${detectedLabel}, tetapi data tidak cukup untuk mengonfirmasi header.`
            : 'Byte file berakhir sebelum signature yang didukung dapat diperiksa seluruhnya.';
        tone = 'warning';
    } else if (identification.headerStatus === 'invalid_header') {
        title = 'HEADER SIGNATURE TIDAK VALID';
        message = `Awalan file menyerupai ${detectedLabel}, tetapi pemeriksaan header tambahan tidak valid.`;
        tone = 'warning';
    } else if (identification.headerStatus === 'ambiguous') {
        title = 'IDENTIFIKASI SIGNATURE AMBIGU';
        message = 'Lebih dari satu signature didukung cocok; tipe file tidak dipilih secara otomatis.';
        tone = 'warning';
    } else if (identification.extensionMatch === 'mismatch') {
        title = 'EKSTENSI TIDAK SESUAI DENGAN SIGNATURE';
        message = `Tipe terdeteksi ${identification.detected_type}, sedangkan ekstensi nama file adalah ${extension}. Ketidaksesuaian ini bukan bukti malware.`;
        tone = 'warning';
    } else if (identification.namePatterns.length) {
        title = 'POLA NAMA FILE BERPOTENSI MENYESATKAN';
        const pattern = identification.namePatterns[0];
        message = pattern.id === 'double_extension'
            ? `Ekstensi .${pattern.misleadingExtension} diikuti .${pattern.activeExtension}. Ini pola nama yang perlu diperiksa, bukan bukti file berbahaya.`
            : 'Nama file memiliki titik atau spasi di akhir yang dapat ditafsirkan berbeda oleh sistem.';
        tone = 'warning';
    } else if (identification.status !== 'identified') {
        title = 'TIPE FILE TIDAK DIKENALI';
        message = 'Tidak ada signature yang didukung dan valid. Tipe serta keamanan file tidak dapat disimpulkan.';
    } else if (identification.executionType === 'executable') {
        title = 'FORMAT EXECUTABLE TERIDENTIFIKASI';
        message = `${identification.detectedTypeLabel} terdeteksi. Format executable saja tidak membuktikan file berbahaya.`;
        tone = 'warning';
    } else if (identification.extensionMatch === 'compatible') {
        title = 'CONTAINER SESUAI, SUBTIPE BELUM DIVERIFIKASI';
        message = `${identification.detectedTypeLabel} kompatibel dengan ekstensi ${extension}, tetapi signature ini tidak membuktikan subtipe atau keamanan file.`;
    } else if (identification.extensionMatch === 'match') {
        title = 'SIGNATURE COCOK DENGAN EKSTENSI';
        message = `${identification.detectedTypeLabel} terdeteksi dan konsisten dengan ${extension}. Ini identifikasi format, bukan jaminan aman.`;
    } else {
        title = 'TIPE FILE TERIDENTIFIKASI';
        message = `${identification.detectedTypeLabel} terdeteksi; kecocokan dengan ekstensi ${extension} tidak dapat dipastikan.`;
    }

    const box = document.createElement('div');
    box.style.padding = '16px 18px';
    box.style.borderRadius = '10px';
    box.style.border = `1.5px solid var(--${tone})`;
    box.style.borderLeft = `6px solid var(--${tone})`;
    box.style.background = `var(--${tone}-soft)`;

    const heading = document.createElement('strong');
    heading.textContent = title;
    heading.style.color = `var(--${tone})`;
    heading.style.display = 'block';
    heading.style.fontSize = '0.95rem';

    const detail = document.createElement('p');
    detail.textContent = message;
    detail.style.fontSize = '0.86rem';
    detail.style.color = 'var(--text-primary)';
    detail.style.marginTop = '6px';
    detail.style.lineHeight = '1.55';

    box.appendChild(heading);
    box.appendChild(detail);
    while (verdictEl.firstChild) verdictEl.removeChild(verdictEl.firstChild);
    verdictEl.appendChild(box);
}

function createPECard() {
    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = '1px solid var(--border-color)';
    card.style.background = 'var(--bg-subtle)';
    return card;
}

function appendPELine(card, text, tagName = 'p') {
    const line = document.createElement(tagName);
    line.textContent = text;
    line.style.fontSize = '0.82rem';
    line.style.color = 'var(--text-secondary)';
    line.style.marginTop = '6px';
    card.appendChild(line);
}

function renderPEAnalysis(analysis) {
    const panel = document.getElementById('livePEAnalysis');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = createPECard();

    const heading = document.createElement('strong');
    heading.textContent = `Analisis struktur PE — ${analysis.status.toUpperCase()}`;
    heading.style.display = 'block';
    heading.style.color = 'var(--accent)';
    card.appendChild(heading);

    const appendLine = (text, tagName) => appendPELine(card, text, tagName);

    appendLine('Pemeriksaan struktur dan import ini bukan verdict malware.');
    appendLine(`Status PE: ${analysis.peStatus}; byte dibaca: ${analysis.bytesRead}/${analysis.fileSizeBytes}.`);

    if (analysis.headers.coff) {
        const optional = analysis.headers.optional || {};
        appendLine(
            `Machine ${analysis.headers.coff.machineHex}; ${analysis.headers.coff.numberOfSections} section; Optional Header ${optional.format || 'tidak dikenali'}.`
        );
    }

    if (analysis.sections.length) {
        appendLine(`Sections (${analysis.sections.length}):`, 'strong');
        analysis.sections.slice(0, 10).forEach(section => {
            appendLine(
                `${section.name}: raw ${section.rawOffset}+${section.rawSize} (${section.rawRangeValid ? 'dalam batas' : 'di luar batas'}); RVA ${section.virtualAddress}+${section.virtualSize} (${section.virtualRangeValid ? 'dalam batas' : 'tidak valid'}).`,
                'div'
            );
        });
        if (analysis.sections.length > 10) {
            appendLine(`${analysis.sections.length - 10} section lain disembunyikan.`);
        }
    }

    if (analysis.anomalies.length) {
        appendLine(`Anomali struktur (${analysis.anomalies.length}) — tidak otomatis berarti malware:`, 'strong');
        analysis.anomalies.slice(0, 10).forEach(anomaly => {
            appendLine(`${anomaly.code}: ${anomaly.message}`, 'div');
        });
        if (analysis.anomalies.length > 10) {
            appendLine(`${analysis.anomalies.length - 10} anomali lain disembunyikan.`);
        }
    }

    analysis.errors.forEach(error => appendLine(`${error.code}: ${error.message}`));
    panel.appendChild(card);
    renderPEImports(analysis);
}

function renderPEImports(analysis) {
    const panel = document.getElementById('livePEImports');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = createPECard();
    appendPELine(
        card,
        `Import Table: ${analysis.imports.status}; ${analysis.imports.libraries.length} library; ${analysis.imports.symbolCount} symbol.`
    );
    analysis.imports.libraries.slice(0, 10).forEach(library => {
        const examples = library.symbols.length ? ` — ${library.symbols.slice(0, 5).join(', ')}` : '';
        appendPELine(card, `${library.name} (${library.symbolCount} symbol)${examples}`, 'div');
    });
    if (analysis.imports.libraries.length > 10) {
        appendPELine(card, `${analysis.imports.libraries.length - 10} library lain disembunyikan.`);
    }
    panel.appendChild(card);
}

function renderDigitalSignatureAnalysis(analysis) {
    const panel = document.getElementById('liveDigitalSignatureAnalysis');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = '1px solid var(--border-color)';
    card.style.background = 'var(--bg-subtle)';

    const heading = document.createElement('strong');
    heading.textContent = `Informasi tanda tangan digital — ${analysis.status.toUpperCase()}`;
    heading.style.display = 'block';
    heading.style.color = 'var(--accent)';
    card.appendChild(heading);

    const appendLine = text => {
        const line = document.createElement('p');
        line.textContent = text;
        line.style.fontSize = '0.82rem';
        line.style.color = 'var(--text-secondary)';
        line.style.marginTop = '6px';
        card.appendChild(line);
    };

    appendLine(`Informasi Certificate Table: ${analysis.certificate.status}.`);
    if (analysis.certificate.status === 'absent') {
        appendLine('PE tidak mendeklarasikan Certificate Table; ini bukan penilaian keamanan file.');
    } else if (analysis.certificate.directoryOffset !== null) {
        appendLine(
            `Certificate Table: offset ${analysis.certificate.directoryOffset}, ukuran ${analysis.certificate.directorySize} byte.`
        );
    }
    analysis.certificate.records.forEach((record, index) => {
        appendLine(
            `Record ${index + 1}: ${record.typeLabel}, revision ${record.revision}, ${record.lengthBytes} byte.`
        );
    });
    appendLine(`Verifikasi Authenticode: ${analysis.authenticodeValidation.status}.`);
    appendLine(analysis.authenticodeValidation.message);
    analysis.warnings.forEach(warning => appendLine(`${warning.code}: ${warning.message}`));
    analysis.errors.forEach(error => appendLine(`${error.code}: ${error.message}`));
    panel.appendChild(card);
}

function renderExtendedFormatAnalysis(analysis) {
    const panel = document.getElementById('liveExtendedFormatAnalysis');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = '1px solid var(--border-color)';
    card.style.background = 'var(--bg-subtle)';

    const heading = document.createElement('strong');
    heading.textContent = `Struktur format lanjutan — ${analysis.status.toUpperCase()}`;
    heading.style.display = 'block';
    heading.style.color = 'var(--accent)';
    card.appendChild(heading);

    const appendLine = (text, tagName = 'p') => {
        const line = document.createElement(tagName);
        line.textContent = text;
        line.style.fontSize = '0.82rem';
        line.style.color = 'var(--text-secondary)';
        line.style.marginTop = '6px';
        card.appendChild(line);
    };

    appendLine(`Format: ${analysis.format || 'belum didukung'}; byte dibaca: ${analysis.bytesRead}/${analysis.fileSizeBytes}.`);
    appendLine('Pemeriksaan terbatas tidak mengekstrak arsip atau menjalankan script; hasil bukan verdict aman/berbahaya.');
    if (analysis.status === 'unsupported') {
        appendLine('Parser yang diperlukan belum tersedia di mode browser; keamanan format ini belum dapat disimpulkan.');
    } else if (analysis.status === 'partial') {
        appendLine('Sebagian struktur tidak diperiksa; hasil tetap partial walau tidak ada indikator yang tampil.');
    }

    let displayedFields = 0;
    Object.entries(analysis.metadata || {}).forEach(([key, value]) => {
        if (displayedFields >= 20) return;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            Object.entries(value).forEach(([nestedKey, nestedValue]) => {
                if (displayedFields >= 20) return;
                appendLine(`${key}.${nestedKey}: ${nestedValue === null ? 'tidak tersedia' : String(nestedValue)}`);
                displayedFields += 1;
            });
        } else {
            appendLine(`${key}: ${value === null ? 'tidak tersedia' : String(value)}`);
            displayedFields += 1;
        }
    });

    if (analysis.entries.length) {
        appendLine(`Entri arsip (${analysis.entries.length}${analysis.metadata.entryCountDeclared > analysis.entries.length
            ? ` dari ${analysis.metadata.entryCountDeclared}`
            : ''} ditampilkan):`, 'strong');
        analysis.entries.slice(0, 20).forEach(entry => {
            const ratio = entry.compressionRatio === null ? 'rasio tidak tersedia' : `rasio ${entry.compressionRatio}`;
            const flags = [
                entry.pathTraversal ? 'path traversal' : null,
                entry.nestedArchiveCandidate ? 'kandidat nested archive (berdasarkan nama)' : null,
                entry.encrypted ? 'terenkripsi' : null
            ].filter(Boolean);
            appendLine(
                `${entry.name}: ${entry.compressedSizeBytes}/${entry.uncompressedSizeBytes} byte, ${ratio}${flags.length ? `; ${flags.join(', ')}` : ''}`,
                'div'
            );
        });
    }
    (analysis.warnings || []).slice(0, 10).forEach(warning => {
        appendLine(`${warning.code}: ${warning.message}`);
    });
    (analysis.errors || []).forEach(error => appendLine(`${error.code}: ${error.message}`));
    panel.appendChild(card);
}

function renderMetadataAnalysis(analysis) {
    const panel = document.getElementById('liveMetadataAnalysis');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = '1px solid var(--border-color)';
    card.style.background = 'var(--bg-subtle)';

    const heading = document.createElement('strong');
    heading.textContent = `Metadata file — ${analysis.status.toUpperCase()}`;
    heading.style.display = 'block';
    heading.style.color = 'var(--accent)';
    card.appendChild(heading);

    const appendLine = text => {
        const line = document.createElement('p');
        line.textContent = text;
        line.style.fontSize = '0.82rem';
        line.style.color = 'var(--text-secondary)';
        line.style.marginTop = '6px';
        card.appendChild(line);
    };

    appendLine('Metadata berasal dari header format yang dikenal; metadata yang hilang atau tidak valid bukan verdict bahaya.');
    appendLine(`Format: ${analysis.detectedType || 'tidak diketahui'}; byte dibaca: ${analysis.bytesRead}/${analysis.fileSizeBytes}.`);
    const metadataEntries = Object.entries(analysis.metadata || {});
    if (metadataEntries.length) {
        metadataEntries.slice(0, 16).forEach(([key, value]) => {
            appendLine(`${key}: ${value === null ? 'tidak tersedia' : String(value)}`);
        });
        if (metadataEntries.length > 16) appendLine(`${metadataEntries.length - 16} field metadata lain disembunyikan.`);
    } else if (analysis.status === 'unsupported') {
        appendLine('Belum ada parser metadata aman untuk format ini; hasilnya tidak dapat disimpulkan.');
    } else if (analysis.status === 'partial') {
        appendLine('Metadata tidak cukup untuk menyimpulkan; file tidak otomatis dianggap berbahaya.');
    }
    (analysis.warnings || []).slice(0, 8).forEach(warning => {
        appendLine(`${warning.code}: ${warning.message}`);
    });
    (analysis.errors || []).forEach(error => appendLine(`${error.code}: ${error.message}`));
    panel.appendChild(card);
}

function renderStaticThreatAnalysis(analysis) {
    const panel = document.getElementById('liveStaticThreatAnalysis');
    if (!panel) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = '1px solid var(--border-color)';
    card.style.background = 'var(--bg-subtle)';

    const heading = document.createElement('strong');
    heading.textContent = `Indikator statis — ${analysis.status.toUpperCase()}`;
    heading.style.display = 'block';
    heading.style.color = 'var(--accent)';
    card.appendChild(heading);

    const appendLine = text => {
        const line = document.createElement('p');
        line.textContent = text;
        line.style.fontSize = '0.82rem';
        line.style.color = 'var(--text-secondary)';
        line.style.marginTop = '6px';
        card.appendChild(line);
    };

    appendLine('Pemeriksaan statis hanya membaca struktur atau pola terbatas; file tidak dijalankan dan indikator bukan bukti malware.');
    if (analysis.status === 'unsupported') {
        appendLine('Format ini belum didukung analyzer indikator statis; tidak ada kesimpulan keamanan.');
    } else if (analysis.findings.length === 0 && analysis.status === 'completed') {
        appendLine('Tidak ditemukan indikator yang dipasang dalam pemeriksaan ini. Ini bukan bukti file aman.');
    } else if (analysis.findings.length === 0 && analysis.status === 'partial') {
        appendLine('Pemeriksaan tidak lengkap dan tidak menghasilkan indikator; hasilnya belum dapat disimpulkan.');
    }

    analysis.findings.forEach(finding => {
        const title = document.createElement('strong');
        title.textContent = `${finding.title} — severity ${finding.severity}; confidence ${finding.confidence}`;
        title.style.display = 'block';
        title.style.fontSize = '0.84rem';
        title.style.marginTop = '10px';
        card.appendChild(title);
        appendLine(finding.message);
        finding.evidence.forEach(evidence => {
            appendLine(`Bukti (${evidence.kind}): ${inspectorDescribeEvidence(evidence)}`);
        });
    });
    (analysis.errors || []).forEach(error => appendLine(`${error.code}: ${error.message}`));
    panel.appendChild(card);
}

function inspectorDescribeEvidence(evidence) {
    if (evidence.kind === 'pe_import') return `${evidence.library}: ${evidence.symbol}`;
    if (evidence.kind === 'pe_section_characteristics') {
        return `Section ${evidence.section}; flags ${evidence.flags}`;
    }
    if (evidence.kind === 'pdf_name_token') {
        return `${evidence.name}${Number.isInteger(evidence.occurrences)
            ? `; ditemukan ${evidence.occurrences} kali`
            : ''}`;
    }
    if (evidence.kind === 'archive_entry_path' || evidence.kind === 'ooxml_entry') {
        return evidence.entryName;
    }
    if (evidence.kind === 'ooxml_embedded_entry_count') {
        return `${evidence.count} entri embedded object`;
    }
    if (evidence.kind === 'script_static_pattern') {
        return `Aturan ${evidence.ruleId}; baris ${evidence.line}`;
    }
    return Object.entries(evidence)
        .filter(([key]) => key !== 'kind')
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join('; ') || 'Bukti terstruktur tersedia.';
}

const RISK_CATEGORY_LABELS = Object.freeze({
    safe: 'SAFE/LOW RISK',
    suspicious: 'SUSPICIOUS',
    malicious: 'DANGEROUS',
    unknown: 'UNKNOWN'
});

const LOCAL_ANALYSIS_LABELS = Object.freeze({
    completed: 'COMPLETED',
    partial: 'PARTIAL',
    unsupported: 'UNSUPPORTED',
    error: 'ERROR'
});

const LOCAL_ANALYSIS_EXPLANATIONS = Object.freeze({
    completed: 'Semua pemeriksaan lokal yang tersedia untuk jenis file ini sudah selesai.',
    partial: 'Sebagian pemeriksaan lokal selesai, tetapi ada bagian yang tidak dapat diperiksa sepenuhnya. Hasilnya belum lengkap.',
    unsupported: 'Jenis file ini belum didukung pemeriksaan lokal, sehingga isi file tidak dapat dianalisis.',
    error: 'Pemeriksaan lokal mengalami kesalahan, sehingga hasilnya tidak dapat diandalkan.'
});

const VIRUSTOTAL_STATUS_LABELS = Object.freeze({
    not_requested: 'Belum dicek',
    pending: 'Sedang dicek',
    available: 'Tersedia',
    not_found: 'Tidak ditemukan',
    unavailable: 'Tidak tersedia',
    error: 'Error'
});

const VIRUSTOTAL_VERDICT_LABELS = Object.freeze({
    malicious: 'Malicious',
    suspicious: 'Suspicious',
    no_detections: 'Tidak ada deteksi',
    unknown: 'Belum diketahui'
});

function inspectorRenderLines(container, lines) {
    while (container.firstChild) container.removeChild(container.firstChild);
    lines.forEach(text => {
        const line = document.createElement('p');
        line.textContent = text;
        line.style.fontSize = '0.84rem';
        line.style.color = 'var(--text-secondary)';
        line.style.margin = '4px 0';
        container.appendChild(line);
    });
}

function renderVirusTotalSummary(reputation) {
    const container = document.getElementById('vtReputationSummary');
    if (!container || !reputation) return;
    const counts = reputation.counts;
    const detections = counts ? counts.malicious + counts.suspicious : '—';
    const engines = counts
        ? counts.harmless + counts.malicious + counts.suspicious + counts.undetected
        : '—';
    inspectorRenderLines(container, [
        `Status: ${VIRUSTOTAL_STATUS_LABELS[reputation.status] || reputation.status}`,
        `Jumlah deteksi: ${detections}`,
        `Engine yang memberikan hasil: ${engines}`
    ]);
}

function renderVirusTotalDetails(reputation) {
    const container = document.getElementById('vtReputationDetails');
    if (!container || !reputation) return;
    const lines = [
        `Status: ${VIRUSTOTAL_STATUS_LABELS[reputation.status] || reputation.status}`,
        `Verdict: ${VIRUSTOTAL_VERDICT_LABELS[reputation.verdict] || reputation.verdict}`
    ];
    const counts = reputation.counts;
    if (counts) {
        lines.push(
            `Malicious: ${counts.malicious}`,
            `Suspicious: ${counts.suspicious}`,
            `Harmless: ${counts.harmless}`,
            `Undetected: ${counts.undetected}`
        );
    }
    if (reputation.errorCode) lines.push(`Kode error: ${reputation.errorCode}`);
    if (reputation.checkedAt) lines.push(`Waktu cek: ${reputation.checkedAt}`);
    if (reputation.reportUrl) lines.push(`Laporan VirusTotal: ${reputation.reportUrl}`);
    inspectorRenderLines(container, lines);
}

function renderLocalAnalysisSummary(local) {
    const container = document.getElementById('localAnalysisSummary');
    if (!container || !local) return;
    if (currentLocalAnalysisPending) {
        inspectorRenderLines(container, ['Status: Sedang diperiksa', 'Pemeriksaan lokal sedang berjalan.']);
        return;
    }
    inspectorRenderLines(container, [
        `Status: ${LOCAL_ANALYSIS_LABELS[local.status] || local.status}`,
        LOCAL_ANALYSIS_EXPLANATIONS[local.status] || 'Status pemeriksaan lokal tidak dikenali.'
    ]);
}

function inspectorBuildFinalReason(assessment) {
    const { decision, local, reputation } = assessment;
    const counts = reputation.counts;
    const detections = counts ? counts.malicious + counts.suspicious : 0;
    if (decision.category === 'malicious') {
        return `${counts ? counts.malicious : 0} engine VirusTotal menandai file ini sebagai malicious, memenuhi ambang konsensus deteksi.`;
    }
    if (decision.category === 'suspicious') {
        return detections > 0
            ? `${detections} engine VirusTotal menandai file ini, tetapi jumlahnya belum memenuhi ambang berbahaya.`
            : 'Indikator pada pemeriksaan lokal mencapai ambang, sehingga perlu ditinjau lebih lanjut.';
    }
    if (decision.category === 'safe') {
        return 'Pemeriksaan lokal selesai tanpa temuan dan VirusTotal tidak menunjukkan deteksi. Ini mengurangi risiko, tetapi bukan jaminan mutlak bahwa file aman.';
    }
    if (currentLocalAnalysisPending) {
        return 'Pemeriksaan lokal belum selesai, sehingga belum ada kesimpulan.';
    }
    if (local.status !== 'completed') {
        return 'Pemeriksaan lokal belum lengkap, sehingga bukti belum cukup untuk menyatakan file aman atau berbahaya.';
    }
    if (!local.findings.length) {
        return 'Pemeriksaan lokal selesai tanpa temuan, tetapi belum ada bukti keamanan yang cukup dari VirusTotal (0 deteksi dari minimal satu engine).';
    }
    return 'Ada temuan lokal di bawah ambang, sehingga bukti belum cukup untuk menyatakan file aman atau berbahaya.';
}

function renderRiskAssessment(assessment) {
    const panel = document.getElementById('liveRiskAssessment');
    if (!panel || !assessment || !assessment.decision) return;

    panel.style.display = 'block';
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const category = assessment.decision.category;
    const tones = {
        safe: 'safe',
        suspicious: 'warning',
        malicious: 'danger',
        unknown: 'accent'
    };
    const tone = tones[category] || 'accent';
    const card = document.createElement('div');
    card.style.padding = '14px 16px';
    card.style.borderRadius = '10px';
    card.style.border = `1.5px solid var(--${tone})`;
    card.style.borderLeft = `6px solid var(--${tone})`;
    card.style.background = 'var(--bg-subtle)';

    const heading = document.createElement('strong');
    heading.textContent = RISK_CATEGORY_LABELS[category] || String(category).toUpperCase();
    heading.style.display = 'block';
    heading.style.color = `var(--${tone})`;
    heading.style.fontSize = '0.95rem';
    card.appendChild(heading);

    if (category === 'suspicious' || category === 'malicious') {
        const warning = document.createElement('p');
        warning.setAttribute('role', 'alert');
        warning.setAttribute('aria-live', 'assertive');
        warning.textContent = category === 'malicious'
            ? 'PERINGATAN: Hindari membuka atau menjalankan file ini. Hapus atau karantina sesuai prosedur keamanan.'
            : 'PERINGATAN: Jangan buka atau jalankan file dahulu. Verifikasi sumbernya dan lakukan pemeriksaan tambahan.';
        warning.style.padding = '10px 12px';
        warning.style.marginTop = '10px';
        warning.style.borderRadius = '8px';
        warning.style.border = `1px solid var(--${tone})`;
        warning.style.color = `var(--${tone})`;
        warning.style.fontWeight = '700';
        card.appendChild(warning);
    }

    const reason = document.createElement('p');
    reason.textContent = inspectorBuildFinalReason(assessment);
    reason.style.fontSize = '0.84rem';
    reason.style.color = 'var(--text-secondary)';
    reason.style.marginTop = '8px';
    card.appendChild(reason);
    panel.appendChild(card);
}

function renderRiskReasonDetails(assessment) {
    const container = document.getElementById('liveRiskReasons');
    if (!container || !assessment) return;
    const { decision, local } = assessment;
    const lines = [
        `Analisis lokal: ${local.status}; ${local.findings.length} temuan; bobot bukti independen ${local.evidenceScore}.`
    ];
    decision.reasons.forEach(reason => {
        const source = reason.source === 'virustotal'
            ? 'VirusTotal'
            : reason.source === 'local'
                ? 'Lokal'
                : 'Cakupan';
        lines.push(`${source}: ${reason.message}`);
    });
    inspectorRenderLines(container, lines);
}

function refreshLiveRiskAssessment() {
    currentRiskAssessment = assessFileRisk(
        {
            analysisStatus: currentRiskAnalysisStatus,
            analyzers: currentRiskAnalyzers
        },
        currentVirusTotalReputation
    );
    renderVirusTotalSummary(currentRiskAssessment.reputation);
    renderVirusTotalDetails(currentRiskAssessment.reputation);
    renderLocalAnalysisSummary(currentRiskAssessment.local);
    renderRiskAssessment(currentRiskAssessment);
    renderRiskReasonDetails(currentRiskAssessment);
    return currentRiskAssessment;
}

async function lookupVirusTotalReputation() {
    const button = document.getElementById('vtReputationLookupBtn');
    const hash = lastScannedFileHash;
    if (!button || !hash || typeof apiKirimJSON !== 'function') return null;

    button.disabled = true;
    button.textContent = 'Lookup berjalan...';
    currentVirusTotalReputation = {
        provider: 'virustotal',
        status: 'pending',
        verdict: 'unknown',
        counts: null,
        checkedAt: null,
        reportUrl: null
    };
    refreshLiveRiskAssessment();
    inspectorSetScanStatus('Lookup reputasi VirusTotal sedang berjalan. Byte file tidak dikirim.', 'loading');

    let timeoutId;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    try {
        const requestOptions = controller ? { signal: controller.signal } : {};
        const response = await Promise.race([
            apiKirimJSON('/api/virustotal/lookup', { sha256: hash }, requestOptions),
            new Promise(resolve => {
                timeoutId = setTimeout(() => {
                    if (controller) controller.abort();
                    resolve({
                        ok: false,
                        status: 0,
                        body: {},
                        errorCode: 'request_timeout'
                    });
                }, INSPECTOR_TIMEOUTS.virusTotalLookupMs);
            })
        ]);
        if (hash !== lastScannedFileHash) return null;
        currentVirusTotalReputation = response && response.ok
            && response.body && response.body.status === 'ok' && response.body.data
            ? response.body.data
            : {
                provider: 'virustotal',
                status: 'unavailable',
                verdict: 'unknown',
                counts: null,
                checkedAt: null,
                reportUrl: null,
                errorCode: response && response.errorCode
                    ? response.errorCode
                    : response && response.status === 429
                        ? 'local_rate_limited'
                        : 'lookup_failed'
            };
    } catch (error) {
        if (hash !== lastScannedFileHash) return null;
        currentVirusTotalReputation = {
            provider: 'virustotal',
            status: 'unavailable',
            verdict: 'unknown',
            counts: null,
            checkedAt: null,
            reportUrl: null,
            errorCode: 'lookup_failed'
        };
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
        if (hash === lastScannedFileHash) {
            button.disabled = false;
            button.textContent = 'Cek reputasi untuk penilaian';
        }
    }

    if (hash !== lastScannedFileHash) return null;
    const assessment = refreshLiveRiskAssessment();
    if (currentVirusTotalReputation.status === 'unavailable'
        || currentVirusTotalReputation.status === 'error') {
        inspectorSetScanStatus(
            currentVirusTotalReputation.errorCode === 'request_timeout'
                ? 'Lookup VirusTotal melewati batas waktu; hasil analisis lokal tetap tersedia.'
                : 'Lookup VirusTotal tidak tersedia; hasil analisis lokal tetap tersedia.',
            'partial'
        );
    } else {
        inspectorSetScanStatus(
            `Lookup VirusTotal selesai dengan status ${currentVirusTotalReputation.status}; hasil lokal tetap terpisah.`,
            'complete'
        );
    }
    return assessment;
}

function inspectorStartFileScan(file) {
    if (!file) return;
    const generation = ++currentFileScanGeneration;
    handleLiveFile(file, generation).catch(error => {
        if (generation === currentFileScanGeneration) {
            inspectorHandleUnexpectedScanError(file, error);
        }
    });
}

function inspectorHandleUnexpectedScanError(file, error) {
    currentLocalAnalysisPending = false;
    if (!currentRiskAnalyzers.length) {
        currentRiskAnalysisStatus = 'error';
    } else if (currentRiskAnalysisStatus === 'error') {
        currentRiskAnalysisStatus = 'partial';
    }
    refreshLiveRiskAssessment();
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('Pemindaian file gagal secara tidak terduga.', error);
    }
    const code = error && typeof error.code === 'string' && /^[A-Z0-9_-]{1,64}$/.test(error.code)
        ? error.code
        : 'SCAN_UNEXPECTED_ERROR';
    inspectorSetScanStatus(
        `Pemindaian berhenti karena kesalahan teknis (${code}). Hasil analyzer yang sudah selesai tetap ditampilkan.`,
        'error'
    );
    if (lastScannedFileHashStatus === 'pending') {
        lastScannedFileHash = '';
        lastScannedFileHashStatus = 'error';
        lastScannedFileHashMessage = 'Hash tidak dihitung karena pemindaian gagal secara tidak terduga.';
        const hashStatus = document.getElementById('liveHashStatus');
        if (hashStatus) hashStatus.textContent = `SHA-256 error: ${lastScannedFileHashMessage}`;
        setVirusTotalLookupHash('');
        const copyButton = document.getElementById('copyHashBtn');
        if (copyButton) copyButton.disabled = true;
    }
    if (file && typeof file.name === 'string') {
        const name = document.getElementById('liveXrayName');
        if (name) name.textContent = file.name;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const dz = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');
    if (dz && fileInput) {
        dz.addEventListener('click', event => {
            if (event.target !== fileInput) fileInput.click();
        });
        dz.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                fileInput.click();
            }
        });
        fileInput.addEventListener('change', () => {
            const file = fileInput.files && fileInput.files[0];
            fileInput.value = '';
            inspectorStartFileScan(file);
        });
    }
    if (dz) {
        dz.addEventListener('dragover', event => {
            event.preventDefault();
            dz.classList.add('dragover');
        });
        dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
        dz.addEventListener('drop', event => {
            event.preventDefault();
            dz.classList.remove('dragover');
            if (event.dataTransfer.files.length) {
                inspectorStartFileScan(event.dataTransfer.files[0]);
            }
        });
    }

    const reputationButton = document.getElementById('vtReputationLookupBtn');
    if (reputationButton) {
        reputationButton.addEventListener('click', lookupVirusTotalReputation);
    }
    const copyButton = document.getElementById('copyHashBtn');
    if (copyButton) copyButton.addEventListener('click', inspectorCopyScannedHash);
    const manualHashInput = document.getElementById('manualOfficialHash');
    if (manualHashInput) manualHashInput.addEventListener('input', checkManualHashMatch);
});

async function handleLiveFile(file, generation = ++currentFileScanGeneration) {
    if (!file) return;

    currentRiskAnalyzers = [];
    currentRiskAnalysisStatus = 'partial';
    currentLocalAnalysisPending = true;
    currentVirusTotalReputation = null;
    refreshLiveRiskAssessment();
    lastScannedFileHash = '';
    lastScannedFileHashStatus = 'pending';
    lastScannedFileHashMessage = 'Hash SHA-256 sedang dihitung dari byte file yang dipilih.';
    setVirusTotalLookupHash('');
    const hashOutput = document.getElementById('liveHash');
    if (hashOutput) hashOutput.textContent = '';
    const hashStatusOutput = document.getElementById('liveHashStatus');
    if (hashStatusOutput) {
        hashStatusOutput.textContent = lastScannedFileHashMessage;
    }
    const copyButton = document.getElementById('copyHashBtn');
    if (copyButton) copyButton.disabled = true;
    if (document.getElementById('manualOfficialHash')) checkManualHashMatch();

    const idleGuide = document.getElementById('inspectorIdleGuide');
    if (idleGuide) idleGuide.style.display = 'none';

    const resultBox = document.getElementById('liveScanResult');
    if (resultBox) {
        resultBox.style.display = 'block';
        resultBox.className = 'reveal-anim';
    }
    inspectorSetScanStatus('Membaca signature dan menyiapkan pemeriksaan lokal...', 'loading');

    const sizeKB = (file.size / 1024).toFixed(1);
    const sizeText = file.size >= 1048576
        ? `Ukuran: ${(file.size / 1048576).toFixed(2)} MB (${sizeKB} KB)`
        : `Ukuran: ${sizeKB} KB`;
    document.getElementById('liveSize').textContent = sizeText;

    const pePanel = document.getElementById('livePEAnalysis');
    if (pePanel) {
        pePanel.style.display = 'none';
        while (pePanel.firstChild) pePanel.removeChild(pePanel.firstChild);
    }
    [
        'livePEImports',
        'liveDigitalSignatureAnalysis',
        'liveExtendedFormatAnalysis',
        'liveMetadataAnalysis',
        'liveStaticThreatAnalysis'
    ].forEach(id => {
        const panel = document.getElementById(id);
        if (panel) {
            panel.style.display = 'none';
            while (panel.firstChild) panel.removeChild(panel.firstChild);
        }
    });

    if (typeof file.slice !== 'function') {
        return await inspectorHandleFileReadFailure(
            file,
            'FILE_READ_UNAVAILABLE',
            'unsupported',
            'Browser tidak mendukung pembacaan byte file yang diperlukan untuk identifikasi.',
            generation
        );
    }
    let headerBlob;
    try {
        headerBlob = file.slice(0, 64);
    } catch (error) {
        return await inspectorHandleFileReadFailure(
            file,
            'FILE_HEADER_READ_FAILED',
            'error',
            'Byte awal file gagal dibaca; identifikasi format tidak dapat dilakukan.',
            generation
        );
    }
    if (!headerBlob || typeof headerBlob.arrayBuffer !== 'function') {
        return await inspectorHandleFileReadFailure(
            file,
            'FILE_READ_UNAVAILABLE',
            'unsupported',
            'Browser tidak mendukung Blob.arrayBuffer() yang diperlukan untuk identifikasi.',
            generation
        );
    }
    let headerBuffer;
    try {
        headerBuffer = await headerBlob.arrayBuffer();
    } catch (error) {
        return await inspectorHandleFileReadFailure(
            file,
            'FILE_HEADER_READ_FAILED',
            'error',
            'Byte awal file gagal dibaca; identifikasi format tidak dapat dilakukan.',
            generation
        );
    }
    if (generation !== currentFileScanGeneration) return null;
    const identification = identifyFileSignature(
        file.name,
        new Uint8Array(headerBuffer),
        file.size
    );
    inspectorSetScanStatus('Signature dibaca; memeriksa struktur format dan metadata...', 'loading');
    const headerLabel = identification.headerHex || 'tidak ada byte';
    const detectedType = identification.detected_type || 'unknown';
    document.getElementById('liveRealContent').textContent =
        `detected_type: ${detectedType} | Header: ${headerLabel}`;
    document.getElementById('liveXrayName').textContent = file.name;
    renderIdentificationResult(identification);

    let peAnalysis = null;
    if (identification.detected_type === 'application/x-dosexec'
        || identification.candidate_type === 'application/x-dosexec') {
        peAnalysis = await analyzePEFile(file);
        if (generation !== currentFileScanGeneration) return null;
        currentRiskAnalyzers = [peAnalysis];
        if (peAnalysis.detected_type) {
            identification.detected_type = peAnalysis.detected_type;
            identification.detectedTypeLabel = 'Windows Portable Executable (PE/COFF)';
            identification.executionType = 'executable';
        }
        renderPEAnalysis(peAnalysis);
    }
    inspectorSetScanStatus('Memeriksa informasi tanda tangan digital yang tersedia...', 'loading');
    const digitalSignatureAnalysis = await analyzeDigitalSignature(file, peAnalysis, identification);
    if (generation !== currentFileScanGeneration) return null;
    currentRiskAnalyzers = [peAnalysis, digitalSignatureAnalysis].filter(Boolean);
    renderDigitalSignatureAnalysis(digitalSignatureAnalysis);
    inspectorSetScanStatus('Membaca metadata format yang didukung...', 'loading');
    const metadataAnalysis = await analyzeFileMetadata(file, identification, peAnalysis);
    if (generation !== currentFileScanGeneration) return null;
    currentRiskAnalyzers = [peAnalysis, digitalSignatureAnalysis, metadataAnalysis].filter(Boolean);
    renderMetadataAnalysis(metadataAnalysis);
    inspectorSetScanStatus('Memeriksa struktur format tambahan secara statis...', 'loading');
    const extendedFormatAnalysis = await analyzeExtendedFormat(file, identification, metadataAnalysis);
    if (generation !== currentFileScanGeneration) return null;
    currentRiskAnalyzers = [
        peAnalysis,
        digitalSignatureAnalysis,
        metadataAnalysis,
        extendedFormatAnalysis
    ].filter(Boolean);
    renderExtendedFormatAnalysis(extendedFormatAnalysis);
    const staticThreatAnalysis = analyzeStaticThreats(
        peAnalysis,
        identification,
        extendedFormatAnalysis
    );
    renderStaticThreatAnalysis(staticThreatAnalysis);
    currentRiskAnalysisStatus = staticThreatAnalysis.status;
    currentRiskAnalyzers = [
        peAnalysis,
        digitalSignatureAnalysis,
        metadataAnalysis,
        extendedFormatAnalysis,
        staticThreatAnalysis
    ].filter(Boolean);
    currentRiskAnalysisStatus = inspectorResolveAnalysisStatus(currentRiskAnalyzers);
    currentLocalAnalysisPending = false;
    const riskAssessment = refreshLiveRiskAssessment();

    const sha256Result = await calculateFileSha256(file);
    if (generation !== currentFileScanGeneration) return null;
    renderSha256Result(sha256Result);
    const analysisStatus = riskAssessment.local.status;
    inspectorSetScanStatus(
        analysisStatus === 'completed'
            ? 'Pemeriksaan lokal selesai. Tidak ada pemeriksaan yang dapat membuktikan file sepenuhnya aman.'
            : `Pemeriksaan lokal selesai dengan status ${analysisStatus}; hasil tidak cukup untuk menyatakan file aman.`,
        analysisStatus === 'completed'
            ? 'complete'
            : analysisStatus === 'error'
                ? 'error'
                : analysisStatus === 'unsupported'
                    ? 'unsupported'
                    : 'partial'
    );

    return {
        identification,
        peAnalysis,
        digitalSignatureAnalysis,
        metadataAnalysis,
        extendedFormatAnalysis,
        staticThreatAnalysis,
        reputation: currentVirusTotalReputation || {
            provider: 'virustotal',
            status: 'not_requested',
            verdict: 'unknown',
            counts: null,
            checkedAt: null,
            reportUrl: null
        },
        risk: riskAssessment,
        sha256: {
            algorithm: sha256Result.algorithm,
            status: sha256Result.status,
            value: sha256Result.value,
            message: sha256Result.message
        },
        errors: sha256Result.error ? [sha256Result.error] : []
    };
}

const INSPECTOR_SHA256_PATTERN = /^[0-9a-f]{64}$/;

function inspectorEvaluateManualHash(manualInput, scannedHash, scanStatus, scanMessage) {
    const normalized = String(manualInput || '').trim().toLowerCase();
    if (!normalized) return { state: 'empty' };
    if (!INSPECTOR_SHA256_PATTERN.test(normalized)) return { state: 'invalid_format' };
    if (scanStatus === 'pending') return { state: 'pending' };
    if (scanStatus === 'unsupported' || scanStatus === 'not_run' || scanStatus === 'error') {
        return { state: 'unavailable', message: scanMessage };
    }
    if (!scannedHash) return { state: 'no_file' };
    return { state: normalized === scannedHash.toLowerCase() ? 'match' : 'mismatch' };
}

function checkManualHashMatch() {
    const manualInput = document.getElementById('manualOfficialHash');
    const badge = document.getElementById('manualHashVerdict');
    if (!manualInput || !badge) return;
    const result = inspectorEvaluateManualHash(
        manualInput.value,
        lastScannedFileHash,
        lastScannedFileHashStatus,
        lastScannedFileHashMessage
    );

    if (result.state === 'empty') {
        badge.innerHTML = '';
    } else if (result.state === 'invalid_format') {
        badge.innerHTML = `<span style="color: var(--warning); font-size: 0.8rem;">Format tidak valid: SHA-256 harus 64 karakter heksadesimal (0-9, a-f).</span>`;
    } else if (result.state === 'pending') {
        badge.textContent = 'Hash SHA-256 sedang dihitung; pencocokan belum dilakukan.';
    } else if (result.state === 'unavailable') {
        badge.textContent = `${result.message} Pencocokan tidak dilakukan.`;
    } else if (result.state === 'no_file') {
        badge.innerHTML = `<span style="color: var(--warning); font-size: 0.8rem;">Pilih berkas di atas terlebih dahulu.</span>`;
    } else if (result.state === 'match') {
        badge.innerHTML = `
            <div style="padding: 10px 14px; border-radius: 8px; background: var(--safe-soft); border: 1px solid var(--safe); color: var(--safe); font-size: 0.82rem; font-weight: 700;">
                ✓ COCOK: Sidik jari SHA-256 file ini sama dengan kode yang Anda masukkan. Pastikan kode tersebut berasal dari sumber resmi.
            </div>
        `;
    } else {
        badge.innerHTML = `
            <div style="padding: 10px 14px; border-radius: 8px; background: var(--danger-soft); border: 1px solid var(--danger); color: var(--danger); font-size: 0.82rem; font-weight: 700;">
                ✕ TIDAK COCOK (WASPADA!): Sidik jari file ini BERBEDA dari kode yang Anda masukkan. Kemungkinan file rusak, dimodifikasi, atau kode yang dimasukkan keliru.
            </div>
        `;
    }
}
