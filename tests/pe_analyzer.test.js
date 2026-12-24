const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const analyzerSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'pe_analyzer.js'),
    'utf8'
);
const digitalSignatureAnalyzerSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'digital_signature_analyzer.js'),
    'utf8'
);
const standaloneThreatSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'static_threat_analyzer.js'),
    'utf8'
);
const inspectorSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'inspector.js'),
    'utf8'
);
const metadataAnalyzerSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'metadata_analyzer.js'),
    'utf8'
);
const extendedFormatAnalyzerSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'extended_format_analyzer.js'),
    'utf8'
);
const staticThreatAnalyzerSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'static_threat_analyzer.js'),
    'utf8'
);
const riskAssessmentSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'risk_assessment.js'),
    'utf8'
);
const context = vm.createContext({});
vm.runInContext(
    `${analyzerSource}\n${standaloneThreatSource}\nglobalThis.__peTestApi = { analyzePEFile, analyzeStaticThreats, PE_ANALYZER_LIMITS };`,
    context,
    { filename: 'pe_analyzer.js' }
);
const analyzePEFile = context.__peTestApi.analyzePEFile;
const analyzeStaticThreats = context.__peTestApi.analyzeStaticThreats;
const limits = context.__peTestApi.PE_ANALYZER_LIMITS;

function makePEFile(data, declaredSize = data.length) {
    return {
        size: declaredSize,
        slice(start, end) {
            return new Blob([data.subarray(start, end)]);
        }
    };
}

function buildPE(options = {}) {
    const isPE32Plus = Boolean(options.isPE32Plus);
    const importSymbols = options.importSymbols || ['CreateFileW'];
    const file = Buffer.alloc(importSymbols.length > 32 ? 0x1000 : 0x600);
    const peOffset = options.peOffset === undefined ? 0x80 : options.peOffset;
    const optionalSize = isPE32Plus ? 240 : 224;
    const optionalOffset = peOffset + 24;
    const directoryCountOffset = isPE32Plus ? 108 : 92;
    const directoryTableOffset = isPE32Plus ? 112 : 96;
    const sectionTableOffset = optionalOffset + optionalSize;
    const importRva = options.importRva === undefined ? 0x1100 : options.importRva;
    const importSize = options.importSize === undefined ? 40 : options.importSize;
    const sectionRawOffset = options.sectionRawOffset === undefined ? 0x200 : options.sectionRawOffset;
    const sectionRawSize = options.sectionRawSize === undefined
        ? file.length - sectionRawOffset
        : options.sectionRawSize;

    file.write('MZ', 0, 'ascii');
    file.writeUInt16LE(0x90, 2);
    file.writeUInt16LE(3, 4);
    file.writeUInt16LE(4, 8);
    file.writeUInt32LE(peOffset, 0x3C);
    file.write('PE\0\0', peOffset, 'binary');

    const coffOffset = peOffset + 4;
    file.writeUInt16LE(isPE32Plus ? 0x8664 : 0x014C, coffOffset);
    file.writeUInt16LE(options.numberOfSections === undefined ? 1 : options.numberOfSections, coffOffset + 2);
    file.writeUInt32LE(options.timeDateStamp === undefined ? 0 : options.timeDateStamp, coffOffset + 4);
    file.writeUInt16LE(
        options.declaredOptionalSize === undefined ? optionalSize : options.declaredOptionalSize,
        coffOffset + 16
    );
    file.writeUInt16LE(0x0102, coffOffset + 18);

    file.writeUInt16LE(isPE32Plus ? 0x020B : 0x010B, optionalOffset);
    file.writeUInt32LE(0x2000, optionalOffset + 56);
    file.writeUInt32LE(0x200, optionalOffset + 60);
    file.writeUInt32LE(16, optionalOffset + directoryCountOffset);
    file.writeUInt32LE(importRva, optionalOffset + directoryTableOffset + 8);
    file.writeUInt32LE(importSize, optionalOffset + directoryTableOffset + 12);

    file.write('.rdata', sectionTableOffset, 'ascii');
    file.writeUInt32LE(sectionRawSize, sectionTableOffset + 8);
    file.writeUInt32LE(0x1000, sectionTableOffset + 12);
    file.writeUInt32LE(sectionRawSize, sectionTableOffset + 16);
    file.writeUInt32LE(sectionRawOffset, sectionTableOffset + 20);
    file.writeUInt32LE(0x40000040, sectionTableOffset + 36);

    if (options.includeImports !== false) {
        const importOffset = 0x300;
        const thunkTableOffset = 0x400;
        const thunkTableRva = 0x1200;
        let importNameOffset = 0x500;
        file.writeUInt32LE(thunkTableRva, importOffset);
        file.writeUInt32LE(0x1140, importOffset + 12);
        file.writeUInt32LE(thunkTableRva, importOffset + 16);
        file.write('KERNEL32.dll\0', 0x340, 'ascii');
        importSymbols.forEach((name, index) => {
            const nameRva = 0x1000 + (importNameOffset - 0x200);
            file.writeUInt32LE(nameRva, thunkTableOffset + index * 4);
            file.writeUInt16LE(0, importNameOffset);
            file.write(`${name}\0`, importNameOffset + 2, 'ascii');
            const nextNameOffset = importNameOffset + 3 + Buffer.byteLength(name, 'ascii');
            importNameOffset = (nextNameOffset + 3) & ~3;
        });
    }

    return file;
}

test('parses PE32 headers, section bounds, and import names', async () => {
    const result = await analyzePEFile(makePEFile(buildPE()));

    assert.equal(result.status, 'completed');
    assert.equal(result.peStatus, 'valid');
    assert.equal(result.detected_type, 'application/vnd.microsoft.portable-executable');
    assert.equal(result.headers.coff.machine, 0x014C);
    assert.equal(result.headers.coff.timeDateStamp, 0);
    assert.equal(result.headers.optional.format, 'PE32');
    assert.equal(result.sections.length, 1);
    assert.equal(result.sections[0].name, '.rdata');
    assert.equal(result.sections[0].rawRangeValid, true);
    assert.equal(result.imports.status, 'available');
    assert.equal(result.imports.libraries[0].name, 'KERNEL32.dll');
    assert.ok(result.imports.libraries[0].symbols.includes('CreateFileW'));
});

test('parses PE32+ and uses 64-bit thunk entries', async () => {
    const result = await analyzePEFile(makePEFile(buildPE({ isPE32Plus: true })));

    assert.equal(result.status, 'completed');
    assert.equal(result.headers.optional.format, 'PE32+');
    assert.equal(result.imports.libraries[0].name, 'KERNEL32.dll');
    assert.ok(result.imports.libraries[0].symbols.includes('CreateFileW'));
});

test('preserves bounded import names for static rules beyond the former display sample', async () => {
    const importSymbols = Array.from({ length: 36 }, (_, index) => `OrdinaryApi${index}`);
    importSymbols.push('OpenProcess', 'VirtualAllocEx', 'WriteProcessMemory', 'CreateRemoteThread');
    const peAnalysis = await analyzePEFile(makePEFile(buildPE({ importSymbols })));
    const staticResult = analyzeStaticThreats(peAnalysis);

    assert.equal(peAnalysis.status, 'completed');
    assert.equal(peAnalysis.imports.symbolCount, 40);
    assert.equal(peAnalysis.imports.libraries[0].symbols.length, 40);
    assert.equal(staticResult.status, 'completed');
    assert.equal(staticResult.findings[0].indicator, 'remote_process_injection_api_set');
});

test('reports truncated DOS and PE headers without throwing', async () => {
    const shortDos = await analyzePEFile(makePEFile(Buffer.from('MZ', 'ascii')));
    const shortPE = await analyzePEFile(makePEFile(buildPE().subarray(0, 0x90)));

    assert.equal(shortDos.status, 'partial');
    assert.equal(shortDos.peStatus, 'truncated');
    assert.ok(shortDos.anomalies.some(item => item.code === 'dos_header_truncated'));
    assert.equal(shortPE.status, 'partial');
    assert.equal(shortPE.peStatus, 'truncated');
    assert.ok(shortPE.anomalies.some(item => item.code === 'pe_header_out_of_bounds'));
});

test('records malformed e_lfanew and invalid PE signatures as structural anomalies', async () => {
    const invalidOffset = buildPE();
    invalidOffset.writeUInt32LE(invalidOffset.length + 100, 0x3C);
    const invalidSignature = buildPE();
    invalidSignature[0x80] = 0x58;

    const offsetResult = await analyzePEFile(makePEFile(invalidOffset));
    const signatureResult = await analyzePEFile(makePEFile(invalidSignature));

    assert.equal(offsetResult.status, 'partial');
    assert.ok(offsetResult.anomalies.some(item => item.code === 'pe_header_out_of_bounds'));
    assert.equal(signatureResult.status, 'completed');
    assert.equal(signatureResult.peStatus, 'malformed');
    assert.ok(signatureResult.anomalies.some(item => item.code === 'pe_signature_invalid'));
    assert.equal(Object.prototype.hasOwnProperty.call(signatureResult, 'isMalware'), false);
});

test('validates section ranges and marks malformed raw offsets', async () => {
    const invalidSection = buildPE({ sectionRawOffset: 0x500, sectionRawSize: 0x400 });
    const result = await analyzePEFile(makePEFile(invalidSection));

    assert.equal(result.status, 'completed');
    assert.equal(result.peStatus, 'malformed');
    assert.equal(result.sections[0].rawRangeValid, false);
    assert.ok(result.anomalies.some(item => item.code === 'section_raw_range_out_of_bounds'));
});

test('rejects optional-header and import-directory ranges outside their declared bounds', async () => {
    const invalidOptional = await analyzePEFile(
        makePEFile(buildPE({ declaredOptionalSize: 0xFFFF }))
    );
    const invalidImports = await analyzePEFile(
        makePEFile(buildPE({ importRva: 0x500000 }))
    );

    assert.equal(invalidOptional.status, 'partial');
    assert.ok(invalidOptional.anomalies.some(item => item.code === 'optional_header_out_of_bounds'));
    assert.equal(invalidImports.imports.status, 'malformed');
    assert.ok(invalidImports.anomalies.some(item => item.code === 'import_directory_unmapped'));
});

test('bounds section counts and import-directory reads', async () => {
    const tooManySections = await analyzePEFile(makePEFile(buildPE({ numberOfSections: 97 })));
    const largeImportDirectory = await analyzePEFile(makePEFile(buildPE({ importSize: 65537 })));

    assert.equal(tooManySections.status, 'partial');
    assert.ok(tooManySections.anomalies.some(item => item.code === 'section_count_limit'));
    assert.ok(tooManySections.bytesRead < 1024);
    assert.equal(largeImportDirectory.status, 'partial');
    assert.ok(largeImportDirectory.anomalies.some(item => item.code === 'import_directory_limit'));
});

test('rejects extreme file sizes before reading any bytes', async () => {
    let sliceCalls = 0;
    const file = {
        size: limits.maxFileSizeBytes + 1,
        slice() {
            sliceCalls += 1;
            throw new Error('must not read');
        }
    };
    const result = await analyzePEFile(file);

    assert.equal(result.status, 'unsupported');
    assert.equal(result.peStatus, 'unsupported');
    assert.equal(result.bytesRead, 0);
    assert.equal(sliceCalls, 0);
    assert.ok(result.anomalies.some(item => item.code === 'file_size_limit'));
});

test('returns unsupported for non-MZ input and an explicit error for read failures', async () => {
    const nonPE = await analyzePEFile(makePEFile(Buffer.alloc(64, 0x41)));
    const unreadable = await analyzePEFile({
        size: 64,
        slice() {
            return { arrayBuffer: () => Promise.reject(new Error('read failure')) };
        }
    });

    assert.equal(nonPE.status, 'unsupported');
    assert.equal(nonPE.peStatus, 'not_pe');
    assert.equal(unreadable.status, 'error');
    assert.ok(unreadable.errors.some(item => item.code === 'FILE_READ_FAILED'));
});

test('loads the PE analyzer before the existing scanner without global collisions', () => {
    const pageSource = fs.readFileSync(
        path.join(__dirname, '..', 'page', 'index.html'),
        'utf8'
    );
    const loadContext = vm.createContext({
        document: { addEventListener() {} }
    });

    vm.runInContext(analyzerSource, loadContext, { filename: 'pe_analyzer.js' });
    vm.runInContext(digitalSignatureAnalyzerSource, loadContext, { filename: 'digital_signature_analyzer.js' });
    vm.runInContext(metadataAnalyzerSource, loadContext, { filename: 'metadata_analyzer.js' });
    vm.runInContext(extendedFormatAnalyzerSource, loadContext, { filename: 'extended_format_analyzer.js' });
    vm.runInContext(staticThreatAnalyzerSource, loadContext, { filename: 'static_threat_analyzer.js' });
    vm.runInContext(riskAssessmentSource, loadContext, { filename: 'risk_assessment.js' });
    vm.runInContext(inspectorSource, loadContext, { filename: 'inspector.js' });

    assert.equal(typeof loadContext.analyzePEFile, 'function');
    assert.equal(typeof loadContext.analyzeDigitalSignature, 'function');
    assert.equal(typeof loadContext.analyzeFileMetadata, 'function');
    assert.equal(typeof loadContext.analyzeExtendedFormat, 'function');
    assert.equal(typeof loadContext.analyzeStaticThreats, 'function');
    assert.equal(typeof loadContext.assessFileRisk, 'function');
    assert.equal(typeof loadContext.handleLiveFile, 'function');
    assert.ok(pageSource.indexOf('pe_analyzer.js') < pageSource.indexOf('metadata_analyzer.js'));
    assert.ok(pageSource.indexOf('pe_analyzer.js') < pageSource.indexOf('digital_signature_analyzer.js'));
    assert.ok(pageSource.indexOf('digital_signature_analyzer.js') < pageSource.indexOf('metadata_analyzer.js'));
    assert.ok(pageSource.indexOf('metadata_analyzer.js') < pageSource.indexOf('extended_format_analyzer.js'));
    assert.ok(pageSource.indexOf('extended_format_analyzer.js') < pageSource.indexOf('static_threat_analyzer.js'));
    assert.ok(pageSource.indexOf('static_threat_analyzer.js') < pageSource.indexOf('risk_assessment.js'));
    assert.ok(pageSource.indexOf('risk_assessment.js') < pageSource.indexOf('inspector.js'));
});
