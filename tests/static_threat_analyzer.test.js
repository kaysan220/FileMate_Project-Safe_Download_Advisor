const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname, '..', 'tampilan', 'js', 'static_threat_analyzer.js'),
    'utf8'
);
const context = vm.createContext({});
vm.runInContext(
    `${source}\nglobalThis.__staticThreatTestApi = { analyzeStaticThreats, STATIC_THREAT_ANALYZER_LIMITS };`,
    context,
    { filename: 'static_threat_analyzer.js' }
);
const { analyzeStaticThreats, STATIC_THREAT_ANALYZER_LIMITS } = context.__staticThreatTestApi;

function makePEAnalysis(overrides = {}) {
    return {
        status: 'completed',
        peStatus: 'valid',
        detected_type: 'application/vnd.microsoft.portable-executable',
        sections: [
            { name: '.text', characteristics: 0x60000020 }
        ],
        imports: {
            status: 'available',
            libraries: [{ name: 'KERNEL32.dll', symbols: ['CreateFileW'] }],
            symbolCount: 1
        },
        ...overrides
    };
}

test('does not raise a threat indicator for ordinary imports and non-writable code sections', () => {
    const result = analyzeStaticThreats(makePEAnalysis());

    assert.equal(result.status, 'completed');
    assert.deepEqual(Array.from(result.findings), []);
    assert.equal(Object.prototype.hasOwnProperty.call(result, 'isMalware'), false);
});

test('reports writable-executable PE sections as a low-severity, medium-confidence indicator', () => {
    const result = analyzeStaticThreats(makePEAnalysis({
        sections: [
            { name: '.text', characteristics: 0x60000020 },
            { name: '.datax', characteristics: 0xE0000020 }
        ]
    }));

    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].indicator, 'writable_executable_section');
    assert.equal(result.findings[0].severity, 'low');
    assert.equal(result.findings[0].confidence, 'medium');
    assert.equal(result.findings[0].evidence[0].section, '.datax');
});

test('requires a related set of process-access, remote-write, and thread APIs', () => {
    const incompleteImports = makePEAnalysis({
        imports: {
            status: 'available',
            libraries: [{
                name: 'KERNEL32.dll',
                symbols: ['OpenProcess', 'VirtualAllocEx', 'WriteProcessMemory']
            }],
            symbolCount: 3
        }
    });
    const fullApiSet = makePEAnalysis({
        imports: {
            status: 'available',
            libraries: [{
                name: 'KERNEL32.dll',
                symbols: ['OpenProcess', 'VirtualAllocEx', 'WriteProcessMemory', 'CreateRemoteThread']
            }],
            symbolCount: 4
        }
    });

    assert.deepEqual(Array.from(analyzeStaticThreats(incompleteImports).findings), []);
    const result = analyzeStaticThreats(fullApiSet);
    assert.equal(result.status, 'completed');
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].indicator, 'remote_process_injection_api_set');
    assert.equal(result.findings[0].severity, 'medium');
    assert.equal(result.findings[0].confidence, 'medium');
    assert.equal(result.findings[0].evidence.length, 4);
});

test('keeps positive static evidence when PE import analysis is partial', () => {
    const result = analyzeStaticThreats(makePEAnalysis({
        status: 'partial',
        imports: {
            status: 'partial',
            libraries: [{
                name: 'KERNEL32.dll',
                symbols: ['OpenProcess', 'VirtualAllocEx', 'WriteProcessMemory', 'NtCreateThreadEx']
            }],
            symbolCount: 4
        }
    }));

    assert.equal(result.status, 'partial');
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].indicator, 'remote_process_injection_api_set');
});

test('marks ordinal or omitted import names as partial instead of claiming a clean check', () => {
    const ordinalImports = makePEAnalysis({
        imports: {
            status: 'available',
            libraries: [{ name: 'KERNEL32.dll', symbolCount: 2, symbols: ['#17'] }],
            symbolCount: 2
        }
    });
    const omittedNames = makePEAnalysis({
        imports: {
            status: 'available',
            libraries: [{ name: 'KERNEL32.dll', symbolCount: 8, symbols: ['CreateFileW'] }],
            symbolCount: 8
        }
    });

    assert.equal(analyzeStaticThreats(ordinalImports).status, 'partial');
    assert.equal(analyzeStaticThreats(omittedNames).status, 'partial');
});

test('returns unsupported for non-PE formats and bounds emitted evidence', () => {
    const nonPE = analyzeStaticThreats(null, { detected_type: 'image/png' });
    const truncatedMZ = analyzeStaticThreats({
        status: 'partial',
        peStatus: 'truncated',
        detected_type: null,
        sections: [],
        imports: { status: 'not_checked', libraries: [] }
    }, { detected_type: 'application/x-dosexec' });
    const manySections = makePEAnalysis({
        sections: Array.from({ length: 40 }, (_, index) => ({
            name: `.x${index}`,
            characteristics: 0xE0000020
        }))
    });
    const bounded = analyzeStaticThreats(manySections);

    assert.equal(nonPE.status, 'unsupported');
    assert.equal(nonPE.findings.length, 0);
    assert.equal(truncatedMZ.status, 'partial');
    assert.equal(bounded.findings[0].evidence.length, STATIC_THREAT_ANALYZER_LIMITS.maxEvidencePerFinding);
});

test('preserves partial non-PE findings without converting them into a clean result', () => {
    const formatAnalysis = {
        status: 'partial',
        findings: [{
            id: 'pdf.javascript_action_marker',
            indicator: 'pdf_javascript_action_marker',
            severity: 'low',
            confidence: 'medium',
            evidence: [{ kind: 'pdf_name_token', name: '/JavaScript' }]
        }],
        errors: []
    };
    const result = analyzeStaticThreats(
        null,
        { detected_type: 'application/pdf' },
        formatAnalysis
    );

    assert.equal(result.status, 'partial');
    assert.equal(result.findings[0].indicator, 'pdf_javascript_action_marker');
    assert.equal(result.findings[0].evidence[0].name, '/JavaScript');
});

test('returns explicit error when PE analysis is required but missing', () => {
    const result = analyzeStaticThreats(null, { candidate_type: 'application/x-dosexec' });

    assert.equal(result.status, 'error');
    assert.equal(result.errors[0].code, 'PE_ANALYSIS_REQUIRED');
});
