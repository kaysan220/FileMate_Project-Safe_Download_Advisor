const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { TextDecoder } = require('node:util');
const vm = require('node:vm');

const scriptRoot = path.join(__dirname, '..', 'tampilan', 'js');
const analyzerSources = [
    'pe_analyzer.js',
    'digital_signature_analyzer.js',
    'metadata_analyzer.js',
    'extended_format_analyzer.js',
    'static_threat_analyzer.js'
].map(file => fs.readFileSync(path.join(scriptRoot, file), 'utf8'));
const apiSource = fs.readFileSync(path.join(scriptRoot, 'api.js'), 'utf8');
const inspectorSource = fs.readFileSync(path.join(scriptRoot, 'inspector.js'), 'utf8');

function escapeHTML(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function createElement() {
    const listeners = Object.create(null);
    return {
        listeners,
        attributes: Object.create(null),
        dataset: {},
        children: [],
        className: '',
        hidden: false,
        innerHTML: '',
        textContent: '',
        value: '',
        files: [],
        disabled: false,
        classList: {
            add() {},
            remove() {},
            toggle() {}
        },
        addEventListener(type, callback) {
            listeners[type] = callback;
        },
        querySelectorAll() {
            return [];
        },
        querySelector(selector) {
            if (selector === 'input[name="dugaan"]') return { focus() {} };
            return null;
        },
        setAttribute(name, value) {
            this.attributes[name] = value;
        },
        removeAttribute(name) {
            delete this.attributes[name];
        },
        appendChild(child) {
            this.children.push(child);
        },
        reset() {},
        focus() {},
        scrollIntoView() {}
    };
}

function createDocument() {
    const elements = Object.create(null);
    const listeners = Object.create(null);
    return {
        elements,
        listeners,
        activeElement: createElement(),
        addEventListener(type, callback) {
            listeners[type] = callback;
        },
        getElementById(id) {
            if (!elements[id]) elements[id] = createElement();
            return elements[id];
        },
        querySelectorAll() {
            return [];
        },
        createElement() {
            return createElement();
        }
    };
}

function createContext(document = { addEventListener() {}, getElementById() { return null; } }) {
    const context = vm.createContext({
        Blob,
        DataView,
        TextDecoder,
        Uint8Array,
        clearTimeout,
        console,
        crypto: webcrypto,
        document,
        escapeHTML,
        matchMedia: () => ({ matches: true }),
        setTimeout
    });
    analyzerSources.forEach((source, index) => {
        vm.runInContext(source, context, { filename: `analyzer-${index}.js` });
    });
    vm.runInContext(
        `${inspectorSource}
globalThis.__testApi = {
    analyzeFile: analisisFile,
    identify: identifikasiUntukAnalyzer,
    analyzeSupplemental: analisisTambahanFile,
    renderEvidence: renderBuktiAnalyzer,
    riskParts: bagianBerisiko,
    coverage: statusCakupanAnalyzer,
    score: nilaiRisikoFile,
    findings: temuanTahap1,
    nameFacts: cekNama,
    hash: hitungSha256,
    hashChunked: hitungSha256Bertahap,
    hashMethod: metodeSha256,
    submitFile: lihatHasilFile,
    resetFile: ulangCekFile,
    handleFile: handleLiveFile,
    setHandleFile: handler => { handleLiveFile = handler; },
    currentFile: () => cekFile,
    setCurrentFile: file => { cekFile = file; },
    openConsent: bukaPersetujuan,
    runScan: jalankanPindai,
    prepareResult: answers => {
        cekFile.jawaban = answers;
        hitungTahap1(cekFile);
    },
    renderResult: renderCekFile,
    setPEAnalyzer: analyzer => { analyzePEFile = analyzer; }
};`,
        context,
        { filename: 'inspector.js' }
    );
    return context;
}

function makeFile(name, input) {
    const bytes = Buffer.from(input);
    return {
        name,
        size: bytes.length,
        slice(start = 0, end = bytes.length) {
            return new Blob([bytes.subarray(start, end === undefined ? bytes.length : end)]);
        },
        arrayBuffer() {
            return new Blob([bytes]).arrayBuffer();
        }
    };
}

function evaluateRisk(context, analysis, dugaan = '') {
    const jawaban = {
        dugaan,
        asal: 'Situs resmi pembuatnya',
        desakan: ['Nggak ada'],
        sha: ''
    };
    const fileState = {
        analisis: analysis,
        sha: '',
        jawaban,
        temuanTambahan: []
    };
    context.__testApi.setCurrentFile(fileState);
    context.__testApi.prepareResult(jawaban);
    return {
        fileState,
        result: fileState.tahap1,
        findings: context.__testApi.findings(fileState)
    };
}

function makeHeader(size, offset, signature) {
    const bytes = Buffer.alloc(size);
    Buffer.from(signature).copy(bytes, offset);
    return bytes;
}

function pngFile(width = 64, height = 32) {
    const bytes = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(bytes);
    bytes.writeUInt32BE(13, 8);
    bytes.write('IHDR', 12, 'ascii');
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    bytes[24] = 8;
    bytes[25] = 2;
    return bytes;
}

function makeZIP(entries) {
    if (!entries.length) {
        const end = Buffer.alloc(22);
        end.writeUInt32LE(0x06054B50, 0);
        return end;
    }

    const localSignature = Buffer.from([0x50, 0x4B, 0x03, 0x04]);
    const records = entries.map(name => {
        const encodedName = Buffer.from(name, 'utf8');
        const record = Buffer.alloc(46 + encodedName.length);
        record.writeUInt32LE(0x02014B50, 0);
        record.writeUInt16LE(20, 4);
        record.writeUInt32LE(1, 20);
        record.writeUInt32LE(1, 24);
        record.writeUInt16LE(encodedName.length, 28);
        encodedName.copy(record, 46);
        return record;
    });
    const directory = Buffer.concat(records);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054B50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(localSignature.length, 16);
    return Buffer.concat([localSignature, directory, end]);
}

function makeDataCaseFile(row) {
    let bytes;
    if (row.masukan.isiZip) {
        bytes = makeZIP(row.masukan.isiZip);
    } else {
        const header = Buffer.from(
            (row.masukan.awal || '').split(/\s+/).filter(Boolean).map(value => parseInt(value, 16))
        );
        bytes = row.masukan.isiTeks
            ? Buffer.concat([header, Buffer.from(row.masukan.isiTeks, 'latin1')])
            : header;
    }
    return makeFile(row.masukan.nama, bytes);
}

const validSignatures = [
    { name: 'setup.exe', bytes: makeHeader(64, 0, [0x4D, 0x5A]), type: 'application/x-dosexec', changedByte: 0 },
    { name: 'kernel.elf', bytes: makeHeader(52, 0, [0x7F, 0x45, 0x4C, 0x46]), type: 'application/x-elf', changedByte: 0 },
    { name: 'photo.jpg', bytes: makeHeader(4, 0, [0xFF, 0xD8, 0xFF, 0xE0]), type: 'image/jpeg', changedByte: 0 },
    { name: 'photo.png', bytes: pngFile(), type: 'image/png', changedByte: 0 },
    { name: 'image.gif', bytes: makeHeader(13, 0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]), type: 'image/gif', changedByte: 0 },
    { name: 'manual.pdf', bytes: Buffer.from('%PDF-1.7', 'ascii'), type: 'application/pdf', changedByte: 0 },
    { name: 'archive.zip', bytes: makeHeader(30, 0, [0x50, 0x4B, 0x03, 0x04]), type: 'application/zip', changedByte: 0 },
    { name: 'legacy.doc', bytes: makeHeader(512, 0, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]), type: 'application/x-ole-storage', changedByte: 0 },
    { name: 'archive.rar', bytes: makeHeader(14, 0, [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x00]), type: 'application/vnd.rar', changedByte: 0 },
    { name: 'archive-v5.rar', bytes: makeHeader(16, 0, [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07, 0x01, 0x00]), type: 'application/vnd.rar', changedByte: 0 },
    { name: 'archive.7z', bytes: makeHeader(32, 0, [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]), type: 'application/x-7z-compressed', changedByte: 0 },
    { name: 'movie.mp4', bytes: makeHeader(16, 4, [0x66, 0x74, 0x79, 0x70]), type: 'application/isobmff', changedByte: 4 },
    { name: 'movie.mkv', bytes: makeHeader(8, 0, [0x1A, 0x45, 0xDF, 0xA3]), type: 'application/ebml', changedByte: 0 },
    { name: 'track.mp3', bytes: Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]), type: 'audio/mpeg', changedByte: 0 },
    { name: 'frame.mp3', bytes: Buffer.from([0xFF, 0xFB, 0x90, 0x64]), type: 'audio/mpeg', changedByte: 0 }
];

for (const sample of validSignatures) {
    test(`identifies valid signature for ${sample.name}`, async () => {
        const analysis = await createContext().__testApi.analyzeFile(makeFile(sample.name, sample.bytes));
        const result = createContext().__testApi.identify(analysis);
        assert.equal(result.status, 'identified');
        assert.equal(result.detected_type, sample.type);
    });

    test(`rejects altered signature for ${sample.name}`, async () => {
        const invalidBytes = Buffer.from(sample.bytes);
        invalidBytes[sample.changedByte] = 0;
        const context = createContext();
        const analysis = await context.__testApi.analyzeFile(makeFile(sample.name, invalidBytes));
        assert.notEqual(context.__testApi.identify(analysis).detected_type, sample.type);
    });
}

test('recognizes the empty ZIP end record', async () => {
    const context = createContext();
    const analysis = await context.__testApi.analyzeFile(makeFile('empty.zip', makeZIP([])));
    assert.equal(analysis.kelompok, 'arsip');
    assert.equal(context.__testApi.identify(analysis).detected_type, 'application/zip');
});

test('does not infer a document subtype from a generic ZIP signature and filename suffix', async () => {
    const context = createContext();
    const analysis = await context.__testApi.analyzeFile(
        makeFile('document.docx', makeHeader(30, 0, [0x50, 0x4B, 0x03, 0x04]))
    );
    const identification = context.__testApi.identify(analysis);

    assert.equal(identification.detected_type, 'application/zip');
    assert.equal(analysis.kelompok, 'arsip');
    assert.match(analysis.label, /Arsip ZIP/);
    assert.doesNotMatch(analysis.label, /Dokumen/);
});

test('reports extension mismatch only when a different supported type is identified', async () => {
    const context = createContext();
    const analysis = await context.__testApi.analyzeFile(makeFile('photo.pdf', pngFile()));
    const identification = context.__testApi.identify(analysis);
    const score = context.__testApi.score({
        asal: 'Situs resmi pembuatnya',
        dugaan: 'Dokumen',
        desakan: ['Nggak ada'],
        kelompok: analysis.kelompok,
        label: analysis.label,
        sha: '',
        shaResmi: ''
    });

    assert.equal(identification.detected_type, 'image/png');
    assert.equal(analysis.ext, 'pdf');
    assert.equal(score.tanda.find(item => item.id === 'jenis').status, 'bahaya');
    assert.equal(score.skor, 4);
});

test('reports ZIP-backed document type from its content despite the filename suffix', async () => {
    const context = createContext();
    const file = makeFile('document.docx', makeZIP(['[Content_Types].xml', 'word/document.xml']));
    const analysis = await context.__testApi.analyzeFile(file);
    const identification = context.__testApi.identify(analysis);
    const additional = await context.__testApi.analyzeSupplemental(file, analysis);
    const extended = additional.find(item => item.id === 'extended-format').hasil;

    assert.equal(analysis.kelompok, 'dokumen');
    assert.equal(identification.detected_type, 'application/zip');
    assert.equal(identification.claimedExtension, 'docx');
    assert.equal(extended.format, 'ooxml-zip');
    assert.equal(extended.metadata.ooxml.mainPartPresent, true);
});

test('scores a misleading double extension without calling the executable malicious', async () => {
    const context = createContext();
    const file = makeFile('invoice.pdf.exe', makeHeader(64, 0, [0x4D, 0x5A]));
    const analysis = await context.__testApi.analyzeFile(file);
    const { result, findings } = evaluateRisk(context, analysis, 'Aplikasi');

    assert.equal(context.__testApi.identify(analysis).detected_type, 'application/x-dosexec');
    assert.equal(analysis.nama.ganda, '.pdf.exe');
    assert.equal(result.tanda.find(item => item.id === 'jenis').status, 'bahaya');
    assert.equal(result.tanda.find(item => item.id === 'jenis').bobot, 4);
    assert.equal(result.skor, 4);
    assert.equal(findings.filter(item => item.teks === result.tanda.find(t => t.id === 'jenis').teks).length, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(analysis, 'isMalware'), false);
});

test('uses a disguised program or script name as one dangerous type signal', async () => {
    const context = createContext();
    const cases = [
        {
            name: 'Foto.jpg.exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: '',
            expected: /Namanya mengaku gambar/
        },
        {
            name: 'Foto.jpg',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: '',
            expected: /Namanya mengaku gambar/
        },
        {
            name: 'Laporan.pdf.exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: 'Aplikasi',
            expected: /Namanya mengaku dokumen/
        },
        {
            name: 'Invoice\u202Efdp.exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: '',
            expected: /karakter pembalik/
        },
        {
            name: 'Invoice   .exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: '',
            expected: /spasi panjang/
        },
        {
            name: 'Paket.jpg.exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: 'Dokumen',
            expected: /Namanya mengaku gambar/
        },
        {
            name: 'Setup.exe',
            bytes: makeHeader(64, 0, [0x4D, 0x5A]),
            dugaan: '',
            expected: null
        },
        {
            name: 'script.py',
            bytes: Buffer.from('print(1)'),
            dugaan: '',
            expected: null
        },
        {
            name: 'aplikasi.apk',
            bytes: makeZIP(['AndroidManifest.xml', 'classes.dex']),
            dugaan: '',
            expected: null
        },
        {
            name: 'Foto.jpg',
            bytes: Buffer.from([0xFF, 0xD8, 0xFF, 0x00, 0x00, 0x00, 0x00, 0x00]),
            dugaan: '',
            expected: null
        }
    ];

    for (const row of cases) {
        const analysis = await context.__testApi.analyzeFile(makeFile(row.name, row.bytes));
        const { result, findings } = evaluateRisk(context, analysis, row.dugaan);
        const jenis = result.tanda.find(item => item.id === 'jenis');

        assert.equal(jenis.status, row.expected ? 'bahaya' : 'belum', row.name);
        assert.equal(result.skor, row.expected ? 4 : 0, row.name);
        assert.equal(result.level, row.expected ? 'tinggi' : 'rendah', row.name);
        if (row.expected) {
            assert.match(jenis.teks, row.expected, row.name);
            assert.equal(jenis.bobot, 4, row.name);
            assert.equal(jenis.namaMenyamar, true, row.name);
            assert.equal(findings.filter(item => item.teks === jenis.teks).length, 1, row.name);
        } else {
            assert.equal(Boolean(jenis.namaMenyamar), false, row.name);
        }
    }
});

test('keeps existing type scoring when the optional masquerading-name field is absent', () => {
    const context = createContext();
    const result = context.__testApi.score({
        asal: 'Situs resmi pembuatnya',
        dugaan: 'Aplikasi',
        desakan: ['Nggak ada'],
        kelompok: 'program',
        label: 'Program Windows (EXE)',
        sha: '',
        shaResmi: ''
    });

    assert.equal(result.tanda.find(item => item.id === 'jenis').status, 'aman');
    assert.equal(result.skor, 0);
    assert.equal(
        Object.prototype.hasOwnProperty.call(
            result.tanda.find(item => item.id === 'jenis'),
            'namaMenyamar'
        ),
        false
    );
});

test('describes an executable format without presenting it as proof of danger', async () => {
    const context = createContext();
    const file = makeFile('setup.exe', makeHeader(64, 0, [0x4D, 0x5A]));
    const analysis = await context.__testApi.analyzeFile(file);
    const additional = await context.__testApi.analyzeSupplemental(file, analysis);
    const renderedText = context.__testApi.renderEvidence(additional);

    assert.match(renderedText, /Struktur program PE/);
    assert.doesNotMatch(renderedText, /DANGEROUS|berbahaya|malicious/i);
});

test('renders analyzer evidence fields without losing format-specific details', () => {
    const context = createContext();
    const rendered = context.__testApi.renderEvidence([
        {
            id: 'extended-format',
            nama: 'Struktur format lanjutan',
            hasil: {
                status: 'partial',
                findings: [{
                    title: 'Penanda aksi PDF ditemukan',
                    message: 'PDF memuat nama penanda yang dapat dipakai untuk aksi dokumen.',
                    evidence: [{ kind: 'pdf_name_token', name: '/JavaScript', occurrences: 2 }]
                }],
                warnings: []
            }
        },
        {
            id: 'file-metadata',
            nama: 'Metadata file',
            hasil: { status: 'completed', metadata: { width: 64, bitDepth: 8 } }
        },
        {
            id: 'digital-signature',
            nama: 'Data tanda tangan digital',
            hasil: { status: 'partial', certificate: { status: 'absent' } }
        }
    ]);

    assert.match(rendered, /Status pemeriksaan tambahan: sebagian/);
    assert.match(rendered, /Penanda aksi PDF ditemukan/);
    assert.match(rendered, /penanda pada PDF/);
    assert.match(rendered, /\/JavaScript/);
    assert.match(rendered, /jumlah kemunculan: 2/);
    assert.match(rendered, /lebar: 64/);
    assert.match(rendered, /kedalaman warna \(bit\): 8/);
    assert.match(rendered, /Data tabel sertifikat: tidak ditemukan/);
    assert.doesNotMatch(rendered, /\bwidth\b|\bbitDepth\b|\babsent\b/);
    assert.doesNotMatch(rendered, /undefined/);
});

test('aggregates mixed analyzer coverage as partial instead of unsupported or completed', () => {
    const context = createContext();
    const coverage = context.__testApi.coverage;

    assert.equal(coverage([
        { hasil: { status: 'completed' } },
        { hasil: { status: 'unsupported' } }
    ]), 'partial');
    assert.equal(coverage([
        { hasil: { status: 'unsupported' } },
        { hasil: { status: 'unsupported' } }
    ]), 'unsupported');
    assert.equal(coverage([
        { hasil: { status: 'completed' } },
        { hasil: { status: 'completed' } }
    ]), 'completed');
    assert.equal(coverage([
        { hasil: { status: 'partial' } },
        { hasil: { status: 'completed' } }
    ]), 'partial');
});

test('connects dropzone click, keyboard, repeat file selection, and drop to the same scanner path', () => {
    const pageSource = fs.readFileSync(path.join(__dirname, '..', 'page', 'index.html'), 'utf8');
    const label = pageSource.match(/<label class="area-file" id="dropzone">([\s\S]*?)<\/label>/);
    assert.ok(label);
    assert.match(label[1], /<input type="file" id="fileInput" class="sr-only">/);
    assert.doesNotMatch(label[1], /disabled|tabindex="-1"/);

    const document = createDocument();
    const context = createContext(document);
    const scannedFiles = [];
    context.__testApi.setHandleFile(file => scannedFiles.push(file));
    vm.runInContext('initTabCek = () => {}; aturTahap = () => {};', context);
    document.listeners.DOMContentLoaded();

    const file = { name: 'sample.png' };
    const input = document.elements.fileInput;
    input.files = [file];
    input.value = 'C:\\fakepath\\sample.png';
    input.listeners.change();
    assert.equal(input.value, '');
    input.files = [file];
    input.value = 'C:\\fakepath\\sample.png';
    input.listeners.change();
    assert.equal(input.value, '');

    let prevented = false;
    document.elements.dropzone.listeners.drop({
        preventDefault() { prevented = true; },
        dataTransfer: { files: [file] }
    });
    assert.equal(prevented, true);
    assert.deepEqual(scannedFiles, [file, file, file]);
});

test('handles empty, partial, structurally truncated, and invalid headers explicitly', async () => {
    const context = createContext();
    const empty = await context.__testApi.analyzeFile(makeFile('empty.pdf', Buffer.alloc(0)));
    const partial = await context.__testApi.analyzeFile(makeFile('partial.pdf', [0x25, 0x50, 0x44]));
    const truncatedFile = makeFile('truncated.exe', [0x4D, 0x5A]);
    const truncated = await context.__testApi.analyzeFile(truncatedFile);
    const truncatedAnalyzers = await context.__testApi.analyzeSupplemental(truncatedFile, truncated);
    const damagedFile = makeFile('damaged.png', pngFile(0, 32));
    const damaged = await context.__testApi.analyzeFile(damagedFile);
    const damagedAnalyzers = await context.__testApi.analyzeSupplemental(damagedFile, damaged);

    assert.equal(empty.kelompok, 'lain');
    assert.equal(context.__testApi.identify(empty).detected_type, null);
    assert.equal(partial.kelompok, 'lain');
    assert.equal(context.__testApi.identify(partial).detected_type, null);
    assert.equal(truncatedAnalyzers.find(item => item.id === 'pe').hasil.status, 'partial');
    assert.equal(truncatedAnalyzers.find(item => item.id === 'pe').hasil.peStatus, 'truncated');
    assert.equal(damaged.kelompok, 'gambar');
    assert.equal(damagedAnalyzers.find(item => item.id === 'metadata').hasil.status, 'partial');
});

test('flags trailing dots or spaces in a filename', () => {
    const context = createContext();
    const trailingSpace = context.__testApi.nameFacts('report.pdf.exe ');
    const trailingDot = context.__testApi.nameFacts('report.pdf.');

    assert.equal(trailingSpace.ganda, '.pdf.exe');
    assert.equal(trailingSpace.akhirTitikSpasi, true);
    assert.equal(trailingDot.akhirTitikSpasi, true);
});

test('validates manual SHA-256 input before comparing it with the scanned hash', () => {
    const context = createContext();
    const hash = 'a'.repeat(64);
    const score = officialHash => context.__testApi.score({
        asal: 'Situs resmi pembuatnya',
        dugaan: 'Dokumen',
        desakan: ['Nggak ada'],
        kelompok: 'pdf',
        label: 'Dokumen PDF',
        sha: hash,
        shaResmi: officialHash
    });

    assert.equal(score('   ').tanda.find(item => item.id === 'checksum').status, 'belum');
    assert.equal(score('a'.repeat(63)).tanda.find(item => item.id === 'checksum').status, 'belum');
    assert.equal(score('g'.repeat(64)).tanda.find(item => item.id === 'checksum').status, 'belum');
    assert.equal(score('A'.repeat(64)).tanda.find(item => item.id === 'checksum').status, 'aman');
    assert.equal(score('b'.repeat(64)).tanda.find(item => item.id === 'checksum').status, 'bahaya');
});

test('computes direct and chunked SHA-256 across chunk and padding boundaries', async () => {
    const context = createContext();
    const sizes = [0, 1, 55, 56, 63, 64, 65, 1024 * 1024 + 1, 1024 * 1024 + 7];

    for (const size of sizes) {
        const bytes = Buffer.alloc(size);
        for (let index = 0; index < size; index++) bytes[index] = (index * 31 + 7) & 0xff;
        const expected = createHash('sha256').update(bytes).digest('hex');
        assert.equal(await context.__testApi.hash(makeFile('sample.bin', bytes)), expected, `direct ${size}`);
        assert.equal(await context.__testApi.hashChunked(makeFile('sample.bin', bytes)), expected, `chunked ${size}`);
    }
});

const MB = 1024 * 1024;
const GB = 1024 * MB;

// Ukurannya pura-pura besar; potongan baru diberikan saat tes memanggil release().
function makeLargeFile(name, size) {
    const waiting = [];
    const requested = [];
    return {
        name,
        size,
        requested,
        waiting,
        release() { waiting.shift()(); },
        slice(start = 0, end = size) {
            if (end - start < MB) return new Blob([Buffer.alloc(end - start)]);
            requested.push([start, end]);
            return {
                arrayBuffer: () => new Promise(resolve => {
                    waiting.push(() => resolve(new ArrayBuffer(end - start)));
                })
            };
        },
        arrayBuffer() { throw new Error('file besar tidak boleh dibaca utuh'); }
    };
}

async function waitUntil(condition) {
    for (let i = 0; i < 200; i++) {
        if (condition()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail('kondisi tidak tercapai');
}

test('selects the SHA-256 method at the 200 MB and 2 GB limits', async () => {
    const { hashMethod, hash } = createContext().__testApi;
    assert.equal(hashMethod(200 * MB), 'langsung');
    assert.equal(hashMethod(200 * MB + 1), 'bertahap');
    assert.equal(hashMethod(2 * GB), 'bertahap');
    assert.equal(hashMethod(2 * GB + 1), 'ditolak');

    const file = makeLargeFile('besar.bin', 2 * GB + 1);
    await assert.rejects(hash(file), /2 GB/);
    assert.equal(file.requested.length, 0);
});

test('keeps files above 2 GB checkable without a hash', async () => {
    const document = createDocument();
    const { handleFile, submitFile, currentFile } = createContext(document).__testApi;
    const file = makeLargeFile('besar.bin', 2 * GB + 1);
    await handleFile(file);
    assert.match(document.elements.fileSha.textContent, /lebih dari 2 GB/);

    await submitFile({ preventDefault() {} });
    assert.equal(currentFile().sha, '');
    assert.match(document.elements.fileLangkah3.innerHTML, /di atas 2 GB/);
    assert.equal(file.requested.length, 0);
});

test('reads 1 MB slices, reports progress, and stops after another file or a reset', async () => {
    for (const change of ['file lain', 'ulang']) {
        const document = createDocument();
        const { handleFile, resetFile, currentFile } = createContext(document).__testApi;
        const file = makeLargeFile('besar.bin', 200 * MB + 1);
        const finished = handleFile(file);
        await waitUntil(() => file.waiting.length === 1);
        const oldState = currentFile();
        for (let i = 0; i < 3; i++) {
            file.release();
            await waitUntil(() => file.waiting.length === 1);
        }
        assert.equal(document.elements.fileSha.textContent, 'Menghitung... 1%');
        assert.ok(file.requested.every(([start, end]) => end - start === MB));

        if (change === 'ulang') resetFile();
        else await handleFile(makeFile('baru.png', pngFile()));
        const shown = document.elements.fileSha.textContent;
        file.release();
        await finished;

        assert.equal(await oldState.janjiSha, '', change);
        assert.equal(file.requested.length, 4, change);
        assert.equal(document.elements.fileSha.textContent, shown, change);
        assert.notEqual(currentFile(), oldState, change);
    }
});

test('waits for the hash, ignores double submits, and drops a stale wait', async () => {
    const event = { preventDefault() {} };
    const document = createDocument();
    const { handleFile, submitFile, currentFile } = createContext(document).__testApi;
    const bytes = pngFile();
    const slowFile = () => {
        const file = makeFile('lambat.png', bytes);
        file.arrayBuffer = () => new Promise(resolve => {
            file.release = () => resolve(new Blob([bytes]).arrayBuffer());
        });
        return file;
    };

    const first = slowFile();
    const firstDone = handleFile(first);
    await waitUntil(() => first.release);
    const submits = [submitFile(event), submitFile(event)];
    await submits[1];
    const { elements } = document;
    assert.equal(elements.fileLihatHasil.disabled, true);
    assert.equal(elements.fileCatatanHasil.hidden, false);
    assert.match(elements.fileCatatanHasil.innerHTML, /Menunggu kode SHA-256/);
    assert.equal(elements.fileLangkah3.innerHTML, '');
    first.release();
    await Promise.all([firstDone, ...submits]);
    const expected = createHash('sha256').update(bytes).digest('hex');
    assert.equal(currentFile().sha, expected);
    assert.match(elements.fileLangkah3.innerHTML, new RegExp(expected));

    const second = slowFile();
    const secondDone = handleFile(second);
    await waitUntil(() => second.release);
    assert.equal(elements.fileLihatHasil.disabled, false);
    const staleSubmit = submitFile(event);
    elements.fileLangkah3.innerHTML = '';
    await handleFile(makeFile('baru.png', pngFile(80, 40)));
    second.release();
    await Promise.all([secondDone, staleSubmit]);
    assert.equal(elements.fileLangkah3.innerHTML, '');
    assert.equal(elements.fileLihatHasil.disabled, false);
});

test('reads every case in data/uji/jenis_file.json through the v2 analyzer', async () => {
    const context = createContext();
    const cases = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', 'data', 'uji', 'jenis_file.json'),
        'utf8'
    ));

    assert.equal(cases.length, 20);
    for (const row of cases) {
        const analysis = await context.__testApi.analyzeFile(makeDataCaseFile(row));
        assert.equal(analysis.kelompok, row.harapan.kelompok, row.id);
        assert.equal(analysis.kode, row.harapan.kode, row.id);
        assert.equal(Boolean(analysis.nama.ganda), row.harapan.ekstensiGanda, row.id);
        assert.equal(analysis.nama.tersembunyi, row.harapan.karakterTersembunyi, row.id);
        assert.equal(analysis.nama.spasi, row.harapan.spasiPanjang, row.id);
        assert.deepEqual(Array.from(analysis.pdfSkrip), row.harapan.skripPdf, row.id);
        assert.equal(Boolean(analysis.bagian), row.harapan.ditawarkanTahap3, row.id);
    }
});

test('keeps the rule-matching score unchanged after supplemental analyzers finish', async () => {
    const context = createContext();
    const file = makeFile('photo.png', pngFile());
    const analysis = await context.__testApi.analyzeFile(file);
    const originalFields = JSON.stringify({
        kelompok: analysis.kelompok,
        kode: analysis.kode,
        nama: analysis.nama,
        zip: analysis.zip,
        pdfSkrip: analysis.pdfSkrip,
        bagian: analysis.bagian
    });
    const input = {
        asal: 'Situs resmi pembuatnya',
        dugaan: 'Foto atau video',
        desakan: ['Nggak ada'],
        kelompok: analysis.kelompok,
        label: analysis.label,
        sha: 'a'.repeat(64),
        shaResmi: 'a'.repeat(64)
    };
    const before = context.__testApi.score(input);
    const analyzers = await context.__testApi.analyzeSupplemental(file, analysis);
    const after = context.__testApi.score({ ...input, analyzers });

    assert.equal(before.skor, after.skor);
    assert.equal(before.level, after.level);
    assert.equal(JSON.stringify({
        kelompok: analysis.kelompok,
        kode: analysis.kode,
        nama: analysis.nama,
        zip: analysis.zip,
        pdfSkrip: analysis.pdfSkrip,
        bagian: analysis.bagian
    }), originalFields);
});

test('keeps the base result when one analyzer throws and escapes file text in technical details', async () => {
    const document = createDocument();
    const context = createContext(document);
    vm.runInContext('analyzeFileMetadata = async () => { throw new Error("forced analyzer failure"); };', context);
    const name = '<img src=x onerror=alert(1)>.png';
    await context.__testApi.handleFile(makeFile(name, pngFile()));
    const current = context.__testApi.currentFile();
    await current.janjiAnalyzer;

    assert.equal(document.elements.fileLangkah2.hidden, false);
    assert.equal(document.elements.fileJenisAsli.textContent, 'Gambar PNG');
    assert.equal(current.analisis.kelompok, 'gambar');
    assert.equal(current.analyzerResults.find(item => item.id === 'metadata').hasil.status, 'error');

    context.__testApi.prepareResult({
        dugaan: 'Foto atau video',
        asal: 'Situs resmi pembuatnya',
        desakan: [],
        sha: ''
    });
    context.__testApi.renderResult();
    const rendered = document.elements.fileLangkah3.innerHTML;
    assert.match(rendered, /Belum bisa diperiksa/);
    assert.match(rendered, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(rendered, /<img/i);

    const metadataHTML = context.__testApi.renderEvidence([{
        id: 'extended-format',
        nama: 'Struktur format lanjutan',
        hasil: {
            status: 'partial',
            findings: [{
                title: 'Nama entri ditemukan',
                evidence: [{ kind: 'ooxml_entry', entryName: '<svg onload=alert(1)>' }]
            }]
        }
    }]);
    assert.match(metadataHTML, /&lt;svg onload=alert\(1\)&gt;/);
    assert.doesNotMatch(metadataHTML, /<svg/i);
});

test('discards analyzer results after a newer file is selected', async () => {
    const document = createDocument();
    const context = createContext(document);
    let resolveOldPE;
    context.__testApi.setPEAnalyzer(file => {
        if (file.name === 'old.png') return new Promise(resolve => { resolveOldPE = resolve; });
        return Promise.resolve({ status: 'unsupported', detected_type: null });
    });

    await context.__testApi.handleFile(makeFile('old.png', pngFile()));
    const oldFileState = context.__testApi.currentFile();
    await context.__testApi.handleFile(makeFile('new.png', pngFile(80, 40)));
    const newFileState = context.__testApi.currentFile();
    await newFileState.janjiAnalyzer;
    const latestPanel = document.elements.detailAnalyzerEvidence.innerHTML;

    resolveOldPE({ status: 'unsupported', detected_type: null });
    await oldFileState.janjiAnalyzer;

    assert.equal(context.__testApi.currentFile(), newFileState);
    assert.equal(oldFileState.analyzerResults, null);
    assert.ok(newFileState.analyzerResults);
    assert.equal(document.elements.detailAnalyzerEvidence.innerHTML, latestPanel);
});

test('selects only the non-detected parts listed in the stage-three fixture', () => {
    const context = createContext();
    const fixtures = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', 'data', 'uji', 'tahap3.json'),
        'utf8'
    ));
    const cases = fixtures.filter(row =>
        row.harapan.clamav && !row.harapan.clamav.terdeteksi
    );

    for (const row of cases) {
        const entries = row.isi.map(item => ({
            nama: item.nama,
            ukuranAsli: 12
        }));
        const analysis = {
            kelompok: row.harapan.kelompok,
            nama: { bersih: row.nama },
            kode: row.nama.toLowerCase().endsWith('.apk') ? 'APK' : 'EXE',
            zip: { entri: entries },
            programArsip: row.isi
                .filter(item => item.jenis === 'program_dummy')
                .map(item => item.nama)
        };
        const risk = context.__testApi.riskParts(analysis, { size: 12 });

        assert.deepEqual(
            Array.from(risk.kirim, item => item.nama),
            row.harapan.dikirim,
            row.id
        );
    }
});

test('sends pindai as multipart with generic filenames, never the originals', async () => {
    const context = createContext();
    const requests = [];
    context.FormData = FormData;
    context.fetch = async (url, options) => {
        requests.push({ url, options });
        return {
            ok: true,
            status: 200,
            json: async () => ({
                status: 'ok',
                data: { terdeteksi: false, dihapus: true, hasil: [] }
            })
        };
    };
    vm.runInContext(apiSource, context, { filename: 'api.js' });

    const parts = [
        { nama: 'Private_Report.docm', isi: new Blob(['macro bytes']) },
        { nama: 'Secret_Setup.exe', isi: new Blob(['program bytes']) }
    ];
    context.__scanParts = parts;
    const result = await vm.runInContext(
        "cekLanjut('pindai', { bagian: __scanParts })",
        context
    );

    assert.equal(result.ok, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/api/cek/pindai');
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(Object.hasOwn(requests[0].options, 'headers'), false);
    const entries = Array.from(requests[0].options.body.entries());
    assert.deepEqual(entries.map(([name]) => name), ['bagian', 'bagian']);
    assert.deepEqual(entries.map(([, file]) => file.name), ['bagian-1', 'bagian-2']);
    assert.ok(entries.every(([, file]) => !parts.some(part => part.nama === file.name)));
});

test('does not request a deep scan for example data without an original file', async () => {
    const context = createContext();
    const requests = [];
    let toast = '';
    context.FormData = FormData;
    context.fetch = async (...args) => {
        requests.push(args);
        throw new Error('unexpected network request');
    };
    context.showToastNotification = message => { toast = message; };
    vm.runInContext(apiSource, context, { filename: 'api.js' });
    context.__testApi.setCurrentFile({ file: null, contoh: 'materi' });

    context.__testApi.openConsent();
    await context.__testApi.runScan();

    assert.equal(toast, 'Pindai mendalam hanya tersedia untuk file asli.');
    assert.equal(requests.length, 0);
});

