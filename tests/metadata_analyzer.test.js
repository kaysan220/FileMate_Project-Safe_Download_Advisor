const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { TextDecoder } = require('node:util');
const { createHash, webcrypto } = require('node:crypto');

const peSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'pe_analyzer.js'),
    'utf8'
);
const digitalSignatureSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'digital_signature_analyzer.js'),
    'utf8'
);
const metadataSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'metadata_analyzer.js'),
    'utf8'
);
const extendedFormatSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'extended_format_analyzer.js'),
    'utf8'
);
const staticThreatSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'static_threat_analyzer.js'),
    'utf8'
);
const inspectorSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'inspector.js'),
    'utf8'
);
const context = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(
    `${peSource}\n${metadataSource}\nglobalThis.__metadataTestApi = { analyzePEFile, analyzeFileMetadata, METADATA_ANALYZER_LIMITS };`,
    context,
    { filename: 'metadata_analyzer.js' }
);
const { analyzePEFile, analyzeFileMetadata, METADATA_ANALYZER_LIMITS } = context.__metadataTestApi;

function makeFile(data, declaredSize = data.length) {
    return {
        size: declaredSize,
        slice(start, end) {
            return new Blob([data.subarray(start, end)]);
        }
    };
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

function elf32WithLoadSegment(fileSize, segmentOffset, segmentSize) {
    const bytes = Buffer.alloc(fileSize);
    Buffer.from([0x7F, 0x45, 0x4C, 0x46, 1, 1, 1]).copy(bytes);
    bytes.writeUInt16LE(2, 16);
    bytes.writeUInt16LE(3, 18);
    bytes.writeUInt32LE(1, 20);
    bytes.writeUInt32LE(0x08048000, 24);
    bytes.writeUInt32LE(52, 28);
    bytes.writeUInt16LE(52, 40);
    bytes.writeUInt16LE(32, 42);
    bytes.writeUInt16LE(1, 44);
    bytes.writeUInt16LE(40, 46);
    bytes.writeUInt16LE(0, 48);
    bytes.writeUInt32LE(1, 52);
    bytes.writeUInt32LE(segmentOffset, 56);
    bytes.writeUInt32LE(0x08048000, 60);
    bytes.writeUInt32LE(0x08048000, 64);
    bytes.writeUInt32LE(segmentSize, 68);
    bytes.writeUInt32LE(segmentSize + 16, 72);
    return bytes;
}

function buildPE() {
    const bytes = Buffer.alloc(0x400);
    const peOffset = 0x80;
    const coffOffset = peOffset + 4;
    const optionalOffset = peOffset + 24;
    const sectionOffset = optionalOffset + 224;
    bytes.write('MZ', 0, 'ascii');
    bytes.writeUInt32LE(peOffset, 0x3C);
    bytes.write('PE\0\0', peOffset, 'binary');
    bytes.writeUInt16LE(0x014C, coffOffset);
    bytes.writeUInt16LE(1, coffOffset + 2);
    bytes.writeUInt32LE(0x65000000, coffOffset + 4);
    bytes.writeUInt16LE(224, coffOffset + 16);
    bytes.writeUInt16LE(0x0102, coffOffset + 18);
    bytes.writeUInt16LE(0x010B, optionalOffset);
    bytes.writeUInt32LE(0x2000, optionalOffset + 56);
    bytes.writeUInt32LE(0x200, optionalOffset + 60);
    bytes.writeUInt32LE(16, optionalOffset + 92);
    bytes.write('.text', sectionOffset, 'ascii');
    bytes.writeUInt32LE(0x10, sectionOffset + 8);
    bytes.writeUInt32LE(0x1000, sectionOffset + 12);
    bytes.writeUInt32LE(0x200, sectionOffset + 16);
    bytes.writeUInt32LE(0x200, sectionOffset + 20);
    bytes.writeUInt32LE(0x60000020, sectionOffset + 36);
    return bytes;
}

function identification(detectedType) {
    return { detected_type: detectedType };
}

function makeDOMElement() {
    return {
        style: {},
        attributes: {},
        children: [],
        textContent: '',
        value: '',
        disabled: false,
        setAttribute(name, value) {
            this.attributes[name] = value;
        },
        removeAttribute(name) {
            delete this.attributes[name];
            delete this[name];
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
}

test('reads PNG dimensions and limited GIF/PDF header metadata', async () => {
    const png = await analyzeFileMetadata(makeFile(pngFile()), identification('image/png'));
    const gifBytes = Buffer.alloc(13);
    gifBytes.write('GIF89a', 0, 'ascii');
    gifBytes.writeUInt16LE(320, 6);
    gifBytes.writeUInt16LE(200, 8);
    const gif = await analyzeFileMetadata(makeFile(gifBytes), identification('image/gif'));
    const pdf = await analyzeFileMetadata(
        makeFile(Buffer.from('%PDF-1.7', 'ascii')),
        identification('application/pdf')
    );

    assert.equal(png.status, 'completed');
    assert.deepEqual({ ...png.metadata }, {
        width: 64,
        height: 32,
        bitDepth: 8,
        colorType: 2,
        compressionMethod: 0,
        filterMethod: 0,
        interlaceMethod: 0,
        crcChecked: false
    });
    assert.equal(png.bytesRead, 33);
    assert.equal(gif.status, 'completed');
    assert.equal(gif.metadata.version, 'GIF89a');
    assert.equal(gif.metadata.width, 320);
    assert.equal(gif.metadata.height, 200);
    assert.equal(pdf.status, 'completed');
    assert.equal(pdf.metadata.version, '1.7');
    assert.equal(pdf.metadata.documentInfoParsed, false);
});

test('parses JPEG frame metadata without decoding image data', async () => {
    const bytes = Buffer.from([
        0xFF, 0xD8,
        0xFF, 0xE0, 0x00, 0x04, 0x00, 0x00,
        0xFF, 0xC0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xC8, 0x03,
        0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00
    ]);
    const result = await analyzeFileMetadata(makeFile(bytes), identification('image/jpeg'));

    assert.equal(result.status, 'completed');
    assert.equal(result.metadata.width, 200);
    assert.equal(result.metadata.height, 100);
    assert.equal(result.metadata.componentCount, 3);
    assert.ok(result.bytesRead <= METADATA_ANALYZER_LIMITS.maxTotalReadBytes);
});

test('checks ELF program-header bounds and load-segment ranges', async () => {
    const valid = await analyzeFileMetadata(
        makeFile(elf32WithLoadSegment(128, 112, 16)),
        identification('application/x-elf')
    );
    const invalid = await analyzeFileMetadata(
        makeFile(elf32WithLoadSegment(128, 112, 32)),
        identification('application/x-elf')
    );

    assert.equal(valid.status, 'completed');
    assert.deepEqual(Array.from(valid.metadata.programHeaderTypes), [1]);
    assert.equal(valid.metadata.loadableSegmentCount, 1);
    assert.equal(invalid.status, 'partial');
    assert.ok(invalid.warnings.some(item => item.code === 'elf_program_segment_invalid'));
});

test('reuses PE structure output and exposes the bounded COFF timestamp', async () => {
    const pe = await analyzePEFile(makeFile(buildPE()));
    const result = await analyzeFileMetadata(
        makeFile(buildPE()),
        identification('application/vnd.microsoft.portable-executable'),
        pe
    );

    assert.equal(pe.headers.coff.timeDateStamp, 0x65000000);
    assert.equal(result.status, 'completed');
    assert.equal(result.metadata.machine, 0x014C);
    assert.equal(result.metadata.timeDateStampUnix, 0x65000000);
    assert.equal(result.metadata.timeDateStampUtc, new Date(0x65000000 * 1000).toISOString());
    assert.equal(result.bytesRead, 0);

    pe.headers.coff.timeDateStamp = 0xFFFFFFFF;
    const sentinel = await analyzeFileMetadata(
        makeFile(buildPE()),
        identification('application/vnd.microsoft.portable-executable'),
        pe
    );
    assert.equal(sentinel.status, 'partial');
    assert.equal(sentinel.metadata.timeDateStampUtc, null);
    assert.ok(sentinel.warnings.some(item => item.code === 'pe_timestamp_sentinel'));
});

test('integrates bounded SHA-256, metadata, and threat results into the file scan flow', async () => {
    const document = { addEventListener() {} };
    const scanContext = vm.createContext({
        Blob,
        DataView,
        TextDecoder,
        Uint8Array,
        crypto: webcrypto,
        setTimeout,
        clearTimeout,
        document
    });
    vm.runInContext(peSource, scanContext, { filename: 'pe_analyzer.js' });
    vm.runInContext(digitalSignatureSource, scanContext, { filename: 'digital_signature_analyzer.js' });
    vm.runInContext(metadataSource, scanContext, { filename: 'metadata_analyzer.js' });
    vm.runInContext(extendedFormatSource, scanContext, { filename: 'extended_format_analyzer.js' });
    vm.runInContext(staticThreatSource, scanContext, { filename: 'static_threat_analyzer.js' });
    vm.runInContext(
        `${inspectorSource}
globalThis.__hashTestApi = {
    analyzeFile: analisisFile,
    identify: identifikasiUntukAnalyzer,
    analyzeSupplemental: analisisTambahanFile,
    calculateFileSha256: hitungSha256
};`,
        scanContext,
        { filename: 'inspector.js' }
    );
    const bytes = pngFile();
    const file = {
        name: 'sample.png',
        size: bytes.length,
        slice(start, end) {
            return new Blob([bytes.subarray(start, end)]);
        },
        arrayBuffer() {
            return new Blob([bytes]).arrayBuffer();
        }
    };
    let serverCalls = 0;
    scanContext.apiKirimJSON = () => {
        serverCalls += 1;
        throw new Error('analyzer stage must stay local');
    };
    const analysis = await scanContext.__hashTestApi.analyzeFile(file);
    const identification = scanContext.__hashTestApi.identify(analysis);
    const analyzers = await scanContext.__hashTestApi.analyzeSupplemental(file, analysis);
    const metadata = analyzers.find(item => item.id === 'metadata').hasil;
    const hash = await scanContext.__hashTestApi.calculateFileSha256(file);

    assert.equal(identification.detected_type, 'image/png');
    assert.equal(metadata.status, 'completed');
    assert.equal(metadata.metadata.width, 64);
    assert.equal(analyzers.find(item => item.id === 'digital-signature').hasil.status, 'unsupported');
    assert.equal(analyzers.find(item => item.id === 'extended-format').hasil.status, 'unsupported');
    assert.equal(analyzers.find(item => item.id === 'static-threat').hasil.status, 'unsupported');
    assert.equal(hash, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(serverCalls, 0);

    const pdfBytes = Buffer.from(
        '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /JavaScript 2 0 R >>\nendobj\n%%EOF\n',
        'ascii'
    );
    const pdfFile = {
        name: 'manual.pdf',
        size: pdfBytes.length,
        slice(start, end) {
            return new Blob([pdfBytes.subarray(start, end)]);
        },
        arrayBuffer() {
            return new Blob([pdfBytes]).arrayBuffer();
        }
    };
    const pdfAnalysis = await scanContext.__hashTestApi.analyzeFile(pdfFile);
    const pdfAnalyzers = await scanContext.__hashTestApi.analyzeSupplemental(pdfFile, pdfAnalysis);
    const extended = pdfAnalyzers.find(item => item.id === 'extended-format').hasil;
    const staticThreat = pdfAnalyzers.find(item => item.id === 'static-threat').hasil;

    assert.equal(extended.status, 'partial');
    assert.ok(staticThreat.findings.some(item => item.indicator === 'pdf_javascript_action_marker'));
    assert.equal(serverCalls, 0);
});

test('extracts bounded ZIP, OLE, RAR, ISO BMFF, EBML, MP3, and ELF header metadata', async () => {
    const zipBytes = Buffer.alloc(22);
    zipBytes.write('PK\u0005\u0006', 0, 'binary');
    const zip = await analyzeFileMetadata(makeFile(zipBytes), identification('application/zip'));

    const oleBytes = Buffer.alloc(512);
    Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]).copy(oleBytes);
    oleBytes.writeUInt16LE(0x003E, 24);
    oleBytes.writeUInt16LE(3, 26);
    oleBytes.writeUInt16LE(0xFFFE, 28);
    oleBytes.writeUInt16LE(9, 30);
    oleBytes.writeUInt16LE(6, 32);
    const ole = await analyzeFileMetadata(makeFile(oleBytes), identification('application/x-ole-storage'));

    const rarBytes = Buffer.from('Rar!\x1A\x07\x00\x00\x00\x00\x00\x00\x00\x00', 'binary');
    const rar = await analyzeFileMetadata(makeFile(rarBytes), identification('application/vnd.rar'));

    const isoBytes = Buffer.alloc(24);
    isoBytes.writeUInt32BE(24, 0);
    isoBytes.write('ftyp', 4, 'ascii');
    isoBytes.write('isom', 8, 'ascii');
    isoBytes.writeUInt32BE(0, 12);
    isoBytes.write('mp42', 16, 'ascii');
    isoBytes.write('isom', 20, 'ascii');
    const iso = await analyzeFileMetadata(makeFile(isoBytes), identification('application/isobmff'));

    const ebmlBytes = Buffer.from([
        0x1A, 0x45, 0xDF, 0xA3, 0x87, 0x42, 0x82, 0x84,
        0x77, 0x65, 0x62, 0x6D
    ]);
    const ebml = await analyzeFileMetadata(makeFile(ebmlBytes), identification('application/ebml'));

    const mp3Bytes = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
    const mp3 = await analyzeFileMetadata(makeFile(mp3Bytes), identification('audio/mpeg'));

    const elfBytes = Buffer.alloc(52);
    Buffer.from([0x7F, 0x45, 0x4C, 0x46, 1, 1, 1]).copy(elfBytes);
    elfBytes.writeUInt16LE(2, 16);
    elfBytes.writeUInt16LE(3, 18);
    elfBytes.writeUInt32LE(1, 20);
    elfBytes.writeUInt32LE(0x08048000, 24);
    elfBytes.writeUInt16LE(52, 40);
    elfBytes.writeUInt16LE(32, 42);
    elfBytes.writeUInt16LE(0, 44);
    elfBytes.writeUInt16LE(40, 46);
    elfBytes.writeUInt16LE(0, 48);
    const elf = await analyzeFileMetadata(makeFile(elfBytes), identification('application/x-elf'));
    const elf64Bytes = Buffer.alloc(64);
    Buffer.from([0x7F, 0x45, 0x4C, 0x46, 2, 1, 1]).copy(elf64Bytes);
    elf64Bytes.writeUInt16LE(3, 16);
    elf64Bytes.writeUInt16LE(62, 18);
    elf64Bytes.writeUInt32LE(1, 20);
    elf64Bytes.writeBigUInt64LE(0x140000000n, 24);
    elf64Bytes.writeBigUInt64LE(64n, 32);
    elf64Bytes.writeUInt16LE(64, 52);
    elf64Bytes.writeUInt16LE(56, 54);
    elf64Bytes.writeUInt16LE(0, 56);
    elf64Bytes.writeUInt16LE(64, 58);
    elf64Bytes.writeUInt16LE(0, 60);
    const elf64 = await analyzeFileMetadata(makeFile(elf64Bytes), identification('application/x-elf'));

    assert.equal(zip.status, 'completed');
    assert.equal(zip.metadata.entryCount, 0);
    assert.equal(ole.status, 'completed');
    assert.equal(ole.metadata.sectorSizeBytes, 512);
    assert.equal(rar.status, 'completed');
    assert.equal(rar.metadata.version, 'RAR4');
    assert.equal(iso.status, 'completed');
    assert.deepEqual(Array.from(iso.metadata.compatibleBrands), ['mp42', 'isom']);
    assert.equal(ebml.status, 'completed');
    assert.equal(ebml.metadata.docType, 'webm');
    assert.equal(mp3.status, 'completed');
    assert.equal(mp3.metadata.version, '2.4.0');
    assert.equal(elf.status, 'completed');
    assert.equal(elf.metadata.class, 'ELF32');
    assert.equal(elf.metadata.machine, 3);
    assert.equal(elf64.status, 'completed');
    assert.equal(elf64.metadata.class, 'ELF64');
    assert.equal(elf64.metadata.machine, 62);
    assert.equal(elf64.metadata.entryPoint, '0x0000000140000000');
});

test('reports malformed, unsupported, oversized, and unreadable metadata as limited results', async () => {
    const truncatedPNG = await analyzeFileMetadata(
        makeFile(pngFile().subarray(0, 20)),
        identification('image/png')
    );
    let sliceCalls = 0;
    const oversized = await analyzeFileMetadata(
        {
            size: METADATA_ANALYZER_LIMITS.maxFileSizeBytes + 1,
            slice() {
                sliceCalls += 1;
                throw new Error('must not read');
            }
        },
        identification('image/png')
    );
    const unsupported = await analyzeFileMetadata(
        makeFile(Buffer.from('data')),
        identification(null)
    );
    const unreadable = await analyzeFileMetadata(
        {
            size: 33,
            slice() {
                return { arrayBuffer: () => Promise.reject(new Error('read failure')) };
            }
        },
        identification('image/png')
    );
    const invalidPNG = await analyzeFileMetadata(
        makeFile(pngFile(0, 32)),
        identification('image/png')
    );
    const invalidZipBytes = Buffer.alloc(22);
    invalidZipBytes.write('PK\u0005\u0006', 0, 'binary');
    invalidZipBytes.writeUInt32LE(12, 12);
    invalidZipBytes.writeUInt32LE(0x100, 16);
    const invalidZip = await analyzeFileMetadata(
        makeFile(invalidZipBytes),
        identification('application/zip')
    );

    assert.equal(truncatedPNG.status, 'partial');
    assert.equal(oversized.status, 'unsupported');
    assert.equal(oversized.bytesRead, 0);
    assert.equal(sliceCalls, 0);
    assert.equal(unsupported.status, 'unsupported');
    assert.equal(unreadable.status, 'error');
    assert.equal(unreadable.errors[0].code, 'FILE_READ_FAILED');
    assert.equal(invalidPNG.status, 'partial');
    assert.equal(invalidZip.status, 'partial');
});

test('stops stalled metadata reads at its processing-time budget', async () => {
    const result = await analyzeFileMetadata(
        {
            size: 33,
            slice() {
                return { arrayBuffer: () => new Promise(() => {}) };
            }
        },
        identification('image/png')
    );

    assert.equal(result.status, 'partial');
    assert.ok(result.warnings.some(item => item.code === 'processing_time_limit'));
});
