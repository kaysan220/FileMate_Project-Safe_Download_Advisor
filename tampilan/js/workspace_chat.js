/* =========================================================
   WORKSPACE_CHAT.JS — Kasus chat di HP
   Dipanggil switchScenario() di game.js kalau skenario punya
   workspace.jenis === 'chat'.
   Kunci jawaban tetap di server:
     /inspect "sumber"   -> pemain mengecek pengirim atau bertanya ke orangnya
     /inspect "properti" -> fakta file, tanpa vonis aman atau berbahaya
   Memakai dari common.js: escapeHTML.
   Dari game.js: currentScore, sessionRequest, withGameLock, setScore, nextScenario.
   ========================================================= */
const WorkspaceChat = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const IKON_FILE = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
    const IKON_KEMBALI = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;

    const el = id => document.getElementById(id);
    const kontak = id => k.kontak.find(x => x.id === id);
    const file = id => k.kasus.files.find(f => f.id === id);
    const inisial = nama => (/^[A-Za-z]/.test(nama) ? nama[0].toUpperCase() : '?');
    const tombol = (aksi, teks, jenis = 'ghost') => `<button type="button" class="btn btn-${jenis}" data-aksi="${aksi}">${teks}</button>`;
    const tunggu = ms => {
        const n = nomorMain;
        return new Promise(ok => setTimeout(() => { if (n === nomorMain) ok(); }, ms));
    };

    // ---------- Fokus keyboard ----------
    const fokus = pilih => { const b = el('wsHp').querySelector(pilih); if (b) b.focus({ preventScroll: true }); };
    const cariTombol = (aksi, id = '') => [...el('wsHp').querySelectorAll('[data-aksi]')]
        .find(b => b.dataset.aksi === aksi && (b.dataset.id || '') === id);
    const pulihkanFokus = kunci => { const b = kunci && cariTombol(kunci.aksi, kunci.id); if (b) b.focus({ preventScroll: true }); };
    function kunciFokus() {
        const f = document.activeElement;
        if (!f || !el('wsHp').contains(f) || f.closest('#wsLembar') || !f.dataset.aksi) return null;
        return { aksi: f.dataset.aksi, id: f.dataset.id || '' };
    }

    // ---------------------------------------------------------
    // Mulai kasus
    // ---------------------------------------------------------
    function mulai(kasus, nomor, total) {
        nomorMain++;
        const w = kasus.workspace;
        k = {
            kasus, w,
            kontak: w.kontak.map(x => ({
                ...x, pesan: [...x.pesan], pilihan: [...x.pilihan],
                baru: x.id === 'penipu' ? x.pesan.length : 0
            })),
            layar: 'daftar', aktif: null, mengetik: new Set(),
            cek: { sumber: false, jenis: false, tanya: false },
            asliTerkirim: false, fileAktif: null, fokusLama: null,
            diputuskanTanpaCek: 0, sudahDitagih: false, kena: false, akhir: null, uangTerkirim: false
        };
        el('wsWaktu').textContent = w.waktu || '';
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('wsLabel').textContent = 'HP kamu';
        el('workspacePanel').classList.remove('ws-selesai');
        el('wsPenutup').innerHTML = '';
        el('wsPenutup').onclick = e => {
            const t = e.target.closest('[data-aksi]');
            if (t) jalankan(t.dataset.aksi, t.dataset.id);
        };
        el('wsHp').onclick = e => {
            if (e.target.id === 'wsLembar') return jalankan('tutup');   // klik di luar lembar
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        el('wsHp').onkeydown = e => {
            if (e.key === 'Escape' && el('wsLembar')) { e.preventDefault(); tutupLembar(); }
        };
        gambar();
    }

    // ---------------------------------------------------------
    // Menggambar layar HP
    // ---------------------------------------------------------
    function isiHp(atas, isi, bawah = '', kelasIsi = '') {
        el('wsAtas').innerHTML = atas;
        el('wsIsi').className = `hp-isi ${kelasIsi}`;
        el('wsIsi').innerHTML = isi;
        el('wsBawah').innerHTML = bawah;
        const notif = el('wsNotif');   // notifikasi SMS hilang saat layar berganti
        if (notif) notif.remove();
    }

    function gambar() {
        const ingat = kunciFokus();   // pesan masuk tidak boleh membuat fokus hilang
        if (k.layar === 'daftar') gambarDaftar();
        else if (k.layar === 'obrolan') gambarObrolan();
        else if (k.layar === 'info') gambarInfo();
        pulihkanFokus(ingat);
    }

    // Teks pratinjau di daftar obrolan (belum di-escape)
    function ringkas(p) {
        if (p.file) return file(p.file).shownName;
        if (p.dari === 'saya') return `Kamu: ${p.teks}`;
        if (p.dari === 'dia') return p.teks;
        return `${p.dari}: ${p.teks}`;
    }

    function gambarDaftar() {
        isiHp('<div class="hp-judul">Obrolan</div>', k.kontak.map(x => `
            <button type="button" class="obrolan-baris ${x.baru ? 'baru' : ''}" data-aksi="obrolan" data-id="${escapeHTML(x.id)}">
                <span class="avatar" aria-hidden="true">${escapeHTML(inisial(x.nama))}</span>
                <span class="obrolan-teks">
                    <strong>${escapeHTML(x.nama)}</strong>
                    <span>${k.mengetik.has(x.id) ? 'sedang mengetik...' : escapeHTML(ringkas(x.pesan[x.pesan.length - 1]))}</span>
                </span>
                ${x.baru ? `<span class="lencana" aria-label="${x.baru} pesan baru">${x.baru}</span>` : ''}
            </button>`).join(''));
    }

    function gelembung(p) {
        const muncul = p.segar ? ' muncul' : '';
        if (p.file) {
            const f = file(p.file);
            const ket = !f.status ? f.size
                : f.aksi === 'delete' ? 'File dihapus'
                : f.id === k.w.filePenipu ? 'Sudah dipasang' : 'Sudah dibuka';
            return `<button type="button" class="gelembung gelembung-file${muncul}" data-aksi="file" data-id="${escapeHTML(f.id)}" ${f.status ? 'disabled' : ''}>${IKON_FILE}<span>${escapeHTML(f.shownName)}<span>${escapeHTML(ket)}</span></span></button>`;
        }
        const kelas = (p.dari === 'saya' ? 'gelembung saya' : 'gelembung') + muncul;
        const nama = ['saya', 'dia'].includes(p.dari) ? '' : `<small>${escapeHTML(p.dari)}</small>`;
        return `<div class="${kelas}">${nama}${escapeHTML(p.teks)}</div>`;
    }

    function gambarObrolan() {
        const x = kontak(k.aktif);
        x.baru = 0;
        const mengetik = k.mengetik.has(x.id);
               const bawah = x.diblokir ? '<p>Kamu memblokir nomor ini</p>'
            : mengetik ? '' : x.pilihan.map((p, i) =>
                `<button type="button" class="balasan" data-aksi="balas" data-id="${i}">${escapeHTML(p.teks)}</button>`).join('');
        isiHp(`
            <button type="button" class="hp-kembali" data-aksi="daftar" aria-label="Kembali ke daftar obrolan">${IKON_KEMBALI}</button>
            <button type="button" class="hp-nama" data-aksi="info"><strong>${escapeHTML(x.nama)}</strong><span>Lihat info kontak</span></button>`,
            x.pesan.map(gelembung).join('') + (mengetik ? '<p class="mengetik">sedang mengetik...</p>' : ''),
            bawah, 'percakapan');
        x.pesan.forEach(p => { p.segar = false; });
        el('wsIsi').scrollTop = el('wsIsi').scrollHeight;
    }

      function gambarInfo() {
        const x = kontak(k.aktif);
        let tindakan = '';
        if (x.id === 'penipu') {
            tindakan = x.diblokir
                ? '<p class="info-catatan">Kamu sudah memblokir nomor ini</p>'
                : tombol('blokir', 'Blokir nomor ini');
        }
        isiHp(`
            <button type="button" class="hp-kembali" data-aksi="obrolan" data-id="${escapeHTML(x.id)}" aria-label="Kembali ke obrolan">${IKON_KEMBALI}</button>
            <div class="hp-judul">Info kontak</div>`,
            `<div class="layar-info">
                <span class="avatar avatar-besar" aria-hidden="true">${escapeHTML(inisial(x.nama))}</span>
                <h3>${escapeHTML(x.nama)}</h3>
                <ul>${x.info.map(t => `<li>${escapeHTML(t)}</li>`).join('')}</ul>
                ${tindakan}
            </div>`);
    }

    // ---------- Lembar bawah (pilihan file, properti) ----------
    function bukaLembar(isi, asal, tengah = false) {
        tutupLembar(false);
        if (asal) k.fokusLama = asal;
        el('wsHp').insertAdjacentHTML('beforeend', `
            <div class="lembar-latar ${tengah ? 'tengah' : ''}" id="wsLembar">
                <div class="lembar" role="dialog" aria-modal="true" aria-labelledby="wsLembarJudul">${isi}</div>
            </div>`);
        fokus('#wsLembar button');
    }

    function tutupLembar(pulihkan = true) {
        const l = el('wsLembar');
        if (!l) return;
        l.remove();
        if (pulihkan) pulihkanFokus(k.fokusLama);
    }

    // ---------------------------------------------------------
    // Pesan masuk
    // ---------------------------------------------------------
    function masuk(idKontak, pesan) {
        const x = kontak(idKontak);
        const dilihat = k.layar === 'obrolan' && k.aktif === idKontak;
        x.pesan.push({ ...pesan, segar: dilihat });   // animasi hanya kalau obrolannya sedang dibuka
        if (!dilihat) x.baru++;
        el('wsSuara').textContent = `${x.nama}: ${pesan.file ? 'mengirim file ' : ''}${ringkas(pesan)}`;
        gambar();
    }

    async function ketikLalu(idKontak, daftarPesan) {
        for (const p of daftarPesan) {
            k.mengetik.add(idKontak);
            gambar();
            await tunggu(1100);
            k.mengetik.delete(idKontak);
            masuk(idKontak, p);
            await tunggu(350);
        }
        gambar();
    }

    async function periksa(idFile, alat) {
        const data = await sessionRequest('inspect', { file_id: idFile, tool: alat });
        if (data) file(idFile).inspected = true;
        return data;
    }

    async function kirimAsli(pembuka) {
        if (k.asliTerkirim) return;
        k.asliTerkirim = true;
        // Datang dari kontak yang sudah tersimpan -> sumbernya dianggap sudah dicek
        await periksa(k.w.fileAsli, 'sumber');
        await ketikLalu('rina', [...pembuka.map(teks => ({ dari: 'dia', teks })), { dari: 'dia', file: k.w.fileAsli }]);
    }

    
    // ---------------------------------------------------------
    // Keputusan: server yang menilai
    // ---------------------------------------------------------
    async function putuskan(idFile, aksiFile) {
        const f = file(idFile);
        if (f.status) return null;
        const data = await sessionRequest('decide', { file_id: idFile, action: aksiFile });
        if (!data) return null;
        if (!f.inspected) k.diputuskanTanpaCek++;
        f.aksi = aksiFile;
        // nextScenario() di game.js mengecek f.status
        f.status = { malware_opened: 'INFECTED', false_alarm: 'FALSE_ALARM' }[data.outcome]
            || (aksiFile === 'open' ? 'OPENED_SAFE' : 'QUARANTINED_CORRECT');
        setScore(data.current_score);
        if (data.scenario_done) k.akhir = data;
        tutupLembar(false);
        return data;
    }

    const selesai = () => !!k.akhir;

    /** Undangan asli sudah beres tapi file penipu belum diputuskan -> penipu menagih. */
    async function tagih() {
        const belum = () => !file(k.w.filePenipu).status && !kontak('penipu').diblokir;
        if (!belum() || k.sudahDitagih) return;
        k.sudahDitagih = true;
        await tunggu(1500);
        if (belum()) ketikLalu('penipu', [{ dari: 'dia', teks: 'Undangannya udah dibuka belum? Dibuka sekarang ya' }]);
    }

    async function setelahJebakanHilang() {
        k.layar = 'daftar';
        k.aktif = null;
        gambar();
        fokus('[data-aksi="obrolan"]');
        await tunggu(900);
        if (!k.asliTerkirim) {
            await kirimAsli(['Eh, ada yang pakai namaku buat nyebar undangan palsu. Jangan dibuka ya!', 'Yang asli ini']);
        } else {
            await ketikLalu('rina', [{ dari: 'dia', teks: 'Makasih udah nanya dulu ya. Aku ingetin yang lain juga' }]);
        }
        if (selesai()) { await tunggu(1500); penutup(); }
    }

    // ---------- Layar penuh di dalam HP (undangan, memasang) ----------
    function layarTengah(isi, kelas = '') {
        k.layar = 'adegan';   // pesan masuk tidak menggambar ulang layar ini
        isiHp('', `<div class="layar-tengah ${kelas}">${isi}</div>`);
        const b = el('wsIsi').querySelector('button');
        (b || el('wsIsi')).focus({ preventScroll: true });
    }

        // ---------------------------------------------------------
    // Akibat kalau APK dipasang (tidak mengubah skor)
    // ---------------------------------------------------------
    async function adeganTerpasang() {
        k.kena = true;
        layarTengah('<div class="putaran" aria-hidden="true"></div><p>Memasang...</p>');
        el('wsSuara').textContent = 'Memasang aplikasi';
        await tunggu(1500);
        layarTengah('<h3>Undangan</h3><p>Undangan tidak bisa dibuka.</p>');
        await tunggu(1300);
        el('wsHp').insertAdjacentHTML('beforeend', `
            <div class="notif-sms" id="wsNotif" role="status">
                <strong>SMS</strong><br>Kode masuk akun chat kamu: 48xxxx. Jangan berikan ke siapa pun.
            </div>`);
        await tunggu(3000);
        layarTengah(`<h3>Kamu keluar dari aplikasi chat</h3>
            <p>Akunmu baru saja dipakai di HP lain.</p>
            ${tombol('hp-ibu', 'Lanjut', 'primary')}`);
        el('wsSuara').textContent = 'Kamu keluar dari aplikasi chat. Akunmu dipakai di HP lain.';
    }

    async function adeganHpIbu() {
        k.layar = 'adegan';
        el('wsLabel').textContent = 'HP Ibu';
        const nama = currentAgentRawName || 'Kamu';
        isiHp(`
            <span class="avatar" aria-hidden="true">${escapeHTML(inisial(nama))}</span>
            <div class="hp-nama"><strong>${escapeHTML(nama)}</strong><span>online</span></div>`,
            '', '', 'percakapan');
        el('wsIsi').focus({ preventScroll: true });
        const pesan = [
            ['dia', 'Ma, lagi sibuk nggak?'],
            ['ibu', 'Nggak, kenapa Nak?'],
            ['dia', 'Pinjam 2 juta dulu ya. Transfer ke rekening temenku, nanti malam aku ganti'],
            ['ibu', 'Iya, sebentar ya']
        ];
        for (const [siapa, teks] of pesan) {
            await tunggu(1300);
            el('wsIsi').insertAdjacentHTML('beforeend',
                `<div class="gelembung muncul ${siapa === 'ibu' ? 'saya' : ''}">${escapeHTML(teks)}</div>`);
            el('wsSuara').textContent = `${siapa === 'ibu' ? 'Ibu' : nama}: ${teks}`;
            el('wsIsi').scrollTop = el('wsIsi').scrollHeight;
        }
        await tunggu(900);
        el('wsBawah').innerHTML = `<p>Itu akunmu, tapi bukan kamu yang mengetik.</p>${tombol('balik-hp', 'Kembali ke HP kamu', 'primary')}`;
        fokus('#wsBawah button');
    }

    function adeganPilih() {
        el('wsLabel').textContent = 'HP kamu';
        layarTengah(`<h3>Ibu hampir transfer</h3>
            <p>Kamu nggak bisa chat Ibu karena akunmu sedang dipakai orang lain.</p>
            ${tombol('telepon', 'Telepon Ibu')}${tombol('login', 'Coba masuk lagi ke akun')}`);
    }

    async function adeganTelepon() {
        layarTengah('<span class="avatar avatar-besar" aria-hidden="true">I</span><h3>Ibu</h3><p>Memanggil...</p>');
        el('wsSuara').textContent = 'Memanggil Ibu';
        await tunggu(1600);
        layarTengah(`<span class="avatar avatar-besar" aria-hidden="true">I</span><h3>Ibu</h3>
            <p>"Loh, jadi itu bukan kamu? Untung kamu nelepon, Mama baru mau transfer."</p>
            ${tombol('besok', 'Lanjut', 'primary')}`);
    }

    async function adeganLogin() {
        layarTengah('<div class="putaran" aria-hidden="true"></div><p>Menunggu kode masuk...</p>');
        el('wsSuara').textContent = 'Menunggu kode masuk';
        await tunggu(2400);
        layarTengah('<h3>Terlalu banyak percobaan</h3><p>Coba lagi dalam 60 menit.</p>');
        await tunggu(2000);
        k.uangTerkirim = true;
        layarTengah(`<span class="avatar avatar-besar" aria-hidden="true">I</span><h3>Ibu menelepon</h3>
            <p>"Nak, uangnya udah Mama transfer ya."</p>
            <p>Minta Ibu segera menghubungi bank lewat nomor resmi. Kabari keluarga lain lewat telepon, bukan chat.</p>
            ${tombol('besok', 'Lanjut', 'primary')}`);
    }

    async function besoknya() {
        kontak('penipu').diblokir = true;
        if (selesai()) return penutup();
        el('wsWaktu').textContent = 'Selasa, 09.00';
        k.layar = 'daftar';
        k.aktif = null;
        gambar();
        fokus('[data-aksi="obrolan"]');
        await tunggu(800);
        await kirimAsli(['Akunmu udah balik? Kemarin ada yang pakai namaku buat nyebar undangan palsu', 'Yang asli ini ya']);
    }

    // ---------------------------------------------------------
    // Penutup kasus
    // ---------------------------------------------------------
    function penutup() {
        k.layar = 'penutup';   // pesan yang masih masuk tidak menggambar ulang HP
        tutupLembar(false);
        const a = k.akhir, n = k.w.kasusNyata;
        const tanda = [
            ['Ini beneran dari dia?', 'Nomornya nggak tersimpan, dan akunnya baru dibuat 3 hari lalu.', k.cek.sumber, 'sumber'],
            ['Ini beneran undangan?', 'Nama lengkapnya berakhiran .apk. Itu aplikasi, bukan dokumen.', k.cek.jenis, 'jenis file'],
            ['Bisa dibuktikan asli?', 'Rina yang asli masih pakai nomor lama, jadi bisa ditanya langsung.', k.cek.tanya, 'pembuktian']
        ];
        const cerita = [a.ending];
        if (k.kena) cerita.push(k.uangTerkirim ? 'Ibu sempat mentransfer uangnya.' : 'Teleponmu datang sebelum Ibu mentransfer uangnya.');
        if (file(k.w.fileAsli).aksi === 'delete') cerita.push('Kamu juga menghapus undangan yang asli, jadi skormu berkurang 5.');
        if (k.diputuskanTanpaCek) cerita.push(`${k.diputuskanTanpaCek} file kamu putuskan tanpa diperiksa.`);
        const berita = n && /^https:\/\//.test(n.url) ? `
            <div class="kasus-nyata">
                <h3>Ini pernah terjadi</h3>
                <p>${escapeHTML(n.teks)} <a href="${escapeHTML(n.url)}" target="_blank" rel="noopener noreferrer">Baca di ${escapeHTML(n.sumber)}</a></p>
                <small>Nama dan urutan waktu di simulasi ini disederhanakan.</small>
            </div>` : '';
        el('wsPenutup').innerHTML = `
            <h2 tabindex="-1" id="wsPenutupJudul">${escapeHTML(a.lesson_title || 'Kasus selesai')}</h2>
            <p>${cerita.filter(Boolean).map(escapeHTML).join(' ')}</p>
            <h3>Tanda yang bisa kamu cek</h3>
            <ul class="tanda">${tanda.map(([tanya, fakta, sudah, aturan]) => `
                <li><strong>${tanya}</strong><span>${fakta}</span><br>
                    <em class="${sudah ? 'ya' : 'tidak'}">${sudah ? 'Sudah kamu cek' : 'Terlewat'}</em> <span>(aturan ${aturan})</span></li>`).join('')}
            </ul>
            ${a.real_life_tip ? `<h3>Di dunia nyata</h3><p>${escapeHTML(a.real_life_tip)}</p>` : ''}
            ${berita}
            ${tombol('lanjut', 'Lanjut', 'primary')}`;
        el('workspacePanel').classList.add('ws-selesai');
        window.scrollTo({ top: el('workspacePanel').offsetTop - 80 });
        el('wsPenutupJudul').focus({ preventScroll: true });
    }

    // ---------------------------------------------------------
    // Semua tombol lewat sini
    // ---------------------------------------------------------
    const aksi = {
        daftar() {
            const tadi = k.aktif;
            k.layar = 'daftar';
            k.aktif = null;
            gambar();
            pulihkanFokus({ aksi: 'obrolan', id: tadi });
        },
        obrolan(id) {
            const dariInfo = k.layar === 'info';
            k.layar = 'obrolan';
            k.aktif = id;
            gambar();
            fokus(dariInfo ? '[data-aksi="info"]' : '[data-aksi="daftar"]');
        },
        async info() {
            k.layar = 'info';
            gambar();
            fokus('[data-aksi="obrolan"]');
            if (k.aktif === 'penipu' && !k.cek.sumber && await periksa(k.w.filePenipu, 'sumber')) {
                k.cek.sumber = true;
            }
        },
        async balas(i) {
            const x = kontak(k.aktif), p = x.pilihan[Number(i)];
            if (!p || k.mengetik.has(x.id)) return;
            x.pilihan = x.pilihan.filter(q => q !== p);
            x.pesan.push({ dari: 'saya', teks: p.teks, segar: true });
            el('wsSuara').textContent = `Kamu: ${p.teks}`;
            gambar();
            el('wsIsi').focus({ preventScroll: true });   // tombol balasan tadi sudah hilang
            if (p.tanya) {
                k.cek.tanya = true;
                if (!file(k.w.filePenipu).status) await periksa(k.w.filePenipu, 'sumber');
            }
            // Tidak ditunggu: selama dia mengetik, pemain tetap bisa pindah obrolan
            if (p.kirimAsli && !k.asliTerkirim) kirimAsli(p.balas);
            else ketikLalu(x.id, p.balas.map(teks => ({ dari: 'dia', teks })));
        },

         file(id) {
            k.fileAktif = id;
            bukaLembar(`
                <h3 id="wsLembarJudul">${escapeHTML(file(id).shownName)}</h3>
                <button type="button" class="pilihan" data-aksi="buka">Buka</button>
                <button type="button" class="pilihan" data-aksi="properti">Lihat properti</button>
                <button type="button" class="pilihan" data-aksi="hapus">Hapus file</button>
                <button type="button" class="pilihan" data-aksi="tutup">Batal</button>`, { aksi: 'file', id });
        },
        tutup() { tutupLembar(); },
        async buka() {
            if (k.fileAktif === k.w.filePenipu) {
                // Seperti di HP asli: membuka APK belum memasang apa pun
                bukaLembar(`
                    <h3 id="wsLembarJudul">Pasang aplikasi ini?</h3>
                    <p>Aplikasi ini berasal dari luar toko aplikasi resmi dan meminta izin membaca SMS dan kontak.</p>
                    <div class="tombol-baris">${tombol('tutup', 'Batal')}${tombol('pasang', 'Pasang', 'primary')}</div>`, null, true);
                return;
            }
            if (!await putuskan(k.fileAktif, 'open')) return;
            layarTengah(`
                <p>Kami mengundang kamu ke pernikahan</p>
                <h3>Rina dan Dimas</h3>
                <p>Sabtu, pukul 10.00<br>Gedung Serbaguna</p>
                ${tombol('kembali-obrolan', 'Tutup undangan', 'primary')}`, 'undangan-asli');
        },
        async pasang() {
            // Keputusan "open" untuk APK baru dikirim di sini
            if (await putuskan(k.fileAktif, 'open')) adeganTerpasang();   // tidak ditunggu
        },
        hapus() {
            bukaLembar(`
                <h3 id="wsLembarJudul">Hapus file ini?</h3>
                <p>File yang dihapus tidak bisa dikembalikan.</p>
                <div class="tombol-baris">${tombol('tutup', 'Batal')}${tombol('hapus-ya', 'Hapus', 'primary')}</div>`, null, true);
        },
        async 'hapus-ya'() {
            const id = k.fileAktif;
            if (!await putuskan(id, 'delete')) return;
            if (id === k.w.filePenipu) { setelahJebakanHilang(); return; }   // tidak ditunggu
            gambar();
            el('wsIsi').focus({ preventScroll: true });
            (async () => {
                await ketikLalu('rina', [
                    { dari: 'dia', teks: 'Undangannya udah kamu lihat?' },
                    { dari: 'dia', teks: 'Kalau belum sempat, acaranya Sabtu jam 10 di Gedung Serbaguna ya' }
                ]);
                if (selesai()) { await tunggu(1800); penutup(); } else tagih();
            })();
        },
        async blokir() {
            const fp = file(k.w.filePenipu);
            if (fp.status) {   // file-nya sudah diputuskan, tinggal memblokir nomornya
                kontak('penipu').diblokir = true;
                gambar();
                fokus('[data-aksi="obrolan"]');
                return;
            }
            if (!await putuskan(fp.id, 'delete')) return;
            kontak('penipu').diblokir = true;
            setelahJebakanHilang();   // tidak ditunggu
        },
        'kembali-obrolan'() {
            if (selesai()) return penutup();
            k.layar = 'obrolan';
            gambar();
            fokus('[data-aksi="daftar"]');
            tagih();   // tidak ditunggu
        },
        // Adegan berjalan sendiri, jadi tidak ditunggu (kunci tombol langsung lepas)
        'hp-ibu'() { adeganHpIbu(); },
        'balik-hp'() { adeganPilih(); },
        telepon() { adeganTelepon(); },
        login() { adeganLogin(); },
        besok() { besoknya(); },
        // nextScenario() memakai withGameLock sendiri, jadi dijalankan setelah kunci ini lepas
        lanjut() { setTimeout(nextScenario, 0); },

        async properti() {
            const f = file(k.fileAktif);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            if (f.id === k.w.filePenipu) k.cek.jenis = true;
            const baris = d => d.map(([judul, isi]) => `<div><dt>${judul}</dt><dd>${escapeHTML(isi)}</dd></div>`).join('');
            bukaLembar(`
                <h3 id="wsLembarJudul">Properti</h3>
                <dl class="fakta">${baris([['Nama lengkap', b.real_name], ['Jenis', b.file_type], ['Ukuran', b.size]])}</dl>
                <details>
                    <summary>Detail teknis</summary>
                    <dl class="fakta">${baris([['Isi awal file', b.magic_bytes], ['Izin', b.permission], ['Kode SHA-256', b.sha256]])}</dl>
                </details>
                <div class="tombol-baris">${tombol('tutup', 'Tutup')}</div>`);
        }
    };

    function jalankan(nama, id) {
        if (aksi[nama]) withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();