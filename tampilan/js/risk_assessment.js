const RISK_ASSESSMENT_LIMITS = Object.freeze({
    maxFindings: 64,
    maxEvidencePerFinding: 8,
    maxEvidenceFields: 12,
    maxReasons: 80,
    suspiciousScoreThreshold: 1.5
});

const RISK_SEVERITY_WEIGHTS = Object.freeze({
    low: 1,
    medium: 2,
    high: 3,
    critical: 4
});

const RISK_CONFIDENCE_WEIGHTS = Object.freeze({
    low: 0.5,
    medium: 0.75,
    high: 1
});

const RISK_ANALYSIS_STATUSES = Object.freeze(['completed', 'partial', 'unsupported', 'error']);
const RISK_REPUTATION_STATUSES = Object.freeze([
    'not_requested', 'pending', 'available', 'not_found', 'unavailable', 'error'
]);
const RISK_IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i;

function riskBoundedString(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function riskNormalizeEvidenceItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const normalized = {};
    for (const [key, value] of Object.entries(item).slice(0, RISK_ASSESSMENT_LIMITS.maxEvidenceFields)) {
        if (!RISK_IDENTIFIER_PATTERN.test(key)) continue;
        if (typeof value === 'string') {
            normalized[key] = value.slice(0, 1024);
        } else if (typeof value === 'number' && Number.isFinite(value)) {
            normalized[key] = value;
        } else if (typeof value === 'boolean' || value === null) {
            normalized[key] = value;
        } else if (Array.isArray(value)) {
            normalized[key] = value.slice(0, 16).filter(entry =>
                typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean'
            );
        }
    }
    return typeof normalized.kind === 'string' ? normalized : null;
}

function riskNormalizeFinding(finding, defaultAnalyzerId) {
    if (!finding || typeof finding !== 'object' || Array.isArray(finding)) return null;
    const id = riskBoundedString(finding.id, 128);
    const indicator = riskBoundedString(finding.indicator, 128);
    const title = riskBoundedString(finding.title, 160);
    const message = riskBoundedString(finding.message, 512);
    const analyzerId = riskBoundedString(finding.analyzerId, 128) || defaultAnalyzerId;
    const correlationGroup = riskBoundedString(finding.correlationGroup, 128) || id;
    if (!RISK_IDENTIFIER_PATTERN.test(id)
        || !RISK_IDENTIFIER_PATTERN.test(indicator)
        || !RISK_IDENTIFIER_PATTERN.test(analyzerId)
        || !RISK_IDENTIFIER_PATTERN.test(correlationGroup)
        || !title
        || !message
        || !Object.prototype.hasOwnProperty.call(RISK_SEVERITY_WEIGHTS, finding.severity)
        || !Object.prototype.hasOwnProperty.call(RISK_CONFIDENCE_WEIGHTS, finding.confidence)
        || !Array.isArray(finding.evidence)) {
        return null;
    }

    const evidence = finding.evidence
        .slice(0, RISK_ASSESSMENT_LIMITS.maxEvidencePerFinding)
        .map(riskNormalizeEvidenceItem);
    if (evidence.some(item => item === null)) return null;

    return {
        id,
        analyzerId,
        correlationGroup,
        indicator,
        severity: finding.severity,
        confidence: finding.confidence,
        title,
        message,
        evidence
    };
}

function riskResolveAnalysisStatus(input, analyzerResults) {
    if (Object.prototype.hasOwnProperty.call(input, 'analysisStatus')) {
        return RISK_ANALYSIS_STATUSES.includes(input.analysisStatus)
            ? input.analysisStatus
            : 'error';
    }

    const statuses = analyzerResults
        .map(result => result && result.status)
        .filter(status => RISK_ANALYSIS_STATUSES.includes(status));
    if (!statuses.length) return 'unsupported';
    if (statuses.includes('partial')) return 'partial';
    if (statuses.includes('completed') && statuses.includes('error')) return 'partial';
    if (statuses.includes('completed')) return 'completed';
    if (statuses.every(status => status === 'error')) return 'error';
    return 'unsupported';
}

function riskCollectFindings(analyzerResults) {
    const byId = new Map();
    let incomplete = false;
    for (const result of analyzerResults) {
        if (!result || typeof result !== 'object') continue;
        if (result.findings === undefined) continue;
        if (!Array.isArray(result.findings)) {
            incomplete = true;
            continue;
        }
        if (result.findings.length > RISK_ASSESSMENT_LIMITS.maxFindings) incomplete = true;
        const defaultAnalyzerId = riskBoundedString(result.analyzerId, 128) || 'unknown-analyzer';
        result.findings.slice(0, RISK_ASSESSMENT_LIMITS.maxFindings).forEach(finding => {
            if (finding && Array.isArray(finding.evidence)
                && (finding.evidence.length > RISK_ASSESSMENT_LIMITS.maxEvidencePerFinding
                    || finding.evidence.some(item => item && typeof item === 'object'
                        && Object.keys(item).length > RISK_ASSESSMENT_LIMITS.maxEvidenceFields))) {
                incomplete = true;
            }
            const normalized = riskNormalizeFinding(finding, defaultAnalyzerId);
            if (!normalized) {
                incomplete = true;
                return;
            }
            const existing = byId.get(normalized.id);
            if (!existing) {
                byId.set(normalized.id, normalized);
                return;
            }

            const evidenceKeys = new Set(existing.evidence.map(item => JSON.stringify(item)));
            normalized.evidence.forEach(item => {
                const key = JSON.stringify(item);
                if (!evidenceKeys.has(key)
                    && existing.evidence.length < RISK_ASSESSMENT_LIMITS.maxEvidencePerFinding) {
                    existing.evidence.push(item);
                    evidenceKeys.add(key);
                }
            });
            if (RISK_SEVERITY_WEIGHTS[normalized.severity] > RISK_SEVERITY_WEIGHTS[existing.severity]) {
                existing.severity = normalized.severity;
            }
            if (RISK_CONFIDENCE_WEIGHTS[normalized.confidence] > RISK_CONFIDENCE_WEIGHTS[existing.confidence]) {
                existing.confidence = normalized.confidence;
            }
        });
    }
    return { findings: Array.from(byId.values()), incomplete };
}

function riskNormalizeReputation(input) {
    const candidate = input && input.data && typeof input.data === 'object'
        ? input.data
        : input;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        return {
            provider: 'virustotal',
            status: 'not_requested',
            verdict: 'unknown',
            counts: null,
            checkedAt: null,
            reportUrl: null
        };
    }

    const status = RISK_REPUTATION_STATUSES.includes(candidate.status)
        ? candidate.status
        : 'unavailable';
    const normalized = {
        provider: 'virustotal',
        status,
        verdict: 'unknown',
        counts: null,
        checkedAt: riskBoundedString(candidate.checkedAt, 64) || null,
        reportUrl: typeof candidate.reportUrl === 'string'
            && candidate.reportUrl.startsWith('https://www.virustotal.com/')
            ? candidate.reportUrl.slice(0, 512)
            : null
    };
    if (candidate.errorCode && /^[a-z0-9_-]{1,64}$/i.test(candidate.errorCode)) {
        normalized.errorCode = candidate.errorCode;
    }
    if (status !== 'available') return normalized;

    const sourceCounts = candidate.counts;
    const countFields = ['malicious', 'suspicious', 'harmless', 'undetected'];
    if (!sourceCounts || typeof sourceCounts !== 'object'
        || countFields.some(field => !Number.isSafeInteger(sourceCounts[field]) || sourceCounts[field] < 0)) {
        normalized.status = 'unavailable';
        normalized.errorCode = 'invalid_reputation_response';
        return normalized;
    }

    normalized.counts = Object.fromEntries(countFields.map(field => [field, sourceCounts[field]]));
    normalized.verdict = normalized.counts.malicious > 0
        ? 'malicious'
        : normalized.counts.suspicious > 0
            ? 'suspicious'
            : 'no_detections';
    return normalized;
}

function riskScoreFindings(findings) {
    const groups = new Map();
    findings.forEach(finding => {
        const score = RISK_SEVERITY_WEIGHTS[finding.severity]
            * RISK_CONFIDENCE_WEIGHTS[finding.confidence];
        const group = groups.get(finding.correlationGroup);
        if (!group || score > group.score) {
            groups.set(finding.correlationGroup, {
                score,
                findingIds: [finding.id]
            });
        } else if (!group.findingIds.includes(finding.id)) {
            group.findingIds.push(finding.id);
        }
    });

    const evidenceGroups = Array.from(groups, ([id, group]) => ({
        id,
        score: group.score,
        findingIds: group.findingIds
    }));
    const score = evidenceGroups.reduce((total, group) => total + group.score, 0);
    return {
        score: Number(score.toFixed(2)),
        evidenceGroups
    };
}

function riskFindingReasons(findings, code = 'local_indicator') {
    return findings.map(finding => ({
        code,
        source: 'local',
        findingId: finding.id,
        message: `${finding.title} (${finding.severity}; keyakinan ${finding.confidence}). ${finding.message}`
    }));
}

function riskAppendReason(reasons, reason) {
    if (reasons.length < RISK_ASSESSMENT_LIMITS.maxReasons) reasons.push(reason);
}

function assessFileRisk(localInput = {}, externalReputation = null) {
    const input = localInput && typeof localInput === 'object' && !Array.isArray(localInput)
        ? localInput
        : {};
    const analyzerResults = Array.isArray(input.analyzers) ? input.analyzers : [];
    let analysisStatus = riskResolveAnalysisStatus(input, analyzerResults);
    const collected = riskCollectFindings(analyzerResults);
    if (collected.incomplete && analysisStatus === 'completed') {
        analysisStatus = 'partial';
    } else if (collected.findings.length && ['error', 'unsupported'].includes(analysisStatus)) {
        analysisStatus = 'partial';
    }

    // Browser mode never verifies Authenticode trust, so a present certificate table is incomplete coverage.
    const signatureUnverified = analyzerResults.some(result => result
        && result.certificate
        && result.certificate.status === 'present_unverified');
    if (signatureUnverified && analysisStatus === 'completed') {
        analysisStatus = 'partial';
    }

    const reputation = riskNormalizeReputation(externalReputation);
    const localScore = riskScoreFindings(collected.findings);
    const reasons = [];
    const localMeetsThreshold = localScore.score >= RISK_ASSESSMENT_LIMITS.suspiciousScoreThreshold;
    const maliciousCount = reputation.counts ? reputation.counts.malicious : 0;
    const suspiciousCount = reputation.counts ? reputation.counts.suspicious : 0;
    const reputationEngineCount = reputation.counts
        ? reputation.counts.harmless + reputation.counts.undetected
        : 0;
    const reputationClean = reputation.status === 'available'
        && reputation.verdict === 'no_detections'
        && reputationEngineCount > 0;
    let category = 'unknown';

    if (reputation.status === 'available' && maliciousCount >= 5) {
        category = 'malicious';
        riskAppendReason(reasons, {
            code: 'virustotal_multi_engine_malicious',
            source: 'virustotal',
            message: `VirusTotal melaporkan ${maliciousCount} deteksi malicious; ambang konsensus 5 terpenuhi.`
        });
    } else if (reputation.status === 'available' && (maliciousCount > 0 || suspiciousCount > 0)) {
        category = 'suspicious';
        riskAppendReason(reasons, {
            code: maliciousCount > 0 ? 'virustotal_limited_malicious_detections' : 'virustotal_suspicious_detections',
            source: 'virustotal',
            message: maliciousCount > 0
                ? `VirusTotal melaporkan ${maliciousCount} deteksi malicious; jumlah ini belum memenuhi ambang konsensus 5.`
                : `VirusTotal melaporkan ${suspiciousCount} deteksi suspicious.`
        });
    } else if (localMeetsThreshold) {
        category = 'suspicious';
    } else if (collected.findings.length || analysisStatus !== 'completed' || !reputationClean) {
        category = 'unknown';
    } else {
        category = 'safe';
    }

    collected.findings.forEach(finding => {
        riskAppendReason(reasons, {
            code: localMeetsThreshold ? 'local_indicator_contributes' : 'local_indicator_below_threshold',
            source: 'local',
            findingId: finding.id,
            message: `${finding.title} (${finding.severity}; keyakinan ${finding.confidence}). ${finding.message}`
        });
    });

    if (reputation.status === 'available' && reputation.verdict === 'no_detections') {
        riskAppendReason(reasons, {
            code: 'virustotal_no_detections',
            source: 'virustotal',
            message: reputationEngineCount > 0
                ? `Laporan VirusTotal tidak menunjukkan deteksi malicious atau suspicious dari ${reputationEngineCount} engine yang memberikan hasil; ini hanya salah satu bukti, bukan jaminan file aman, dan tidak menghapus temuan lokal.`
                : 'Laporan VirusTotal tidak menunjukkan deteksi, tetapi tidak ada engine yang memberikan hasil; hasil ini belum menjadi bukti keamanan.'
        });
    } else if (['not_found', 'unavailable', 'error', 'pending'].includes(reputation.status)) {
        riskAppendReason(reasons, {
            code: `virustotal_${reputation.status}`,
            source: 'virustotal',
            message: reputation.status === 'not_found'
                ? 'Hash tidak memiliki laporan VirusTotal; reputasi eksternal tidak diketahui.'
                : reputation.status === 'pending'
                    ? 'Lookup VirusTotal masih berjalan; reputasi eksternal belum diketahui.'
                    : 'Lookup VirusTotal tidak tersedia; hasil analisis lokal tetap digunakan.'
        });
    }

    if (signatureUnverified) {
        riskAppendReason(reasons, {
            code: 'digital_signature_unverified',
            source: 'coverage',
            message: 'Certificate Table ditemukan, tetapi tanda tangan digital belum diverifikasi; keberadaan tabel sertifikat bukan bukti tanda tangan valid.'
        });
    }

    if (category === 'safe') {
        riskAppendReason(reasons, {
            code: 'local_and_reputation_clean',
            source: 'coverage',
            message: `Analisis lokal selesai tanpa temuan dan VirusTotal tidak menunjukkan deteksi dari ${reputationEngineCount} engine; ini mengurangi risiko, tetapi bukan jaminan mutlak.`
        });
    } else if (category === 'unknown' && analysisStatus === 'completed' && !collected.findings.length) {
        riskAppendReason(reasons, {
            code: 'local_clean_without_reputation',
            source: 'coverage',
            message: 'Analisis lokal selesai tanpa temuan, tetapi struktur PE yang valid atau metadata tidak membuktikan file aman. Diperlukan reputasi VirusTotal dengan 0 deteksi dari minimal satu engine.'
        });
    } else if (category === 'unknown' && analysisStatus !== 'completed' && !collected.findings.length) {
        riskAppendReason(reasons, {
            code: 'local_coverage_incomplete',
            source: 'coverage',
            message: `Cakupan analisis lokal ${analysisStatus}; ketiadaan temuan tidak cukup untuk menyimpulkan file aman.`
        });
    } else if (category === 'unknown' && collected.findings.length && !localMeetsThreshold) {
        riskAppendReason(reasons, {
            code: 'local_evidence_below_threshold',
            source: 'coverage',
            message: `Bukti lokal bernilai ${localScore.score}, di bawah ambang suspicious ${RISK_ASSESSMENT_LIMITS.suspiciousScoreThreshold}; hasil tetap tidak konklusif.`
        });
    }

    return {
        schemaVersion: '1.0',
        local: {
            status: analysisStatus,
            findings: collected.findings,
            evidenceScore: localScore.score,
            evidenceGroups: localScore.evidenceGroups
        },
        reputation,
        decision: {
            category,
            reasons
        }
    };
}
