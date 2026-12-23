/* Bounded, read-only PE structure analyzer. It never executes file content. */

const PE_ANALYZER_LIMITS = Object.freeze({
    maxFileSizeBytes: 512 * 1024 * 1024,
    maxTotalReadBytes: 2 * 1024 * 1024,
    maxSingleReadBytes: 64 * 1024,
    maxOptionalHeaderBytes: 4096,
    maxSections: 96,
    maxImportDirectoryBytes: 64 * 1024,
    maxImportDescriptors: 256,
    maxImportLibraries: 128,
    maxImportSymbols: 2048,
    maxImportSymbolsPerLibrary: 512,
    maxImportNameBytes: 260,
    maxAnomalies: 64
});

class PEAnalyzerError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'PEAnalyzerError';
        this.code = code;
    }
}

function peCreateResult(fileSize) {
    return {
        analyzerId: 'pe-structure',
        status: 'unsupported',
        peStatus: 'not_pe',
        detected_type: null,
        fileSizeBytes: fileSize,
        bytesRead: 0,
        headers: { dos: null, coff: null, optional: null },
        sections: [],
        imports: { status: 'not_checked', libraries: [], symbolCount: 0 },
        findings: [],
        anomalies: [],
        errors: []
    };
}

function peRangeIsValid(fileSize, offset, length) {
    return Number.isSafeInteger(fileSize)
        && Number.isSafeInteger(offset)
        && Number.isSafeInteger(length)
        && fileSize >= 0
        && offset >= 0
        && length >= 0
        && offset <= fileSize
        && length <= fileSize - offset;
}

function peReadU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function peReadU32(bytes, offset) {
    return (bytes[offset]
        | (bytes[offset + 1] << 8)
        | (bytes[offset + 2] << 16)
        | (bytes[offset + 3] << 24)) >>> 0;
}

function peWriteAnomaly(result, code, message, offset = null, length = null, malformed = true) {
    if (result.anomalies.length < PE_ANALYZER_LIMITS.maxAnomalies - 1) {
        result.anomalies.push({ code, message, offset, length });
    } else if (!result.anomalies.some(item => item.code === 'anomaly_limit')) {
        result.anomalies.push({
            code: 'anomaly_limit',
            message: 'Daftar anomali dibatasi agar hasil tetap terukur.',
            offset: null,
            length: null
        });
    }
    if (malformed && (result.peStatus === 'candidate' || result.peStatus === 'valid')) {
        result.peStatus = 'malformed';
    }
}

function peMarkPartial(result, code, message, offset = null, length = null) {
    if (result.status !== 'error' && result.status !== 'unsupported') {
        result.status = 'partial';
    }
    if (result.peStatus === 'valid' || result.peStatus === 'unknown') {
        result.peStatus = 'partial';
    }
    peWriteAnomaly(result, code, message, offset, length, false);
}

async function peReadAt(file, state, offset, length) {
    if (!peRangeIsValid(file.size, offset, length)) {
        throw new PEAnalyzerError('read_out_of_bounds', 'Permintaan baca berada di luar batas file.');
    }
    if (length > PE_ANALYZER_LIMITS.maxSingleReadBytes) {
        throw new PEAnalyzerError('read_limit_exceeded', 'Ukuran satu operasi baca melewati batas analyzer.');
    }
    if (state.bytesRead + length > PE_ANALYZER_LIMITS.maxTotalReadBytes) {
        throw new PEAnalyzerError('read_budget_exceeded', 'Anggaran total pembacaan analyzer tercapai.');
    }
    if (length === 0) return new Uint8Array(0);

    let buffer;
    try {
        buffer = await file.slice(offset, offset + length).arrayBuffer();
    } catch (error) {
        throw new PEAnalyzerError('file_read_failed', 'File tidak dapat dibaca pada rentang yang diminta.');
    }

    if (buffer.byteLength !== length) {
        throw new PEAnalyzerError('short_read', 'Pembacaan file menghasilkan jumlah byte yang tidak lengkap.');
    }
    state.bytesRead += length;
    return new Uint8Array(buffer);
}

function peAscii(bytes, offset, length) {
    let value = '';
    for (let index = 0; index < length; index += 1) {
        const byte = bytes[offset + index];
        if (byte === 0) break;
        value += byte >= 0x20 && byte <= 0x7E ? String.fromCharCode(byte) : '?';
    }
    return value;
}

function peFindRvaLocation(rva, length, sections, sizeOfHeaders, fileSize) {
    if (!Number.isSafeInteger(rva) || !Number.isSafeInteger(length)
        || rva < 0 || length < 0 || rva > 0xFFFFFFFF) return null;

    if (rva < sizeOfHeaders && peRangeIsValid(fileSize, rva, length)) {
        return {
            offset: rva,
            available: Math.min(sizeOfHeaders - rva, fileSize - rva)
        };
    }

    for (const section of sections) {
        if (!section.rawRangeValid) continue;
        const virtualSpan = Math.max(section.virtualSize, section.rawSize);
        const virtualEnd = section.virtualAddress + virtualSpan;
        if (rva < section.virtualAddress || rva >= virtualEnd) continue;

        const delta = rva - section.virtualAddress;
        if (delta >= section.rawSize) return null;
        const offset = section.rawOffset + delta;
        const available = Math.min(section.rawSize - delta, fileSize - offset);
        if (peRangeIsValid(fileSize, offset, Math.min(length, available))) {
            return { offset, available };
        }
        return null;
    }
    return null;
}

async function peReadAsciiAtRva(file, state, rva, sections, sizeOfHeaders, maxLength) {
    const location = peFindRvaLocation(rva, 1, sections, sizeOfHeaders, file.size);
    if (!location) return { value: null, terminated: false, unavailable: true };

    const length = Math.min(maxLength, location.available);
    if (length <= 0) return { value: null, terminated: false, unavailable: true };
    const bytes = await peReadAt(file, state, location.offset, length);
    const terminator = bytes.indexOf(0);
    const textLength = terminator < 0 ? bytes.length : terminator;
    return {
        value: peAscii(bytes, 0, textLength),
        terminated: terminator >= 0,
        unavailable: false
    };
}

async function peReadImportSymbols(
    file,
    state,
    result,
    thunkRva,
    pointerSize,
    sections,
    sizeOfHeaders
) {
    const location = peFindRvaLocation(thunkRva, pointerSize, sections, sizeOfHeaders, file.size);
    if (!location) {
        peWriteAnomaly(result, 'import_thunk_unmapped', 'Import thunk tidak berada pada rentang file yang valid.', thunkRva);
        result.imports.status = 'malformed';
        return { symbols: [], symbolCount: 0, complete: false };
    }

    const remainingSymbols = PE_ANALYZER_LIMITS.maxImportSymbols - result.imports.symbolCount;
    if (remainingSymbols <= 0) {
        peMarkPartial(result, 'import_symbol_limit', 'Batas jumlah import symbol tercapai.', thunkRva);
        result.imports.status = 'partial';
        return { symbols: [], symbolCount: 0, complete: false };
    }

    const maxEntries = Math.min(
        Math.floor(location.available / pointerSize),
        PE_ANALYZER_LIMITS.maxImportSymbolsPerLibrary,
        remainingSymbols
    );
    if (maxEntries <= 0) {
        peWriteAnomaly(result, 'import_thunk_truncated', 'Import thunk terpotong atau tidak memiliki data file-backed.', thunkRva);
        result.imports.status = 'malformed';
        return { symbols: [], symbolCount: 0, complete: false };
    }

    const bytes = await peReadAt(file, state, location.offset, maxEntries * pointerSize);
    const symbols = [];
    let symbolCount = 0;
    let terminated = false;

    for (let index = 0; index < maxEntries; index += 1) {
        const offset = index * pointerSize;
        const low = peReadU32(bytes, offset);
        const high = pointerSize === 8 ? peReadU32(bytes, offset + 4) : 0;
        if (low === 0 && high === 0) {
            terminated = true;
            break;
        }

        symbolCount += 1;
        result.imports.symbolCount += 1;
        const isOrdinal = pointerSize === 4
            ? (low & 0x80000000) !== 0
            : (high & 0x80000000) !== 0;
        if (isOrdinal) {
            symbols.push(`#${low & 0xFFFF}`);
            continue;
        }

        if (pointerSize === 8 && high !== 0) {
            peWriteAnomaly(result, 'import_name_rva_invalid', 'Import thunk PE32+ memiliki RVA nama yang tidak didukung.', thunkRva + offset);
            result.imports.status = 'malformed';
            continue;
        }

        const nameRva = low;
        const hintLocation = peFindRvaLocation(nameRva, 2, sections, sizeOfHeaders, file.size);
        if (!hintLocation) {
            peWriteAnomaly(result, 'import_name_unmapped', 'Import-by-name tidak berada pada rentang file yang valid.', nameRva);
            result.imports.status = 'malformed';
            continue;
        }

        const name = await peReadAsciiAtRva(
            file,
            state,
            nameRva + 2,
            sections,
            sizeOfHeaders,
            PE_ANALYZER_LIMITS.maxImportNameBytes
        );
        if (name.unavailable || !name.terminated) {
            peWriteAnomaly(result, 'import_name_unterminated', 'Nama import tidak memiliki terminator dalam batas pembacaan.', nameRva);
            result.imports.status = 'partial';
            continue;
        }
        symbols.push(name.value);
    }

    if (!terminated) {
        peMarkPartial(result, 'import_thunk_limit', 'Import thunk tidak berakhir dalam batas jumlah entry yang diizinkan.', thunkRva);
        result.imports.status = 'partial';
    }
    return { symbols, symbolCount, complete: terminated };
}

async function peAnalyzeImports(file, state, result, directory, pointerSize, sections, sizeOfHeaders) {
    if (!directory) {
        result.imports.status = 'not_present';
        return;
    }

    const { rva, size } = directory;
    if (rva === 0 && size === 0) {
        result.imports.status = 'not_present';
        return;
    }
    if (rva === 0 || size === 0) {
        peWriteAnomaly(result, 'import_directory_incomplete', 'RVA dan ukuran Import Directory tidak konsisten.', rva, size);
        result.imports.status = 'malformed';
        return;
    }
    if (size < 20) {
        peWriteAnomaly(result, 'import_directory_too_small', 'Import Directory lebih kecil dari satu descriptor.', rva, size);
        result.imports.status = 'malformed';
        return;
    }
    if (size > PE_ANALYZER_LIMITS.maxImportDirectoryBytes) {
        peMarkPartial(result, 'import_directory_limit', 'Import Directory melewati batas ukuran analyzer.', rva, size);
        result.imports.status = 'partial';
        return;
    }

    const location = peFindRvaLocation(rva, 20, sections, sizeOfHeaders, file.size);
    if (!location) {
        peWriteAnomaly(result, 'import_directory_unmapped', 'Import Directory tidak dapat dipetakan ke byte file.', rva, size);
        result.imports.status = 'malformed';
        return;
    }

    const availableLength = Math.min(size, location.available);
    const directoryBytes = await peReadAt(file, state, location.offset, availableLength);
    if (availableLength < size) {
        peMarkPartial(result, 'import_directory_truncated', 'Import Directory melewati rentang file-backed yang tersedia.', rva, size);
        result.imports.status = 'partial';
    }
    if (size % 20 !== 0) {
        peWriteAnomaly(result, 'import_directory_size_misaligned', 'Ukuran Import Directory bukan kelipatan ukuran descriptor.', rva, size);
        result.imports.status = 'malformed';
    }

    const descriptorCount = Math.min(
        Math.floor(directoryBytes.length / 20),
        PE_ANALYZER_LIMITS.maxImportDescriptors
    );
    let terminated = false;

    for (let index = 0; index < descriptorCount; index += 1) {
        const offset = index * 20;
        const originalFirstThunk = peReadU32(directoryBytes, offset);
        const nameRva = peReadU32(directoryBytes, offset + 12);
        const firstThunk = peReadU32(directoryBytes, offset + 16);
        if (originalFirstThunk === 0 && nameRva === 0 && firstThunk === 0) {
            terminated = true;
            break;
        }

        if (result.imports.libraries.length >= PE_ANALYZER_LIMITS.maxImportLibraries) {
            peMarkPartial(result, 'import_library_limit', 'Batas jumlah library import tercapai.', rva + offset);
            result.imports.status = 'partial';
            break;
        }
        if (nameRva === 0) {
            peWriteAnomaly(result, 'import_library_name_missing', 'Import descriptor tidak memiliki RVA nama library.', rva + offset);
            result.imports.status = 'malformed';
            continue;
        }

        const libraryName = await peReadAsciiAtRva(
            file,
            state,
            nameRva,
            sections,
            sizeOfHeaders,
            PE_ANALYZER_LIMITS.maxImportNameBytes
        );
        if (libraryName.unavailable || !libraryName.terminated) {
            peWriteAnomaly(result, 'import_library_name_invalid', 'Nama library import tidak dapat dibaca secara lengkap.', nameRva);
            result.imports.status = 'partial';
        }

        const thunkRva = originalFirstThunk || firstThunk;
        let parsedSymbols = { symbols: [], symbolCount: 0, complete: false };
        if (thunkRva === 0) {
            peWriteAnomaly(result, 'import_thunk_missing', 'Import descriptor tidak memiliki thunk table.', rva + offset);
            result.imports.status = 'malformed';
        } else {
            parsedSymbols = await peReadImportSymbols(
                file,
                state,
                result,
                thunkRva,
                pointerSize,
                sections,
                sizeOfHeaders
            );
        }

        result.imports.libraries.push({
            name: libraryName.value || '(nama tidak terbaca)',
            symbolCount: parsedSymbols.symbolCount,
            symbols: parsedSymbols.symbols
        });
    }

    if (!terminated && descriptorCount < PE_ANALYZER_LIMITS.maxImportDescriptors) {
        peWriteAnomaly(result, 'import_descriptors_unterminated', 'Import Directory tidak memiliki descriptor terminator dalam rentang yang dinyatakan.', rva, availableLength);
        result.imports.status = 'malformed';
    } else if (!terminated) {
        peMarkPartial(result, 'import_descriptor_limit', 'Batas jumlah import descriptor tercapai.', rva, availableLength);
        result.imports.status = 'partial';
    }

    if (result.imports.status === 'not_checked') result.imports.status = 'available';
}

async function analyzePEFile(file) {
    const fileSize = file && file.size;
    const result = peCreateResult(Number.isSafeInteger(fileSize) ? fileSize : null);
    const state = { bytesRead: 0 };

    if (!file || !Number.isSafeInteger(fileSize) || fileSize < 0 || typeof file.slice !== 'function') {
        result.status = 'error';
        result.peStatus = 'error';
        result.errors.push({ code: 'INVALID_FILE_INPUT', message: 'Input file tidak valid untuk analyzer PE.' });
        return result;
    }
    if (fileSize > PE_ANALYZER_LIMITS.maxFileSizeBytes) {
        result.status = 'unsupported';
        result.peStatus = 'unsupported';
        peWriteAnomaly(
            result,
            'file_size_limit',
            `Ukuran file melewati batas analyzer ${PE_ANALYZER_LIMITS.maxFileSizeBytes} byte.`,
            0,
            fileSize,
            false
        );
        return result;
    }

    const finish = () => {
        result.bytesRead = state.bytesRead;
        return result;
    };

    try {
        if (fileSize === 0) return finish();

        const dosBytes = await peReadAt(file, state, 0, Math.min(fileSize, 64));
        if (dosBytes[0] !== 0x4D || dosBytes[1] !== 0x5A) {
            if (dosBytes.length === 1 && dosBytes[0] === 0x4D) {
                result.status = 'partial';
                result.peStatus = 'truncated';
                peWriteAnomaly(result, 'dos_signature_truncated', 'Magic MZ terpotong sebelum byte kedua.', 0, 2, false);
            }
            return finish();
        }

        result.headers.dos = { magic: 'MZ', e_lfanew: null };
        if (fileSize < 64) {
            result.status = 'partial';
            result.peStatus = 'truncated';
            peWriteAnomaly(result, 'dos_header_truncated', 'DOS header lebih pendek dari 64 byte.', 0, 64, false);
            return finish();
        }

        result.peStatus = 'candidate';
        const lastPageBytes = peReadU16(dosBytes, 2);
        const pageCount = peReadU16(dosBytes, 4);
        const headerParagraphs = peReadU16(dosBytes, 8);
        const peOffset = peReadU32(dosBytes, 0x3C);
        result.headers.dos = {
            magic: 'MZ',
            lastPageBytes,
            pageCount,
            headerParagraphs,
            e_lfanew: peOffset
        };
        if (lastPageBytes > 511) {
            peWriteAnomaly(result, 'dos_last_page_bytes_invalid', 'e_cblp harus berada dalam rentang 0-511.', 2, 2);
        }
        if (pageCount === 0) {
            peWriteAnomaly(result, 'dos_page_count_zero', 'e_cp tidak boleh nol pada DOS header.', 4, 2);
        }
        if (headerParagraphs < 4 || headerParagraphs * 16 > fileSize) {
            peWriteAnomaly(result, 'dos_header_paragraphs_invalid', 'e_cparhdr tidak menunjuk ke ukuran DOS header yang valid.', 8, 2);
        }
        if (peOffset < 64) {
            result.status = 'completed';
            peWriteAnomaly(result, 'e_lfanew_invalid', 'e_lfanew menunjuk ke dalam DOS header, bukan setelahnya.', 0x3C, 4);
            return finish();
        }
        if (!peRangeIsValid(fileSize, peOffset, 24)) {
            result.status = 'partial';
            result.peStatus = 'truncated';
            peWriteAnomaly(result, 'pe_header_out_of_bounds', 'PE signature dan COFF header berada di luar batas file.', peOffset, 24, false);
            return finish();
        }

        const peAndCoff = await peReadAt(file, state, peOffset, 24);
        if (peAndCoff[0] !== 0x50 || peAndCoff[1] !== 0x45
            || peAndCoff[2] !== 0 || peAndCoff[3] !== 0) {
            result.status = 'completed';
            result.peStatus = 'malformed';
            peWriteAnomaly(result, 'pe_signature_invalid', 'Signature PE\\0\\0 tidak ditemukan pada e_lfanew.', peOffset, 4);
            return finish();
        }

        const machine = peReadU16(peAndCoff, 4);
        const numberOfSections = peReadU16(peAndCoff, 6);
        const sizeOfOptionalHeader = peReadU16(peAndCoff, 20);
        result.headers.coff = {
            machine,
            machineHex: `0x${machine.toString(16).padStart(4, '0')}`,
            timeDateStamp: peReadU32(peAndCoff, 8),
            numberOfSections,
            sizeOfOptionalHeader,
            characteristics: peReadU16(peAndCoff, 22)
        };
        result.detected_type = 'application/vnd.microsoft.portable-executable';
        result.status = 'completed';
        if (result.peStatus !== 'malformed') result.peStatus = 'valid';

        if (machine === 0) {
            peWriteAnomaly(result, 'coff_machine_zero', 'COFF Machine bernilai nol.', peOffset + 4, 2);
        }
        if (numberOfSections === 0) {
            peWriteAnomaly(result, 'section_count_zero', 'PE tidak mendeklarasikan section.', peOffset + 6, 2);
        } else if (numberOfSections > PE_ANALYZER_LIMITS.maxSections) {
            result.status = 'partial';
            peWriteAnomaly(
                result,
                'section_count_limit',
                `Jumlah section melewati batas ${PE_ANALYZER_LIMITS.maxSections}.`,
                peOffset + 6,
                2,
                false
            );
        }

        const optionalOffset = peOffset + 24;
        if (!peRangeIsValid(fileSize, optionalOffset, sizeOfOptionalHeader)) {
            result.status = 'partial';
            peWriteAnomaly(result, 'optional_header_out_of_bounds', 'Optional Header berada di luar batas file.', optionalOffset, sizeOfOptionalHeader, false);
            return finish();
        }

        const optionalReadSize = Math.min(sizeOfOptionalHeader, PE_ANALYZER_LIMITS.maxOptionalHeaderBytes);
        const optionalBytes = await peReadAt(file, state, optionalOffset, optionalReadSize);
        if (sizeOfOptionalHeader > PE_ANALYZER_LIMITS.maxOptionalHeaderBytes) {
            result.status = 'partial';
            peWriteAnomaly(
                result,
                'optional_header_limit',
                `Optional Header dibatasi hingga ${PE_ANALYZER_LIMITS.maxOptionalHeaderBytes} byte.`,
                optionalOffset,
                sizeOfOptionalHeader,
                false
            );
        }

        let optionalInfo = {
            format: null,
            pointerSize: null,
            sizeOfImage: null,
            sizeOfHeaders: 0,
            declaredDirectoryCount: null,
            importDirectory: null,
            securityDirectory: null,
            sectionTableOffset: optionalOffset + sizeOfOptionalHeader
        };

        if (optionalBytes.length < 2) {
            peWriteAnomaly(result, 'optional_header_missing_magic', 'Optional Header tidak memiliki field Magic.', optionalOffset, optionalBytes.length);
        } else {
            const magic = peReadU16(optionalBytes, 0);
            const isPE32 = magic === 0x10B;
            const isPE32Plus = magic === 0x20B;
            optionalInfo.format = isPE32 ? 'PE32' : (isPE32Plus ? 'PE32+' : null);
            optionalInfo.pointerSize = isPE32 ? 4 : (isPE32Plus ? 8 : null);
            if (!optionalInfo.format) {
                peWriteAnomaly(result, 'optional_header_magic_unsupported', `Optional Header Magic 0x${magic.toString(16)} tidak didukung.`, optionalOffset, 2);
            }
            if (optionalBytes.length >= 64) {
                optionalInfo.sizeOfImage = peReadU32(optionalBytes, 56);
                optionalInfo.sizeOfHeaders = peReadU32(optionalBytes, 60);
            } else {
                peWriteAnomaly(result, 'optional_header_too_short', 'Optional Header terlalu pendek untuk SizeOfImage dan SizeOfHeaders.', optionalOffset, optionalBytes.length);
            }

            if (optionalInfo.format) {
                const directoryCountOffset = isPE32 ? 92 : 108;
                const directoryTableOffset = isPE32 ? 96 : 112;
                if (optionalBytes.length >= directoryCountOffset + 4) {
                    const declaredDirectoryCount = peReadU32(optionalBytes, directoryCountOffset);
                    optionalInfo.declaredDirectoryCount = declaredDirectoryCount;
                    const availableDirectoryCount = Math.floor(
                        Math.max(0, optionalBytes.length - directoryTableOffset) / 8
                    );
                    if (declaredDirectoryCount > availableDirectoryCount) {
                        peWriteAnomaly(
                            result,
                            'data_directory_count_out_of_bounds',
                            'NumberOfRvaAndSizes melebihi entri yang tersedia di Optional Header.',
                            optionalOffset + directoryCountOffset,
                            4
                        );
                    }
                    if (declaredDirectoryCount > 1 && availableDirectoryCount > 1) {
                        optionalInfo.importDirectory = {
                            rva: peReadU32(optionalBytes, directoryTableOffset + 8),
                            size: peReadU32(optionalBytes, directoryTableOffset + 12)
                        };
                    }
                    if (declaredDirectoryCount > 4 && availableDirectoryCount > 4) {
                        optionalInfo.securityDirectory = {
                            fileOffset: peReadU32(optionalBytes, directoryTableOffset + 32),
                            size: peReadU32(optionalBytes, directoryTableOffset + 36)
                        };
                    }
                } else {
                    peWriteAnomaly(result, 'data_directory_count_missing', 'Optional Header tidak memiliki NumberOfRvaAndSizes.', optionalOffset, optionalBytes.length);
                }
            }
        }

        result.headers.optional = {
            format: optionalInfo.format,
            magic: optionalBytes.length >= 2 ? `0x${peReadU16(optionalBytes, 0).toString(16)}` : null,
            sizeOfImage: optionalInfo.sizeOfImage,
            sizeOfHeaders: optionalInfo.sizeOfHeaders,
            numberOfRvaAndSizes: optionalInfo.declaredDirectoryCount,
            securityDirectory: optionalInfo.securityDirectory
        };

        if (numberOfSections > PE_ANALYZER_LIMITS.maxSections) {
            result.imports.status = 'unsupported';
            return finish();
        }

        const sectionTableSize = numberOfSections * 40;
        const sectionTableOffset = optionalInfo.sectionTableOffset;
        if (!peRangeIsValid(fileSize, sectionTableOffset, sectionTableSize)) {
            result.status = 'partial';
            peWriteAnomaly(result, 'section_table_out_of_bounds', 'Section Table berada di luar batas file.', sectionTableOffset, sectionTableSize, false);
            return finish();
        }
        if (sectionTableSize > 0) {
            const sectionBytes = await peReadAt(file, state, sectionTableOffset, sectionTableSize);
            for (let index = 0; index < numberOfSections; index += 1) {
                const offset = index * 40;
                const name = peAscii(sectionBytes, offset, 8);
                const virtualSize = peReadU32(sectionBytes, offset + 8);
                const virtualAddress = peReadU32(sectionBytes, offset + 12);
                const rawSize = peReadU32(sectionBytes, offset + 16);
                const rawOffset = peReadU32(sectionBytes, offset + 20);
                const characteristics = peReadU32(sectionBytes, offset + 36);
                const rawRangeValid = rawSize === 0 || peRangeIsValid(fileSize, rawOffset, rawSize);
                const virtualEnd = virtualAddress + Math.max(virtualSize, rawSize);
                const virtualRangeValid = virtualEnd <= 0x100000000
                    && (!optionalInfo.sizeOfImage || virtualEnd <= optionalInfo.sizeOfImage);

                if (rawSize > 0 && !rawRangeValid) {
                    peWriteAnomaly(
                        result,
                        'section_raw_range_out_of_bounds',
                        `Raw data section ${name || index} berada di luar batas file.`,
                        rawOffset,
                        rawSize
                    );
                }
                if (!virtualRangeValid) {
                    peWriteAnomaly(
                        result,
                        'section_virtual_range_invalid',
                        `Virtual range section ${name || index} melampaui SizeOfImage atau batas RVA.`,
                        virtualAddress,
                        virtualSize
                    );
                }
                if (rawSize > 0 && optionalInfo.sizeOfHeaders && rawOffset < optionalInfo.sizeOfHeaders) {
                    peWriteAnomaly(
                        result,
                        'section_overlaps_headers',
                        `Raw data section ${name || index} tumpang tindih dengan header.`,
                        rawOffset,
                        rawSize
                    );
                }

                result.sections.push({
                    name: name || `section-${index}`,
                    virtualSize,
                    virtualAddress,
                    rawSize,
                    rawOffset,
                    characteristics,
                    rawRangeValid,
                    virtualRangeValid
                });
            }
        }

        const rawSections = result.sections
            .filter(section => section.rawSize > 0 && section.rawRangeValid)
            .sort((a, b) => a.rawOffset - b.rawOffset);
        for (let index = 1; index < rawSections.length; index += 1) {
            const previous = rawSections[index - 1];
            const current = rawSections[index];
            if (current.rawOffset < previous.rawOffset + previous.rawSize) {
                peWriteAnomaly(
                    result,
                    'section_raw_ranges_overlap',
                    `Raw range section ${previous.name} dan ${current.name} tumpang tindih.`,
                    current.rawOffset,
                    current.rawSize
                );
            }
        }

        if (optionalInfo.pointerSize) {
            await peAnalyzeImports(
                file,
                state,
                result,
                optionalInfo.importDirectory,
                optionalInfo.pointerSize,
                result.sections,
                optionalInfo.sizeOfHeaders
            );
        } else {
            result.imports.status = 'unsupported';
        }
        return finish();
    } catch (error) {
        if (!(error instanceof PEAnalyzerError)) throw error;
        if (error.code === 'file_read_failed' || error.code === 'short_read') {
            result.status = 'error';
            result.peStatus = result.peStatus === 'unknown' ? 'error' : result.peStatus;
            result.errors.push({ code: error.code.toUpperCase(), message: error.message });
        } else {
            peMarkPartial(result, error.code, error.message);
        }
        return finish();
    }
}
