const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const apiSource = fs.readFileSync(
    path.join(root, 'tampilan', 'js', 'api.js'),
    'utf8'
);
const inspectorSource = fs.readFileSync(
    path.join(root, 'tampilan', 'js', 'inspector.js'),
    'utf8'
);
let serverData;
const requests = [];
const context = vm.createContext({
    URL,
    document: { addEventListener() {} },
    fetch: async (url, options) => {
        requests.push({ url, options });
        return {
            ok: true,
            status: 200,
            json: async () => ({ status: 'ok', data: serverData })
        };
    }
});

vm.runInContext(apiSource, context, { filename: 'api.js' });
vm.runInContext(`${inspectorSource}
globalThis.__linkApi = {
    clean: rapikanLink,
    score: nilaiRisikoLink,
    reputation: terapkanReputasiLink,
    level: hitungLevelLink
};`, context, { filename: 'inspector.js' });

test('posts only the cleaned host and path and scores reputation responses like the fixture', async () => {
    const cases = JSON.parse(fs.readFileSync(
        path.join(root, 'data', 'uji', 'cek_link.json'),
        'utf8'
    ));
    const api = context.__linkApi;

    for (const row of cases) {
        const parsed = api.clean(`${row.link}?token=private-value#private-fragment`);
        assert.ok(parsed, row.id);
        serverData = {
            dilaporkan: row.reputasi.dilaporkan,
            umurHari: row.reputasi.umurHari,
            umurKet: 'Tanggal pendaftaran: 2020-01-01',
            sumber: [
                {
                    nama: 'Daftar phishing (URLhaus dan OpenPhish)',
                    hasil: row.reputasi.dilaporkan ? 'Tercatat di daftar phishing.' : 'Belum tercatat.',
                    status: row.reputasi.dilaporkan ? 'bahaya' : 'belum'
                },
                {
                    nama: 'Umur domain (RDAP)',
                    hasil: 'Tanggal pendaftaran tersedia.',
                    status: row.reputasi.umurHari === null
                        ? 'belum'
                        : row.reputasi.umurHari < 30 ? 'bahaya' : 'aman'
                }
            ]
        };

        const result = await context.cekLanjut('reputasi-link', {
            host: parsed.host,
            path: parsed.path
        });
        const request = requests[requests.length - 1];
        const posted = JSON.parse(request.options.body);
        const dasar = api.level(api.score(parsed, {
            asal: '',
            minta: [],
            desakan: row.desakan
        }));
        const nilai = api.level(api.reputation(dasar, result.data));

        assert.equal(result.ok, true, row.id);
        assert.equal(request.url, '/api/cek/reputasi-link');
        assert.deepEqual(posted, { host: parsed.host, path: parsed.path });
        assert.doesNotMatch(request.options.body, /private-value|private-fragment/);
        assert.equal(nilai.skor, row.harapan.skor, row.id);
        assert.equal(nilai.level.toUpperCase(), row.harapan.kategori, row.id);
    }
});
