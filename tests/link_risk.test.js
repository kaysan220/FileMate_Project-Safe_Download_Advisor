const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const inspectorSource = fs.readFileSync(
    path.join(root, 'tampilan', 'js', 'inspector.js'),
    'utf8'
);
const context = vm.createContext({
    URL,
    document: { addEventListener() {} }
});

vm.runInContext(`${inspectorSource}
globalThis.__linkTestApi = {
    brands: DAFTAR_MEREK,
    clean: rapikanLink,
    similarity: cekMirip,
    score: nilaiRisikoLink,
    reputation: terapkanReputasiLink,
    level: hitungLevelLink
};`, context, { filename: 'inspector.js' });

const api = context.__linkTestApi;

test('keeps the browser brand list synchronized with the fixture', () => {
    const fixture = JSON.parse(fs.readFileSync(
        path.join(root, 'data', 'uji', 'merek.json'),
        'utf8'
    ));

    assert.equal(fixture.length, 15);
    assert.deepEqual(Array.from(api.brands), fixture);
});

test('scores every link risk fixture row through the production functions', () => {
    const cases = JSON.parse(fs.readFileSync(
        path.join(root, 'data', 'uji', 'cek_link.json'),
        'utf8'
    ));

    for (const row of cases) {
        const parsed = api.clean(row.link);
        assert.ok(parsed, row.id);
        const dasar = api.score(parsed, {
            asal: '',
            minta: [],
            desakan: row.desakan
        });
        const hasil = api.level(api.reputation(dasar, row.reputasi));

        assert.equal(hasil.skor, row.harapan.skor, row.id);
        assert.equal(hasil.level.toUpperCase(), row.harapan.kategori, row.id);
    }
});

test('recognizes every official domain before testing brand similarity', () => {
    for (const domain of api.brands) {
        const hasil = api.similarity(domain);
        assert.equal(hasil.resmi, domain, domain);
        assert.equal(hasil.mirip, undefined, domain);
    }
});

test('a null domain age does not add risk', () => {
    const parsed = api.clean('https://tokobuku.example');
    const dasar = api.level(api.score(parsed, {
        asal: '',
        minta: [],
        desakan: []
    }));
    const tanpaUmur = api.level(api.reputation(
        dasar,
        { dilaporkan: false, umurHari: null }
    ));

    assert.equal(tanpaUmur.tanda.find(item => item.nama === 'Umur domain').status, 'belum');
    assert.equal(tanpaUmur.skor, dasar.skor);
});

test('omits query and fragment from link output used for scoring', () => {
    const parsed = api.clean('https://tokobuku.example/cek?token=rahasia#bagian');
    const hasil = api.score(parsed, { asal: '', minta: [], desakan: [] });

    assert.equal(parsed.dibuang, true);
    assert.equal(parsed.path, '/cek');
    assert.equal(parsed.tampil, 'tokobuku.example/cek');
    assert.doesNotMatch(JSON.stringify(hasil), /token|rahasia|bagian/);
});

test('rejects text that is not a link', () => {
    assert.equal(api.clean('ini hanya teks biasa'), null);
});
