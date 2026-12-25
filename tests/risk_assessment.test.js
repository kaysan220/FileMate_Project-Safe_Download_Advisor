const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'risk_assessment.js'),
    'utf8'
);
const context = vm.createContext({});
vm.runInContext(
    `${source}\nglobalThis.__riskTestApi = { assessFileRisk, RISK_ASSESSMENT_LIMITS };`,
    context,
    { filename: 'risk_assessment.js' }
);
const { assessFileRisk, RISK_ASSESSMENT_LIMITS } = context.__riskTestApi;

function makeFinding(overrides = {}) {
    return {
        id: 'pe.remote_process_injection_api_set',
        analyzerId: 'static-threat',
        correlationGroup: 'pe.remote_process_injection',
        indicator: 'remote_process_injection_api_set',
        severity: 'medium',
        confidence: 'medium',
        title: 'Kombinasi API proses jarak jauh ditemukan',
        message: 'Kombinasi API dapat memiliki kegunaan sah dan perlu ditinjau.',
        evidence: [{ kind: 'pe_import', symbol: 'CreateRemoteThread' }],
        ...overrides
    };
}

function makeReputation(counts, overrides = {}) {
    return {
        provider: 'virustotal',
        status: 'available',
        verdict: 'unknown',
        counts: {
            malicious: 0,
            suspicious: 0,
            harmless: 0,
            undetected: 0,
            ...counts
        },
        checkedAt: '2026-12-22T00:00:00Z',
        reportUrl: null,
        ...overrides
    };
}

test('completed local checks without reputation evidence are unknown, never safe', () => {
    const result = assessFileRisk({
        analysisStatus: 'completed',
        analyzers: [],
        identification: { extensionMatch: 'mismatch', namePatterns: [{ id: 'double_extension' }] }
    });

    assert.equal(result.local.status, 'completed');
    assert.equal(result.decision.category, 'unknown');
    assert.equal(result.reputation.status, 'not_requested');
    assert.ok(result.decision.reasons.some(reason => reason.code === 'local_clean_without_reputation'));
});

test('SAFE requires a clean VirusTotal report backed by at least one engine result', () => {
    const localInput = {
        analysisStatus: 'completed',
        analyzers: [{ analyzerId: 'pe', status: 'completed', findings: [] }]
    };
    const clean = assessFileRisk(localInput, makeReputation({ harmless: 60, undetected: 10 }));
    const noEngines = assessFileRisk(localInput, makeReputation({}));

    assert.equal(clean.decision.category, 'safe');
    assert.ok(clean.decision.reasons.some(reason => reason.code === 'local_and_reputation_clean'));
    assert.equal(noEngines.reputation.verdict, 'no_detections');
    assert.equal(noEngines.decision.category, 'unknown');
    assert.ok(noEngines.decision.reasons.some(reason => /tidak ada engine/.test(reason.message)));
});

test('a present certificate table without verified signature keeps coverage partial and never SAFE', () => {
    const cleanReputation = makeReputation({ harmless: 60, undetected: 10 });
    const unverified = assessFileRisk({
        analyzers: [
            { analyzerId: 'pe', status: 'completed', findings: [] },
            {
                analyzerId: 'digital-signature',
                status: 'completed',
                certificate: { status: 'present_unverified' },
                findings: []
            }
        ]
    }, cleanReputation);
    const absent = assessFileRisk({
        analyzers: [
            { analyzerId: 'pe', status: 'completed', findings: [] },
            {
                analyzerId: 'digital-signature',
                status: 'completed',
                certificate: { status: 'absent' },
                findings: []
            }
        ]
    }, cleanReputation);

    assert.equal(unverified.local.status, 'partial');
    assert.equal(unverified.decision.category, 'unknown');
    assert.ok(unverified.decision.reasons.some(reason => reason.code === 'digital_signature_unverified'));
    assert.equal(absent.local.status, 'completed');
    assert.equal(absent.decision.category, 'safe');
});

test('incomplete coverage stays unknown, even if VirusTotal reports no detections', () => {
    const result = assessFileRisk({
        analysisStatus: 'partial',
        analyzers: [{ analyzerId: 'static-threat', status: 'partial', findings: [] }]
    }, makeReputation({}));

    assert.equal(result.decision.category, 'unknown');
    assert.equal(result.reputation.verdict, 'no_detections');
    assert.ok(result.decision.reasons.some(reason => reason.code === 'local_coverage_incomplete'));
});

test('normalizes findings and deduplicates copied analyzer results by stable ID', () => {
    const finding = makeFinding();
    const result = assessFileRisk({
        analysisStatus: 'partial',
        analyzers: [
            { analyzerId: 'extended-format', status: 'partial', findings: [finding] },
            { analyzerId: 'static-threat', status: 'partial', findings: [finding] }
        ]
    });

    assert.equal(result.local.findings.length, 1);
    assert.equal(result.local.findings[0].id, finding.id);
    assert.equal(result.local.findings[0].analyzerId, finding.analyzerId);
    assert.equal(result.decision.category, 'suspicious');
    assert.equal(result.local.evidenceScore, 1.5);
    assert.ok(result.decision.reasons.some(reason => reason.findingId === finding.id));
});

test('correlated low-confidence findings contribute only their strongest signal', () => {
    const sharedGroup = 'pdf.active_action_markers';
    const findingOne = makeFinding({
        id: 'pdf.javascript_action_marker',
        analyzerId: 'extended-format',
        correlationGroup: sharedGroup,
        indicator: 'pdf_javascript_action_marker',
        severity: 'low',
        confidence: 'medium'
    });
    const findingTwo = makeFinding({
        id: 'pdf.automatic_action_marker',
        analyzerId: 'extended-format',
        correlationGroup: sharedGroup,
        indicator: 'pdf_automatic_action_marker',
        severity: 'low',
        confidence: 'medium'
    });
    const correlated = assessFileRisk({
        analysisStatus: 'partial',
        analyzers: [{
            analyzerId: 'extended-format',
            status: 'partial',
            findings: [findingOne, findingTwo]
        }]
    });
    const independent = assessFileRisk({
        analysisStatus: 'partial',
        analyzers: [{
            analyzerId: 'extended-format',
            status: 'partial',
            findings: [
                findingOne,
                { ...findingTwo, id: 'archive.path_traversal_entry', correlationGroup: 'archive.path_traversal' }
            ]
        }]
    });

    assert.equal(correlated.local.evidenceScore, 0.75);
    assert.equal(correlated.decision.category, 'unknown');
    assert.equal(independent.local.evidenceScore, 1.5);
    assert.equal(independent.decision.category, 'suspicious');
    assert.equal(RISK_ASSESSMENT_LIMITS.suspiciousScoreThreshold, 1.5);
});

test('local indicators remain suspicious when VirusTotal finds no detections or is unavailable', () => {
    const localInput = {
        analysisStatus: 'completed',
        analyzers: [{
            analyzerId: 'static-threat',
            status: 'completed',
            findings: [makeFinding()]
        }]
    };
    const noDetections = assessFileRisk(localInput, makeReputation({}));
    const unavailable = assessFileRisk(localInput, {
        status: 'unavailable',
        verdict: 'unknown',
        counts: null,
        errorCode: 'upstream_timeout'
    });

    assert.equal(noDetections.decision.category, 'suspicious');
    assert.equal(unavailable.decision.category, 'suspicious');
    assert.equal(unavailable.local.findings.length, 1);
    assert.equal(unavailable.reputation.status, 'unavailable');
    assert.ok(unavailable.decision.reasons.some(reason => reason.code === 'virustotal_unavailable'));
});

test('VirusTotal positive detections cannot turn an incomplete local result into a clean result', () => {
    const incomplete = {
        analysisStatus: 'unsupported',
        analyzers: [{ analyzerId: 'static-threat', status: 'unsupported', findings: [] }]
    };
    const limitedDetection = assessFileRisk(incomplete, makeReputation({ malicious: 4 }));
    const consensus = assessFileRisk(incomplete, makeReputation({ malicious: 5 }));

    assert.equal(limitedDetection.decision.category, 'suspicious');
    assert.equal(consensus.decision.category, 'malicious');
    assert.equal(consensus.local.status, 'unsupported');
    assert.equal(consensus.reputation.verdict, 'malicious');
});

test('malformed provider data stays unavailable while malformed local findings remain inconclusive', () => {
    const invalidReputation = assessFileRisk({
        analysisStatus: 'completed',
        analyzers: []
    }, makeReputation({ malicious: -1 }));
    const invalidFinding = assessFileRisk({
        analysisStatus: 'completed',
        analyzers: [{
            analyzerId: 'static-threat',
            status: 'completed',
            findings: [{ ...makeFinding(), severity: 'unknown' }]
        }]
    });

    assert.equal(invalidReputation.reputation.status, 'unavailable');
    assert.equal(invalidReputation.decision.category, 'unknown');
    assert.equal(invalidFinding.local.status, 'partial');
    assert.equal(invalidFinding.decision.category, 'unknown');
});
