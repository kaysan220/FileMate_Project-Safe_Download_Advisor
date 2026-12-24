const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { TextDecoder } = require('node:util');
const vm = require('node:vm');

const extendedSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'extended_format_analyzer.js'),
    'utf8'
);
const metadataSource = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'metadata_analyzer.js'),
    'utf8'
);
const context = vm.createContext({ TextDecoder, setTimeout, clearTimeout });
vm.runInContext(
    `${metadataSource}\n${extendedSource}\nglobalThis.__extendedTestApi = { analyzeFileMetadata, analyzeExtendedFormat, EXTENDED_FORMAT_LIMITS };`,
    context,
    { filename: 'extended_format_analyzer.js' }
);
const {
    analyzeFileMetadata,
    analyzeExtendedFormat,
    EXTENDED_FORMAT_LIMITS
} = context.__extendedTestApi;

function makeFile(data, declaredSize = data.length) {
    return {
        size: declaredSize,
        slice(start, end) {
            return new Blob([data.subarray(start, end)]);
        }
    };
}

function makeZIP(entries) {
    const records = entries.map(entry => {
        const name = Buffer.from(entry.name, 'utf8');
        const record = Buffer.alloc(46 + name.length);
        record.writeUInt32LE(0x02014B50, 0);
        record.writeUInt16LE(20, 4);
        record.writeUInt16LE(entry.encrypted ? 1 : 0, 8);
        record.writeUInt16LE(entry.compressionMethod || 0, 10);
        record.writeUInt32LE(entry.compressedSize === undefined ? 1 : entry.compressedSize, 20);
        record.writeUInt32LE(entry.uncompressedSize === undefined ? 1 : entry.uncompressedSize, 24);
        record.writeUInt16LE(name.length, 28);
        name.copy(record, 46);
        return record;
    });
    const directory = Buffer.concat(records);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054B50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(0, 16);
    return Buffer.concat([directory, end]);
}

async function analyzeZIP(bytes, extension = 'zip') {
    const file = makeFile(bytes);
    const identification = { detected_type: 'application/zip', claimedExtension: extension };
    const metadata = await analyzeFileMetadata(file, identification);
    return {
        metadata,
        result: await analyzeExtendedFormat(file, identification, metadata)
    };
}

test('finds PDF action and attachment markers without scanning comments or literal strings', async () => {
    const bytes = Buffer.from([
        '%PDF-1.7\n',
        '% /JavaScript /OpenAction\n',
        '1 0 obj\n',
        '<< /Type /Catalog /OpenAction 2 0 R /Names << /JavaScript 3 0 R /EmbeddedFiles << /Names [ /Filespec ] >> >> >>\n',
        'endobj\n%%EOF\n'
    ].join(''), 'ascii');
    const identification = { detected_type: 'application/pdf', claimedExtension: 'pdf' };
    const metadata = await analyzeFileMetadata(makeFile(bytes), identification);
    const result = await analyzeExtendedFormat(makeFile(bytes), identification, metadata);
    const indicators = Array.from(result.findings, finding => finding.indicator);

    assert.equal(result.status, 'partial');
    assert.ok(indicators.includes('pdf_javascript_action_marker'));
    assert.ok(indicators.includes('pdf_automatic_action_marker'));
    assert.ok(indicators.includes('pdf_embedded_file_marker'));
    assert.equal(result.metadata.streamContentInspected, false);

    const benign = Buffer.from('%PDF-1.7\n1 0 obj\n( /JavaScript /OpenAction )\n%%EOF\n', 'ascii');
    const benignResult = await analyzeExtendedFormat(
        makeFile(benign),
        identification,
        await analyzeFileMetadata(makeFile(benign), identification)
    );
    assert.deepEqual(Array.from(benignResult.findings), []);
    assert.equal(benignResult.status, 'partial');
});

test('lists bounded ZIP entries and flags traversal, nested archive names, and high ratios', async () => {
    const bytes = makeZIP([
        { name: '../outside.txt', compressedSize: 1, uncompressedSize: 5000 },
        { name: 'nested/backup.7z', compressedSize: 20, uncompressedSize: 40 }
    ]);
    const { metadata, result } = await analyzeZIP(bytes);

    assert.equal(metadata.status, 'completed');
    assert.equal(result.status, 'partial');
    assert.equal(result.entries.length, 2);
    assert.equal(result.entries[0].pathTraversal, true);
    assert.equal(result.entries[0].compressionRatio, 5000);
    assert.equal(result.entries[1].nestedArchiveCandidate, true);
    assert.equal(result.metadata.pathTraversalEntryCount, 1);
    assert.ok(result.findings.some(item => item.indicator === 'archive_path_traversal_entry'));
    assert.equal(result.metadata.nestedArchiveContentsInspected, false);
});

test('identifies OOXML macro and embedded-object parts from names only', async () => {
    const bytes = makeZIP([
        { name: '[Content_Types].xml' },
        { name: 'word/document.xml' },
        { name: 'word/vbaProject.bin' },
        { name: 'word/embeddings/oleObject1.bin' }
    ]);
    const { result } = await analyzeZIP(bytes, 'docm');
    const indicators = Array.from(result.findings, finding => finding.indicator);

    assert.equal(result.format, 'ooxml-zip');
    assert.equal(result.status, 'partial');
    assert.equal(result.metadata.ooxml.mainPartPresent, true);
    assert.equal(result.metadata.ooxml.contentTypesPartPresent, true);
    assert.ok(indicators.includes('ooxml_macro_project_present'));
    assert.ok(indicators.includes('ooxml_embedded_objects_present'));
    assert.equal(result.metadata.ooxml.xmlContentsParsed, false);
    assert.equal(result.metadata.ooxml.embeddedObjectsInspected, false);
});

test('reports ordinary ZIP and macro-free OOXML package entries without threat findings', async () => {
    const ordinaryZip = await analyzeZIP(makeZIP([{ name: 'readme.txt' }]));
    assert.equal(ordinaryZip.result.status, 'partial');
    assert.equal(ordinaryZip.result.entries[0].name, 'readme.txt');
    assert.deepEqual(Array.from(ordinaryZip.result.findings), []);

    const packages = [
        { extension: 'docx', mainPart: 'word/document.xml' },
        { extension: 'xlsx', mainPart: 'xl/workbook.xml' },
        { extension: 'pptx', mainPart: 'ppt/presentation.xml' }
    ];
    for (const sample of packages) {
        const { result } = await analyzeZIP(makeZIP([
            { name: '[Content_Types].xml' },
            { name: sample.mainPart }
        ]), sample.extension);
        assert.equal(result.format, 'ooxml-zip');
        assert.equal(result.metadata.ooxml.mainPartPresent, true);
        assert.equal(result.metadata.ooxml.contentTypesPartPresent, true);
        assert.deepEqual(Array.from(result.findings), []);
    }
});

test('bounds archive entry enumeration and reports malformed central-directory records', async () => {
    const entries = Array.from({ length: EXTENDED_FORMAT_LIMITS.maxArchiveEntries + 1 }, (_, index) => ({
        name: `entry-${index}.txt`
    }));
    const bounded = await analyzeZIP(makeZIP(entries));

    assert.equal(bounded.result.status, 'partial');
    assert.equal(bounded.result.entries.length, EXTENDED_FORMAT_LIMITS.maxReturnedEntries);
    assert.equal(bounded.result.metadata.entriesParsed, EXTENDED_FORMAT_LIMITS.maxArchiveEntries);
    assert.ok(bounded.result.warnings.some(item => item.code === 'zip_analysis_bounded'));

    const malformedBytes = makeZIP([{ name: 'bad.txt' }]);
    malformedBytes[0] = 0;
    const malformed = await analyzeZIP(malformedBytes);
    assert.equal(malformed.result.status, 'partial');
    assert.ok(malformed.result.warnings.some(item => item.code === 'zip_central_directory_signature_invalid'));
});

test('scans script text statically, filters full-line comments, and marks incomplete scans', async () => {
    const identification = { detected_type: null, claimedExtension: 'ps1', status: 'unknown' };
    const benign = Buffer.from('# IEX -EncodedCommand ' + 'A'.repeat(100) + '\nWrite-Output "ok"', 'utf8');
    const benignResult = await analyzeExtendedFormat(makeFile(benign), identification);
    assert.equal(benignResult.status, 'completed');
    assert.deepEqual(Array.from(benignResult.findings), []);
    assert.equal(benignResult.metadata.contentExecuted, false);

    const suspicious = Buffer.from(`powershell.exe -EncodedCommand ${'A'.repeat(120)}`, 'utf8');
    const suspiciousResult = await analyzeExtendedFormat(makeFile(suspicious), identification);
    assert.equal(suspiciousResult.status, 'completed');
    assert.ok(suspiciousResult.findings.some(item => item.indicator === 'script_encoded_command_payload'));

    const oversized = Buffer.alloc(EXTENDED_FORMAT_LIMITS.maxScriptScanBytes + 1, 0x20);
    Buffer.from(`powershell.exe -EncodedCommand ${'A'.repeat(120)}`, 'utf8').copy(oversized);
    const partialResult = await analyzeExtendedFormat(makeFile(oversized), identification);
    assert.equal(partialResult.status, 'partial');
    assert.ok(partialResult.findings.some(item => item.indicator === 'script_encoded_command_payload'));
});

test('recognizes ordinary BAT, CMD, and PowerShell text without executing it', async () => {
    for (const extension of ['bat', 'cmd', 'ps1']) {
        const result = await analyzeExtendedFormat(
            makeFile(Buffer.from('@echo off\necho FileMate test\n', 'utf8')),
            { detected_type: null, claimedExtension: extension, status: 'unknown' }
        );
        assert.equal(result.status, 'completed', extension);
        assert.deepEqual(Array.from(result.findings), [], extension);
        assert.equal(result.metadata.contentExecuted, false, extension);
    }
});

test('returns unsupported for undecodable scripts, unparsed archives, and extreme files', async () => {
    const binary = Buffer.alloc(32, 0xFF);
    const undecodable = await analyzeExtendedFormat(
        makeFile(binary),
        { detected_type: null, claimedExtension: 'bat', status: 'unknown' }
    );
    const rar = await analyzeExtendedFormat(
        makeFile(Buffer.from('Rar!\x1A\x07\x00', 'binary')),
        { detected_type: 'application/vnd.rar', claimedExtension: 'rar' }
    );
    const sevenZip = await analyzeExtendedFormat(
        makeFile(Buffer.alloc(32), EXTENDED_FORMAT_LIMITS.maxFileSizeBytes + 1),
        { detected_type: 'application/x-7z-compressed', claimedExtension: '7z' }
    );

    assert.equal(undecodable.status, 'unsupported');
    assert.equal(rar.status, 'unsupported');
    assert.equal(sevenZip.status, 'unsupported');
    assert.equal(sevenZip.bytesRead, 0);
});
