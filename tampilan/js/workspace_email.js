/* =========================================================
   WORKSPACE_EMAIL.JS — Komputer kerja di kantor (frame Figma Kz–Kz6, Ka, Kout, Kpen)
   Dipanggil switchScenario() di game.js lewat Peta, kalau workspace.jenis === 'email'.
   Kunci jawaban tetap di server:
     /inspect "sumber"   -> pemain mencatat alamat pengirim, atau melapor ke IT
     /ask                -> balasan orang yang ditanya lewat pesan kantor atau telepon
     /inspect "properti" -> fakta file, tanpa vonis aman atau berbahaya
     /decide             -> hanya dari tombol Buka dan Hapus
   Laporkan ke IT tidak mengirim keputusan (lihat docs/TODO-backend-kaysan.md).
   UI label dan ikon dari data_tampilan_sementara.js; isi kasus dari skenario server.
   Dari game.js: currentScore, sessionRequest, withGameLock, setScore, tanyaDialog,
   tampilkanPenutupHari, nextScenario. Dari peta.js: Peta.temuan.
   ========================================================= */
const WorkspaceEmail = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const T = () => TAMPILAN_SEMENTARA.kantor;
    const ASET = '../tampilan/aset/peta/';
    const IKON = {
        email: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#1F3A68"/><rect x="4" y="6" width="12" height="8.5" rx="1.3" fill="#fff"/><path d="M4.6 7l5.4 3.8L15.4 7" fill="none" stroke="#1F3A68" stroke-width=".9"/></svg>',
        kontak: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#56657A"/><circle cx="10" cy="7.6" r="3" fill="#fff"/><path d="M4.5 16c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6z" fill="#fff"/></svg>',
        pesan: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#1F7A5C"/><path d="M4 6.5C4 5.1 5.1 4 6.5 4h7C14.9 4 16 5.1 16 6.5v4c0 1.4-1.1 2.5-2.5 2.5H9l-3.2 2.6V13h0C4.8 12.8 4 11.8 4 10.5z" fill="#fff"/><circle cx="15" cy="15" r="2.2" fill="#9FD9C1"/></svg>',
        telepon: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#56657A"/><rect x="7.5" y="3.5" width="5" height="13" rx="2.4" fill="#fff" transform="rotate(30 10 10)"/></svg>'
    };
    const APP = ['email', 'kontak', 'pesan', 'telepon'];

    const el = id => document.getElementById(id);
    const layar = () => el('wsLayar');
    const file = id => k.kasus.files.find(f => f.id === id);
    const surat = id => k.surat.find(s => s.id === id);
    const kapital = t => t.charAt(0).toUpperCase() + t.slice(1);
    const tampil = s => !s.datangSetelah || s.sudahDatang;
    const tombol = (aksi, teks, kelas = '', id = '') =>
        `<button type="button" class="${kelas}" data-aksi="${aksi}"${id ? ` data-id="${escapeHTML(id)}"` : ''}>${teks}</button>`;
    const tunggu = ms => {
        const n = nomorMain;
        return new Promise(ok => setTimeout(() => { if (n === nomorMain) ok(); }, ms));
    };
    const suara = teks => { el('wsSuara').textContent = teks; };
    const fokus = pilih => { const b = layar().querySelector(pilih); if (b) b.focus({ preventScroll: true }); };

    // ---------------------------------------------------------
    // Mulai kasus
    // ---------------------------------------------------------
    function mulai(kasus, nomor, total) {
        nomorMain++;
        const w = kasus.workspace;
        k = {
            kasus, w,
            surat: w.email.map(s => ({ ...s, dibaca: !!s.dibaca, sudahDatang: false, segar: false })),
            app: 'email', aktif: null, fileAktif: null,
            cek: Object.fromEntries(kasus.files.map(f => [f.id, { sumber: false, jenis: false, tanya: false }])),
            catatan: Peta.temuan(),
            obrolan: Object.fromEntries(w.pesanKantor.map(n => [n, []])),
            kontakPesan: w.pesanKantor[0], panggilan: null,
            desakan: (w.desakan || []).map(d => ({ ...d, terkirim: false })),
            akhir: null, akibat: null, selesai: false
        };
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('workspacePanel').classList.add('ws-baru');
        aturLatar('kerja-email');
        layar().innerHTML = `
            <div class="kz">
                <img class="kz-latar" src="${ASET}kantor_wide.png" alt="">
                <div class="kz-fokus"></div>
                <section class="kz-layar" id="kzLayar" aria-labelledby="kzJudul">
                    <header class="kz-atas"><h2 id="kzJudul"></h2><span class="kz-chip">${escapeHTML(T().pengingat)}</span></header>
                    <div class="kz-isi" id="kzIsi"></div>
                    <nav class="kz-taskbar" id="kzTaskbar" aria-label="Aplikasi"></nav>
                </section>
                <aside class="kz-catatan" aria-labelledby="kzCatatanJudul">
                    <h2 id="kzCatatanJudul">${escapeHTML(T().catatanJudul)}</h2>
                    <ul id="kzCatatan" aria-live="polite"></ul>
                    ${tombol('keluar', escapeHTML(T().keluar), 'btn btn-primary kz-keluar')}
                </aside>
            </div>`;
        layar().onclick = e => {
            if (e.target.closest('[data-tutup-ov]') && !e.target.closest('summary, details')) return tutupOv();
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        layar().onkeydown = e => { if (e.key === 'Escape' && el('kzOv')) { e.preventDefault(); tutupOv(); } };
        gambar();
    }

    // ---------------------------------------------------------
    // Menggambar layar
    // ---------------------------------------------------------
    function gambar() {
        el('kzJudul').textContent = T().app[k.app];
        const redup = !!k.akibat;
        el('kzTaskbar').innerHTML = APP.map(a => `<button type="button" data-aksi="app" data-id="${a}"
            ${a === k.app ? 'aria-current="page"' : ''} ${redup ? 'disabled' : ''}>${IKON[a]}<span>${escapeHTML(T().ikon[a])}</span></button>`).join('');
        el('kzIsi').innerHTML = k.akibat ? gambarAkibat() : { email: gambarEmail, kontak: gambarKontak, pesan: gambarPesan, telepon: gambarTelepon }[k.app]();
        el('kzLayar').classList.toggle('membaca', k.app === 'email' && !!k.aktif);
        gambarCatatan();
    }

    function gambarCatatan() {
        el('kzCatatan').innerHTML = k.catatan.length
            ? k.catatan.map(c => `<li>${escapeHTML(c)}</li>`).join('')
            : `<li class="kz-kosong">${escapeHTML(T().catatanKosong)}</li>`;
    }

    function catat(teks) {
        if (k.catatan.includes(teks)) return;
        k.catatan.push(teks);
        gambarCatatan();
    }

    function gambarEmail() {
        const daftar = k.surat.filter(tampil).reverse();   // terbaru di atas
        const s = k.aktif && surat(k.aktif);
        return `
            <ul class="kz-surat" aria-label="Kotak masuk">${daftar.map(x => `
                <li><button type="button" class="kz-baris ${x.dibaca ? '' : 'belum'} ${x.segar ? 'muncul' : ''}" data-aksi="baca" data-id="${escapeHTML(x.id)}"
                    ${x.id === k.aktif ? 'aria-current="true"' : ''}>
                    <span class="kz-baris-atas"><strong>${x.dibaca ? '' : '<span class="ws-suara">Belum dibaca: </span>'}${escapeHTML(x.nama)}</strong><span>${escapeHTML(x.jam)}</span></span>
                    <span class="kz-baris-subjek">${escapeHTML(x.subjek)}</span>
                </button></li>`).join('')}
            </ul>
            <div class="kz-baca" id="kzBaca" tabindex="-1">${s ? gambarBaca(s) : `<p class="kz-kosong-baca">${escapeHTML(T().kosongBaca)}</p>`}</div>`;
    }

    function ketLampiran(f) {
        if (f.status === 'BELUM_DIPUTUSKAN' || !f.status) return f.size;
        return f.aksi === 'open' ? 'Sudah dibuka' : 'Dihapus';
    }

    function gambarBaca(s) {
        const f = s.file && file(s.file);
        const ext = f ? (f.shownName.split('.').pop() || '').toUpperCase().slice(0, 4) : '';
        const terbuka = f && !f.status && !k.selesai;
        return `
            <button type="button" class="kz-kembali" data-aksi="daftar">Kotak masuk</button>
            <div class="kz-pengirim">
                <strong>${escapeHTML(s.nama)}</strong><span>${escapeHTML(s.jam)}</span>
                <button type="button" class="kz-alamat" data-aksi="alamat" data-id="${escapeHTML(s.id)}"
                    aria-label="Catat alamat pengirim ${escapeHTML(s.alamat)}">&lt;${escapeHTML(s.alamat)}&gt;</button>
            </div>
            <h3 id="kzSubjek" tabindex="-1">${escapeHTML(s.subjek)}</h3>
            <div class="kz-teks">${s.isi.map(p => `<p>${escapeHTML(p)}</p>`).join('')}</div>
            ${f ? `<div class="kz-lampiran">
                <span class="kz-ext" aria-hidden="true">${escapeHTML(ext)}</span>
                <div><strong>${escapeHTML(f.shownName)}</strong><span>${escapeHTML(ketLampiran(f))}${f.dilaporkan ? ' · Dilaporkan ke IT' : ''}</span></div>
                ${terbuka ? `<div class="kz-tombol-lampiran">
                    ${tombol('buka', 'Buka', 'kz-pil utama', f.id)}
                    ${tombol('properti', 'Properti', 'kz-pil', f.id)}
                    ${tombol('hapus', 'Hapus', 'kz-pil bahaya', f.id)}
                    ${f.dilaporkan ? '<button type="button" class="kz-pil" disabled>Sudah dilaporkan</button>' : tombol('lapor', 'Laporkan ke IT', 'kz-pil', f.id)}
                </div>` : ''}
            </div>` : ''}
            ${f && s.tanya && terbuka && !s.ditanya ? tombol('tanya-pengirim', 'Tanya pengirim', 'kz-pil kz-tanya', s.id) : ''}`;
    }

    function gambarKontak() {
        return `<ul class="kz-kontak">${k.w.bukuKontak.map((x, i) => `
            <li><button type="button" data-aksi="kontak" data-id="${i}"><i aria-hidden="true"></i>
                <span><strong>${escapeHTML(x.nama)}</strong><span>${escapeHTML(x.isi)}</span></span></button></li>`).join('')}</ul>`;
    }

    // Email yang bisa ditanyakan ke orang ini dan belum ditanya
    const bisaDitanya = (ke, lewat) => k.surat.filter(s => tampil(s) && s.tanya && !s.ditanya && s.tanya.lewat === lewat
        && s.tanya.ke.toLowerCase() === ke.toLowerCase() && !file(s.file).status && !k.selesai);
    const tombolTanya = (ke, lewat) => bisaDitanya(ke, lewat).map(s =>
        tombol('tanya', `Tanya soal "${escapeHTML(s.subjek)}"`, 'kz-saran', s.id)).join('');
    const gelembung = p => `<div class="kz-gel ${p.saya ? 'saya' : ''} ${p.segar ? 'muncul' : ''}">${p.dari ? `<small>${escapeHTML(p.dari)}</small>` : ''}${escapeHTML(p.teks)}</div>`;

    function gambarPesan() {
        const nama = k.kontakPesan;
        const isi = k.obrolan[nama];
        return `
            <ul class="kz-orang" aria-label="Percakapan">${k.w.pesanKantor.map(n => `
                <li><button type="button" data-aksi="pesan-orang" data-id="${escapeHTML(n)}" ${n === nama ? 'aria-current="true"' : ''}>${escapeHTML(n)}</button></li>`).join('')}
            </ul>
            <div class="kz-obrolan">
                <div class="kz-gel-daftar" id="kzObrolan">${isi.map(gelembung).join('')}${k.mengetik === nama ? '<p class="kz-mengetik">sedang mengetik...</p>' : ''}</div>
                <div class="kz-saran-daftar">${tombolTanya(nama, 'chat kantor')}</div>
            </div>`;
    }

    function gambarTelepon() {
        const p = k.panggilan;
        if (!p) {
            return `<ul class="kz-kontak">${k.w.telepon.map((x, i) => `
                <li><button type="button" data-aksi="telepon" data-id="${i}"><i aria-hidden="true"></i>
                    <span><strong>${escapeHTML(x.nama)}</strong><span>ekst. ${escapeHTML(x.ekst)}</span></span>
                    <span class="kz-pil">${escapeHTML(T().teleponPanggil)}</span></button></li>`).join('')}</ul>`;
        }
        const x = k.w.telepon[p.i];
        return `<div class="kz-telepon">
            <p class="kz-telepon-nama"><strong>${escapeHTML(x.nama)} · ekst. ${escapeHTML(x.ekst)}</strong>
                <span>${p.tersambung ? escapeHTML(T().teleponStatus) : 'Menyambungkan...'}</span></p>
            <div class="kz-gel-daftar">${p.isi.map(gelembung).join('')}</div>
            <div class="kz-saran-daftar">${p.tersambung ? tombolTanya(x.ke, 'telepon') : ''}${tombol('tutup-telepon', escapeHTML(T().teleponTutup), 'kz-pil bahaya')}</div>
        </div>`;
    }

    function gambarAkibat() {
        return `
            <ul class="kz-orang" aria-label="Percakapan">${k.w.pesanKantor.map(n => `<li><span>${escapeHTML(n)}</span></li>`).join('')}</ul>
            <div class="kz-obrolan">
                <div class="kz-gel-daftar">
                    <p class="kz-banner" role="alert">${escapeHTML(k.akibat.nama)} ${escapeHTML(k.w.akibat.banner)}</p>
                    ${k.akibat.pesan.map(gelembung).join('')}
                </div>
            </div>`;
    }

    // ---------- Overlay di dalam layar komputer ----------
    function bukaOv(isi, kelas = '') {
        tutupOv(false);
        k.fokusLama = document.activeElement;
        el('kzLayar').insertAdjacentHTML('beforeend', `
            <div class="kz-ov-latar" id="kzOv" data-tutup-ov>
                <div class="kz-ov ${kelas}" role="dialog" aria-modal="true" aria-labelledby="kzOvJudul" tabindex="-1">${isi}</div>
            </div>`);
        el('kzOv').querySelector('.kz-ov').focus({ preventScroll: true });
    }

    function tutupOv(pulihkan = true) {
        const o = el('kzOv');
        if (!o) return;
        o.remove();
        if (pulihkan && k.fokusLama && document.contains(k.fokusLama)) k.fokusLama.focus({ preventScroll: true });
    }

    async function toast(judul, teks = '') {
        const lama = el('kzToast');
        if (lama) lama.remove();
        el('kzLayar').insertAdjacentHTML('beforeend', `<div class="kz-toast" id="kzToast" role="status">
            <strong>${escapeHTML(judul)}</strong>${teks ? `<span>${escapeHTML(teks)}</span>` : ''}</div>`);
        const ini = el('kzToast');
        await tunggu(3200);
        ini.remove();
    }

    async function notif(dari, teks) {
        const lama = el('kzNotif');
        if (lama) lama.remove();
        el('kzLayar').insertAdjacentHTML('beforeend', `
            <button type="button" class="kz-notif" id="kzNotif" data-aksi="buka-notif" data-id="${escapeHTML(dari)}">
                ${IKON.pesan}<span><small>Pesan kantor · ${escapeHTML(dari)}</small>${escapeHTML(teks)}</span></button>`);
        suara(`Pesan kantor dari ${dari}: ${teks}`);
        bunyi('notif-chat');
        const ini = el('kzNotif');
        await tunggu(6000);
        ini.remove();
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
        f.aksi = aksiFile;
        if (data.outcome === 'malware_opened') bunyi('nada-rendah');
        else if (aksiFile === 'delete') bunyi('hapus');
        // nextScenario() di game.js mengecek f.status
        f.status = { malware_opened: 'INFECTED', false_alarm: 'FALSE_ALARM' }[data.outcome]
            || (aksiFile === 'open' ? 'OPENED_SAFE' : 'QUARANTINED_CORRECT');
        setScore(data.current_score);
        if (data.scenario_done) k.akhir = data;
        gambar();
        setelahKeputusan();   // tidak ditunggu
        return data;
    }

    async function setelahKeputusan() {
        const sudah = k.kasus.files.filter(f => f.status).length;
        for (const d of k.desakan.filter(x => !x.terkirim && sudah >= x.setelah)) {
            d.terkirim = true;
            tunggu(1200).then(() => {
                if (k.obrolan[d.dari]) k.obrolan[d.dari].push({ teks: d.teks });
                if (!k.akibat) { notif(d.dari, d.teks); if (k.app === 'pesan') gambar(); }
            });
        }
        const datang = k.surat.filter(s => s.datangSetelah && !s.sudahDatang && sudah >= s.datangSetelah);
        for (const s of datang) {
            s.sudahDatang = true;   // ditandai dulu supaya tidak datang dua kali
            await tunggu(2200);
            if (k.selesai) return;
            s.segar = true;
            const hari = (k.w.waktu || '').split(',')[0];
            aturJamHud(hari ? `${hari}, ${s.jam}` : s.jam);
            suara(`Email baru dari ${s.nama}: ${s.subjek}`);
            bunyi('notif-email');
            if (k.app === 'email' && !k.akibat) {
                const f = document.activeElement;
                gambar();
                s.segar = false;
                if (f && f.dataset && f.dataset.aksi) fokus(`[data-aksi="${f.dataset.aksi}"][data-id="${f.dataset.id || ''}"]`);
            }
        }
    }

    // Lampiran jebakan dibuka: pesan kantor berdatangan (skor sudah dihitung server)
    async function adeganAkibat(f) {
        k.akibat = { nama: (f.bukti && f.bukti.real_name) || f.shownName, pesan: [] };
        k.app = 'pesan';
        gambar();
        el('kzLayar').classList.add('kedip');
        suara(`${k.akibat.nama} ${k.w.akibat.banner}`);
        for (const p of k.w.akibat.pesan) {
            await tunggu(1600);
            if (k.selesai) return;
            k.akibat.pesan.push({ ...p, segar: true });
            gambar();
            k.akibat.pesan.forEach(x => { x.segar = false; });
            suara(`${p.dari}: ${p.teks}`);
        }
    }

    // ---------------------------------------------------------
    // Keluar ke ruang rapat dan penutup
    // ---------------------------------------------------------
    async function keRuangRapat() {
        const belum = k.kasus.files.filter(f => !f.status);
        if (belum.length) {
            const t = teksUmum.keluarKasus;
            if (!await tanyaDialog({ judul: t.email.judul, teks: t.email.teks, batal: t.kembali, ya: t.email.lanjut })) return;
        }
        k.selesai = true;
        nomorMain++;   // pesan dan email yang masih tertunda dibatalkan
        belum.forEach(f => { f.status = 'BELUM_DIPUTUSKAN'; });
        aturJamHud(k.w.rapat.waktu);
        aturLatar('keluar-email');
        bunyi('keluar');
        layar().innerHTML = `<div class="kz kz-rapat">
            <img class="kz-latar-penuh" src="${ASET}kantor_wide.png" alt="Kantor, jam 10.00">
            <p class="kz-jam" role="status">${escapeHTML(k.w.rapat.chip)}</p></div>`;
        await tunggu(matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 2200);
        penutup(belum.length);
    }

    function penutup(jumlahBelum) {
        const a = k.akhir;
        const files = k.kasus.files;
        const bahaya = files.some(f => f.status === 'INFECTED');
        const hitung = kunci => files.filter(f => kunci(k.cek[f.id], f)).length;
        // Tanpa jawaban server (keluar lebih dulu), tanda dihitung dari pemeriksaan di layar ini
        const signs = a ? a.signs : {
            sumber: { found: hitung(c => c.sumber || c.tanya), total: files.length },
            jenis: { found: hitung(c => c.jenis), total: files.length },
            checksum: { found: 0, total: 0 }
        };
        let judul = a ? a.lesson_title : k.w.penutup.awal;
        let teks = a ? a.lesson_body : `${jumlahBelum} ${T().penutupBelum}`;
        if (bahaya) {
            judul = k.w.penutup.bahaya;
            teks = a ? a.ending : teks;
        }
        tampilkanPenutupHari({
            wadah: layar().querySelector('.kz'),
            judul, teks, bahaya, signs,
            berita: a && a.real_case,
            lanjut: k.w.penutup.lanjut
        });
    }

    // ---------------------------------------------------------
    // Semua tombol lewat sini
    // ---------------------------------------------------------
    const aksi = {
        app(id) {
            if (!APP.includes(id) || k.akibat) return;
            k.app = id;
            gambar();
            fokus(`[data-aksi="app"][data-id="${id}"]`);
        },
        baca(id) {
            const s = surat(id);
            if (!s) return;
            k.aktif = id;
            s.dibaca = true;
            gambar();
            fokus('#kzSubjek');
        },
        daftar() {
            const lama = k.aktif;
            k.aktif = null;
            gambar();
            fokus(`[data-aksi="baca"][data-id="${lama}"]`);
        },
        async alamat(id) {
            const s = surat(id);
            catat(`Alamat ${s.nama} di email: ${s.alamat}`);
            suara(`Dicatat: alamat ${s.nama} ${s.alamat}`);
            if (s.file && !file(s.file).status && !k.cek[s.file].sumber && await periksa(s.file, 'sumber')) k.cek[s.file].sumber = true;
        },
        kontak(i) {
            const x = k.w.bukuKontak[Number(i)];
            if (!x) return;
            catat(x.isi.includes('@') ? `Alamat ${x.nama} di kontak: ${x.isi}` : `${x.nama}: ${x.isi}`);
        },
        'pesan-orang'(nama) {
            if (!k.obrolan[nama]) return;
            k.kontakPesan = nama;
            gambar();
            fokus(`[data-aksi="pesan-orang"][data-id="${nama}"]`);
        },
        'buka-notif'(dari) {
            const n = el('kzNotif');
            if (n) n.remove();
            if (k.akibat || !k.obrolan[dari]) return;
            k.app = 'pesan';
            k.kontakPesan = dari;
            gambar();
            fokus(`[data-aksi="pesan-orang"][data-id="${dari}"]`);
        },
        'tanya-pengirim'(id) {
            const s = surat(id);
            if (!s || !s.tanya) return;
            if (s.tanya.lewat === 'telepon') {
                k.app = 'telepon';
                const i = k.w.telepon.findIndex(x => x.ke.toLowerCase() === s.tanya.ke.toLowerCase());
                if (i >= 0 && !k.panggilan) return aksi.telepon(i);
                gambar();
                return;
            }
            k.app = 'pesan';
            k.kontakPesan = k.w.pesanKantor.find(n => n.toLowerCase() === s.tanya.ke.toLowerCase()) || k.kontakPesan;
            gambar();
            fokus('.kz-saran');
        },
        async telepon(i) {
            const x = k.w.telepon[Number(i)];
            if (!x) return;
            k.app = 'telepon';
            k.panggilan = { i: Number(i), isi: [], tersambung: false };
            gambar();
            suara(`Menelepon ${x.nama}`);
            await tunggu(1100);
            if (!k.panggilan) return;
            k.panggilan.tersambung = true;
            gambar();
            fokus('.kz-saran, [data-aksi="tutup-telepon"]');
        },
        'tutup-telepon'() {
            k.panggilan = null;
            gambar();
            fokus('[data-aksi="app"][data-id="telepon"]');
        },
        async tanya(id) {
            const s = surat(id);
            if (!s || !s.tanya || s.ditanya) return;
            const data = await sessionRequest('ask', { scenario_id: k.kasus.id, person_id: id });
            if (!data) return;
            s.ditanya = true;
            file(s.file).inspected = true;
            k.cek[s.file].tanya = true;
            const lewatTelepon = s.tanya.lewat === 'telepon';
            const wadah = lewatTelepon ? k.panggilan && k.panggilan.isi : k.obrolan[k.kontakPesan];
            if (!wadah) return;
            wadah.push({ saya: true, teks: data.question });
            if (!lewatTelepon) k.mengetik = k.kontakPesan;
            gambar();
            suara(`Kamu: ${data.question}`);
            await tunggu(1300);
            const jawab = data.replies.join(' ');
            k.mengetik = null;
            wadah.push({ teks: jawab, segar: true });
            catat(`${kapital(s.tanya.ke)}: "${jawab}"`);
            gambar();
            wadah.forEach(p => { p.segar = false; });
            suara(`${kapital(s.tanya.ke)}: ${jawab}`);
            fokus('.kz-saran, [data-aksi="tutup-telepon"], [data-aksi="pesan-orang"][aria-current]');
        },
        async properti(id) {
            const f = file(id);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            k.cek[f.id].jenis = true;
            const s = k.surat.find(x => x.file === f.id);
            catat(`${f.shownName}: nama lengkap ${b.real_name}, jenis ${b.file_type}`);
            const baris = d => d.map(([judul, isi]) => `<div><dt>${judul}</dt><dd>${escapeHTML(isi)}</dd></div>`).join('');
            bukaOv(`
                <h3 id="kzOvJudul">${escapeHTML(T().properti)}</h3>
                <dl class="kz-fakta">${baris([['Nama file', b.real_name], ['Jenis', b.file_type], ['Ukuran', b.size],
                    ['Izin file', b.permission], ['Dikirim dari', s ? s.alamat : '-']])}</dl>
                <details><summary>Detail teknis</summary>
                    <dl class="kz-fakta">${baris([['Isi awal file', b.magic_bytes], ['Kode SHA-256', b.sha256]])}</dl></details>
                <p class="kz-ov-catatan">${escapeHTML(T().tutupKlik)}</p>`);
        },
        async buka(id) {
            const f = file(id);
            const data = await putuskan(f.id, 'open');
            if (!data) return;
            if (data.outcome === 'malware_opened') return adeganAkibat(f);
            const isi = f.isi;
            bukaOv(`<h3 id="kzOvJudul" class="kz-dok-judul">${escapeHTML(f.shownName)}</h3>
                <div class="kz-dok">${isi.map(p => `<p>${escapeHTML(p)}</p>`).join('')}</div>
                <p class="kz-ov-catatan">${escapeHTML(T().tutupKlik)}</p>`, 'dokumen');
        },
        async hapus(id) {
            if (await putuskan(id, 'delete')) {
                toast(T().dihapus);
                suara(T().dihapus);
                fokus('#kzSubjek');
            }
        },
        async lapor(id) {
            const f = file(id);
            if (!f || f.status || f.dilaporkan) return;
            // Laporan dicatat sebagai cek sumber, bukan keputusan hapus atau buka
            if (!await periksa(f.id, 'sumber')) return;
            f.dilaporkan = true;
            k.cek[f.id].sumber = true;
            catat(`${f.shownName} dilaporkan ke IT`);
            gambar();
            fokus(`[data-aksi="buka"][data-id="${f.id}"]`);
            toast(k.w.balasanLapor.judul, k.w.balasanLapor.teks);
            suara(`${k.w.balasanLapor.judul}. ${k.w.balasanLapor.teks}`);
        },
        keluar() { return keRuangRapat(); }
    };

    function jalankan(nama, id) {
        if (!aksi[nama] || (k.selesai && nama !== 'lanjut')) return;
        // Ke ruang rapat menunggu dialog pemain, jadi tidak memegang kunci permintaan server
        if (nama === 'keluar') return aksi.keluar();
        withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();
