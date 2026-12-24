const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const peSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'pe_analyzer.js'),
    'utf8'
);
const digitalSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'digital_signature_analyzer.js'),
    'utf8'
);
const context = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(
    `${peSource}\n${digitalSource}\nglobalThis.__signatureTestApi = { analyzePEFile, analyzeDigitalSignature };`,
    context,
    { filename: 'digital_signature_analyzer.js' }
);
const { analyzePEFile, analyzeDigitalSignature } = context.__signatureTestApi;

function makeFile(data) {
    return {
        size: data.length,
        slice(start, end) {
            return new Blob([data.subarray(start, end)]);
        }
    };
}

function buildPE(options = {}) {
    const file = Buffer.alloc(options.withCertificate ? 0x610 : 0x600);
    const peOffset = 0x80;
    const coffOffset = peOffset + 4;
    const optionalOffset = peOffset + 24;
    const sectionOffset = optionalOffset + 224;
    const certificateOffset = options.certificateOffset === undefined
        ? 0x600
        : options.certificateOffset;
    const certificateSize = options.certificateSize === undefined ? 16 : options.certificateSize;

    file.write('MZ', 0, 'ascii');
    file.writeUInt32LE(peOffset, 0x3C);
    file.write('PE\0\0', peOffset, 'binary');
    file.writeUInt16LE(0x014C, coffOffset);
    file.writeUInt16LE(1, coffOffset + 2);
    file.writeUInt16LE(224, coffOffset + 16);
    file.writeUInt16LE(0x0102, coffOffset + 18);
    file.writeUInt16LE(0x010B, optionalOffset);
    file.writeUInt32LE(0x2000, optionalOffset + 56);
    file.writeUInt32LE(0x200, optionalOffset + 60);
    file.writeUInt32LE(16, optionalOffset + 92);
    if (options.withCertificate || options.certificateOffset !== undefined) {
        file.writeUInt32LE(certificateOffset, optionalOffset + 96 + 32);
        file.writeUInt32LE(certificateSize, optionalOffset + 96 + 36);
    }

    file.write('.text', sectionOffset, 'ascii');
    file.writeUInt32LE(0x400, sectionOffset + 8);
    file.writeUInt32LE(0x1000, sectionOffset + 12);
    file.writeUInt32LE(0x400, sectionOffset + 16);
    file.writeUInt32LE(0x200, sectionOffset + 20);
    file.writeUInt32LE(0x60000020, sectionOffset + 36);
    if (options.withCertificate) {
        file.writeUInt32LE(options.certificateLength === undefined ? 12 : options.certificateLength, 0x600);
        file.writeUInt16LE(0x0200, 0x604);
        file.writeUInt16LE(0x0002, 0x606);
    }
    return file;
}

test('reports no declared Certificate Table without claiming a validity verdict', async () => {
    const file = makeFile(buildPE());
    const pe = await analyzePEFile(file);
    const result = await analyzeDigitalSignature(file, pe);

    assert.equal(pe.headers.optional.numberOfRvaAndSizes, 16);
    assert.deepEqual({ ...pe.headers.optional.securityDirectory }, { fileOffset: 0, size: 0 });
    assert.equal(result.status, 'completed');
    assert.equal(result.certificate.status, 'absent');
    assert.equal(result.authenticodeValidation.status, 'unsupported');
    assert.equal(Object.prototype.hasOwnProperty.call(result, 'isValid'), false);
});

test('recognizes structurally present certificate information as unverified', async () => {
    const file = makeFile(buildPE({ withCertificate: true }));
    const pe = await analyzePEFile(file);
    const result = await analyzeDigitalSignature(file, pe);

    assert.equal(result.status, 'completed');
    assert.equal(result.certificate.status, 'present_unverified');
    assert.equal(result.certificate.records.length, 1);
    assert.equal(result.certificate.records[0].typeLabel, 'PKCS#7 signed data');
    assert.equal(result.bytesRead, 8);
    assert.equal(result.authenticodeValidation.status, 'unsupported');
    assert.match(result.authenticodeValidation.message, /tidak memverifikasi/);
});

test('returns partial for invalid certificate table ranges and lengths', async () => {
    const invalidRangeFile = makeFile(buildPE({
        certificateOffset: 0x10000,
        certificateSize: 16
    }));
    const invalidLengthFile = makeFile(buildPE({
        withCertificate: true,
        certificateLength: 0xFFFFFFFF
    }));
    const invalidRangePE = await analyzePEFile(invalidRangeFile);
    const invalidLengthPE = await analyzePEFile(invalidLengthFile);
    const invalidRange = await analyzeDigitalSignature(invalidRangeFile, invalidRangePE);
    const invalidLength = await analyzeDigitalSignature(invalidLengthFile, invalidLengthPE);

    assert.equal(invalidRange.status, 'partial');
    assert.equal(invalidRange.certificate.status, 'malformed');
    assert.equal(invalidLength.status, 'partial');
    assert.equal(invalidLength.certificate.status, 'partial');
});

test('marks truncated PE candidates and non-PE formats with explicit limited statuses', async () => {
    const nonPEFile = makeFile(Buffer.alloc(64, 0x41));
    const nonPE = await analyzeDigitalSignature(
        nonPEFile,
        { status: 'unsupported', detected_type: null },
        { detected_type: null }
    );
    const candidateFile = makeFile(Buffer.from('MZ', 'ascii'));
    const candidate = await analyzeDigitalSignature(
        candidateFile,
        { status: 'partial', detected_type: null },
        { detected_type: 'application/x-dosexec' }
    );

    assert.equal(nonPE.status, 'unsupported');
    assert.equal(candidate.status, 'partial');
    assert.equal(candidate.certificate.status, 'partial');
});
