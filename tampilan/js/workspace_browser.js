/* =========================================================
   WORKSPACE_BROWSER.JS — Kasus tutorial aplikasi di browser laptop
   Dipanggil switchScenario() di game.js kalau skenario punya
   workspace.jenis === 'browser'.
   Kunci jawaban tetap di server:
     /inspect "properti" -> fakta file, tanpa vonis aman atau berbahaya
     /inspect "sumber"   -> asal unduhan, dikirim saat pemain melihat properti
     /inspect "hash"     -> kode file, dicocokkan sendiri oleh pemain
   Memakai dari common.js: escapeHTML.
   Dari game.js: currentScore, sessionRequest, withGameLock, setScore, tampilkanPenutupKasus.
   ========================================================= */
const WorkspaceBrowser = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const IKON_FILE = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
    const IKON_PUTAR = `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z"/></svg>`;

    const el = id => document.getElementById(id);
    const file = id => k.kasus.files.find(f => f.id === id);
    const versiResmi = f => k.w.situs.versi.find(v => v.file === f.shownName);
    const domainResmi = () => k.w.situs.alamat.split('/')[0];
    const inisial = nama => (/^[A-Za-z]/.test(nama) ? nama[0].toUpperCase() : '?');
    const tombol = (aksi, teks, jenis = 'ghost', id = '') =>
        `<button type="button" class="btn btn-${jenis}" data-aksi="${aksi}"${id ? ` data-id="${escapeHTML(id)}"` : ''}>${teks}</button>`;
    const potongKode = kode => (kode || '').match(/.{1,4}/g) || [];
    const kodeHTML = kode => potongKode(kode).map(g => `<span>${escapeHTML(g)}</span>`).join(' ');
    const harusMemilih = () => !!el('wbChannel');   // adegan akibat menunggu pilihan pemain
    const tunggu = ms => {
        const n = nomorMain;
        return new Promise(ok => setTimeout(() => { if (n === nomorMain) ok(); }, ms));
    };

    // ---------- Fokus keyboard ----------
    const fokus = pilih => { const b = el('wsLaptop').querySelector(pilih); if (b) b.focus({ preventScroll: true }); };
    const cariTombol = (aksi, id = '') => [...el('wsLaptop').querySelectorAll('[data-aksi]')]
        .find(b => b.dataset.aksi === aksi && (b.dataset.id || '') === id);
    const pulihkanFokus = kunci => { const b = kunci && cariTombol(kunci.aksi, kunci.id); if (b && !b.disabled) b.focus({ preventScroll: true }); };
    const fokusCadangan = () => { fokus('#wbUnduhan button:not(:disabled)'); if (!el('wsLaptop').contains(document.activeElement)) fokus('#wbJudul'); };

    // ---------------------------------------------------------
    // Mulai kasus
    // ---------------------------------------------------------
    function mulai(kasus, nomor, total) {
        nomorMain++;
        const w = kasus.workspace;
        k = {
            kasus, w,
            tab: 'video', lihatResmi: false,
            fileAktif: null, fokusLama: null,
            cek: Object.fromEntries(kasus.files.map(f => [f.id, { sumber: false, jenis: false, kode: false }])),
            komentar: [...w.video.komentar],
            desakan: (w.desakan || []).map(d => ({ ...d, terkirim: false })),
            diputuskanTanpaCek: 0, akhir: null,
            akibat: null   // null, 'berjalan', 'dihentikan', atau 'menyebar'
        };
        el('wsWaktu').textContent = w.waktu || '';
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('wsLabel').textContent = 'Laptop di rumah';
        el('wsPenutup').innerHTML = '';
        el('wsLaptop').className = 'laptop';
        el('wsLaptop').innerHTML = `
            <div class="browser-atas">
                <nav class="tab-baris" id="wbTab" aria-label="Tab browser"></nav>
                <p class="alamat-baris"><span class="ws-suara">Alamat halaman: </span><span id="wbAlamat"></span></p>
            </div>
            <div class="halaman" id="wbHalaman" tabindex="-1"></div>
            <div class="unduhan" id="wbUnduhan"></div>`;
        el('wsLaptop').onclick = e => {
            if (e.target.id === 'wbLembar') return harusMemilih() ? null : jalankan('tutup');   // klik di luar dialog
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        el('wsLaptop').onkeydown = e => {
            if (e.key === 'Escape' && el('wbLembar') && !harusMemilih()) { e.preventDefault(); tutupLembar(); }
        };
        gambarTab();
        gambarHalaman();
        gambarUnduhan();
    }

    // ---------------------------------------------------------
    // Menggambar layar
    // ---------------------------------------------------------
    function gambarTab() {
        const daftar = [['video', k.w.video.judul], ['situs', k.w.situs.nama]];
        el('wbTab').innerHTML = daftar.map(([id, judul]) => `
            <button type="button" class="tab ${k.tab === id ? 'aktif' : ''}" data-aksi="tab" data-id="${id}"
                ${k.tab === id ? 'aria-current="page"' : ''}>${escapeHTML(judul)}</button>`).join('');
        el('wbAlamat').textContent = k.tab === 'video' ? k.w.video.alamat : k.w.situs.alamat;
    }

    function gambarHalaman() {
        el('wbHalaman').innerHTML = k.tab === 'video' ? halamanVideo() : halamanSitus();
        el('wbHalaman').scrollTop = 0;
    }

    function halamanVideo() {
        const v = k.w.video;
        return `
            <div class="video-layar" role="img" aria-label="Cuplikan video tutorial, belum diputar">${IKON_PUTAR}</div>
            <h3 class="video-judul" id="wbJudul" tabindex="-1">${escapeHTML(v.judul)}</h3>
            <div class="video-channel">
                <span class="avatar" aria-hidden="true">${escapeHTML(inisial(v.channel))}</span>
                <span><strong>${escapeHTML(v.channel)}</strong><span>${escapeHTML(v.pelanggan)}</span></span>
            </div>
            <div class="video-deskripsi">
                <p class="video-info">${escapeHTML(v.ditonton)}</p>
                ${v.deskripsi.map(p => `<p>${escapeHTML(p)}</p>`).join('')}
                <button type="button" class="tautan" data-aksi="link">${escapeHTML(v.link.teks)}</button>
            </div>
            <div id="wbKomentar">${daftarKomentar()}</div>`;
    }

    function daftarKomentar() {
        return `
            <h4 class="komentar-judul">${k.komentar.length} komentar</h4>
            <ul class="komentar">${k.komentar.map(c => `
                <li class="${c.segar ? 'muncul' : ''}">
                    <span class="avatar" aria-hidden="true">${escapeHTML(inisial(c.nama))}</span>
                    <div><p><strong>${escapeHTML(c.nama)}</strong> <span>${escapeHTML(c.waktu)}</span></p><p>${escapeHTML(c.teks)}</p></div>
                </li>`).join('')}
            </ul>`;
    }

    function halamanSitus() {
        const s = k.w.situs;
        return `
            <div class="situs-kepala"><strong>${escapeHTML(s.nama)}</strong><span>${escapeHTML(s.tagline)}</span></div>
            <h3 id="wbJudul" tabindex="-1">Unduh ${escapeHTML(s.nama)}</h3>
            <div class="versi-daftar">${s.versi.map(v => `
                <section class="versi">
                    <h4>${escapeHTML(v.nama)}</h4>
                    <p class="versi-harga">${escapeHTML(v.harga)}</p>
                    <p>${escapeHTML(v.ket)}</p>
                    <dl class="fakta">
                        <div><dt>Nama file</dt><dd>${escapeHTML(v.file)}</dd></div>
                        <div><dt>Ukuran</dt><dd>${escapeHTML(v.ukuran)}</dd></div>
                        <div><dt>Kode file</dt><dd class="kode">${kodeHTML(v.kode)}</dd></div>
                    </dl>
                </section>`).join('')}
            </div>
            <p class="situs-catatan">${escapeHTML(s.catatan)}</p>`;
    }

    function ketFile(f) {
        if (!f.status) return f.size;
        return f.aksi === 'open' ? 'Sudah dipasang' : 'Dihapus';
    }

    // Adegan akibat dibiarkan selesai dulu sebelum kasus bisa ditutup
    const bolehSelesai = () => k.akhir &&
        !(k.kasus.files.some(f => f.status === 'INFECTED') && (!k.akibat || k.akibat === 'berjalan'));

    function gambarUnduhan() {
        if (bolehSelesai()) {
            el('wbUnduhan').innerHTML = `<p>Semua file sudah kamu putuskan.</p>${tombol('ringkasan', 'Lihat ringkasan kasus', 'primary')}`;
            el('wsSuara').textContent = 'Semua file sudah kamu putuskan. Tombol Lihat ringkasan kasus ada di bawah.';
            return;
        }
        el('wbUnduhan').innerHTML = `
            <h3 class="unduhan-judul">Unduhan</h3>
            <ul>${k.w.unduhan.map(u => {
                const f = file(u.file);
                return `<li><button type="button" class="unduhan-file" data-aksi="file" data-id="${escapeHTML(f.id)}" ${f.status ? 'disabled' : ''}>
                    ${IKON_FILE}<span>${escapeHTML(f.shownName)}<span>${escapeHTML(ketFile(f))}</span></span></button></li>`;
            }).join('')}
            </ul>`;
    }

    // ---------- Dialog (pilihan file, properti, kode, konfirmasi) ----------
    function bukaLembar(isi, asal) {
        tutupLembar(false);
        if (asal) k.fokusLama = asal;
        el('wsLaptop').insertAdjacentHTML('beforeend', `
            <div class="lembar-latar" id="wbLembar">
                <div class="lembar" role="dialog" aria-modal="true" aria-labelledby="wbLembarJudul">${isi}</div>
            </div>`);
        fokus('#wbLembar button');
    }

    function tutupLembar(pulihkan = true) {
        const l = el('wbLembar');
        if (!l) return;
        l.remove();
        if (!pulihkan) return;
        pulihkanFokus(k.fokusLama);
        // Tombol asalnya bisa sudah nonaktif (file sudah diputuskan)
        if (!el('wsLaptop').contains(document.activeElement)) fokusCadangan();
    }

    // ---------------------------------------------------------
    // Server: pemeriksaan dan keputusan
    // ---------------------------------------------------------
    async function periksa(idFile, alat) {
        const data = await sessionRequest('inspect', { file_id: idFile, tool: alat });
        if (data) file(idFile).inspected = true;
        return data;
    }

    async function putuskan(idFile, aksiFile) {
        const f = file(idFile);
        if (f.status) return null;
        const data = await sessionRequest('decide', { file_id: idFile, action: aksiFile });
        if (!data) return null;
        if (!f.inspected) k.diputuskanTanpaCek++;
        f.aksi = aksiFile;
        f.jebakan = data.is_malware;   // baru diketahui setelah diputuskan, dipakai penutup
        // nextScenario() di game.js mengecek f.status
        f.status = { malware_opened: 'INFECTED', false_alarm: 'FALSE_ALARM' }[data.outcome]
            || (aksiFile === 'open' ? 'OPENED_SAFE' : 'QUARANTINED_CORRECT');
        setScore(data.current_score);
        if (data.scenario_done) k.akhir = data;
        tutupLembar(false);
        gambarUnduhan();
        setelahKeputusan();
        return data;
    }

    function setelahKeputusan() {
        if (k.akhir) return;
        const sudah = k.kasus.files.filter(f => f.status).length;
        for (const d of k.desakan.filter(x => !x.terkirim && sudah >= x.setelah)) {
            d.terkirim = true;
            tunggu(1200).then(() => {
                k.komentar.unshift({ nama: d.dari, waktu: 'baru saja', teks: d.teks, segar: true });
                if (el('wbKomentar')) el('wbKomentar').innerHTML = daftarKomentar();
                k.komentar[0].segar = false;
                notif(`Komentar baru · ${d.dari}`, d.teks);
            });
        }
    }

    // ---------- Notifikasi di pojok laptop ----------
    async function notif(judul, teks) {
        const lama = el('wbNotif');
        if (lama) lama.remove();
        el('wsLaptop').insertAdjacentHTML('beforeend', `
            <div class="notif-laptop" id="wbNotif" role="status">
                <strong>${escapeHTML(judul)}</strong>${escapeHTML(teks)}
            </div>`);
        const ini = el('wbNotif');
        await tunggu(6000);
        ini.remove();
    }

    // ---------------------------------------------------------
    // Akibat pemasang palsu dijalankan (skor sudah dihitung server)
    // ---------------------------------------------------------
    const KOMENTAR_TEMAN = [
        ['Bayu', 'Wah makasih, gue unduh ya.'],
        ['Nadia', 'Udah gue bagiin ke grup kelas.'],
        ['Om Hendra', 'Ini aman kan? Om pasang di laptop kantor.'],
        ['Sinta', 'Mantap, akhirnya gratis!'],
        ['Raka', 'Udah kepasang, tapi nggak muncul apa-apa.']
    ];

    async function adeganAkibat() {
        k.akibat = 'berjalan';
        await tunggu(2500);
        notif('Tontonan', 'Ada yang masuk ke akunmu dari perangkat baru.');
        await tunggu(3500);
        if (el('wbNotif')) el('wbNotif').remove();   // jangan menutupi judul adegan
        let muncul = 1;
        // Hanya 2 terbaru supaya tombol pilihan tetap terlihat tanpa menggulir
        const daftar = () => `<li class="komentar-jumlah">${muncul} komentar</li>` + KOMENTAR_TEMAN.slice(0, muncul).reverse().slice(0, 2)
            .map(([nama, teks]) => `<li><strong>${nama}</strong><span>${teks}</span></li>`).join('');
        bukaLembar(`
            <h3 id="wbLembarJudul">Channel-mu mengunggah video yang tidak kamu buat</h3>
            <p>Video "${escapeHTML(k.w.video.judul)}" dengan link yang sama muncul di channel-mu. Teman-temanmu mulai berkomentar:</p>
            <ul class="komentar-teman" id="wbChannel">${daftar()}</ul>
            <div class="tombol-baris">${tombol('nanti-saja', 'Nanti aja')}${tombol('ganti-password', 'Ganti password dan keluarkan semua perangkat', 'primary')}</div>`);
        k.fokusLama = null;
        el('wsSuara').textContent = 'Channel-mu mengunggah video yang tidak kamu buat. Pilih: nanti aja, atau ganti password dan keluarkan semua perangkat.';
        while (k.akibat === 'berjalan' && muncul < KOMENTAR_TEMAN.length) {
            await tunggu(1800);
            if (k.akibat !== 'berjalan' || !el('wbChannel')) break;
            muncul++;
            el('wbChannel').innerHTML = daftar();
        }
    }

    async function ambilAsal(f) {
        if (!f.dari) {
            const data = await periksa(f.id, 'sumber');
            if (data) f.dari = data.source;
        }
        return f.dari;
    }

    // ---------------------------------------------------------
    // Penutup kasus
    // ---------------------------------------------------------
    async function penutup() {
        for (const f of k.kasus.files.filter(x => x.jebakan)) if (!await ambilAsal(f)) return;
        tutupLembar(false);
        const a = k.akhir;
        const kelompok = k.kasus.files.filter(f => f.jebakan).map(f => {
            const c = k.cek[f.id], v = versiResmi(f);
            // Blok kode yang berbeda ditunjukkan kalau pemain sudah melihat kodenya
            const beda = f.kode && v ? potongKode(f.kode).map((g, i) => [g, potongKode(v.kode)[i]]).filter(([x, y]) => x !== y) : [];
            return {
                judul: f.shownName,
                tanda: [
                    ['Link-nya dari situs resmi?', `Link di deskripsi mengarah ke ${f.dari}, sedangkan situs resminya ${domainResmi()}.`, c.sumber],
                    ['Kodenya sama dengan situs resmi?', beda.length
                        ? `Bagian tengahnya berbeda: ${beda.map(x => x[0]).join(' ')} di file, ${beda.map(x => x[1]).join(' ')} di situs resmi.`
                        : 'Kode file bisa dicocokkan dengan kode di halaman unduhan situs resmi.', c.kode],
                    ['Ada permintaan yang aneh?', 'Tutorialnya menyuruh mematikan antivirus dulu. Pemasang dari situs resmi tidak meminta itu.', null]
                ]
            };
        });
        const files = k.kasus.files;
        const jebakan = files.find(f => f.jebakan);
        const asliDihapus = files.filter(f => !f.jebakan && f.aksi === 'delete').length;
        const cerita = [a.ending];
        if (k.akibat === 'dihentikan') cerita.push('Kamu langsung mengganti password dan mengeluarkan semua perangkat, jadi video palsunya cepat hilang.');
        if (k.akibat === 'menyebar') cerita.push('Kamu menunda, jadi beberapa teman sempat memasang file dari videomu.');
        if (asliDihapus) cerita.push('Kamu juga menghapus pemasang resmi.');
        if (k.diputuskanTanpaCek) cerita.push(`${k.diputuskanTanpaCek} file kamu putuskan tanpa diperiksa.`);
        tampilkanPenutupKasus({
            judul: a.lesson_title, signs: a.signs,
            bukti: jebakan && {
                asli: ['Situs resmi aplikasinya', domainResmi()], palsu: ['Asal file dari link tutorial', jebakan.dari],
                ket: 'Link di deskripsi video tidak mengarah ke situs resminya.'
            },
            cerita, kelompok, tips: a.real_life_tip, berita: a.real_case
        });
    }

    // ---------------------------------------------------------
    // Semua tombol lewat sini
    // ---------------------------------------------------------
    const aksi = {
        tab(id) {
            if (id !== 'video' && id !== 'situs') return;
            k.tab = id;
            if (id === 'situs') k.lihatResmi = true;
            gambarTab();
            gambarHalaman();
            pulihkanFokus({ aksi: 'tab', id });
        },
        'ke-situs'() {
            tutupLembar(false);
            aksi.tab('situs');
            fokus('#wbJudul');
        },
        link() {
            const l = k.w.video.link;
            bukaLembar(`
                <h3 id="wbLembarJudul">Link ini sudah kamu buka tadi</h3>
                <p>Pemasang dari ${escapeHTML(l.teks)} sudah ada di Unduhan: ${escapeHTML(file(l.file).shownName)}.</p>
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`, { aksi: 'link' });
        },
        file(id) {
            k.fileAktif = id;
            bukaLembar(`
                <h3 id="wbLembarJudul">${escapeHTML(file(id).shownName)}</h3>
                <button type="button" class="pilihan" data-aksi="pasang">Pasang</button>
                <button type="button" class="pilihan" data-aksi="properti">Lihat properti</button>
                <button type="button" class="pilihan" data-aksi="kode">Cek kode file</button>
                <button type="button" class="pilihan" data-aksi="hapus">Hapus file</button>
                <button type="button" class="pilihan" data-aksi="tutup">Batal</button>`, { aksi: 'file', id });
        },
        tutup() { tutupLembar(); },
        async properti() {
            const f = file(k.fileAktif);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            k.cek[f.id].jenis = true;
            if (!await ambilAsal(f)) return;
            k.cek[f.id].sumber = true;
            const baris = d => d.map(([judul, isi]) => `<div><dt>${judul}</dt><dd>${escapeHTML(isi)}</dd></div>`).join('');
            bukaLembar(`
                <h3 id="wbLembarJudul">Properti</h3>
                <dl class="fakta">${baris([['Nama lengkap', b.real_name], ['Jenis', b.file_type], ['Ukuran', b.size],
                    ['Diunduh dari', f.dari]])}</dl>
                <details>
                    <summary>Detail teknis</summary>
                    <dl class="fakta">${baris([['Isi awal file', b.magic_bytes], ['Izin', b.permission]])}</dl>
                </details>
                <div class="tombol-baris">${tombol('file', 'Kembali', 'ghost', f.id)}${tombol('tutup', 'Tutup')}</div>`);
        },
        async kode() {
            const f = file(k.fileAktif);
            if (!f.kode) {
                const data = await periksa(f.id, 'hash');
                if (!data) return;
                f.kode = data.sha256;
            }
            k.cek[f.id].kode = true;
            const v = versiResmi(f);
            const banding = k.lihatResmi && v;
            const sel = potongKode(f.kode).map((g, i) =>
                `<span class="kode-sel"><span>${escapeHTML(g)}</span><span>${escapeHTML(potongKode(v && v.kode)[i] || '')}</span></span>`).join('');
            bukaLembar(`
                <h3 id="wbLembarJudul">Kode file ${escapeHTML(f.shownName)}</h3>
                ${banding ? `
                    <p>Baris atas: kode file ini. Baris bawah: kode ${escapeHTML(v.nama)} dari ${escapeHTML(domainResmi())}.</p>
                    <div class="kode-banding" aria-hidden="true">${sel}</div>
                    <dl class="fakta ws-suara">
                        <div><dt>Kode file ini</dt><dd>${potongKode(f.kode).join(' ')}</dd></div>
                        <div><dt>Kode dari situs resmi</dt><dd>${potongKode(v.kode).join(' ')}</dd></div>
                    </dl>` : `
                    <dl class="fakta"><div><dt>Kode file ini</dt><dd class="kode">${kodeHTML(f.kode)}</dd></div></dl>
                    <p>Kode resminya ada di halaman unduhan ${escapeHTML(domainResmi())}.</p>`}
                <details>
                    <summary>Detail teknis</summary>
                    <p>Kode ini dihitung dengan SHA-256 dari seluruh isi file. Kalau isinya diubah sedikit saja, kodenya ikut berubah.</p>
                </details>
                <div class="tombol-baris">${banding ? '' : tombol('ke-situs', 'Buka situs resmi')}${tombol('file', 'Kembali', 'ghost', f.id)}${tombol('tutup', 'Tutup')}</div>`);
        },
        async pasang() {
            const f = file(k.fileAktif);
            const data = await putuskan(f.id, 'open');
            if (!data) return;
            const isi = data.outcome === 'malware_opened'
                ? '<p>Pemasangan selesai, tapi tidak ada ikon aplikasi baru yang muncul.</p>'
                : '<p>Pemasangan selesai. Ikon aplikasinya muncul di layar utama dan bisa dibuka.</p>';
            bukaLembar(`<h3 id="wbLembarJudul">${escapeHTML(f.shownName)}</h3>${isi}
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            if (data.outcome === 'malware_opened' && !k.akibat) adeganAkibat();   // tidak ditunggu
        },
        'ganti-password'() {
            k.akibat = 'dihentikan';
            bukaLembar(`
                <h3 id="wbLembarJudul">Akunmu kembali aman</h3>
                <p>Password diganti dan semua perangkat lain dikeluarkan. Video palsu di channel-mu kamu hapus, lalu kamu kabari teman yang sempat berkomentar supaya tidak memasang filenya.</p>
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            gambarUnduhan();
        },
        async 'nanti-saja'() {
            k.akibat = 'menyebar';
            tutupLembar();
            await tunggu(2500);
            bukaLembar(`
                <h3 id="wbLembarJudul">Pesan dari Bayu</h3>
                <p>"Laptopku jadi aneh habis pasang dari link di videomu. Semua akunku minta login ulang. Kamu kenapa upload itu?"</p>
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            el('wsSuara').textContent = 'Pesan dari Bayu: laptopnya jadi aneh habis memasang dari link di videomu.';
            gambarUnduhan();
        },
        hapus() {
            bukaLembar(`
                <h3 id="wbLembarJudul">Hapus file ini?</h3>
                <p>File dihapus dari folder Unduhan dan tidak bisa dikembalikan.</p>
                <div class="tombol-baris">${tombol('file', 'Batal', 'ghost', k.fileAktif)}${tombol('hapus-ya', 'Hapus', 'primary')}</div>`);
        },
        async 'hapus-ya'() {
            if (await putuskan(k.fileAktif, 'delete')) {
                el('wsSuara').textContent = 'File dihapus.';
                fokusCadangan();
            }
        },
        ringkasan() { return penutup(); }
    };

    function jalankan(nama, id) {
        if (aksi[nama]) withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();
