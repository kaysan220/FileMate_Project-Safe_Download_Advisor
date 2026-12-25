/* Detects PE certificate-table metadata; it never validates Authenticode trust. */

const DIGITAL_SIGNATURE_ANALYZER_LIMITS = Object.freeze({
    maxFileSizeBytes: 512 * 1024 * 1024,
    maxReadBytes: 128,
    maxReadOperations: 16,
    maxProcessingTimeMs: 150,
    maxCertificateRecords: 8
});

class DigitalSignatureAnalyzerError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'DigitalSignatureAnalyzerError';
        this.code = code;
    }
}

function digitalSignatureResult(fileSize) {
    return {
        analyzerId: 'digital-signature',
        status: 'unsupported',
        fileSizeBytes: fileSize,
        bytesRead: 0,
        certificate: {
            status: 'unknown',
            directoryOffset: null,
            directorySize: null,
            records: []
        },
        authenticodeValidation: {
            status: 'unsupported',
            message: 'Mode browser tidak memverifikasi digest Authenticode, tanda tangan PKCS#7, certificate chain, revocation, atau kebijakan trust.'
        },
        findings: [],
        warnings: [],
        errors: []
    };
}

function digitalSignatureRangeIsValid(fileSize, offset, length) {
    return Number.isSafeInteger(fileSize)
        && Number.isSafeInteger(offset)
        && Number.isSafeInteger(length)
        && fileSize >= 0
        && offset >= 0
        && length >= 0
        && offset <= fileSize
        && length <= fileSize - offset;
}

function digitalSignatureU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
}

function digitalSignatureU32(bytes, offset) {
    return (bytes[offset]
        | (bytes[offset + 1] << 8)
        | (bytes[offset + 2] << 16)
        | (bytes[offset + 3] << 24)) >>> 0;
}

async function digitalSignatureReadAt(file, state, offset, length) {
    if (!digitalSignatureRangeIsValid(file.size, offset, length)) {
        throw new DigitalSignatureAnalyzerError('read_out_of_bounds', 'Rentang sertifikat berada di luar batas file.');
    }
    if (length > 8 || state.bytesRead + length > DIGITAL_SIGNATURE_ANALYZER_LIMITS.maxReadBytes) {
        throw new DigitalSignatureAnalyzerError('read_limit', 'Batas pembacaan header sertifikat tercapai.');
    }
    if (state.readOperations >= DIGITAL_SIGNATURE_ANALYZER_LIMITS.maxReadOperations) {
        throw new DigitalSignatureAnalyzerError('read_operation_limit', 'Jumlah pembacaan header sertifikat dibatasi.');
    }
    if (Date.now() >= state.deadline) {
        throw new DigitalSignatureAnalyzerError('processing_time_limit', 'Batas waktu analyzer tanda tangan tercapai.');
    }
    state.readOperations += 1;
    let timeoutId;
    let buffer;
    try {
        buffer = await Promise.race([
            file.slice(offset, offset + length).arrayBuffer(),
            new Promise((resolve, reject) => {
                timeoutId = setTimeout(() => reject(new DigitalSignatureAnalyzerError(
                    'processing_time_limit',
                    'Pembacaan header sertifikat melewati batas waktu.'
                )), Math.max(1, state.deadline - Date.now()));
            })
        ]);
    } catch (error) {
        if (error instanceof DigitalSignatureAnalyzerError) throw error;
        throw new DigitalSignatureAnalyzerError('file_read_failed', 'Header sertifikat tidak dapat dibaca.');
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }
    if (buffer.byteLength !== length) {
        throw new DigitalSignatureAnalyzerError('short_read', 'Pembacaan header sertifikat tidak lengkap.');
    }
    if (Date.now() >= state.deadline) {
        throw new DigitalSignatureAnalyzerError('processing_time_limit', 'Batas waktu analyzer tanda tangan tercapai.');
    }
    state.bytesRead += length;
    return new Uint8Array(buffer);
}

function digitalSignatureMarkPartial(result, code, message) {
    result.status = 'partial';
    result.certificate.status = 'partial';
    result.warnings.push({ code, message });
}

async function analyzeDigitalSignature(file, peAnalysis, identification = null) {
    const fileSize = file && file.size;
    const result = digitalSignatureResult(Number.isSafeInteger(fileSize) ? fileSize : null);
    const state = {
        bytesRead: 0,
        readOperations: 0,
        deadline: Date.now() + DIGITAL_SIGNATURE_ANALYZER_LIMITS.maxProcessingTimeMs
    };

    if (!file || !Number.isSafeInteger(fileSize) || fileSize < 0 || typeof file.slice !== 'function') {
        result.status = 'error';
        result.errors.push({ code: 'INVALID_FILE_INPUT', message: 'Input file tidak valid untuk analyzer tanda tangan.' });
        return result;
    }
    if (fileSize > DIGITAL_SIGNATURE_ANALYZER_LIMITS.maxFileSizeBytes) {
        result.status = 'unsupported';
        result.warnings.push({ code: 'file_size_limit', message: 'Ukuran file melewati batas analyzer tanda tangan.' });
        return result;
    }
    if (!peAnalysis || peAnalysis.status === 'unsupported') return result;
    if (peAnalysis.status === 'error') {
        result.status = 'error';
        result.errors.push({ code: 'PE_ANALYSIS_FAILED', message: 'Hasil struktur PE tidak tersedia.' });
        return result;
    }
    if (peAnalysis.detected_type !== 'application/vnd.microsoft.portable-executable') {
        const mzCandidate = identification
            && (identification.detected_type === 'application/x-dosexec'
                || identification.candidate_type === 'application/x-dosexec');
        if (peAnalysis.status === 'partial' && mzCandidate) {
            result.status = 'partial';
            result.certificate.status = 'partial';
            result.warnings.push({ code: 'pe_structure_incomplete', message: 'Struktur PE belum cukup untuk menentukan keberadaan certificate table.' });
        }
        return result;
    }

    const optional = peAnalysis.headers && peAnalysis.headers.optional;
    const directoryCount = optional && optional.numberOfRvaAndSizes;
    const directory = optional && optional.securityDirectory;
    if (!Number.isInteger(directoryCount)) {
        result.status = 'partial';
        result.certificate.status = 'partial';
        result.warnings.push({ code: 'security_directory_unknown', message: 'Optional Header belum cukup untuk menentukan directory sertifikat.' });
        return result;
    }
    if (directoryCount <= 4) {
        result.status = peAnalysis.status === 'partial' ? 'partial' : 'completed';
        result.certificate.status = peAnalysis.status === 'partial' ? 'partial' : 'absent';
        return result;
    }
    if (!directory) {
        result.status = 'partial';
        result.certificate.status = 'partial';
        result.warnings.push({ code: 'security_directory_unavailable', message: 'Data Directory sertifikat dideklarasikan tetapi tidak tersedia lengkap.' });
        return result;
    }

    const offset = directory.fileOffset;
    const size = directory.size;
    result.certificate.directoryOffset = offset;
    result.certificate.directorySize = size;
    if (offset === 0 && size === 0) {
        result.status = peAnalysis.status === 'partial' ? 'partial' : 'completed';
        result.certificate.status = peAnalysis.status === 'partial' ? 'partial' : 'absent';
        return result;
    }
    if (!offset || !size || offset % 8 !== 0
        || !digitalSignatureRangeIsValid(fileSize, offset, size)) {
        result.status = 'partial';
        result.certificate.status = 'malformed';
        result.warnings.push({
            code: 'certificate_directory_invalid',
            message: 'Certificate Table memiliki offset, alignment, atau panjang yang tidak valid.'
        });
        return result;
    }

    let cursor = offset;
    const tableEnd = offset + size;
    try {
        while (cursor < tableEnd
            && result.certificate.records.length < DIGITAL_SIGNATURE_ANALYZER_LIMITS.maxCertificateRecords) {
            if (tableEnd - cursor < 8) {
                digitalSignatureMarkPartial(result, 'win_certificate_header_truncated', 'WIN_CERTIFICATE header tidak lengkap.');
                break;
            }
            const header = await digitalSignatureReadAt(file, state, cursor, 8);
            const length = digitalSignatureU32(header, 0);
            const revision = digitalSignatureU16(header, 4);
            const certificateType = digitalSignatureU16(header, 6);
            if (length < 8 || length > tableEnd - cursor) {
                digitalSignatureMarkPartial(result, 'win_certificate_length_invalid', 'WIN_CERTIFICATE length berada di luar Certificate Table.');
                break;
            }
            result.certificate.records.push({
                lengthBytes: length,
                revision: `0x${revision.toString(16).padStart(4, '0')}`,
                certificateType,
                typeLabel: certificateType === 0x0002 ? 'PKCS#7 signed data' : 'tidak dikenali'
            });
            const alignedLength = Math.ceil(length / 8) * 8;
            if (alignedLength > tableEnd - cursor) {
                if (length === tableEnd - cursor) {
                    cursor = tableEnd;
                } else {
                    digitalSignatureMarkPartial(result, 'win_certificate_alignment_invalid', 'Padding WIN_CERTIFICATE melewati batas Certificate Table.');
                    break;
                }
            } else {
                cursor += alignedLength;
            }
        }
        if (cursor < tableEnd && result.status !== 'partial') {
            digitalSignatureMarkPartial(result, 'certificate_record_limit', 'Jumlah record sertifikat melewati batas analyzer.');
        }
    } catch (error) {
        if (!(error instanceof DigitalSignatureAnalyzerError)) throw error;
        if (error.code === 'file_read_failed' || error.code === 'short_read') {
            result.status = 'error';
            result.errors.push({ code: error.code.toUpperCase(), message: error.message });
        } else {
            digitalSignatureMarkPartial(result, error.code, error.message);
        }
    }

    if (result.status !== 'partial' && result.status !== 'error') {
        result.status = peAnalysis.status === 'partial' ? 'partial' : 'completed';
        result.certificate.status = 'present_unverified';
    }
    result.bytesRead = state.bytesRead;
    return result;
}
