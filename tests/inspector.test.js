const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const inspectorSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'inspector.js'),
    'utf8'
);
const riskAssessmentSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'risk_assessment.js'),
    'utf8'
);
const testElements = {};
const testDocument = {
    addEventListener() {},
    getElementById(id) {
        return testElements[id] || null;
    },
    createElement() {
        const element = {
            style: {},
            attributes: {},
            children: [],
            textContent: '',
            setAttribute(name, value) {
                this.attributes[name] = value;
            },
            appendChild(child) {
                this.children.push(child);
            },
            removeChild(child) {
                this.children.splice(this.children.indexOf(child), 1);
            },
            get firstChild() {
                return this.children[0] || null;
            }
        };
        return element;
    }
};
const context = vm.createContext({ document: testDocument });
vm.runInContext(riskAssessmentSource, context, { filename: 'risk_assessment.js' });
vm.runInContext(
    `${inspectorSource}\nglobalThis.__testApi = { identifyFileSignature, inspectorResolveAnalysisStatus, inspectorEvaluateManualHash, calculateFileSha256, INSPECTOR_HASH_LIMITS, renderIdentificationResult, renderPEAnalysis, renderRiskAssessment, renderRiskReasonDetails, renderVirusTotalSummary, renderVirusTotalDetails, renderLocalAnalysisSummary, renderStaticThreatAnalysis };`,
    context,
    { filename: 'inspector.js' }
);
const identifyFileSignature = context.__testApi.identifyFileSignature;

function makeHeader(size, offset, signature) {
    const bytes = new Array(size).fill(0);
    signature.forEach((byte, index) => {
        bytes[offset + index] = byte;
    });
    return bytes;
}

function pngHeader() {
    const bytes = makeHeader(33, 0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    bytes.splice(8, 8, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52);
    return bytes;
}

function elfHeader() {
    const bytes = makeHeader(52, 0, [0x7F, 0x45, 0x4C, 0x46]);
    bytes[4] = 1;
    bytes[5] = 1;
    bytes[6] = 1;
    return bytes;
}

function isobmffHeader() {
    const bytes = makeHeader(16, 4, [0x66, 0x74, 0x79, 0x70]);
    bytes[3] = 16;
    bytes.splice(8, 4, 0x69, 0x73, 0x6F, 0x6D);
    return bytes;
}

const validSignatures = [
    {
        name: 'setup.exe',
        bytes: makeHeader(64, 0, [0x4D, 0x5A]),
        type: 'application/x-dosexec',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'kernel.elf',
        bytes: elfHeader(),
        type: 'application/x-elf',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'photo.jpg',
        bytes: makeHeader(4, 0, [0xFF, 0xD8, 0xFF, 0xE0]),
        type: 'image/jpeg',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'photo.png',
        bytes: pngHeader(),
        type: 'image/png',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'image.gif',
        bytes: makeHeader(13, 0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
        type: 'image/gif',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'manual.pdf',
        bytes: Array.from(Buffer.from('%PDF-1.7', 'ascii')),
        type: 'application/pdf',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'archive.zip',
        bytes: makeHeader(30, 0, [0x50, 0x4B, 0x03, 0x04]),
        type: 'application/zip',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'legacy.doc',
        bytes: makeHeader(512, 0, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]),
        type: 'application/x-ole-storage',
        extensionMatch: 'compatible',
        changedByte: 0
    },
    {
        name: 'archive.rar',
        bytes: makeHeader(14, 0, [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x00]),
        type: 'application/vnd.rar',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'archive-v5.rar',
        bytes: makeHeader(16, 0, [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x01, 0x00]),
        type: 'application/vnd.rar',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'archive.7z',
        bytes: makeHeader(32, 0, [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]),
        type: 'application/x-7z-compressed',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'movie.mp4',
        bytes: isobmffHeader(),
        type: 'application/isobmff',
        extensionMatch: 'compatible',
        changedByte: 4
    },
    {
        name: 'movie.mkv',
        bytes: makeHeader(8, 0, [0x1A, 0x45, 0xDF, 0xA3]),
        type: 'application/ebml',
        extensionMatch: 'compatible',
        changedByte: 0
    },
    {
        name: 'track.mp3',
        bytes: [0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
        type: 'audio/mpeg',
        extensionMatch: 'match',
        changedByte: 0
    },
    {
        name: 'frame.mp3',
        bytes: [0xFF, 0xFB, 0x90, 0x64],
        type: 'audio/mpeg',
        extensionMatch: 'match',
        changedByte: 0
    }
];

for (const sample of validSignatures) {
    test(`identifies valid signature for ${sample.name}`, () => {
        const result = identifyFileSignature(sample.name, sample.bytes, sample.bytes.length);
        assert.equal(result.status, 'identified');
        assert.equal(result.headerStatus, 'matched');
        assert.equal(result.detected_type, sample.type);
        assert.equal(result.extensionMatch, sample.extensionMatch);
    });

    test(`rejects altered signature for ${sample.name}`, () => {
        const invalidBytes = sample.bytes.slice();
        invalidBytes[sample.changedByte] = 0;
        const result = identifyFileSignature(sample.name, invalidBytes, invalidBytes.length);
        assert.notEqual(result.detected_type, sample.type);
    });
}

test('recognizes the empty ZIP end record', () => {
    const bytes = makeHeader(22, 0, [0x50, 0x4B, 0x05, 0x06]);
    const result = identifyFileSignature('empty.zip', bytes, bytes.length);
    assert.equal(result.detected_type, 'application/zip');
    assert.equal(result.extensionMatch, 'match');
});

test('reports extension mismatch only when a different supported type is identified', () => {
    const bytes = pngHeader();
    const mismatch = identifyFileSignature('photo.pdf', bytes, bytes.length);
    const unknown = identifyFileSignature('photo.pdf', [0x01, 0x02, 0x03, 0x04], 4);

    assert.equal(mismatch.extensionMatch, 'mismatch');
    assert.equal(unknown.status, 'unknown');
    assert.equal(unknown.extensionMatch, 'unknown');
});

test('reports container compatibility without claiming a specific subtype', () => {
    const bytes = makeHeader(30, 0, [0x50, 0x4B, 0x03, 0x04]);
    const result = identifyFileSignature('document.docx', bytes, bytes.length);

    assert.equal(result.detected_type, 'application/zip');
    assert.equal(result.extensionMatch, 'compatible');
    assert.match(result.detectedTypeLabel, /subtipe belum diverifikasi/);
});

test('detects a misleading double extension without calling the executable malicious', () => {
    const bytes = makeHeader(64, 0, [0x4D, 0x5A]);
    const result = identifyFileSignature('invoice.pdf.exe', bytes, bytes.length);

    assert.equal(result.detected_type, 'application/x-dosexec');
    assert.equal(result.extensionMatch, 'match');
    assert.equal(result.executionType, 'executable');
    assert.equal(result.namePatterns[0].id, 'double_extension');
    assert.equal(Object.prototype.hasOwnProperty.call(result, 'isDangerFile'), false);
});

test('describes an executable format without presenting it as proof of danger', () => {
    testElements.liveVerdict = testDocument.createElement('div');
    const bytes = makeHeader(64, 0, [0x4D, 0x5A]);
    const result = identifyFileSignature('setup.exe', bytes, bytes.length);
    context.__testApi.renderIdentificationResult(result);
    const renderedText = [
        testElements.liveVerdict.textContent,
        ...testElements.liveVerdict.children.flatMap(child => [
            child.textContent,
            ...child.children.map(grandchild => grandchild.textContent)
        ])
    ].join(' ');

    assert.match(renderedText, /FORMAT EXECUTABLE TERIDENTIFIKASI/);
    assert.match(renderedText, /tidak membuktikan file berbahaya/);
    assert.doesNotMatch(renderedText, /STATUS: BAHAYA/);
});

test('renders risk category with separate local evidence and external reputation explanations', () => {
    testElements.liveRiskAssessment = testDocument.createElement('div');
    testElements.liveRiskReasons = testDocument.createElement('div');
    testElements.vtReputationSummary = testDocument.createElement('div');
    const assessment = context.assessFileRisk({
        analysisStatus: 'completed',
        analyzers: [{
            analyzerId: 'static-threat',
            status: 'completed',
            findings: [{
                id: 'pe.remote_process_injection_api_set',
                analyzerId: 'static-threat',
                correlationGroup: 'pe.remote_process_injection',
                indicator: 'remote_process_injection_api_set',
                severity: 'medium',
                confidence: 'medium',
                title: 'Kombinasi API proses jarak jauh ditemukan',
                message: 'Kombinasi API dapat memiliki kegunaan sah dan perlu ditinjau.',
                evidence: [{ kind: 'pe_import', symbol: 'CreateRemoteThread' }]
            }]
        }]
    }, {
        status: 'unavailable',
        verdict: 'unknown',
        counts: null,
        errorCode: 'upstream_timeout'
    });

    context.__testApi.renderRiskAssessment(assessment);
    context.__testApi.renderVirusTotalSummary(assessment.reputation);
    context.__testApi.renderRiskReasonDetails(assessment);

    const headingText = testElements.liveRiskAssessment.children[0].children[0].textContent;
    assert.equal(headingText, 'SUSPICIOUS');
    const vtText = testElements.vtReputationSummary.children.map(child => child.textContent).join(' ');
    assert.match(vtText, /Status: Tidak tersedia/);
    assert.match(vtText, /Jumlah deteksi: —/);
    const reasonText = testElements.liveRiskReasons.children.map(child => child.textContent).join(' ');
    assert.match(reasonText, /Lokal: Kombinasi API proses jarak jauh ditemukan/);
    assert.doesNotMatch(reasonText, /Reputasi VirusTotal/);
    const warning = testElements.liveRiskAssessment.children[0].children
        .find(child => child.attributes && child.attributes.role === 'alert');
    assert.match(warning.textContent, /Jangan buka atau jalankan file dahulu/);
});

test('shows pending local analysis instead of a premature PARTIAL label', () => {
    testElements.localAnalysisSummary = testDocument.createElement('div');
    testElements.vtReputationSummary = testDocument.createElement('div');
    const summaryText = () => testElements.localAnalysisSummary.children.map(child => child.textContent).join(' ');

    context.__testApi.renderVirusTotalSummary({
        status: 'available',
        counts: { malicious: 3, suspicious: 1, harmless: 40, undetected: 20 }
    });
    assert.match(testElements.vtReputationSummary.children.map(child => child.textContent).join(' '), /Jumlah deteksi: 4/);
    assert.match(testElements.vtReputationSummary.children.map(child => child.textContent).join(' '), /Engine yang memberikan hasil: 64/);

    vm.runInContext('currentLocalAnalysisPending = true', context);
    context.__testApi.renderLocalAnalysisSummary({ status: 'partial' });
    assert.match(summaryText(), /Status: Sedang diperiksa/);
    assert.doesNotMatch(summaryText(), /PARTIAL/);

    vm.runInContext('currentLocalAnalysisPending = false', context);
    context.__testApi.renderLocalAnalysisSummary({ status: 'partial' });
    assert.match(summaryText(), /Status: PARTIAL/);
});

test('renders VirusTotal detail lines for available and unavailable reputation', () => {
    testElements.vtReputationDetails = testDocument.createElement('div');
    const detailLines = () => testElements.vtReputationDetails.children.map(child => child.textContent);

    context.__testApi.renderVirusTotalDetails({
        status: 'available',
        verdict: 'suspicious',
        counts: { malicious: 0, suspicious: 2, harmless: 60, undetected: 10 },
        checkedAt: '2024-01-01T00:00:00.000Z',
        reportUrl: 'https://www.virustotal.com/gui/file/abc'
    });
    assert.ok(detailLines().includes('Verdict: Suspicious'));
    assert.ok(detailLines().includes('Suspicious: 2'));
    assert.ok(detailLines().includes('Undetected: 10'));
    assert.ok(detailLines().includes('Laporan VirusTotal: https://www.virustotal.com/gui/file/abc'));

    context.__testApi.renderVirusTotalDetails({
        status: 'unavailable',
        verdict: 'unknown',
        counts: null,
        errorCode: 'upstream_timeout'
    });
    assert.ok(detailLines().includes('Verdict: Belum diketahui'));
    assert.ok(detailLines().includes('Kode error: upstream_timeout'));
    assert.equal(detailLines().some(line => line.startsWith('Malicious:')), false);
});

test('renders PE import table in its own container outside the structure card', () => {
    testElements.livePEAnalysis = testDocument.createElement('div');
    testElements.livePEImports = testDocument.createElement('div');
    const collectText = node => [node.textContent, ...node.children.flatMap(collectText)].join(' ');

    context.__testApi.renderPEAnalysis({
        status: 'completed',
        peStatus: 'valid',
        bytesRead: 1024,
        fileSizeBytes: 1024,
        headers: { coff: null, optional: null },
        sections: [],
        anomalies: [],
        errors: [],
        imports: {
            status: 'completed',
            symbolCount: 2,
            libraries: [{ name: 'KERNEL32.dll', symbolCount: 2, symbols: ['CreateFileW', 'ReadFile'] }]
        }
    });

    const structureText = collectText(testElements.livePEAnalysis);
    const importText = collectText(testElements.livePEImports);
    assert.match(structureText, /Analisis struktur PE — COMPLETED/);
    assert.doesNotMatch(structureText, /Import Table/);
    assert.match(importText, /Import Table: completed; 1 library; 2 symbol\./);
    assert.match(importText, /KERNEL32\.dll \(2 symbol\) — CreateFileW, ReadFile/);
});

test('renders analyzer evidence fields without losing format-specific details', () => {
    testElements.liveStaticThreatAnalysis = testDocument.createElement('div');
    context.__testApi.renderStaticThreatAnalysis({
        status: 'partial',
        findings: [{
            title: 'PDF action marker',
            severity: 'low',
            confidence: 'medium',
            message: 'Marker statis ditemukan.',
            evidence: [{ kind: 'pdf_name_token', name: '/JavaScript', occurrences: 2 }]
        }],
        errors: []
    });
    const renderedText = testElements.liveStaticThreatAnalysis.children
        .flatMap(card => [card.textContent, ...card.children.map(child => child.textContent)])
        .join(' ');

    assert.match(renderedText, /Bukti \(pdf_name_token\): \/JavaScript; ditemukan 2 kali/);
    assert.doesNotMatch(renderedText, /undefined/);
});

test('aggregates mixed analyzer coverage as partial instead of unsupported or completed', () => {
    assert.equal(context.__testApi.inspectorResolveAnalysisStatus([
        { status: 'completed' },
        { status: 'unsupported' }
    ]), 'partial');
    assert.equal(context.__testApi.inspectorResolveAnalysisStatus([
        { status: 'unsupported' },
        { status: 'unsupported' }
    ]), 'unsupported');
    assert.equal(context.__testApi.inspectorResolveAnalysisStatus([
        { status: 'completed' },
        { status: 'completed' }
    ]), 'completed');
});

test('connects dropzone click, keyboard, repeat file selection, and drop to the same scanner path', async () => {
    const listeners = {};
    const makeElement = () => ({
        listeners: {},
        classList: {
            values: new Set(),
            add(value) { this.values.add(value); },
            remove(value) { this.values.delete(value); }
        },
        files: [],
        value: '',
        clickCount: 0,
        addEventListener(type, callback) {
            this.listeners[type] = callback;
        },
        click() {
            this.clickCount += 1;
        }
    });
    const elements = {
        dropzone: makeElement(),
        fileInput: makeElement(),
        vtReputationLookupBtn: makeElement(),
        copyHashBtn: makeElement(),
        manualOfficialHash: makeElement()
    };
    const document = {
        addEventListener(type, callback) {
            listeners[type] = callback;
        },
        getElementById(id) {
            return elements[id] || null;
        }
    };
    const scannedFiles = [];
    const uiContext = vm.createContext({ document });
    vm.runInContext(inspectorSource, uiContext, { filename: 'inspector.js' });
    uiContext.handleLiveFile = file => {
        scannedFiles.push(file);
        return Promise.resolve();
    };
    listeners.DOMContentLoaded();

    elements.dropzone.listeners.click({ target: elements.dropzone });
    assert.equal(elements.fileInput.clickCount, 1);
    let prevented = false;
    elements.dropzone.listeners.keydown({
        key: ' ',
        preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
    assert.equal(elements.fileInput.clickCount, 2);

    const file = { name: 'sample.png' };
    elements.fileInput.files = [file];
    elements.fileInput.value = 'C:\\fakepath\\sample.png';
    elements.fileInput.listeners.change();
    assert.equal(elements.fileInput.value, '');
    elements.fileInput.listeners.change();
    elements.dropzone.listeners.drop({
        preventDefault() {},
        dataTransfer: { files: [file] }
    });
    await Promise.resolve();

    assert.deepEqual(scannedFiles, [file, file, file]);
});

test('handles empty, partial, structurally truncated, and invalid headers explicitly', () => {
    const empty = identifyFileSignature('empty.pdf', [], 0);
    const partial = identifyFileSignature('partial.pdf', [0x25, 0x50, 0x44], 3);
    const truncated = identifyFileSignature('truncated.pdf', [0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E], 7);
    const invalidPng = pngHeader();
    invalidPng[11] = 12;
    const invalid = identifyFileSignature('broken.png', invalidPng, invalidPng.length);

    assert.equal(empty.headerStatus, 'empty');
    assert.equal(empty.detected_type, null);
    assert.equal(partial.headerStatus, 'truncated');
    assert.equal(partial.detected_type, null);
    assert.equal(partial.candidate_type, 'application/pdf');
    assert.equal(truncated.headerStatus, 'truncated');
    assert.equal(truncated.detected_type, 'application/pdf');
    assert.equal(invalid.headerStatus, 'invalid_header');
    assert.equal(invalid.detected_type, null);
});

test('flags trailing dots or spaces in a filename', () => {
    const result = identifyFileSignature('report.pdf.exe ', makeHeader(64, 0, [0x4D, 0x5A]), 64);
    const patternIds = Array.from(result.namePatterns, pattern => pattern.id);

    assert.ok(patternIds.includes('double_extension'));
    assert.ok(patternIds.includes('trailing_dot_or_space'));
});

test('validates manual SHA-256 input before comparing it with the scanned hash', () => {
    const evaluate = context.__testApi.inspectorEvaluateManualHash;
    const hash = 'a'.repeat(64);

    assert.equal(evaluate('   ', hash, 'completed', '').state, 'empty');
    assert.equal(evaluate('a'.repeat(63), hash, 'completed', '').state, 'invalid_format');
    assert.equal(evaluate('g'.repeat(64), hash, 'completed', '').state, 'invalid_format');
    assert.equal(evaluate('A'.repeat(64), hash, 'completed', '').state, 'match');
    assert.equal(evaluate('b'.repeat(64), hash, 'completed', '').state, 'mismatch');
    assert.equal(evaluate('a'.repeat(64), hash, 'pending', '').state, 'pending');
    assert.equal(evaluate('a'.repeat(64), '', 'unsupported', 'Tidak didukung.').message, 'Tidak didukung.');
    assert.equal(evaluate('a'.repeat(64), '', 'completed', '').state, 'no_file');
});

test('streams SHA-256 across chunk and padding boundaries', async () => {
    const { calculateFileSha256, INSPECTOR_HASH_LIMITS } = context.__testApi;
    const sizes = [0, 1, 55, 56, 63, 64, 65, INSPECTOR_HASH_LIMITS.chunkBytes + 7];

    for (const size of sizes) {
        const bytes = Buffer.alloc(size);
        for (let index = 0; index < size; index++) {
            bytes[index] = (index * 31 + 7) & 0xff;
        }
        const file = {
            size,
            slice(start, end) {
                const part = bytes.subarray(start, end);
                return {
                    arrayBuffer() {
                        return Promise.resolve(part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength));
                    }
                };
            }
        };

        const result = await calculateFileSha256(file);
        assert.equal(result.status, 'completed', `size ${size}`);
        assert.equal(result.value, createHash('sha256').update(bytes).digest('hex'), `size ${size}`);
    }
});

