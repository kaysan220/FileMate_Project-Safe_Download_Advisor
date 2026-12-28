// Laptop di kamar; Properti dihitung cek jenis, Bandingkan kode dihitung cek checksum.
const WorkspaceBrowser = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const T = () => TAMPILAN_UI.kamar;
    const ASET = '../tampilan/aset/peta/';
    const APP = ['editor', 'browser', 'file', 'download'];
    const IKON = {
        editor: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#E0A24F"/><rect x="5" y="6.5" width="10" height="7.5" rx="1" fill="#fff" transform="rotate(12 10 10)"/></svg>',
        browser: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#2F7FD1"/><circle cx="10" cy="10" r="6" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M10 4v12M4 10h12" stroke="#fff" stroke-width="1.2"/></svg>',
        file: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#3C4C5E"/><rect x="3.8" y="5.8" width="5.8" height="2.5" rx="0.8" fill="#fff"/><rect x="3.8" y="7.5" width="12.5" height="7.5" rx="1.2" fill="#fff"/></svg>',
        download: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M6 9l4 4 4-4M4 16h12" fill="none" stroke="#E8EEF2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };

    const el = id => document.getElementById(id);
    const layar = () => el('wsLayar');
    const file = id => k.kasus.files.find(f => f.id === id);
    const domain = alamat => alamat.split('/')[0];
    const domainResmi = () => domain(k.w.situs.alamat);
    const versiResmi = f => k.w.situs.versi.find(v => v.file === f.shownName);
    // Asal unduhan disembunyikan sampai dicek, jadi pemasang Pro dikenali dari versi berbayar di situs
    const versiBerbayar = () => k.w.situs.versi.find(v => !/gratis/i.test(v.harga)) || k.w.situs.versi[k.w.situs.versi.length - 1];
    const fileLuar = () => k.kasus.files.find(f => f.shownName === (versiBerbayar() || {}).file);
    const tombol = (aksi, teks, kelas = '', id = '') =>
        `<button type="button" class="${kelas}" data-aksi="${aksi}"${id !== '' ? ` data-id="${escapeHTML(String(id))}"` : ''}>${teks}</button>`;
    const tunggu = ms => {
        const n = nomorMain;
        return new Promise(ok => setTimeout(() => { if (n === nomorMain) ok(); }, ms));
    };
    const suara = teks => { el('wsSuara').textContent = teks; };
    const fokus = pilih => { const b = layar().querySelector(pilih); if (b) b.focus({ preventScroll: true }); };
    const kunciFokus = () => {
        const f = document.activeElement;
        return f && layar().contains(f) && f.dataset.aksi ? { aksi: f.dataset.aksi, id: f.dataset.id || '' } : null;
    };
    const pulihkanFokus = kunci => {
        if (!kunci) return;
        const b = [...layar().querySelectorAll('[data-aksi]')].find(x => x.dataset.aksi === kunci.aksi && (x.dataset.id || '') === kunci.id);
        if (b && !b.disabled) b.focus({ preventScroll: true });
    };

    // Mulai kasus
    function mulai(kasus, nomor, total) {
        nomorMain++;
        k = {
            kasus, w: kasus.workspace,
            app: 'editor', promo: 'awal', ekspor: null, langganan: false, gratisTerpasang: false,
            diunduh: new Set(), temanMuncul: false,
            halaman: { jenis: 'baru' }, riwayat: [],
            video: { langkah: 0, jalan: false },
            desakan: (kasus.workspace.desakan || [])[0] || null, desakanMuncul: false,
            menu: null, terminal: [],
            cek: Object.fromEntries(kasus.files.map(f => [f.id, { sumber: false, jenis: false, kode: false }])),
            catatan: Peta.temuan(),
            akibat: null, akhir: null, selesai: false
        };
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('workspacePanel').classList.add('ws-baru');
        aturLatar('kerja-browser');
        // Laptop digambar lagi di atas lapisan fokus, sama seperti urutan layer di Figma
        const lp = TAMPILAN_UI.tempat.browser.gambar.find(g => g.src === 'laptop.svg');
        const [x, y, w, h] = lp.kotak;
        layar().innerHTML = `
            <div class="kz rz">
                <div class="rz-dunia">${Peta.adegan('browser', k.kasus)}</div>
                <div class="kz-fokus"></div>
                <div class="rz-dunia" aria-hidden="true"><img class="rz-laptop" src="${ASET}laptop.svg" alt=""
                    style="left:${x / 9.6}%;top:${y / 5.4}%;width:${w / 9.6}%;height:${h / 5.4}%"></div>
                <section class="rz-layar" id="rzLayar" aria-label="Layar laptop">
                    <div class="rz-isi" id="rzIsi"></div>
                    <nav class="kz-taskbar rz-taskbar" id="rzTaskbar" aria-label="Aplikasi"></nav>
                </section>
                <aside class="kz-catatan" aria-labelledby="rzCatatanJudul">
                    <h2 id="rzCatatanJudul">${escapeHTML(k.w.catatanJudul)}</h2>
                    <ul id="rzCatatan" aria-live="polite"></ul>
                    ${tombol('keluar', escapeHTML(k.w.keluar), 'btn btn-primary kz-keluar')}
                </aside>
            </div>`;
        layar().onclick = e => {
            if (e.target.closest('[data-tutup-ov]') && !e.target.closest('.kz-ov')) return tutupOv();
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        layar().onkeydown = e => {
            if (e.key !== 'Escape') return;
            if (el('rzOv')) { e.preventDefault(); tutupOv(); }
            else if (k.menu) { e.preventDefault(); const id = k.menu; k.menu = null; gambar(); fokus(`[data-aksi="baris"][data-id="${id}"]`); }
        };
        gambar();
    }

    // Menggambar layar laptop
    function gambar() {
        const ingat = kunciFokus();
        el('rzTaskbar').innerHTML = APP.map(a => `<button type="button" data-aksi="app" data-id="${a}"
            ${a === k.app ? 'aria-current="page"' : ''} ${k.akibat || a === 'file' ? 'disabled' : ''}>${IKON[a]}<span>${escapeHTML(T().app[a])}</span></button>`).join('');
        el('rzLayar').classList.toggle('terang', !k.akibat && ['browser', 'download'].includes(k.app));
        el('rzIsi').innerHTML = k.akibat ? gambarAkibat()
            : k.app === 'browser' ? gambarBrowser()
            : k.app === 'download' ? gambarDownload()
            : gambarEditor();
        gambarCatatan();
        pulihkanFokus(ingat);
    }

    function gambarCatatan() {
        el('rzCatatan').innerHTML = k.catatan.length
            ? k.catatan.map(c => `<li>${Peta.namaFile(c)}</li>`).join('')
            : `<li class="kz-kosong">${escapeHTML(k.w.catatanKosong)}</li>`;
    }

    function catat(teks) {
        if (k.catatan.includes(teks)) return;
        k.catatan.push(teks);
        gambarCatatan();
    }

    const semuaDiputuskan = () => k.kasus.files.every(f => f.status);

    // Sesudah langganan cukup status; sesudah semua file diputuskan, langganan tidak ditawarkan lagi
    function aksiLangganan(label) {
        if (k.langganan) return `<p class="rz-sudah-langganan" role="status">${escapeHTML(k.w.sudahLangganan)}</p>`;
        return semuaDiputuskan() ? '' : tombol('langganan', escapeHTML(label), 'kz-pil utama');
    }

    function gambarEditor() {
        const e = k.w.editor;
        const pro = versiBerbayar();
        const gratis = k.w.situs.versi.find(v => v !== pro);
        const judul = k.langganan ? pro.nama : k.gratisTerpasang && gratis ? gratis.nama : e.judul;
        const label = { terkunci: e.terkunci, diekspor: e.diekspor, pro: e.langganan }[k.ekspor];
        // Promo kedua muncul saat ekspor masih terkunci, dengan pilihan mencari cara lain
        const lain = k.promo === 'lagi'
            ? tombol('cari-lain', escapeHTML(k.w.promo.cariCaraLain), 'kz-pil')
            : tombol('nanti', escapeHTML(k.w.promo.nanti), 'kz-pil');
        const promo = k.promo && !semuaDiputuskan() ? `
            <div class="rz-promo" role="dialog" aria-labelledby="rzPromoJudul">
                <h3 id="rzPromoJudul">${escapeHTML(k.w.promo.judul)}</h3>
                <p>${escapeHTML(T().promo.teks(pro.nama, pro.harga))}</p>
                <div class="rz-promo-aksi">${tombol('langganan', escapeHTML(k.w.promo.ya), 'kz-pil utama')}${lain}</div>
            </div>` : '';
        return `<div class="rz-editor">
            <p class="rz-editor-judul">${escapeHTML(judul)}</p>
            <div class="rz-pratinjau"><span class="rz-segitiga" aria-hidden="true"></span><span class="rz-merek">${escapeHTML(e.merek)}</span></div>
            <div class="rz-panel">
                <ul>${e.menu.map(m => `<li>${escapeHTML(m)}</li>`).join('')}</ul>
                ${tombol('ekspor', escapeHTML(e.ekspor), 'rz-ekspor')}
                ${label ? `<p class="rz-label ${k.ekspor === 'terkunci' ? 'kunci' : ''}" role="status">${escapeHTML(label)}</p>` : ''}
            </div>
            <div class="rz-klip" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <div class="rz-garis-waktu" aria-hidden="true"></div>
            ${promo}
        </div>`;
    }

    // Browser
    function gambarBrowser() {
        const h = k.halaman;
        const v = k.w.video;
        const info = {
            baru: [k.w.tabBaru, ''],
            hasil: [h.q, `${k.w.pencarian.alamat}/?q=${(h.q || '').replace(/ /g, '+')}`],
            video: [v.judul, v.alamat],
            situs: [`${k.w.situs.nama} · Unduh`, k.w.situs.alamat]
        }[h.jenis];
        const isi = { baru: halamanBaru, hasil: halamanHasil, video: halamanVideo, situs: halamanSitus }[h.jenis]();
        return `<div class="rz-browser">
            <div class="rz-tab-baris">
                ${k.riwayat.length ? `<button type="button" class="rz-kembali" data-aksi="kembali" aria-label="${escapeHTML(k.w.kembali)}">‹</button>` : ''}
                <span class="rz-tab">${escapeHTML(info[0])}</span>
            </div>
            <p class="rz-alamat">${info[1] ? `<span class="ws-suara">Alamat halaman: </span>${escapeHTML(info[1])}` : `<span class="rz-samar">${escapeHTML(k.w.cari)}</span>`}</p>
            <div class="rz-halaman" id="rzHalaman">${isi}</div>
        </div>`;
    }

    function halamanBaru() {
        return `<div class="rz-cari">
            <div class="rz-cari-kotak" aria-hidden="true"><i></i></div>
            <ul class="rz-saran">${k.w.pencarian.saran.map((q, i) => `<li>${tombol('cari', `<span aria-hidden="true">⌕</span>${escapeHTML(q)}`, '', i)}</li>`).join('')}</ul>
        </div>`;
    }

    function halamanHasil() {
        const h = k.w.pencarian, v = k.w.video;
        return `<p class="rz-jumlah">${escapeHTML(h.jumlah)}</p>
            <ul class="rz-hasil">
                <li class="dengan-gambar"><span class="rz-thumb" aria-hidden="true"><i></i></span><div>
                    <small>${escapeHTML(domain(v.alamat))} · ${escapeHTML(v.channel)}</small>
                    ${tombol('buka-hasil', escapeHTML(v.judul), 'rz-judul-hasil', 'video')}
                    <span>${escapeHTML(h.video)}</span></div></li>
                <li><small>${escapeHTML(domainResmi())}</small>
                    ${tombol('buka-hasil', escapeHTML(h.resmi.judul), 'rz-judul-hasil', 'situs')}
                    <span>${escapeHTML(h.resmi.ket)}</span></li>
                <li><small>${escapeHTML(h.lain.alamat)}</small>
                    ${tombol('buka-hasil', escapeHTML(h.lain.judul), 'rz-judul-hasil', 'lain')}
                    <span>${escapeHTML(h.lain.ket)}</span></li>
            </ul>`;
    }

    function langkahVideo() {
        return k.w.video.deskripsi.filter(d => /^\d+\./.test(d)).map(d => d.replace(/^\d+\.\s*/, ''));
    }

    function halamanVideo() {
        const v = k.w.video;
        const langkah = langkahVideo();
        const n = k.video.langkah;
        const pemutar = n ? `
            <div class="rz-tayang">
                <div class="rz-tayang-kartu" aria-hidden="true"><p>${escapeHTML(v.layar[0])}</p><strong>${escapeHTML(v.layar[1])}</strong><span>${escapeHTML(v.layar[2])}</span></div>
                <p class="rz-teks-video" role="status">${escapeHTML(`${T().video.langkah(n)} · ${langkah[n - 1] || ''}`)}</p>
                <i class="rz-progres" style="width:${Math.round(n / langkah.length * 100)}%" aria-hidden="true"></i>
            </div>`
            : `<div class="rz-poster"><strong>${escapeHTML(v.poster[0])}</strong><span>${escapeHTML(v.poster[1])}</span>
                <button type="button" class="rz-putar" data-aksi="putar" aria-label="${escapeHTML(v.putar)}"><i aria-hidden="true"></i></button></div>`;
        const d = k.desakan;
        const desakan = k.desakanMuncul && d ? `
            <div class="rz-desakan" role="status"><span class="rz-ikon-pesan" aria-hidden="true"></span>
                <p><small>${escapeHTML(d.dari)} · ${escapeHTML(v.baruSaja)}</small><strong>${escapeHTML(d.teks)}</strong></p></div>` : '';
        return `<div class="rz-video">
            <div class="rz-video-kiri">
                <div class="rz-pemutar">${pemutar}</div>
                <h3 class="rz-video-judul">${escapeHTML(v.judul)}</h3>
                <div class="rz-channel"><span class="rz-avatar" aria-hidden="true"></span>
                    <p><strong>${escapeHTML(v.channel)}</strong><span>${escapeHTML(v.pelanggan)}</span></p>
                    <span class="rz-subscribe" aria-hidden="true">${escapeHTML(v.subscribe)}</span></div>
            </div>
            <div class="rz-video-kanan">
                <div class="rz-deskripsi">
                    ${desakan}
                    <p class="rz-ditonton">${escapeHTML(v.ditonton)}</p>
                    ${v.deskripsi.map(t => `<p>${escapeHTML(t)}</p>`).join('')}
                    ${tombol('link', escapeHTML(v.link.teks), 'rz-link')}
                </div>
                <h3 class="rz-komentar-judul">${escapeHTML(T().video.komentar(v.komentar.length))}</h3>
                <ul class="rz-komentar">${v.komentar.map(c => `<li><span class="rz-avatar kecil" aria-hidden="true"></span>
                    <p><small>${escapeHTML(c.nama)} · ${escapeHTML(c.waktu)}</small>${escapeHTML(c.teks)}</p></li>`).join('')}</ul>
            </div>
        </div>`;
    }

    function kodeDuaBaris(kode) {
        const tengah = Math.ceil(kode.length / 2);
        return `${escapeHTML(kode.slice(0, tengah))}<br>${escapeHTML(kode.slice(tengah))}`;
    }

    function halamanSitus() {
        const s = k.w.situs;
        const luar = fileLuar();
        return `<div class="rz-situs">
            <h3>${escapeHTML(s.nama)}</h3>
            <p class="rz-tagline">${escapeHTML(s.tagline)}</p>
            <div class="rz-versi">${s.versi.map((v, i) => {
                const berbayar = luar && v.file === luar.shownName;
                return `<section class="rz-kartu-versi" aria-labelledby="rzVersi${i}">
                    <h4 id="rzVersi${i}">${escapeHTML(v.nama)}</h4>
                    <p class="rz-harga">${escapeHTML(v.harga)}</p>
                    <p class="rz-ket">${escapeHTML(v.ket)}</p>
                    <p class="rz-file">${escapeHTML(v.file)} · ${escapeHTML(v.ukuran)}</p>
                    <p class="rz-kode"><small>${escapeHTML(s.kode)}:</small>${kodeDuaBaris(v.kode)}</p>
                    <div class="rz-versi-aksi">
                        ${berbayar ? aksiLangganan(s.langganan) : tombol('unduh-situs', escapeHTML(s.unduh), 'kz-pil utama', i)}
                        ${tombol('salin', escapeHTML(s.salin), 'kz-pil', i)}
                    </div>
                </section>`;
            }).join('')}</div>
            <p class="rz-catatan-situs">${escapeHTML(s.catatan)}</p>
        </div>`;
    }

    // Download
    function gambarDownload() {
        const d = k.w.download;
        const unduhan = k.w.unduhan.filter(u => k.diunduh.has(u.file));
        const baris = unduhan.map(u => {
            const f = file(u.file);
            if (!f) return '';
            const status = !f.status ? '' : f.status === 'TIDAK_DIPAKAI' ? d.tidakDipakai : f.aksi === 'delete' ? d.dihapus : d.dijalankan;
            const menu = k.menu === f.id && !f.status ? `
                <ul class="rz-menu-file" aria-label="${escapeHTML(f.shownName)}">
                    <li>${tombol('jalan', escapeHTML(d.menu.jalankan), '', f.id)}</li>
                    <li>${tombol('properti', escapeHTML(d.menu.properti), '', f.id)}</li>
                    <li>${tombol('terminal', escapeHTML(d.menu.terminal), '', f.id)}</li>
                    <li>${tombol('hapus', escapeHTML(d.menu.hapus), 'bahaya', f.id)}</li>
                </ul>` : '';
            return `<li class="${k.menu === f.id ? 'aktif' : ''} ${status ? 'selesai' : ''}">
                ${status
                    ? `<span class="rz-nama">${escapeHTML(f.shownName)}</span><span>${escapeHTML(status)}</span><span>${escapeHTML(f.asal || '')}</span>`
                    : `<button type="button" class="rz-baris" data-aksi="baris" data-id="${escapeHTML(f.id)}" aria-expanded="${k.menu === f.id}">
                        <span class="rz-nama">${escapeHTML(f.shownName)}</span><span>${escapeHTML(f.size || '')}</span><span class="${f.asal ? '' : 'rz-belum'}">${escapeHTML(f.asal || d.belumDicek)}</span></button>`}
                ${menu}</li>`;
        }).join('');
        const terminal = k.terminal.length ? `
            <div class="rz-terminal" aria-live="polite">
                <h3>${escapeHTML(d.terminal)}</h3>
                ${k.terminal.map(t => `<p class="rz-perintah">~/Downloads$ sha256sum ${escapeHTML(t.nama)}</p><p>${escapeHTML(t.kode)}  ${escapeHTML(t.nama)}</p>`).join('')}
            </div>` : '';
        return `<div class="rz-download">
            <h2 class="rz-judul-app">${escapeHTML(d.judul)}</h2>
            ${unduhan.length ? `<p class="rz-kolom" aria-hidden="true">${d.kolom.map(c => `<span>${escapeHTML(c)}</span>`).join('')}</p>
            <ul class="rz-file-daftar">${baris}</ul>` : `<p class="rz-kosong">${escapeHTML(d.kosong)}</p>`}
            ${terminal}
        </div>`;
    }

    function gambarAkibat() {
        return `<div class="rz-akibat">
            <p class="kz-banner rz-akibat-banner" role="alert">${escapeHTML(T().akibat.banner(k.akibat.nama))}</p>
            <ul>${k.akibat.notif.map(n => `<li class="${n.segar ? 'muncul' : ''}"><span class="rz-ikon-pesan" aria-hidden="true"></span>
                <p><small>${escapeHTML(n.dari)} · ${escapeHTML(n.waktu)}</small><strong>${escapeHTML(n.teks)}</strong></p></li>`).join('')}</ul>
        </div>`;
    }

    // Overlay di dalam layar laptop
    // Menu ditutup dulu supaya fokus kembali ke baris file saat overlay ditutup
    function tutupMenu(f) {
        k.menu = null;
        gambar();
        fokus(`[data-aksi="baris"][data-id="${f.id}"]`);
    }

    function bukaOv(isi, kelas = '') {
        const aktif = document.activeElement, ovLama = el('rzOv');
        tutupOv(false);
        if (!ovLama || !ovLama.contains(aktif)) k.fokusLama = aktif;
        el('rzLayar').insertAdjacentHTML('beforeend', `
            <div class="kz-ov-latar" id="rzOv" data-tutup-ov>
                <div class="kz-ov ${kelas}" role="dialog" aria-modal="true" aria-labelledby="rzOvJudul" tabindex="-1">${isi}</div>
            </div>`);
        const tombolPertama = el('rzOv').querySelector('.kz-ov button');
        (tombolPertama || el('rzOv').querySelector('.kz-ov')).focus({ preventScroll: true });
    }

    function tutupOv(pulihkan = true) {
        const o = el('rzOv');
        if (!o) return;
        o.remove();
        if (pulihkan && k.fokusLama && document.contains(k.fokusLama)) k.fokusLama.focus({ preventScroll: true });
    }

    async function toast(judul, teks = '') {
        const lama = el('rzToast');
        if (lama) lama.remove();
        el('rzLayar').insertAdjacentHTML('beforeend', `<div class="kz-toast rz-toast" id="rzToast" role="status">
            <strong>${escapeHTML(judul)}</strong>${teks ? `<span>${escapeHTML(teks)}</span>` : ''}</div>`);
        suara(teks ? `${judul}. ${teks}` : judul);
        const ini = el('rzToast');
        await tunggu(3600);
        ini.remove();
    }

    // Server: pemeriksaan dan keputusan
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
        f.aksi = aksiFile;
        if (data.outcome === 'malware_opened') bunyi('nada-rendah');
        else if (aksiFile === 'delete') bunyi('hapus');
        f.jebakan = data.is_malware;   // baru diketahui setelah diputuskan
        // nextScenario() di game.js mengecek f.status
        f.status = { malware_opened: 'INFECTED', false_alarm: 'FALSE_ALARM' }[data.outcome]
            || (aksiFile === 'open' ? 'OPENED_SAFE' : 'QUARANTINED_CORRECT');
        setScore(data.current_score);
        if (data.scenario_done) k.akhir = data;
        k.menu = null;
        tutupOv(false);
        gambar();
        return data;
    }

    async function ambilKode(f) {
        const data = await periksa(f.id, 'hash');
        if (!data) return null;
        k.cek[f.id].kode = true;
        return data.sha256 || '';
    }

    // Video tutorial berjalan sendiri; tidak ditunggu supaya pemain tetap bisa berpindah
    async function putarVideo() {
        const jumlah = langkahVideo().length;
        while (k.video.langkah < jumlah) {
            k.video.langkah++;
            if (k.app === 'browser' && k.halaman.jenis === 'video') gambar();
            if (k.video.langkah === jumlah) munculkanDesakan();
            await tunggu(2400);
            if (k.selesai) return;
        }
        k.video.jalan = false;
    }

    function munculkanDesakan() {
        if (!k.desakan || k.desakanMuncul || k.akibat) return;
        k.desakanMuncul = true;
        suara(`${k.desakan.dari}: ${k.desakan.teks}`);
        if (k.app === 'browser' && k.halaman.jenis === 'video') gambar();
    }

    // Unduhan dicatat server; toast tidak ditunggu supaya kunci permainan cepat lepas
    async function unduh(idFile) {
        const f = file(idFile);
        if (!f) return;
        if (k.langganan) { toast(k.w.langganan); return; }
        if (k.diunduh.has(f.id)) { toast(T().adaDiDownload(f.shownName)); return; }
        if (!await sessionRequest('download', { file_id: f.id })) return;
        k.diunduh.add(f.id);
        toast(`${f.shownName} ${k.w.download.diunduh}`);
    }

    async function pesanTeman() {
        if (k.temanMuncul) return;
        k.temanMuncul = true;
        await tunggu(1500);
        if (k.langganan || k.selesai || k.akibat) return;
        const p = k.w.pesanTeman;
        el('rzLayar').insertAdjacentHTML('beforeend', `<div class="rz-teman" id="rzTeman" role="status"><span class="rz-ikon-pesan" aria-hidden="true"></span>
            <p><small>${escapeHTML(p.dari)} · ${escapeHTML(p.waktu)}</small><strong>${escapeHTML(p.teks)}</strong></p></div>`);
        suara(`${p.dari}: ${p.teks}`);
        bunyi('notif-chat');
        const ini = el('rzTeman');
        await tunggu(8000);
        ini.remove();
    }

    // Pemasang dijalankan: akun dipakai orang lain (skor sudah dihitung server)
    async function adeganAkibat(f, realName) {
        const nama = realName || (f.bukti && f.bukti.real_name) || f.shownName;
        k.akibat = { nama, notif: [] };
        tutupOv(false);
        el('rzLayar').classList.add('kedip');
        gambar();
        suara(T().akibat.banner(nama));
        for (const n of k.w.akibat.notif) {
            await tunggu(1600);
            if (k.selesai) return;
            k.akibat.notif.forEach(x => { x.segar = false; });
            k.akibat.notif.push({ ...n, segar: true });
            gambar();
            suara(`${n.dari}: ${n.teks}`);
            bunyi('notif-chat');
        }
    }

    function pindahHalaman(jenis, extra = {}) {
        k.riwayat.push(k.halaman);
        k.halaman = { jenis, ...extra };
        gambar();
        const h = el('rzHalaman');
        if (h) h.scrollTop = 0;
        fokus('.rz-kembali');
    }

    // Tutup laptop, lampu dimatikan, penutup
    async function tutupLaptop() {
        const belum = k.kasus.files.filter(f => !f.status);
        const adaKeputusan = belum.length < k.kasus.files.length;
        const t = teksUmum.keluarKasus;
        // Langganan dan jebakan terbuka sudah menyelesaikan kasus, jadi tidak perlu ditanya lagi
        const judul = k.langganan || k.akibat ? ''
            : !adaKeputusan ? k.w.penutup.belumMemilih
            : belum.some(f => k.diunduh.has(f.id)) ? t.browser.judul : '';
        if (judul && !await tanyaDialog({ judul, teks: t.browser.teks, batal: t.kembali, ya: t.browser.lanjut })) return;
        const hasilKeluar = await withGameLock(() =>
            sessionRequest('leave', { scenario_id: k.kasus.id })
        );
        if (!hasilKeluar) return;
        k.selesai = true;
        nomorMain++;   // video dan notifikasi yang masih tertunda dibatalkan
        // Sama dengan server: file yang tidak diunduh setelah ada keputusan lain tidak dipakai
        belum.forEach(f => { f.status = k.langganan || (adaKeputusan && !k.diunduh.has(f.id)) ? 'TIDAK_DIPAKAI' : 'BELUM_DIPUTUSKAN'; });
        aturLatar('keluar-browser');
        bunyi('keluar');
        layar().innerHTML = `<div class="kz kz-rapat rz-lampu-mati">
            ${Peta.adegan('browser', k.kasus)}
            <div class="rz-gelap" aria-hidden="true"></div>
            <p class="kz-jam rz-lampu" role="status">${escapeHTML(k.w.lampu)}</p></div>`;
        await tunggu(matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 2200);
        penutup(hasilKeluar);
    }

    function penutup(hasilKeluar) {
        const a = k.akhir || (hasilKeluar.lesson_title !== undefined ? hasilKeluar : null);
        const jumlahBelum = Number(hasilKeluar.undecided_files) || 0;
        const files = k.kasus.files;
        const bahaya = files.some(f => f.status === 'INFECTED');
        const signs = (a && a.signs) || hasilKeluar.signs;
        let judul = a ? a.lesson_title : k.w.penutup.awal;
        let teks = a ? a.lesson_body : (jumlahBelum ? `${jumlahBelum} ${k.w.penutup.belum}` : '');
        if (bahaya) {
            judul = k.w.penutup.bahaya;
            teks = a ? a.ending : `${T().akibat.banner(files.find(f => f.status === 'INFECTED').shownName)}.`;
        }
        const tidakDipakai = Number(hasilKeluar.unused_files) > 0;
        const catatan = hasilKeluar.no_choice ? k.w.penutup.belumMemilih
            : !bahaya && a && jumlahBelum ? `${k.w.penutup.awal} ${jumlahBelum} ${k.w.penutup.belum}` : '';
        tampilkanPenutupHari({
            wadah: layar().querySelector('.kz'),
            judul, teks, catatan, bahaya, signs,
            berita: a && a.real_case,
            filemate: a && a.filemate,
            lanjut: k.w.penutup.lanjut,
            tandaKosong: tidakDipakai ? T().tidakDipakai : null,
            catatanFileMate: tidakDipakai && !bahaya ? T().keteranganCekTutorial : ''
        });
    }

    // Semua tombol lewat sini
    const aksi = {
        app(id) {
            if (!APP.includes(id) || id === 'file' || k.akibat) return;
            k.app = id;
            k.menu = null;
            gambar();
            fokus(`[data-aksi="app"][data-id="${id}"]`);
        },
        nanti() {
            k.promo = false;
            gambar();
            fokus('[data-aksi="ekspor"]');
        },
        'cari-lain'() {
            k.promo = false;
            k.app = 'browser';
            gambar();
            fokus('[data-aksi="app"][data-id="browser"]');
            pesanTeman();   // tidak ditunggu
        },
        ekspor() {
            k.ekspor = k.langganan ? 'pro' : k.gratisTerpasang ? 'diekspor' : 'terkunci';
            if (k.ekspor === 'terkunci') k.promo = 'lagi';
            gambar();
            fokus(k.promo && !semuaDiputuskan() ? '.rz-promo button' : '[data-aksi="ekspor"]');
        },
        async langganan() {
            if (k.langganan) return;
            // Pilihan dicatat server tanpa form pembayaran; file yang belum diputuskan jadi tidak dipakai
            if (!await sessionRequest('subscribe', { scenario_id: k.kasus.id })) return;
            k.langganan = true;
            if (k.ekspor === 'terkunci') k.ekspor = 'pro';
            k.promo = false;
            k.menu = null;
            k.kasus.files.filter(f => !f.status).forEach(f => { f.status = 'TIDAK_DIPAKAI'; });
            gambar();
            toast(k.w.langganan);
        },
        cari(i) {
            const q = k.w.pencarian.saran[Number(i)];
            if (q) pindahHalaman('hasil', { q });
        },
        async 'buka-hasil'(id) {
            if (id === 'video' || id === 'situs') return pindahHalaman(id);
            const f = fileLuar();
            if (f) await unduh(f.id);
        },
        kembali() {
            if (!k.riwayat.length) return;
            k.halaman = k.riwayat.pop();
            gambar();
            fokus(k.riwayat.length ? '.rz-kembali' : '[data-aksi="cari"]');
        },
        putar() {
            if (k.video.jalan || k.video.langkah) return;
            k.video.jalan = true;
            putarVideo();   // tidak ditunggu
        },
        async link() {
            await unduh(k.w.video.link.file);
        },
        async 'unduh-situs'(i) {
            const v = k.w.situs.versi[Number(i)];
            const f = v && k.kasus.files.find(x => x.shownName === v.file);
            if (f) await unduh(f.id);
        },
        salin(i) {
            const v = k.w.situs.versi[Number(i)];
            if (!v) return;
            if (navigator.clipboard) navigator.clipboard.writeText(v.kode).catch(() => {});
            toast(k.w.situs.disalin);
        },
        baris(id) {
            const f = file(id);
            if (!f || f.status) return;
            k.menu = k.menu === id ? null : id;
            gambar();
            k.menu ? fokus('.rz-menu-file button') : fokus(`[data-aksi="baris"][data-id="${id}"]`);
        },
        async jalan(id) {
            const f = file(id);
            const data = await putuskan(f.id, 'open');
            if (!data) return;
            if (data.outcome === 'malware_opened') { adeganAkibat(f, data.real_name); return; }   // tidak ditunggu
            k.gratisTerpasang = true;
            fokus('.rz-file-daftar button, [data-aksi="app"][data-id="download"]');
            toast(k.w.terpasang.judul, k.w.terpasang.teks);
        },
        async properti(id) {
            const f = file(id);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            k.cek[f.id].jenis = true;
            if (!k.cek[f.id].sumber) {
                const s = await periksa(f.id, 'sumber');
                if (s) {
                    k.cek[f.id].sumber = true;
                    f.asal = s.source;
                    catat(T().catat.sumber(f.shownName, s.source || '-'));
                }
            }
            if (k.menu) tutupMenu(f);
            const tp = k.w.properti, kol = tp.kolom;
            const izin = /x/.test(b.permission || '') ? `${b.permission} ${tp.bisaJalan}` : b.permission;
            const baris = d => d.map(([judul, isi]) => `<div><dt>${escapeHTML(judul)}</dt><dd>${escapeHTML(isi || '-')}</dd></div>`).join('');
            bukaOv(`
                <h3 id="rzOvJudul">${escapeHTML(tp.judul)}</h3>
                <dl class="kz-fakta">${baris([[kol.nama, b.real_name], [kol.jenis, b.file_type], [kol.ukuran, b.size],
                    [kol.izin, izin], [kol.dari, f.asal || '-']])}</dl>
                <p class="rz-kode-properti"><small>${escapeHTML(kol.kode)}</small>${kodeDuaBaris(b.sha256 || '')}</p>
                <div class="rz-ov-aksi">${tombol('bandingkan', escapeHTML(tp.bandingkan), 'kz-pil utama', f.id)}</div>`);
        },
        async bandingkan(id) {
            const f = file(id);
            const kode = await ambilKode(f);
            if (kode === null) return;
            const v = versiResmi(f);
            const resmi = v ? v.kode : '';
            const beda = [...kode].map((c, i) => c !== resmi[i]);
            const awal = beda.indexOf(true), akhir = beda.lastIndexOf(true);
            const sama = awal === -1 && kode.length === resmi.length;
            const tb = { ...T().banding, ...k.w.banding };
            const tandai = (teks, lawan) => {
                const tengah = Math.ceil(teks.length / 2);
                return [...teks].map((c, i) => `${i === tengah ? '<br>' : ''}${c !== lawan[i] ? `<mark>${escapeHTML(c)}</mark>` : escapeHTML(c)}`).join('');
            };
            catat(sama ? T().catat.sama(f.shownName) : T().catat.beda(f.shownName));
            if (k.menu) tutupMenu(f);
            bukaOv(`
                <h3 id="rzOvJudul" class="rz-chip ${sama ? 'sama' : 'beda'}">${escapeHTML(sama ? tb.sama : tb.beda(awal + 1, akhir + 1))}</h3>
                <p class="rz-kode-banding"><small>${escapeHTML(tb.punyamu)}</small><span>${tandai(kode, resmi)}</span></p>
                <p class="rz-kode-banding"><small>${escapeHTML(tb.resmi(domainResmi()))}</small><span>${tandai(resmi, kode)}</span></p>
                <p class="kz-ov-catatan">${escapeHTML(tb.catatan)}</p>`);
        },
        async terminal(id) {
            const f = file(id);
            const kode = await ambilKode(f);
            if (kode === null) return;
            if (!k.terminal.some(t => t.nama === f.shownName)) k.terminal.push({ nama: f.shownName, kode });
            catat(T().catat.terminal(f.shownName, kode));
            tutupMenu(f);
            suara(`${f.shownName}: ${kode}`);
        },
        async hapus(id) {
            if (!await putuskan(id, 'delete')) return;
            fokus('.rz-file-daftar button');
            toast(k.w.dihapus);
        },
        'tutup-ov'() { tutupOv(); },
        keluar() { return tutupLaptop(); }
    };

    function jalankan(nama, id) {
        if (!aksi[nama] || k.selesai) return;
        // Tutup laptop menunggu dialog pemain, jadi tidak memegang kunci permintaan server
        if (nama === 'keluar') return aksi.keluar();
        withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();
