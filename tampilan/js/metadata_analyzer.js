/* Bounded metadata readers. These parse headers only and never decode active content. */

const METADATA_ANALYZER_LIMITS = Object.freeze({
    maxFileSizeBytes: 512 * 1024 * 1024,
    maxTotalReadBytes: 256 * 1024,
    maxSingleReadBytes: 64 * 1024,
    maxReadOperations: 256,
    maxProcessingTimeMs: 250,
    maxJpegMarkers: 64,
    maxElfTableEntries: 64,
    maxElfTableBytes: 64 * 1024,
    maxEbmlHeaderBytes: 4096,
    maxEbmlElements: 64,
    maxZipTailBytes: 65557,
    maxId3TagBytes: 16 * 1024 * 1024,
    maxWarnings: 32
});

const METADATA_FORMATS = Object.freeze({
    'application/x-dosexec': 'pe',
    'application/vnd.microsoft.portable-executable': 'pe',
    'application/x-elf': 'elf',
    'image/jpeg': 'jpeg',
    'image/png': 'png',
    'image/gif': 'gif',
    'application/pdf': 'pdf',
    'application/zip': 'zip',
    'application/x-ole-storage': 'ole',
    'application/vnd.rar': 'rar',
    'application/isobmff': 'isobmff',
    'application/ebml': 'ebml',
    'audio/mpeg': 'mp3'
});

class MetadataAnalyzerError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'MetadataAnalyzerError';
        this.code = code;
    }
}

function metadataCreateResult(fileSize, detectedType) {
    return {
        analyzerId: 'file-metadata',
        status: 'completed',
        detectedType: detectedType || null,
        fileSizeBytes: fileSize,
        bytesRead: 0,
        metadata: {},
        findings: [],
        warnings: [],
        errors: []
    };
}

function metadataRangeIsValid(fileSize, offset, length) {
    return Number.isSafeInteger(fileSize)
        && Number.isSafeInteger(offset)
        && Number.isSafeInteger(length)
        && fileSize >= 0
        && offset >= 0
        && length >= 0
        && offset <= fileSize
        && length <= fileSize - offset;
}

function metadataReadU16LE(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function metadataReadU16BE(bytes, offset) {
    return (bytes[offset] << 8) | bytes[offset + 1];
}

function metadataReadU32LE(bytes, offset) {
    return (bytes[offset]
        | (bytes[offset + 1] << 8)
        | (bytes[offset + 2] << 16)
        | (bytes[offset + 3] << 24)) >>> 0;
}

function metadataReadU32BE(bytes, offset) {
    return (bytes[offset] * 0x1000000)
        + (bytes[offset + 1] << 16)
        + (bytes[offset + 2] << 8)
        + bytes[offset + 3];
}

function metadataReadU16(bytes, offset, littleEndian) {
    return littleEndian
        ? metadataReadU16LE(bytes, offset)
        : metadataReadU16BE(bytes, offset);
}

function metadataReadU32(bytes, offset, littleEndian) {
    return littleEndian
        ? metadataReadU32LE(bytes, offset)
        : metadataReadU32BE(bytes, offset);
}

function metadataReadU64Hex(bytes, offset, littleEndian) {
    const first = metadataReadU32(bytes, offset, littleEndian);
    const second = metadataReadU32(bytes, offset + 4, littleEndian);
    const high = littleEndian ? second : first;
    const low = littleEndian ? first : second;
    return `0x${high.toString(16).padStart(8, '0')}${low.toString(16).padStart(8, '0')}`;
}

function metadataReadU64SafeNumber(bytes, offset, littleEndian) {
    const value = Number(metadataReadU64Hex(bytes, offset, littleEndian));
    return Number.isSafeInteger(value) ? value : null;
}

function metadataAscii(bytes, offset, length) {
    let value = '';
    for (let index = 0; index < length; index += 1) {
        const byte = bytes[offset + index];
        if (byte < 0x20 || byte > 0x7E) return null;
        value += String.fromCharCode(byte);
    }
    return value;
}

function metadataAddWarning(result, code, message, offset = null, length = null) {
    if (result.warnings.length < METADATA_ANALYZER_LIMITS.maxWarnings - 1) {
        result.warnings.push({ code, message, offset, length });
    } else if (!result.warnings.some(item => item.code === 'warning_limit')) {
        result.warnings.push({
            code: 'warning_limit',
            message: 'Daftar peringatan metadata dibatasi.',
            offset: null,
            length: null
        });
    }
}

function metadataMarkPartial(result, code, message, offset = null, length = null) {
    if (result.status !== 'error' && result.status !== 'unsupported') {
        result.status = 'partial';
    }
    metadataAddWarning(result, code, message, offset, length);
}

async function metadataReadAt(file, state, offset, length) {
    if (!metadataRangeIsValid(file.size, offset, length)) {
        throw new MetadataAnalyzerError('read_out_of_bounds', 'Rentang metadata berada di luar batas file.');
    }
    if (length > METADATA_ANALYZER_LIMITS.maxSingleReadBytes) {
        throw new MetadataAnalyzerError('single_read_limit', 'Satu pembacaan metadata melewati batas.');
    }
    if (state.bytesRead + length > METADATA_ANALYZER_LIMITS.maxTotalReadBytes) {
        throw new MetadataAnalyzerError('read_budget_limit', 'Anggaran byte metadata tercapai.');
    }
    if (state.readOperations >= METADATA_ANALYZER_LIMITS.maxReadOperations) {
        throw new MetadataAnalyzerError('read_operation_limit', 'Jumlah operasi baca metadata dibatasi.');
    }
    if (Date.now() >= state.deadline) {
        throw new MetadataAnalyzerError('processing_time_limit', 'Batas waktu pemrosesan metadata tercapai.');
    }
    if (length === 0) return new Uint8Array(0);

    state.readOperations += 1;
    const remainingTime = Math.max(1, state.deadline - Date.now());
    let timeoutId;
    let buffer;
    try {
        buffer = await Promise.race([
            file.slice(offset, offset + length).arrayBuffer(),
            new Promise((resolve, reject) => {
                timeoutId = setTimeout(() => {
                    reject(new MetadataAnalyzerError(
                        'processing_time_limit',
                        'Pembacaan metadata melewati batas waktu.'
                    ));
                }, remainingTime);
            })
        ]);
    } catch (error) {
        if (error instanceof MetadataAnalyzerError) throw error;
        throw new MetadataAnalyzerError('file_read_failed', 'Rentang metadata tidak dapat dibaca.');
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }
    if (Date.now() >= state.deadline) {
        throw new MetadataAnalyzerError('processing_time_limit', 'Batas waktu pemrosesan metadata tercapai.');
    }
    if (buffer.byteLength !== length) {
        throw new MetadataAnalyzerError('short_read', 'Pembacaan metadata menghasilkan byte yang tidak lengkap.');
    }
    state.bytesRead += length;
    return new Uint8Array(buffer);
}

function metadataMarkError(result, error) {
    result.status = 'error';
    result.errors.push({ code: error.code.toUpperCase(), message: error.message });
}

async function metadataAnalyzePE(result, peAnalysis) {
    if (!peAnalysis || typeof peAnalysis !== 'object') {
        result.status = 'error';
        result.errors.push({
            code: 'PE_ANALYSIS_REQUIRED',
            message: 'Hasil analyzer PE diperlukan untuk membaca metadata PE.'
        });
        return;
    }

    const coff = peAnalysis.headers && peAnalysis.headers.coff;
    const optional = peAnalysis.headers && peAnalysis.headers.optional;
    const timestamp = coff && Number.isInteger(coff.timeDateStamp)
        ? coff.timeDateStamp
        : null;
    const timestampHasDate = timestamp !== null && timestamp > 0 && timestamp < 0xFFFFFFFF;
    result.metadata = {
        peStatus: peAnalysis.peStatus || null,
        machine: coff ? coff.machine : null,
        timeDateStampUnix: timestamp,
        timeDateStampUtc: timestampHasDate
            ? new Date(timestamp * 1000).toISOString()
            : null,
        characteristics: coff ? coff.characteristics : null,
        optionalHeaderFormat: optional ? optional.format : null,
        sizeOfImage: optional ? optional.sizeOfImage : null,
        sectionCount: coff ? coff.numberOfSections : null,
        importLibraryCount: peAnalysis.imports && Array.isArray(peAnalysis.imports.libraries)
            ? peAnalysis.imports.libraries.length
            : null,
        importSymbolCount: peAnalysis.imports
            ? peAnalysis.imports.symbolCount
            : null
    };
    result.warnings = Array.isArray(peAnalysis.anomalies)
        ? peAnalysis.anomalies.slice(0, METADATA_ANALYZER_LIMITS.maxWarnings)
            .map(item => ({ ...item }))
        : [];
    if (peAnalysis.status === 'error') {
        result.status = 'error';
        result.errors = Array.isArray(peAnalysis.errors)
            ? peAnalysis.errors.slice(0, METADATA_ANALYZER_LIMITS.maxWarnings)
            .map(item => ({ ...item }))
            : [];
    } else if (peAnalysis.status === 'partial' || peAnalysis.status === 'unsupported') {
        result.status = peAnalysis.status;
    } else {
        result.status = 'completed';
    }
    if (timestamp === 0xFFFFFFFF && result.status !== 'error') {
        metadataMarkPartial(
            result,
            'pe_timestamp_sentinel',
            'TimeDateStamp PE menggunakan nilai sentinel; waktu build tidak tersedia.'
        );
    }
}

async function metadataAnalyzeELF(file, state, result) {
    const ident = await metadataReadAt(file, state, 0, Math.min(16, file.size));
    if (ident.length < 16) {
        metadataMarkPartial(result, 'elf_ident_truncated', 'ELF identification header tidak lengkap.', 0, 16);
        return;
    }

    const elfClass = ident[4];
    const dataEncoding = ident[5];
    const headerLength = elfClass === 1 ? 52 : (elfClass === 2 ? 64 : 0);
    const littleEndian = dataEncoding === 1;
    if (!headerLength || (dataEncoding !== 1 && dataEncoding !== 2) || ident[6] !== 1) {
        metadataMarkPartial(result, 'elf_ident_invalid', 'Class, byte order, atau versi ELF tidak didukung.', 4, 3);
        return;
    }
    if (file.size < headerLength) {
        metadataMarkPartial(result, 'elf_header_truncated', 'ELF header utama terpotong.', 0, headerLength);
        return;
    }

    const header = await metadataReadAt(file, state, 0, headerLength);
    const machine = metadataReadU16(header, 18, littleEndian);
    const entryOffset = elfClass === 1 ? 24 : 24;
    const phoffOffset = elfClass === 1 ? 28 : 32;
    const shoffOffset = elfClass === 1 ? 32 : 40;
    const flagsOffset = elfClass === 1 ? 36 : 48;
    const ehsizeOffset = elfClass === 1 ? 40 : 52;
    const phentsizeOffset = elfClass === 1 ? 42 : 54;
    const phnumOffset = elfClass === 1 ? 44 : 56;
    const shentsizeOffset = elfClass === 1 ? 46 : 58;
    const shnumOffset = elfClass === 1 ? 48 : 60;
    const entryPoint = elfClass === 1
        ? `0x${metadataReadU32(header, entryOffset, littleEndian).toString(16)}`
        : metadataReadU64Hex(header, entryOffset, littleEndian);
    const programHeaderOffset = elfClass === 1
        ? metadataReadU32(header, phoffOffset, littleEndian)
        : metadataReadU64SafeNumber(header, phoffOffset, littleEndian);
    const sectionHeaderOffset = elfClass === 1
        ? metadataReadU32(header, shoffOffset, littleEndian)
        : metadataReadU64SafeNumber(header, shoffOffset, littleEndian);
    const programHeaderEntrySize = metadataReadU16(header, phentsizeOffset, littleEndian);
    const programHeaderCount = metadataReadU16(header, phnumOffset, littleEndian);
    const sectionHeaderEntrySize = metadataReadU16(header, shentsizeOffset, littleEndian);
    const sectionHeaderCount = metadataReadU16(header, shnumOffset, littleEndian);
    const declaredHeaderSize = metadataReadU16(header, ehsizeOffset, littleEndian);
    result.metadata = {
        class: elfClass === 1 ? 'ELF32' : 'ELF64',
        byteOrder: littleEndian ? 'little-endian' : 'big-endian',
        abi: ident[7],
        type: metadataReadU16(header, 16, littleEndian),
        machine,
        entryPoint,
        flags: metadataReadU32(header, flagsOffset, littleEndian),
        programHeaderCount,
        sectionHeaderCount,
        programHeaderTypes: [],
        loadableSegmentCount: 0,
        sectionTypes: []
    };

    if (declaredHeaderSize !== headerLength) {
        metadataMarkPartial(result, 'elf_header_size_invalid', 'e_ehsize tidak cocok dengan class ELF.', ehsizeOffset, 2);
    }
    const programTableLength = programHeaderEntrySize * programHeaderCount;
    const sectionTableLength = sectionHeaderEntrySize * sectionHeaderCount;
    if (programHeaderCount > 0
        && (!programHeaderEntrySize
            || !Number.isSafeInteger(programHeaderOffset)
            || !metadataRangeIsValid(file.size, programHeaderOffset, programTableLength))) {
        metadataMarkPartial(result, 'elf_program_table_out_of_bounds', 'Program Header Table berada di luar batas file.', programHeaderOffset, programTableLength);
    }
    if (sectionHeaderCount > 0
        && (!sectionHeaderEntrySize
            || !Number.isSafeInteger(sectionHeaderOffset)
            || !metadataRangeIsValid(file.size, sectionHeaderOffset, sectionTableLength))) {
        metadataMarkPartial(result, 'elf_section_table_out_of_bounds', 'Section Header Table berada di luar batas file.', sectionHeaderOffset, sectionTableLength);
    }

    const programHeaderMinSize = elfClass === 1 ? 32 : 56;
    if (programHeaderCount > METADATA_ANALYZER_LIMITS.maxElfTableEntries) {
        metadataMarkPartial(result, 'elf_program_header_limit', 'Jumlah Program Header melewati batas metadata analyzer.');
    } else if (programHeaderCount > 0) {
        if (programHeaderEntrySize < programHeaderMinSize
            || programTableLength > METADATA_ANALYZER_LIMITS.maxElfTableBytes
            || programHeaderOffset < headerLength
            || !metadataRangeIsValid(file.size, programHeaderOffset, programTableLength)) {
            metadataMarkPartial(result, 'elf_program_table_invalid', 'Program Header Table tidak dapat diperiksa dalam batas yang aman.', programHeaderOffset, programTableLength);
        } else {
            const table = await metadataReadAt(file, state, programHeaderOffset, programTableLength);
            for (let index = 0; index < programHeaderCount; index += 1) {
                const offset = index * programHeaderEntrySize;
                const type = metadataReadU32(table, offset, littleEndian);
                const fileOffset = elfClass === 1
                    ? metadataReadU32(table, offset + 4, littleEndian)
                    : metadataReadU64SafeNumber(table, offset + 8, littleEndian);
                const fileLength = elfClass === 1
                    ? metadataReadU32(table, offset + 16, littleEndian)
                    : metadataReadU64SafeNumber(table, offset + 32, littleEndian);
                const memoryLength = elfClass === 1
                    ? metadataReadU32(table, offset + 20, littleEndian)
                    : metadataReadU64SafeNumber(table, offset + 40, littleEndian);
                result.metadata.programHeaderTypes.push(type);
                if (type === 0) continue;
                if (type === 1) result.metadata.loadableSegmentCount += 1;
                if (fileOffset === null || fileLength === null || memoryLength === null
                    || !metadataRangeIsValid(file.size, fileOffset, fileLength)
                    || (type === 1 && fileLength > memoryLength)) {
                    metadataMarkPartial(result, 'elf_program_segment_invalid', 'Rentang segment ELF tidak valid atau melampaui file.', fileOffset, fileLength);
                }
            }
        }
    }

    const sectionHeaderMinSize = elfClass === 1 ? 40 : 64;
    if (sectionHeaderCount > METADATA_ANALYZER_LIMITS.maxElfTableEntries) {
        metadataMarkPartial(result, 'elf_section_header_limit', 'Jumlah Section Header melewati batas metadata analyzer.');
    } else if (sectionHeaderCount > 0) {
        if (sectionHeaderEntrySize < sectionHeaderMinSize
            || sectionTableLength > METADATA_ANALYZER_LIMITS.maxElfTableBytes
            || sectionHeaderOffset < headerLength
            || !metadataRangeIsValid(file.size, sectionHeaderOffset, sectionTableLength)) {
            metadataMarkPartial(result, 'elf_section_table_invalid', 'Section Header Table tidak dapat diperiksa dalam batas yang aman.', sectionHeaderOffset, sectionTableLength);
        } else {
            const table = await metadataReadAt(file, state, sectionHeaderOffset, sectionTableLength);
            for (let index = 0; index < sectionHeaderCount; index += 1) {
                const offset = index * sectionHeaderEntrySize;
                const type = metadataReadU32(table, offset + 4, littleEndian);
                const fileOffset = elfClass === 1
                    ? metadataReadU32(table, offset + 16, littleEndian)
                    : metadataReadU64SafeNumber(table, offset + 24, littleEndian);
                const sectionLength = elfClass === 1
                    ? metadataReadU32(table, offset + 20, littleEndian)
                    : metadataReadU64SafeNumber(table, offset + 32, littleEndian);
                result.metadata.sectionTypes.push(type);
                if (type !== 8 && (fileOffset === null || sectionLength === null
                    || !metadataRangeIsValid(file.size, fileOffset, sectionLength))) {
                    metadataMarkPartial(result, 'elf_section_range_invalid', 'Rentang section ELF tidak valid atau melampaui file.', fileOffset, sectionLength);
                }
            }
        }
    } else if (sectionHeaderOffset > 0) {
        metadataMarkPartial(result, 'elf_extended_section_count_unsupported', 'Extended section count ELF tidak didukung.', sectionHeaderOffset, 0);
    }
    if (result.status !== 'partial') result.status = 'completed';
}

async function metadataAnalyzePNG(file, state, result) {
    if (file.size < 33) {
        metadataMarkPartial(result, 'png_ihdr_truncated', 'Signature atau chunk IHDR PNG tidak lengkap.', 0, 33);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, 33);
    const signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    if (!signature.every((byte, index) => bytes[index] === byte)
        || metadataReadU32BE(bytes, 8) !== 13
        || metadataAscii(bytes, 12, 4) !== 'IHDR') {
        metadataMarkPartial(result, 'png_ihdr_invalid', 'PNG signature atau chunk IHDR tidak valid.', 0, 16);
        return;
    }
    const width = metadataReadU32BE(bytes, 16);
    const height = metadataReadU32BE(bytes, 20);
    result.metadata = {
        width,
        height,
        bitDepth: bytes[24],
        colorType: bytes[25],
        compressionMethod: bytes[26],
        filterMethod: bytes[27],
        interlaceMethod: bytes[28],
        crcChecked: false
    };
    const validBitDepths = {
        0: [1, 2, 4, 8, 16],
        2: [8, 16],
        3: [1, 2, 4, 8],
        4: [8, 16],
        6: [8, 16]
    };
    const colorTypeDepths = validBitDepths[bytes[25]];
    if (!width || !height || !colorTypeDepths || !colorTypeDepths.includes(bytes[24])
        || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) {
        metadataMarkPartial(result, 'png_ihdr_fields_invalid', 'Nilai IHDR PNG berada di luar nilai yang didukung.', 16, 13);
        return;
    }
    result.status = 'completed';
}

async function metadataAnalyzeGIF(file, state, result) {
    if (file.size < 13) {
        metadataMarkPartial(result, 'gif_header_truncated', 'Logical Screen Descriptor GIF tidak lengkap.', 0, 13);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, 13);
    const version = metadataAscii(bytes, 0, 6);
    if (version !== 'GIF87a' && version !== 'GIF89a') {
        metadataMarkPartial(result, 'gif_header_invalid', 'Versi header GIF tidak valid.', 0, 6);
        return;
    }
    result.metadata = {
        version,
        width: metadataReadU16LE(bytes, 6),
        height: metadataReadU16LE(bytes, 8),
        globalColorTablePresent: (bytes[10] & 0x80) !== 0,
        colorResolution: ((bytes[10] >> 4) & 0x07) + 1,
        backgroundColorIndex: bytes[11],
        pixelAspectRatio: bytes[12]
    };
    if (!result.metadata.width || !result.metadata.height) {
        metadataMarkPartial(result, 'gif_dimensions_invalid', 'Dimensi Logical Screen GIF harus lebih dari nol.', 6, 4);
        return;
    }
    result.status = 'completed';
}

async function metadataAnalyzeJPEG(file, state, result) {
    if (file.size < 4) {
        metadataMarkPartial(result, 'jpeg_header_truncated', 'Header JPEG tidak lengkap.', 0, 4);
        return;
    }
    const soi = await metadataReadAt(file, state, 0, 2);
    if (soi[0] !== 0xFF || soi[1] !== 0xD8) {
        metadataMarkPartial(result, 'jpeg_soi_invalid', 'Marker Start Of Image JPEG tidak ditemukan.', 0, 2);
        return;
    }

    const standaloneMarkers = new Set([0x01, 0xD8, 0xD9, 0xD0, 0xD1, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7]);
    const sofMarkers = new Set([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF]);
    let offset = 2;

    for (let markerIndex = 0; markerIndex < METADATA_ANALYZER_LIMITS.maxJpegMarkers; markerIndex += 1) {
        if (offset >= file.size) {
            metadataMarkPartial(result, 'jpeg_markers_truncated', 'File berakhir sebelum metadata dimensi JPEG ditemukan.', offset, 1);
            return;
        }
        const prefix = await metadataReadAt(file, state, offset, 1);
        if (prefix[0] !== 0xFF) {
            metadataMarkPartial(result, 'jpeg_marker_invalid', 'Urutan marker JPEG tidak valid.', offset, 1);
            return;
        }
        offset += 1;
        let markerByte = 0xFF;
        while (markerByte === 0xFF) {
            if (offset >= file.size) {
                metadataMarkPartial(result, 'jpeg_marker_truncated', 'Marker JPEG terpotong.', offset - 1, 2);
                return;
            }
            const marker = await metadataReadAt(file, state, offset, 1);
            markerByte = marker[0];
            offset += 1;
        }

        if (markerByte === 0x00) {
            metadataMarkPartial(result, 'jpeg_stuffed_byte_before_scan', 'Byte escape ditemukan sebelum Scan marker.', offset - 1, 1);
            return;
        }
        if (markerByte === 0xDA || markerByte === 0xD9) {
            metadataMarkPartial(result, 'jpeg_dimensions_not_found', 'Dimensi JPEG tidak ditemukan sebelum data scan atau akhir file.', offset - 2, 2);
            return;
        }
        if (standaloneMarkers.has(markerByte)) continue;
        if (!metadataRangeIsValid(file.size, offset, 2)) {
            metadataMarkPartial(result, 'jpeg_segment_length_truncated', 'Panjang segment JPEG terpotong.', offset, 2);
            return;
        }
        const lengthBytes = await metadataReadAt(file, state, offset, 2);
        const segmentLength = metadataReadU16BE(lengthBytes, 0);
        if (segmentLength < 2) {
            metadataMarkPartial(result, 'jpeg_segment_length_invalid', 'Panjang segment JPEG harus mencakup field length.', offset, 2);
            return;
        }
        const payloadLength = segmentLength - 2;
        const payloadOffset = offset + 2;
        if (!metadataRangeIsValid(file.size, offset, segmentLength)) {
            metadataMarkPartial(result, 'jpeg_segment_out_of_bounds', 'Segment JPEG berada di luar batas file.', offset, segmentLength);
            return;
        }

        if (sofMarkers.has(markerByte)) {
            if (payloadLength < 6) {
                metadataMarkPartial(result, 'jpeg_sof_truncated', 'Segment Start Of Frame JPEG terlalu pendek.', payloadOffset, payloadLength);
                return;
            }
            const frame = await metadataReadAt(file, state, payloadOffset, 6);
            const componentCount = frame[5];
            if (payloadLength < 6 + (componentCount * 3)) {
                metadataMarkPartial(result, 'jpeg_sof_components_truncated', 'Daftar komponen pada frame JPEG terpotong.', payloadOffset, payloadLength);
                return;
            }
            result.metadata = {
                width: metadataReadU16BE(frame, 3),
                height: metadataReadU16BE(frame, 1),
                precisionBits: frame[0],
                componentCount,
                frameMarker: `0x${markerByte.toString(16).padStart(2, '0')}`
            };
            if (!result.metadata.width || !result.metadata.height || !componentCount) {
                metadataMarkPartial(result, 'jpeg_dimensions_invalid', 'Dimensi atau jumlah komponen JPEG tidak valid.', payloadOffset, 6);
                return;
            }
            result.status = 'completed';
            return;
        }

        offset += segmentLength;
    }

    metadataMarkPartial(result, 'jpeg_segment_limit', 'Jumlah segment yang diperiksa mencapai batas analyzer.', offset, null);
}

async function metadataAnalyzePDF(file, state, result) {
    if (file.size < 8) {
        metadataMarkPartial(result, 'pdf_header_truncated', 'Header versi PDF tidak lengkap.', 0, 8);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, 8);
    const header = metadataAscii(bytes, 0, 8);
    const match = header && header.match(/^%PDF-(\d)\.(\d)$/);
    if (!match) {
        metadataMarkPartial(result, 'pdf_header_invalid', 'Header versi PDF tidak valid.', 0, 8);
        return;
    }
    result.metadata = { version: `${match[1]}.${match[2]}`, documentInfoParsed: false };
    result.status = 'completed';
}

async function metadataAnalyzeZIP(file, state, result) {
    if (file.size < 22) {
        metadataMarkPartial(result, 'zip_eocd_truncated', 'File terlalu pendek untuk memiliki End Of Central Directory.', 0, 22);
        return;
    }
    const windowLength = Math.min(file.size, METADATA_ANALYZER_LIMITS.maxZipTailBytes);
    const tailOffset = file.size - windowLength;
    let tail;
    if (windowLength <= METADATA_ANALYZER_LIMITS.maxSingleReadBytes) {
        tail = await metadataReadAt(file, state, tailOffset, windowLength);
    } else {
        const prefixLength = windowLength - METADATA_ANALYZER_LIMITS.maxSingleReadBytes;
        const prefix = await metadataReadAt(file, state, tailOffset, prefixLength);
        const suffix = await metadataReadAt(
            file,
            state,
            file.size - METADATA_ANALYZER_LIMITS.maxSingleReadBytes,
            METADATA_ANALYZER_LIMITS.maxSingleReadBytes
        );
        tail = new Uint8Array(windowLength);
        tail.set(prefix, 0);
        tail.set(suffix, prefixLength);
    }

    let eocdOffset = -1;
    for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
        if (tail[offset] !== 0x50 || tail[offset + 1] !== 0x4B
            || tail[offset + 2] !== 0x05 || tail[offset + 3] !== 0x06) continue;
        const commentLength = metadataReadU16LE(tail, offset + 20);
        if (offset + 22 + commentLength === tail.length) {
            eocdOffset = offset;
            break;
        }
    }
    if (eocdOffset < 0) {
        metadataMarkPartial(result, 'zip_eocd_not_found', 'EOCD tidak ditemukan pada jendela akhir ZIP yang dibatasi.');
        return;
    }

    const diskNumber = metadataReadU16LE(tail, eocdOffset + 4);
    const centralDirectoryDisk = metadataReadU16LE(tail, eocdOffset + 6);
    const entriesOnDisk = metadataReadU16LE(tail, eocdOffset + 8);
    const entryCount = metadataReadU16LE(tail, eocdOffset + 10);
    const centralDirectorySize = metadataReadU32LE(tail, eocdOffset + 12);
    const centralDirectoryOffset = metadataReadU32LE(tail, eocdOffset + 16);
    const eocdAbsoluteOffset = tailOffset + eocdOffset;
    const zip64 = entryCount === 0xFFFF
        || entriesOnDisk === 0xFFFF
        || centralDirectorySize === 0xFFFFFFFF
        || centralDirectoryOffset === 0xFFFFFFFF;
    result.metadata = {
        entryCount: zip64 ? null : entryCount,
        centralDirectorySizeBytes: zip64 ? null : centralDirectorySize,
        centralDirectoryOffset: zip64 ? null : centralDirectoryOffset,
        commentLengthBytes: metadataReadU16LE(tail, eocdOffset + 20),
        zip64
    };

    if (zip64) {
        metadataMarkPartial(result, 'zip64_metadata_limited', 'ZIP64 sentinel terdeteksi; ZIP64 locator dan records tidak dibaca.');
        return;
    }
    if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount) {
        metadataMarkPartial(result, 'zip_multidisk_unsupported', 'Arsip ZIP multi-disk tidak didukung.');
        return;
    }
    if (!metadataRangeIsValid(file.size, centralDirectoryOffset, centralDirectorySize)
        || centralDirectoryOffset + centralDirectorySize > eocdAbsoluteOffset) {
        metadataMarkPartial(result, 'zip_central_directory_invalid', 'Rentang Central Directory ZIP tidak valid.', centralDirectoryOffset, centralDirectorySize);
        return;
    }
    result.status = 'completed';
}

async function metadataAnalyzeOLE(file, state, result) {
    if (file.size < 512) {
        metadataMarkPartial(result, 'ole_header_truncated', 'Header OLE/CFB standar membutuhkan 512 byte.', 0, 512);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, 512);
    const signature = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    if (!signature.every((byte, index) => bytes[index] === byte)) {
        metadataMarkPartial(result, 'ole_signature_invalid', 'Signature OLE/CFB tidak valid.', 0, 8);
        return;
    }
    const minorVersion = metadataReadU16LE(bytes, 24);
    const majorVersion = metadataReadU16LE(bytes, 26);
    const byteOrder = metadataReadU16LE(bytes, 28);
    const sectorShift = metadataReadU16LE(bytes, 30);
    const miniSectorShift = metadataReadU16LE(bytes, 32);
    result.metadata = {
        minorVersion,
        majorVersion,
        byteOrder: byteOrder === 0xFFFE ? 'little-endian' : null,
        sectorSizeBytes: sectorShift < 16 ? 2 ** sectorShift : null,
        miniSectorSizeBytes: miniSectorShift < 16 ? 2 ** miniSectorShift : null,
        fatSectorCount: metadataReadU32LE(bytes, 44),
        firstDirectorySector: metadataReadU32LE(bytes, 48),
        miniStreamCutoffBytes: metadataReadU32LE(bytes, 56),
        miniFatSectorCount: metadataReadU32LE(bytes, 64),
        difatSectorCount: metadataReadU32LE(bytes, 72)
    };
    const validVersionAndShift = (majorVersion === 3 && sectorShift === 9)
        || (majorVersion === 4 && sectorShift === 12);
    if (byteOrder !== 0xFFFE || !validVersionAndShift || miniSectorShift !== 6) {
        metadataMarkPartial(result, 'ole_header_fields_invalid', 'Byte order atau ukuran sector OLE/CFB tidak valid/terdukung.', 26, 8);
        return;
    }
    result.status = 'completed';
}

async function metadataAnalyzeRAR(file, state, result) {
    const bytes = await metadataReadAt(file, state, 0, Math.min(8, file.size));
    if (bytes.length < 7 || bytes[0] !== 0x52 || bytes[1] !== 0x61
        || bytes[2] !== 0x72 || bytes[3] !== 0x21 || bytes[4] !== 0x1A
        || bytes[5] !== 0x07) {
        metadataMarkPartial(result, 'rar_signature_invalid', 'Signature RAR tidak valid atau terpotong.', 0, 8);
        return;
    }
    const version = bytes.length >= 8 && bytes[6] === 0x01 && bytes[7] === 0x00
        ? 'RAR5'
        : (bytes[6] === 0x00 ? 'RAR4' : 'unknown');
    result.metadata = { version, archiveListingParsed: false };
    if (version === 'unknown') {
        metadataMarkPartial(result, 'rar_version_unknown', 'Versi signature RAR tidak dikenali.', 6, 2);
        return;
    }
    result.status = 'completed';
}

async function metadataAnalyzeISOBMFF(file, state, result) {
    if (file.size < 16) {
        metadataMarkPartial(result, 'isobmff_ftyp_truncated', 'Box ftyp ISO BMFF tidak lengkap.', 0, 16);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, Math.min(64, file.size));
    if (metadataAscii(bytes, 4, 4) !== 'ftyp') {
        metadataMarkPartial(result, 'isobmff_ftyp_missing', 'Box pertama bukan ftyp.', 4, 4);
        return;
    }
    let boxSize = metadataReadU32BE(bytes, 0);
    let headerSize = 8;
    if (boxSize === 1) {
        if (bytes.length < 24) {
            metadataMarkPartial(result, 'isobmff_extended_size_truncated', 'Ukuran box ISO BMFF 64-bit tidak lengkap.', 8, 16);
            return;
        }
        const high = metadataReadU32BE(bytes, 8);
        const low = metadataReadU32BE(bytes, 12);
        headerSize = 16;
        if (high !== 0) {
            metadataMarkPartial(result, 'isobmff_extended_size_unsupported', 'Ukuran box 64-bit melebihi rentang aman metadata.');
            return;
        }
        boxSize = low;
    } else if (boxSize === 0) {
        boxSize = file.size;
    }
    if (boxSize < headerSize + 8 || boxSize > file.size) {
        metadataMarkPartial(result, 'isobmff_ftyp_size_invalid', 'Ukuran box ftyp ISO BMFF tidak valid.', 0, headerSize);
        return;
    }
    const availableBrandBytes = Math.max(0, Math.min(boxSize, bytes.length) - headerSize);
    if (availableBrandBytes < 8) {
        metadataMarkPartial(result, 'isobmff_ftyp_fields_truncated', 'Brand utama dan minor version tidak lengkap.', headerSize, 8);
        return;
    }
    const majorBrand = metadataAscii(bytes, headerSize, 4);
    if (!majorBrand) {
        metadataMarkPartial(result, 'isobmff_brand_invalid', 'Major brand ISO BMFF tidak valid.', headerSize, 4);
        return;
    }
    const compatibleBrands = [];
    for (let offset = headerSize + 8; offset + 4 <= headerSize + availableBrandBytes
        && compatibleBrands.length < 8; offset += 4) {
        const brand = metadataAscii(bytes, offset, 4);
        if (brand) compatibleBrands.push(brand);
    }
    result.metadata = {
        majorBrand,
        minorVersion: metadataReadU32BE(bytes, headerSize + 4),
        compatibleBrands,
        boxSizeBytes: boxSize
    };
    result.status = 'completed';
}

function metadataReadVint(bytes, offset, isIdentifier) {
    if (offset >= bytes.length || bytes[offset] === 0) return null;
    const firstByte = bytes[offset];
    let length = 1;
    let marker = 0x80;
    while ((firstByte & marker) === 0 && length <= 8) {
        marker >>= 1;
        length += 1;
    }
    if (length > (isIdentifier ? 4 : 8) || offset + length > bytes.length) return null;
    let value = isIdentifier ? firstByte : (firstByte & (marker - 1));
    let unknownSize = !isIdentifier && value === marker - 1;
    for (let index = 1; index < length; index += 1) {
        value = (value * 0x100) + bytes[offset + index];
        if (!Number.isSafeInteger(value)) return null;
        if (!isIdentifier && bytes[offset + index] !== 0xFF) unknownSize = false;
    }
    return { length, value, unknownSize };
}

async function metadataAnalyzeEBML(file, state, result) {
    if (file.size < 8) {
        metadataMarkPartial(result, 'ebml_header_truncated', 'EBML header tidak lengkap.', 0, 8);
        return;
    }
    const bytes = await metadataReadAt(
        file,
        state,
        0,
        Math.min(file.size, METADATA_ANALYZER_LIMITS.maxEbmlHeaderBytes)
    );
    if (metadataReadU32BE(bytes, 0) !== 0x1A45DFA3) {
        metadataMarkPartial(result, 'ebml_header_invalid', 'EBML header ID tidak valid.', 0, 4);
        return;
    }
    const headerSize = metadataReadVint(bytes, 4, false);
    if (!headerSize || headerSize.unknownSize) {
        metadataMarkPartial(result, 'ebml_header_size_invalid', 'Ukuran EBML header tidak dapat dibaca.', 4, 1);
        return;
    }
    const dataStart = 4 + headerSize.length;
    const declaredEnd = dataStart + headerSize.value;
    const availableEnd = Math.min(bytes.length, declaredEnd);
    if (!Number.isSafeInteger(declaredEnd) || declaredEnd > file.size || declaredEnd > bytes.length) {
        metadataMarkPartial(result, 'ebml_header_out_of_bounds', 'EBML header terpotong atau melewati batas pembacaan.', dataStart, headerSize.value);
    }

    let offset = dataStart;
    let elementCount = 0;
    let docType = null;
    while (offset < availableEnd && elementCount < METADATA_ANALYZER_LIMITS.maxEbmlElements) {
        const identifier = metadataReadVint(bytes, offset, true);
        if (!identifier) {
            metadataMarkPartial(result, 'ebml_element_id_invalid', 'ID element EBML tidak valid.', offset, 1);
            break;
        }
        const sizeOffset = offset + identifier.length;
        const elementSize = metadataReadVint(bytes, sizeOffset, false);
        if (!elementSize || elementSize.unknownSize) {
            metadataMarkPartial(result, 'ebml_element_size_invalid', 'Ukuran element EBML tidak valid atau tidak dikenal.', sizeOffset, 1);
            break;
        }
        const payloadOffset = sizeOffset + elementSize.length;
        const payloadEnd = payloadOffset + elementSize.value;
        if (!Number.isSafeInteger(payloadEnd) || payloadEnd > availableEnd) {
            metadataMarkPartial(result, 'ebml_element_out_of_bounds', 'Element EBML melewati batas header yang dibaca.', payloadOffset, elementSize.value);
            break;
        }
        if (identifier.value === 0x4282) {
            const valueLength = Math.min(elementSize.value, 32);
            docType = metadataAscii(bytes, payloadOffset, valueLength);
            if (valueLength !== elementSize.value || !docType) {
                metadataMarkPartial(result, 'ebml_doctype_invalid', 'DocType EBML tidak valid atau terlalu panjang.', payloadOffset, elementSize.value);
            }
            break;
        }
        offset = payloadEnd;
        elementCount += 1;
    }
    if (elementCount >= METADATA_ANALYZER_LIMITS.maxEbmlElements) {
        metadataMarkPartial(result, 'ebml_element_limit', 'Jumlah element EBML yang diperiksa mencapai batas.');
    }
    result.metadata = { docType, headerSizeBytes: headerSize.value, elementCount };
    if (!docType && result.status !== 'partial') {
        metadataMarkPartial(result, 'ebml_doctype_missing', 'DocType tidak ditemukan pada EBML header yang diperiksa.');
    }
    if (result.status !== 'partial') result.status = 'completed';
}

async function metadataAnalyzeMP3(file, state, result) {
    if (file.size < 10) {
        metadataMarkPartial(result, 'id3_header_truncated', 'Header ID3v2 tidak lengkap.', 0, 10);
        return;
    }
    const bytes = await metadataReadAt(file, state, 0, 10);
    if (metadataAscii(bytes, 0, 3) !== 'ID3') {
        result.status = 'unsupported';
        metadataAddWarning(result, 'id3_metadata_absent', 'Header ID3v2 tidak ada; metadata MPEG frame tidak dianalisis.');
        return;
    }
    const versionMajor = bytes[3];
    const versionRevision = bytes[4];
    const flags = bytes[5];
    if (versionMajor < 2 || versionMajor > 4
        || bytes.slice(6, 10).some(byte => (byte & 0x80) !== 0)) {
        metadataMarkPartial(result, 'id3_header_invalid', 'Versi atau synchsafe size ID3v2 tidak valid.', 3, 7);
        return;
    }
    const tagSize = (bytes[6] * 0x200000)
        + (bytes[7] * 0x4000)
        + (bytes[8] * 0x80)
        + bytes[9];
    const footerSize = versionMajor === 4 && (flags & 0x10) !== 0 ? 10 : 0;
    result.metadata = {
        version: `2.${versionMajor}.${versionRevision}`,
        flags,
        tagSizeBytes: tagSize,
        footerPresent: footerSize > 0,
        textFramesParsed: false
    };
    if (tagSize > METADATA_ANALYZER_LIMITS.maxId3TagBytes) {
        metadataMarkPartial(result, 'id3_tag_size_limit', 'Ukuran tag ID3v2 melewati batas yang diterima metadata analyzer.', 6, 4);
        return;
    }
    if (tagSize + 10 + footerSize > file.size) {
        metadataMarkPartial(result, 'id3_tag_out_of_bounds', 'Ukuran tag ID3v2 melewati ukuran file.', 6, 4);
        return;
    }
    result.status = 'completed';
}

async function analyzeFileMetadata(file, identification, peAnalysis = null) {
    const detectedType = identification && identification.detected_type;
    const fileSize = file && file.size;
    const result = metadataCreateResult(
        Number.isSafeInteger(fileSize) ? fileSize : null,
        detectedType
    );
    const format = Object.prototype.hasOwnProperty.call(METADATA_FORMATS, detectedType)
        ? METADATA_FORMATS[detectedType]
        : null;
    const state = {
        bytesRead: 0,
        readOperations: 0,
        deadline: Date.now() + METADATA_ANALYZER_LIMITS.maxProcessingTimeMs
    };

    if (!file || !Number.isSafeInteger(fileSize) || fileSize < 0 || typeof file.slice !== 'function') {
        result.status = 'error';
        result.errors.push({ code: 'INVALID_FILE_INPUT', message: 'Input file tidak valid untuk metadata analyzer.' });
        return result;
    }
    if (fileSize > METADATA_ANALYZER_LIMITS.maxFileSizeBytes) {
        result.status = 'unsupported';
        metadataAddWarning(result, 'file_size_limit', 'Ukuran file melewati batas metadata analyzer.');
        return result;
    }
    if (!format) {
        result.status = 'unsupported';
        metadataAddWarning(result, 'format_unsupported', 'Tidak ada parser metadata aman untuk tipe terdeteksi ini.');
        return result;
    }

    try {
        if (format === 'pe') await metadataAnalyzePE(result, peAnalysis);
        else if (fileSize === 0) {
            metadataMarkPartial(result, 'empty_file', 'File kosong tidak memiliki metadata header yang dapat dibaca.');
        } else if (format === 'elf') await metadataAnalyzeELF(file, state, result);
        else if (format === 'jpeg') await metadataAnalyzeJPEG(file, state, result);
        else if (format === 'png') await metadataAnalyzePNG(file, state, result);
        else if (format === 'gif') await metadataAnalyzeGIF(file, state, result);
        else if (format === 'pdf') await metadataAnalyzePDF(file, state, result);
        else if (format === 'zip') await metadataAnalyzeZIP(file, state, result);
        else if (format === 'ole') await metadataAnalyzeOLE(file, state, result);
        else if (format === 'rar') await metadataAnalyzeRAR(file, state, result);
        else if (format === 'isobmff') await metadataAnalyzeISOBMFF(file, state, result);
        else if (format === 'ebml') await metadataAnalyzeEBML(file, state, result);
        else if (format === 'mp3') await metadataAnalyzeMP3(file, state, result);
    } catch (error) {
        if (!(error instanceof MetadataAnalyzerError)) throw error;
        if (error.code === 'file_read_failed' || error.code === 'short_read') {
            metadataMarkError(result, error);
        } else {
            metadataMarkPartial(result, error.code, error.message);
        }
    }

    result.bytesRead = state.bytesRead;
    return result;
}
