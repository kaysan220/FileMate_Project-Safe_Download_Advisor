/* Bounded format-specific inspection. No archive is extracted and no code is run. */

const EXTENDED_FORMAT_LIMITS = Object.freeze({
    maxFileSizeBytes: 512 * 1024 * 1024,
    maxTotalReadBytes: 256 * 1024,
    maxSingleReadBytes: 64 * 1024,
    maxReadOperations: 32,
    maxProcessingTimeMs: 250,
    maxPdfScanBytes: 256 * 1024,
    maxPdfTokens: 30000,
    maxArchiveEntries: 256,
    maxReturnedEntries: 20,
    maxArchiveDirectoryBytes: 256 * 1024,
    maxEntryNameBytes: 512,
    maxScriptScanBytes: 256 * 1024,
    maxFindings: 16,
    maxEvidencePerFinding: 8,
    maxWarnings: 32
});

const EXTENDED_SCRIPT_EXTENSIONS = Object.freeze(['bat', 'cmd', 'ps1']);
const EXTENDED_OOXML_PARTS = Object.freeze({
    docx: { type: 'word-processing', mainPart: 'word/document.xml' },
    docm: { type: 'word-processing-macro-enabled', mainPart: 'word/document.xml' },
    xlsx: { type: 'spreadsheet', mainPart: 'xl/workbook.xml' },
    xlsm: { type: 'spreadsheet-macro-enabled', mainPart: 'xl/workbook.xml' },
    pptx: { type: 'presentation', mainPart: 'ppt/presentation.xml' },
    pptm: { type: 'presentation-macro-enabled', mainPart: 'ppt/presentation.xml' }
});

class ExtendedFormatAnalyzerError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'ExtendedFormatAnalyzerError';
        this.code = code;
    }
}

function extendedCreateResult(fileSize) {
    return {
        analyzerId: 'extended-format',
        status: 'unsupported',
        format: null,
        fileSizeBytes: fileSize,
        bytesRead: 0,
        metadata: {},
        entries: [],
        findings: [],
        warnings: [],
        errors: []
    };
}

function extendedRangeIsValid(fileSize, offset, length) {
    return Number.isSafeInteger(fileSize)
        && Number.isSafeInteger(offset)
        && Number.isSafeInteger(length)
        && fileSize >= 0
        && offset >= 0
        && length >= 0
        && offset <= fileSize
        && length <= fileSize - offset;
}

function extendedU16LE(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function extendedU32LE(bytes, offset) {
    return (bytes[offset]
        | (bytes[offset + 1] << 8)
        | (bytes[offset + 2] << 16)
        | (bytes[offset + 3] << 24)) >>> 0;
}

function extendedAddWarning(result, code, message) {
    if (result.warnings.length < EXTENDED_FORMAT_LIMITS.maxWarnings - 1) {
        result.warnings.push({ code, message });
    } else if (!result.warnings.some(item => item.code === 'warning_limit')) {
        result.warnings.push({ code: 'warning_limit', message: 'Daftar peringatan dibatasi.' });
    }
}

function extendedMarkPartial(result, code, message) {
    if (result.status !== 'error' && result.status !== 'unsupported') {
        result.status = 'partial';
    }
    extendedAddWarning(result, code, message);
}

function extendedAddFinding(result, finding) {
    if (result.findings.length < EXTENDED_FORMAT_LIMITS.maxFindings) {
        result.findings.push({
            ...finding,
            analyzerId: 'extended-format',
            correlationGroup: finding.correlationGroup || finding.id,
            evidence: finding.evidence.slice(0, EXTENDED_FORMAT_LIMITS.maxEvidencePerFinding)
        });
    }
}

async function extendedReadAt(file, state, offset, length) {
    if (!extendedRangeIsValid(file.size, offset, length)) {
        throw new ExtendedFormatAnalyzerError('read_out_of_bounds', 'Rentang format berada di luar batas file.');
    }
    if (length > EXTENDED_FORMAT_LIMITS.maxSingleReadBytes
        || state.bytesRead + length > EXTENDED_FORMAT_LIMITS.maxTotalReadBytes) {
        throw new ExtendedFormatAnalyzerError('read_budget_limit', 'Batas byte pembacaan format tercapai.');
    }
    if (state.readOperations >= EXTENDED_FORMAT_LIMITS.maxReadOperations) {
        throw new ExtendedFormatAnalyzerError('read_operation_limit', 'Jumlah operasi baca format dibatasi.');
    }
    if (Date.now() >= state.deadline) {
        throw new ExtendedFormatAnalyzerError('processing_time_limit', 'Batas waktu analyzer format tercapai.');
    }
    if (length === 0) return new Uint8Array(0);

    state.readOperations += 1;
    let timeoutId;
    let buffer;
    try {
        buffer = await Promise.race([
            file.slice(offset, offset + length).arrayBuffer(),
            new Promise((resolve, reject) => {
                timeoutId = setTimeout(() => reject(new ExtendedFormatAnalyzerError(
                    'processing_time_limit',
                    'Pembacaan format melewati batas waktu.'
                )), Math.max(1, state.deadline - Date.now()));
            })
        ]);
    } catch (error) {
        if (error instanceof ExtendedFormatAnalyzerError) throw error;
        throw new ExtendedFormatAnalyzerError('file_read_failed', 'Rentang format tidak dapat dibaca.');
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }
    if (buffer.byteLength !== length) {
        throw new ExtendedFormatAnalyzerError('short_read', 'Pembacaan format tidak lengkap.');
    }
    if (Date.now() >= state.deadline) {
        throw new ExtendedFormatAnalyzerError('processing_time_limit', 'Batas waktu analyzer format tercapai.');
    }
    state.bytesRead += length;
    return new Uint8Array(buffer);
}

async function extendedReadRange(file, state, offset, length) {
    const bytes = new Uint8Array(length);
    let consumed = 0;
    while (consumed < length) {
        const chunkLength = Math.min(
            EXTENDED_FORMAT_LIMITS.maxSingleReadBytes,
            length - consumed
        );
        bytes.set(await extendedReadAt(file, state, offset + consumed, chunkLength), consumed);
        consumed += chunkLength;
    }
    return bytes;
}

function extendedAscii(bytes, offset, length) {
    let value = '';
    const end = Math.min(bytes.length, offset + length);
    for (let index = offset; index < end; index += 1) {
        value += String.fromCharCode(bytes[index]);
    }
    return value;
}

function extendedFindAscii(bytes, word, start = 0, end = bytes.length) {
    for (let offset = start; offset + word.length <= end; offset += 1) {
        let matches = true;
        for (let index = 0; index < word.length; index += 1) {
            if (bytes[offset + index] !== word.charCodeAt(index)) {
                matches = false;
                break;
            }
        }
        if (matches) return offset;
    }
    return -1;
}

function extendedIsPDFWhite(byte) {
    return byte === 0 || byte === 9 || byte === 10 || byte === 12 || byte === 13 || byte === 32;
}

function extendedIsPDFDelimiter(byte) {
    return extendedIsPDFWhite(byte)
        || byte === 0x28 || byte === 0x29 || byte === 0x3C || byte === 0x3E
        || byte === 0x5B || byte === 0x5D || byte === 0x7B || byte === 0x7D
        || byte === 0x2F || byte === 0x25;
}

function extendedDecodePDFName(bytes, start, end) {
    let value = '';
    for (let index = start; index < end; index += 1) {
        if (bytes[index] === 0x23 && index + 2 < end) {
            const hex = extendedAscii(bytes, index + 1, 2);
            if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
                value += String.fromCharCode(parseInt(hex, 16));
                index += 2;
                continue;
            }
        }
        value += String.fromCharCode(bytes[index]);
        if (value.length > 128) return value.slice(0, 128);
    }
    return value;
}

function extendedScanPDFTokens(bytes, deadline) {
    const names = new Map();
    const summary = {
        objectHeaderCount: 0,
        xrefTokenCount: 0,
        streamEncountered: false,
        tokenLimitReached: false,
        malformedLexicalData: false
    };
    const trackedNames = new Set([
        'JavaScript', 'JS', 'OpenAction', 'AA', 'EmbeddedFile', 'EmbeddedFiles', 'Filespec'
    ]);
    let dictionaryDepth = 0;
    let tokenCount = 0;
    let offset = 0;

    while (offset < bytes.length && tokenCount < EXTENDED_FORMAT_LIMITS.maxPdfTokens) {
        if ((tokenCount & 0x3FF) === 0 && Date.now() >= deadline) {
            summary.tokenLimitReached = true;
            break;
        }
        const byte = bytes[offset];
        if (extendedIsPDFWhite(byte)) {
            offset += 1;
            continue;
        }
        if (byte === 0x25) {
            while (offset < bytes.length && bytes[offset] !== 10 && bytes[offset] !== 13) offset += 1;
            continue;
        }
        if (byte === 0x28) {
            let depth = 1;
            offset += 1;
            while (offset < bytes.length && depth > 0) {
                if (bytes[offset] === 0x5C) {
                    offset += 2;
                    continue;
                }
                if (bytes[offset] === 0x28) depth += 1;
                else if (bytes[offset] === 0x29) depth -= 1;
                offset += 1;
            }
            if (depth !== 0) summary.malformedLexicalData = true;
            tokenCount += 1;
            continue;
        }
        if (byte === 0x3C && bytes[offset + 1] === 0x3C) {
            dictionaryDepth += 1;
            if (dictionaryDepth > 128) {
                summary.malformedLexicalData = true;
                break;
            }
            offset += 2;
            tokenCount += 1;
            continue;
        }
        if (byte === 0x3E && bytes[offset + 1] === 0x3E) {
            dictionaryDepth = Math.max(0, dictionaryDepth - 1);
            offset += 2;
            tokenCount += 1;
            continue;
        }
        if (byte === 0x3C) {
            offset += 1;
            while (offset < bytes.length && bytes[offset] !== 0x3E) offset += 1;
            if (offset >= bytes.length) summary.malformedLexicalData = true;
            else offset += 1;
            tokenCount += 1;
            continue;
        }
        if (byte === 0x2F) {
            const nameStart = offset + 1;
            offset = nameStart;
            while (offset < bytes.length && !extendedIsPDFDelimiter(bytes[offset])) offset += 1;
            const name = extendedDecodePDFName(bytes, nameStart, offset);
            if (dictionaryDepth > 0 && trackedNames.has(name)) {
                if (!names.has(name)) names.set(name, []);
                const occurrences = names.get(name);
                if (occurrences.length < 8) occurrences.push(nameStart - 1);
            }
            tokenCount += 1;
            continue;
        }

        const tokenStart = offset;
        while (offset < bytes.length && !extendedIsPDFDelimiter(bytes[offset])) offset += 1;
        if (offset === tokenStart) {
            offset += 1;
            summary.malformedLexicalData = true;
            continue;
        }
        const token = extendedAscii(bytes, tokenStart, Math.min(32, offset - tokenStart));
        if (token === 'obj') summary.objectHeaderCount += 1;
        if (token === 'xref' || token === 'startxref') summary.xrefTokenCount += 1;
        if (token === 'stream') {
            summary.streamEncountered = true;
            break;
        }
        tokenCount += 1;
    }
    if (tokenCount >= EXTENDED_FORMAT_LIMITS.maxPdfTokens) summary.tokenLimitReached = true;
    return { names, summary };
}

async function extendedAnalyzePDF(file, state, result, metadataAnalysis) {
    result.format = 'pdf';
    const bytesRead = Math.min(file.size, EXTENDED_FORMAT_LIMITS.maxPdfScanBytes);
    if (bytesRead === 0) {
        result.status = 'partial';
        extendedAddWarning(result, 'pdf_empty', 'PDF tidak memiliki byte untuk diperiksa.');
        return;
    }
    const bytes = await extendedReadRange(file, state, 0, bytesRead);
    const headerVersion = metadataAnalysis && metadataAnalysis.metadata
        ? metadataAnalysis.metadata.version || null
        : null;
    const eofOffset = extendedFindAscii(
        bytes,
        '%%EOF',
        Math.max(0, bytes.length - 4096),
        bytes.length
    );
    const scanned = extendedScanPDFTokens(bytes, state.deadline);
    result.metadata = {
        headerVersion,
        bytesScanned: bytes.length,
        eofMarkerFoundNearScanEnd: eofOffset >= 0,
        objectHeaderCount: scanned.summary.objectHeaderCount,
        xrefTokenCount: scanned.summary.xrefTokenCount,
        streamContentInspected: false,
        objectAndXrefResolutionComplete: false
    };

    const javascriptNames = ['JavaScript', 'JS'].filter(name => scanned.names.has(name));
    if (javascriptNames.length) {
        extendedAddFinding(result, {
            id: 'pdf.javascript_action_marker',
            correlationGroup: 'pdf.active_action_markers',
            indicator: 'pdf_javascript_action_marker',
            severity: 'low',
            confidence: 'medium',
            title: 'Nama aksi JavaScript PDF ditemukan',
            message: 'Dictionary PDF memuat nama JavaScript/JS; isi aksi tidak dijalankan atau divalidasi sebagai perilaku berbahaya.',
            evidence: javascriptNames.map(name => ({
                kind: 'pdf_name_token',
                name: `/${name}`,
                occurrences: scanned.names.get(name).length
            }))
        });
    }
    const automaticActionNames = ['OpenAction', 'AA'].filter(name => scanned.names.has(name));
    if (automaticActionNames.length) {
        extendedAddFinding(result, {
            id: 'pdf.automatic_action_marker',
            correlationGroup: 'pdf.active_action_markers',
            indicator: 'pdf_automatic_action_marker',
            severity: 'low',
            confidence: 'low',
            title: 'Nama aksi otomatis PDF ditemukan',
            message: 'OpenAction/AA dapat digunakan untuk aksi dokumen yang sah maupun tidak diinginkan; konteks objek lengkap belum diverifikasi.',
            evidence: automaticActionNames.map(name => ({
                kind: 'pdf_name_token',
                name: `/${name}`,
                occurrences: scanned.names.get(name).length
            }))
        });
    }
    const embeddedNames = ['EmbeddedFile', 'EmbeddedFiles', 'Filespec']
        .filter(name => scanned.names.has(name));
    if (embeddedNames.length) {
        extendedAddFinding(result, {
            id: 'pdf.embedded_file_marker',
            indicator: 'pdf_embedded_file_marker',
            severity: 'low',
            confidence: 'medium',
            title: 'Marker embedded file PDF ditemukan',
            message: 'File tampak mendeklarasikan objek terkait lampiran; data stream tidak diekstrak atau diperiksa.',
            evidence: embeddedNames.map(name => ({
                kind: 'pdf_name_token',
                name: `/${name}`,
                occurrences: scanned.names.get(name).length
            }))
        });
    }

    result.status = 'partial';
    extendedAddWarning(
        result,
        'pdf_structure_partial',
        'Pemeriksaan token dibatasi; xref, object stream, filter, dan stream konten tidak divalidasi.'
    );
    if (file.size > bytesRead) {
        extendedAddWarning(result, 'pdf_scan_window_limit', 'File lebih besar dari jendela pemeriksaan PDF.');
    }
    if (scanned.summary.streamEncountered) {
        extendedAddWarning(result, 'pdf_stream_skipped', 'Pemeriksaan berhenti pada stream dan tidak membaca payload-nya.');
    }
    if (scanned.summary.tokenLimitReached) {
        extendedAddWarning(result, 'pdf_token_limit', 'Jumlah token PDF yang diperiksa mencapai batas.');
    }
    if (scanned.summary.malformedLexicalData) {
        extendedAddWarning(result, 'pdf_lexical_structure_partial', 'Sebagian struktur lexical PDF terpotong atau tidak lengkap.');
    }
}

function extendedDecodeZipName(bytes, offset, length) {
    let value = '';
    for (let index = 0; index < length; index += 1) {
        value += String.fromCharCode(bytes[offset + index]);
    }
    return value;
}

function extendedZipPathFacts(name) {
    const normalized = name.replace(/\\/g, '/');
    const segments = normalized.split('/');
    const absolute = normalized.startsWith('/')
        || /^[a-z]:/i.test(normalized)
        || normalized.startsWith('//');
    return {
        pathTraversal: absolute || segments.includes('..'),
        nestedArchiveCandidate: /\.(?:zip|rar|7z)$/i.test(normalized)
    };
}

function extendedOoxmlPart(extension) {
    return EXTENDED_OOXML_PARTS[extension] || null;
}

function extendedBuildArchiveFinding(
    result,
    id,
    indicator,
    title,
    message,
    evidence,
    severity = 'medium',
    confidence = 'high',
    correlationGroup = id
) {
    extendedAddFinding(result, {
        id,
        indicator,
        correlationGroup,
        severity,
        confidence,
        title,
        message,
        evidence
    });
}

async function extendedAnalyzeZIP(file, state, result, metadataAnalysis, extension) {
    result.format = extendedOoxmlPart(extension) ? 'ooxml-zip' : 'zip';
    const zipMetadata = metadataAnalysis && metadataAnalysis.metadata;
    if (!zipMetadata || !Number.isInteger(zipMetadata.entryCount)
        || !Number.isInteger(zipMetadata.centralDirectoryOffset)
        || !Number.isInteger(zipMetadata.centralDirectorySizeBytes)) {
        result.status = metadataAnalysis && metadataAnalysis.status === 'error'
            ? 'error'
            : 'partial';
        extendedAddWarning(result, 'zip_directory_metadata_unavailable', 'EOCD/central-directory metadata tidak cukup untuk membaca daftar entri.');
        return;
    }

    const entryCount = zipMetadata.entryCount;
    const directoryOffset = zipMetadata.centralDirectoryOffset;
    const directorySize = zipMetadata.centralDirectorySizeBytes;
    const bytesToRead = Math.min(directorySize, EXTENDED_FORMAT_LIMITS.maxArchiveDirectoryBytes);
    if (!extendedRangeIsValid(file.size, directoryOffset, bytesToRead)) {
        result.status = 'partial';
        extendedAddWarning(result, 'zip_directory_range_invalid', 'Central Directory berada di luar batas file.');
        return;
    }
    const directory = bytesToRead
        ? await extendedReadRange(file, state, directoryOffset, bytesToRead)
        : new Uint8Array(0);
    let cursor = 0;
    let parsedEntries = 0;
    let pathTraversalCount = 0;
    let nestedArchiveCount = 0;
    let macroParts = [];
    let embeddedObjectCount = 0;
    let maxCompressionRatio = null;
    let maxUncompressedEntryBytes = 0;
    let contentTypesPresent = false;
    const ooxml = extendedOoxmlPart(extension);
    let requiredMainPartPresent = false;
    const pathEvidence = [];

    const requestedEntries = Math.min(entryCount, EXTENDED_FORMAT_LIMITS.maxArchiveEntries);
    while (parsedEntries < requestedEntries) {
        if (cursor + 46 > directory.length) {
            extendedMarkPartial(result, 'zip_central_directory_truncated', 'Central Directory terpotong sebelum semua entri dapat dibaca.');
            break;
        }
        if (directory[cursor] !== 0x50 || directory[cursor + 1] !== 0x4B
            || directory[cursor + 2] !== 0x01 || directory[cursor + 3] !== 0x02) {
            extendedMarkPartial(result, 'zip_central_directory_signature_invalid', 'Signature entri Central Directory tidak valid.');
            break;
        }

        const flags = extendedU16LE(directory, cursor + 8);
        const compressionMethod = extendedU16LE(directory, cursor + 10);
        const compressedSize = extendedU32LE(directory, cursor + 20);
        const uncompressedSize = extendedU32LE(directory, cursor + 24);
        const nameLength = extendedU16LE(directory, cursor + 28);
        const extraLength = extendedU16LE(directory, cursor + 30);
        const commentLength = extendedU16LE(directory, cursor + 32);
        const startDisk = extendedU16LE(directory, cursor + 34);
        const localHeaderOffset = extendedU32LE(directory, cursor + 42);
        const recordLength = 46 + nameLength + extraLength + commentLength;
        if (cursor + recordLength > directory.length) {
            extendedMarkPartial(result, 'zip_central_directory_entry_truncated', 'Nama, extra, atau comment entri ZIP melewati batas yang dibaca.');
            break;
        }

        const fullName = extendedDecodeZipName(directory, cursor + 46, nameLength);
        const displayName = fullName.slice(0, EXTENDED_FORMAT_LIMITS.maxEntryNameBytes);
        const pathFacts = extendedZipPathFacts(fullName);
        const zip64Fields = compressedSize === 0xFFFFFFFF
            || uncompressedSize === 0xFFFFFFFF
            || localHeaderOffset === 0xFFFFFFFF;
        const compressionRatio = compressedSize === 0
            ? (uncompressedSize === 0 ? 1 : null)
            : Math.round((uncompressedSize / compressedSize) * 100) / 100;
        if (compressionRatio !== null
            && (maxCompressionRatio === null || compressionRatio > maxCompressionRatio)) {
            maxCompressionRatio = compressionRatio;
        }
        maxUncompressedEntryBytes = Math.max(maxUncompressedEntryBytes, uncompressedSize);
        if (pathFacts.pathTraversal) {
            pathTraversalCount += 1;
            if (pathEvidence.length < EXTENDED_FORMAT_LIMITS.maxEvidencePerFinding) {
                pathEvidence.push({ kind: 'archive_entry_path', entryName: displayName });
            }
        }
        if (pathFacts.nestedArchiveCandidate) nestedArchiveCount += 1;
        if (ooxml) {
            const normalizedName = fullName.replace(/\\/g, '/').toLowerCase();
            if (normalizedName === '[content_types].xml') contentTypesPresent = true;
            if (normalizedName === ooxml.mainPart) requiredMainPartPresent = true;
            if (/(?:^|\/)vbaproject\.bin$/i.test(normalizedName)) {
                if (macroParts.length < EXTENDED_FORMAT_LIMITS.maxEvidencePerFinding) {
                    macroParts.push(displayName);
                }
            }
            if (/(?:^|\/)embeddings\/[^/]+$/i.test(normalizedName)) embeddedObjectCount += 1;
        }
        if (parsedEntries < EXTENDED_FORMAT_LIMITS.maxReturnedEntries) {
            result.entries.push({
                name: displayName,
                nameTruncated: fullName.length > displayName.length,
                compressedSizeBytes: zip64Fields ? null : compressedSize,
                uncompressedSizeBytes: zip64Fields ? null : uncompressedSize,
                compressionRatio,
                compressionMethod,
                encrypted: (flags & 0x0001) !== 0,
                pathTraversal: pathFacts.pathTraversal,
                nestedArchiveCandidate: pathFacts.nestedArchiveCandidate
            });
        }
        if (zip64Fields) {
            extendedMarkPartial(result, 'zip64_entry_metadata_limited', 'ZIP64 field ditemukan; nilai ukuran/offset 64-bit tidak diresolusikan.');
        }
        if (startDisk !== 0 || localHeaderOffset > file.size) {
            extendedMarkPartial(result, 'zip_local_record_reference_unverified', 'Disk/offset local record ZIP tidak dapat diverifikasi seluruhnya.');
        }
        cursor += recordLength;
        parsedEntries += 1;
    }

    if (entryCount > EXTENDED_FORMAT_LIMITS.maxArchiveEntries
        || directorySize > bytesToRead
        || parsedEntries < entryCount
        || (metadataAnalysis && metadataAnalysis.status !== 'completed')) {
        extendedMarkPartial(result, 'zip_analysis_bounded', 'Sebagian entri melewati batas baca atau metadata struktur ZIP tidak lengkap.');
    }
    if (cursor < directory.length && parsedEntries === entryCount) {
        extendedMarkPartial(result, 'zip_directory_trailing_data', 'Ada data Central Directory tambahan yang belum dianalisis.');
    }
    if (pathTraversalCount) {
        extendedBuildArchiveFinding(
            result,
            'archive.path_traversal_entry',
            'archive_path_traversal_entry',
            'Entri arsip memiliki path traversal',
            'Nama entri berisi path absolut atau segmen ..; ini berisiko saat diekstrak, bukan bukti malware.',
            pathEvidence
        );
    }
    if (ooxml) {
        result.metadata.ooxml = {
            type: ooxml.type,
            claimedExtension: extension,
            contentTypesPartPresent: contentTypesPresent,
            mainPartPresent: requiredMainPartPresent,
            macroProjectCountObserved: macroParts.length,
            embeddedObjectCountObserved: embeddedObjectCount,
            xmlContentsParsed: false,
            embeddedObjectsInspected: false
        };
        if (!contentTypesPresent || !requiredMainPartPresent) {
            extendedMarkPartial(result, 'ooxml_required_parts_missing', 'Bagian wajib OOXML tidak ditemukan pada entri yang berhasil diperiksa.');
        }
        if (macroParts.length) {
            extendedBuildArchiveFinding(
                result,
                'ooxml.macro_project_present',
                'ooxml_macro_project_present',
                'Proyek macro VBA terdaftar dalam container OOXML',
                'Keberadaan proyek macro bukan bukti berbahaya; macro tidak diekstrak atau dijalankan.',
                macroParts.map(entryName => ({ kind: 'ooxml_entry', entryName })),
                'low',
                'high',
                'ooxml.active_content'
            );
        }
        if (embeddedObjectCount) {
            extendedBuildArchiveFinding(
                result,
                'ooxml.embedded_objects_present',
                'ooxml_embedded_objects_present',
                'Entri embedded object ditemukan',
                'Embedded object tidak diekstrak atau dianalisis pada mode browser.',
                [{ kind: 'ooxml_embedded_entry_count', count: embeddedObjectCount }],
                'low',
                'medium',
                'ooxml.active_content'
            );
        }
    }

    result.metadata = {
        ...result.metadata,
        entryCountDeclared: entryCount,
        entriesParsed: parsedEntries,
        pathTraversalEntryCount: pathTraversalCount,
        nestedArchiveNameCandidates: nestedArchiveCount,
        maxCompressionRatio,
        maxUncompressedEntryBytes,
        centralDirectoryBytesRead: bytesToRead,
        nestedArchiveContentsInspected: false
    };
    if (directorySize > EXTENDED_FORMAT_LIMITS.maxArchiveDirectoryBytes) {
        extendedAddWarning(result, 'zip_directory_read_limit', 'Central Directory melebihi batas byte yang dibaca.');
    }
    if (result.status !== 'partial') {
        result.status = 'partial';
        extendedAddWarning(result, 'zip_contents_not_expanded', 'Entri lokal, konten terkompresi, dan nested archive tidak diekstrak; hasil ZIP tetap partial.');
    }
}

function extendedCountLine(text, index) {
    let line = 1;
    for (let cursor = 0; cursor < index && cursor < text.length; cursor += 1) {
        if (text.charCodeAt(cursor) === 10) line += 1;
    }
    return line;
}

function extendedAddScriptFinding(
    result,
    id,
    indicator,
    title,
    message,
    ruleId,
    text,
    matchIndex,
    severity = 'medium'
) {
    extendedAddFinding(result, {
        id,
        indicator,
        correlationGroup: 'script.obfuscation_patterns',
        severity,
        confidence: 'medium',
        title,
        message,
        evidence: [{
            kind: 'script_static_pattern',
            ruleId,
            line: extendedCountLine(text, matchIndex)
        }]
    });
}

async function extendedAnalyzeScript(file, state, result, extension) {
    result.format = 'script-text-candidate';
    const size = Math.min(file.size, EXTENDED_FORMAT_LIMITS.maxScriptScanBytes);
    if (size === 0) {
        result.status = 'partial';
        extendedAddWarning(result, 'script_empty', 'File script kosong; tidak ada teks untuk dianalisis.');
        return;
    }
    const bytes = await extendedReadRange(file, state, 0, size);
    let encoding = 'utf-8';
    let textBytes = bytes;
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
        encoding = 'utf-16le';
        textBytes = bytes.subarray(2);
    } else if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        textBytes = bytes.subarray(3);
    }

    let text;
    try {
        text = new TextDecoder(encoding, { fatal: false }).decode(textBytes);
    } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        result.status = 'unsupported';
        extendedAddWarning(result, 'script_encoding_unsupported', 'Encoding text tidak didukung pada mode browser.');
        return;
    }
    const replacementCount = (text.match(/\uFFFD/g) || []).length;
    if (replacementCount > Math.max(2, text.length * 0.01)) {
        result.status = 'unsupported';
        extendedAddWarning(result, 'script_text_decode_incomplete', 'Teks kandidat memiliki terlalu banyak byte yang tidak dapat didekode dengan encoding yang didukung.');
        return;
    }
    const controlCount = (text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
    if (text.includes('\u0000') || controlCount > Math.max(2, text.length * 0.01)) {
        result.status = 'unsupported';
        extendedAddWarning(result, 'script_not_text', 'Isi kandidat script tidak cukup menyerupai teks yang didukung.');
        return;
    }

    const withoutBlockComments = text.replace(/<#(?:.|\n|\r)*?#>/g, ' ');
    const activeLines = withoutBlockComments.split(/\r?\n/)
        .filter(line => !/^\s*(?:#|::|rem(?:\s|$))/i.test(line));
    const scanText = activeLines.join('\n');
    const longBase64 = /[A-Za-z0-9+/]{80,}={0,2}/g;
    const base64Tokens = [];
    let base64Match;
    while ((base64Match = longBase64.exec(scanText)) !== null && base64Tokens.length < 64) {
        base64Tokens.push({ value: base64Match[0], index: base64Match.index });
    }

    const encodedCommandPattern = /(?:^|[\s"'`])-(?:enc|encodedcommand)\s+["']?([A-Za-z0-9+/]{80,}={0,2})/ig;
    let encodedCommandMatch;
    while ((encodedCommandMatch = encodedCommandPattern.exec(scanText)) !== null) {
        extendedAddScriptFinding(
            result,
            'script.encoded_command_payload',
            'script_encoded_command_payload',
            'Payload encoded pada opsi command ditemukan',
            'Pola opsi encoded command bersama payload panjang perlu ditinjau; isi tidak didekode atau dijalankan.',
            'encoded-command-with-long-payload',
            scanText,
            encodedCommandMatch.index
        );
        break;
    }

    const decoderMatch = /(?:frombase64string|certutil(?:\.exe)?[^\r\n]{0,100}\s-decode\b)/i.exec(scanText);
    const executionMatch = /\b(?:invoke-expression|iex)\b/i.exec(scanText);
    if (decoderMatch && executionMatch && base64Tokens.length) {
        extendedAddScriptFinding(
            result,
            'script.decode_then_execute',
            'script_decode_then_execute',
            'Pola decode dan evaluasi teks ditemukan',
            'Kombinasi decoder, payload panjang, dan evaluator dapat digunakan untuk menyamarkan perintah; tidak ada konten yang dijalankan.',
            'decoder-payload-and-expression-evaluator',
            scanText,
            decoderMatch.index
        );
    }

    const charConstruction = /\[\s*char\s*\]|\bchr\s*\(/i.exec(scanText);
    const joinOperation = /\s-join\b|\.join\s*\(/i.exec(scanText);
    if (charConstruction && joinOperation && executionMatch) {
        extendedAddScriptFinding(
            result,
            'script.string_construction_obfuscation',
            'script_string_construction_obfuscation',
            'Pola konstruksi string dan evaluator ditemukan',
            'Kombinasi ini dapat membentuk perintah saat runtime; pola saja tidak membuktikan perilaku berbahaya.',
            'character-construction-join-and-evaluator',
            scanText,
            charConstruction.index,
            'low'
        );
    }

    result.metadata = {
        claimedExtension: extension,
        encoding,
        bytesScanned: bytes.length,
        fullFileScanned: file.size <= size,
        textDecoded: true,
        contentExecuted: false
    };
    if (file.size > size) {
        result.status = 'partial';
        extendedAddWarning(result, 'script_scan_window_limit', 'Isi script melebihi jendela teks yang diperiksa.');
    } else {
        result.status = 'completed';
    }
}

async function analyzeExtendedFormat(file, identification, metadataAnalysis = null) {
    const fileSize = file && file.size;
    const result = extendedCreateResult(Number.isSafeInteger(fileSize) ? fileSize : null);
    const state = {
        bytesRead: 0,
        readOperations: 0,
        deadline: Date.now() + EXTENDED_FORMAT_LIMITS.maxProcessingTimeMs
    };
    const detectedType = identification && identification.detected_type;
    const extension = identification && identification.claimedExtension;

    if (!file || !Number.isSafeInteger(fileSize) || fileSize < 0 || typeof file.slice !== 'function') {
        result.status = 'error';
        result.errors.push({ code: 'INVALID_FILE_INPUT', message: 'Input file tidak valid untuk analyzer format.' });
        return result;
    }
    if (fileSize > EXTENDED_FORMAT_LIMITS.maxFileSizeBytes) {
        result.status = 'unsupported';
        extendedAddWarning(result, 'file_size_limit', 'Ukuran file melewati batas analyzer format.');
        return result;
    }

    try {
        if (detectedType === 'application/pdf') {
            await extendedAnalyzePDF(file, state, result, metadataAnalysis);
        } else if (detectedType === 'application/zip') {
            await extendedAnalyzeZIP(file, state, result, metadataAnalysis, extension);
        } else if (detectedType === 'application/vnd.rar'
            || detectedType === 'application/x-7z-compressed') {
            result.format = detectedType === 'application/vnd.rar' ? 'rar' : '7z';
            result.status = 'unsupported';
            extendedAddWarning(result, 'archive_parser_unavailable', 'Browser mode belum memiliki parser RAR/7z yang memeriksa daftar entri.');
        } else if (EXTENDED_SCRIPT_EXTENSIONS.includes(extension)
            && identification && identification.status !== 'identified') {
            await extendedAnalyzeScript(file, state, result, extension);
        } else {
            result.status = 'unsupported';
            extendedAddWarning(result, 'format_analyzer_unsupported', 'Analyzer struktur lanjutan belum tersedia untuk format ini.');
        }
    } catch (error) {
        if (!(error instanceof ExtendedFormatAnalyzerError)) throw error;
        if (error.code === 'file_read_failed' || error.code === 'short_read') {
            result.status = 'error';
            result.errors.push({ code: error.code.toUpperCase(), message: error.message });
        } else {
            extendedMarkPartial(result, error.code, error.message);
        }
    }

    result.bytesRead = state.bytesRead;
    return result;
}
