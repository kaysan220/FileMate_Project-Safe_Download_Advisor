/* Static PE indicators only. No file content is executed or interpreted as code. */

const STATIC_THREAT_ANALYZER_LIMITS = Object.freeze({
    maxFindings: 16,
    maxEvidencePerFinding: 8,
    maxImportedSymbols: 2048
});

function staticThreatCreateResult() {
    return {
        analyzerId: 'static-threat',
        status: 'unsupported',
        findings: [],
        errors: []
    };
}

function staticThreatAddFinding(result, finding) {
    if (result.findings.length < STATIC_THREAT_ANALYZER_LIMITS.maxFindings) {
        result.findings.push({
            ...finding,
            analyzerId: finding.analyzerId || result.analyzerId,
            correlationGroup: finding.correlationGroup || finding.id,
            evidence: finding.evidence.slice(0, STATIC_THREAT_ANALYZER_LIMITS.maxEvidencePerFinding)
        });
    }
}

function staticThreatApplyExtendedFormat(result, formatAnalysis) {
    if (!formatAnalysis || typeof formatAnalysis !== 'object') return false;
    result.status = ['completed', 'partial', 'unsupported', 'error'].includes(formatAnalysis.status)
        ? formatAnalysis.status
        : 'error';
    const findings = Array.isArray(formatAnalysis.findings) ? formatAnalysis.findings : [];
    findings.slice(0, STATIC_THREAT_ANALYZER_LIMITS.maxFindings).forEach(finding => {
        staticThreatAddFinding(result, {
            ...finding,
            evidence: Array.isArray(finding.evidence) ? finding.evidence : []
        });
    });
    result.errors = Array.isArray(formatAnalysis.errors)
        ? formatAnalysis.errors.slice(0, STATIC_THREAT_ANALYZER_LIMITS.maxFindings)
            .map(item => ({ ...item }))
        : [];
    return true;
}

function analyzeStaticThreats(peAnalysis, identification = null, formatAnalysis = null) {
    const result = staticThreatCreateResult();
    if (!peAnalysis || typeof peAnalysis !== 'object') {
        if (identification
            && identification.detected_type !== 'application/vnd.microsoft.portable-executable'
            && identification.candidate_type !== 'application/x-dosexec') {
            staticThreatApplyExtendedFormat(result, formatAnalysis);
            return result;
        }
        result.status = 'error';
        result.errors.push({
            code: 'PE_ANALYSIS_REQUIRED',
            message: 'Hasil analyzer PE diperlukan untuk pemeriksaan indikator statis.'
        });
        return result;
    }
    if (peAnalysis.status === 'error') {
        result.status = 'error';
        result.errors.push({
            code: 'PE_ANALYSIS_FAILED',
            message: 'Struktur PE tidak dapat dianalisis; pemeriksaan indikator statis tidak dijalankan.'
        });
        return result;
    }
    if (peAnalysis.status === 'unsupported') {
        staticThreatApplyExtendedFormat(result, formatAnalysis);
        result.status = 'unsupported';
        return result;
    }
    if (peAnalysis.detected_type !== 'application/vnd.microsoft.portable-executable') {
        const mzCandidate = identification
            && (identification.detected_type === 'application/x-dosexec'
                || identification.candidate_type === 'application/x-dosexec');
        if (peAnalysis.status === 'partial' && mzCandidate) {
            result.status = 'partial';
        } else {
            staticThreatApplyExtendedFormat(result, formatAnalysis);
        }
        return result;
    }

    const sections = Array.isArray(peAnalysis.sections) ? peAnalysis.sections.slice(0, 96) : [];
    const imports = peAnalysis.imports || {};
    const libraries = Array.isArray(imports.libraries) ? imports.libraries.slice(0, 128) : [];
    const importDetailsIncomplete = libraries.some(library => {
        const symbols = Array.isArray(library.symbols) ? library.symbols : [];
        return (Number.isInteger(library.symbolCount) && library.symbolCount > symbols.length)
            || symbols.some(symbol => typeof symbol === 'string' && /^#\d+$/.test(symbol));
    });
    const analysisPartial = peAnalysis.status === 'partial'
        || ['partial', 'malformed', 'unsupported'].includes(imports.status)
        || importDetailsIncomplete
        || (imports.status !== 'available' && imports.status !== 'not_present');
    result.status = analysisPartial ? 'partial' : 'completed';

    const writableExecutableSections = sections.filter(section => {
        const flags = Number(section.characteristics) >>> 0;
        return (flags & 0x20000000) !== 0 && (flags & 0x80000000) !== 0;
    });
    if (writableExecutableSections.length) {
        staticThreatAddFinding(result, {
            id: 'pe.writable_executable_section',
            indicator: 'writable_executable_section',
            severity: 'low',
            confidence: 'medium',
            title: 'Section PE dapat ditulis dan dieksekusi',
            message: 'Section dengan flag write dan execute dapat memiliki kegunaan sah; indikator ini perlu konteks dan bukan bukti malware.',
            evidence: writableExecutableSections.map(section => ({
                kind: 'pe_section_characteristics',
                section: String(section.name || '').slice(0, 8),
                flags: `0x${(Number(section.characteristics) >>> 0).toString(16).padStart(8, '0')}`
            }))
        });
    }

    const importedSymbols = [];
    for (const library of libraries) {
        const symbols = Array.isArray(library.symbols) ? library.symbols : [];
        for (const symbol of symbols) {
            if (importedSymbols.length >= STATIC_THREAT_ANALYZER_LIMITS.maxImportedSymbols) break;
            if (typeof symbol === 'string') {
                importedSymbols.push({
                    name: symbol,
                    library: String(library.name || '').slice(0, 64)
                });
            }
        }
        if (importedSymbols.length >= STATIC_THREAT_ANALYZER_LIMITS.maxImportedSymbols) break;
    }
    const requiredApis = ['openprocess', 'virtualallocex', 'writeprocessmemory'];
    const matchedApis = new Map();
    importedSymbols.forEach(item => {
        const normalized = item.name.toLowerCase();
        if (requiredApis.includes(normalized)
            || normalized === 'createremotethread'
            || normalized === 'ntcreatethreadex') {
            if (!matchedApis.has(normalized)) matchedApis.set(normalized, item);
        }
    });
    const hasThreadCreation = matchedApis.has('createremotethread')
        || matchedApis.has('ntcreatethreadex');
    if (requiredApis.every(api => matchedApis.has(api)) && hasThreadCreation) {
        const apiEvidence = requiredApis.map(api => matchedApis.get(api));
        apiEvidence.push(matchedApis.get(
            matchedApis.has('createremotethread') ? 'createremotethread' : 'ntcreatethreadex'
        ));
        staticThreatAddFinding(result, {
            id: 'pe.remote_process_injection_api_set',
            indicator: 'remote_process_injection_api_set',
            severity: 'medium',
            confidence: 'medium',
            title: 'Kombinasi API akses dan penulisan proses jarak jauh terdeteksi',
            message: 'Import menunjukkan kemampuan yang dapat dipakai untuk injeksi proses; perangkat debugging dan administrasi juga dapat memakai API ini.',
            evidence: apiEvidence.map(item => ({
                kind: 'pe_import',
                library: item.library,
                symbol: item.name
            }))
        });
    }

    if (formatAnalysis && Array.isArray(formatAnalysis.findings)) {
        formatAnalysis.findings.forEach(finding => staticThreatAddFinding(result, finding));
    }
    return result;
}
