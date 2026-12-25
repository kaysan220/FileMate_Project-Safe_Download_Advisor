/* =========================================================
   WORKSPACE_CHAT.JS — HP di halte (frame Figma Hz–Hz10, Ha, Hout, Hpen)
   Dipanggil switchScenario() di game.js lewat Peta, kalau workspace.jenis === 'chat'.
   Kunci jawaban tetap di server:
     /inspect "sumber"   -> pemain membuka info nomor, atau memblokir nomor
     /ask                -> balasan orang yang ditanya lewat chat atau telepon
     /preview            -> apakah file minta dipasang saat dibuka
     /inspect "properti" -> fakta file, tanpa vonis aman atau berbahaya
     /decide             -> dari Buka, Pasang, Hapus, dan Blokir & laporkan
   Blokir & laporkan hanya ada di chat nomor yang tidak tersimpan, jadi boleh mengirim "delete".
   UI label dan ikon dari data_tampilan_sementara.js; isi kasus dari skenario server.
   Dari game.js: currentScore, sessionRequest, withGameLock, setScore, tanyaDialog,
   tampilkanPenutupHari, nextScenario. Dari peta.js: Peta.temuan.
   Gaya catatan, toast, dan adegan keluar memakai kelas .kz-* dari workspace_email.css.
   ========================================================= */
const WorkspaceChat = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const T = () => TAMPILAN_SEMENTARA.halte;
    const ASET = '../tampilan/aset/peta/';
    const APP = ['pesan', 'kontak', 'telepon'];
    const IKON = {
        pesan: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#6E4BC4"/><circle cx="8" cy="9" r="4.4" fill="#fff"/><circle cx="12.6" cy="11.2" r="3.6" fill="#D9CCF5"/></svg>',
        kontak: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#56657A"/><circle cx="10" cy="7.6" r="3" fill="#fff"/><path d="M4.5 16c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6z" fill="#fff"/></svg>',
        telepon: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20" rx="5" fill="#56657A"/><rect x="7.5" y="3.5" width="5" height="13" rx="2.4" fill="#fff" transform="rotate(30 10 10)"/></svg>'
    };

    const el = id => document.getElementById(id);
    const layar = () => el('wsLayar');
    const kontak = id => k.kontak.find(x => x.id === id);
    const file = id => k.kasus.files.find(f => f.id === id);
    const tersimpan = x => T().tersimpan.includes(x.id);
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
        if (b) b.focus({ preventScroll: true });
    };

    // ---------------------------------------------------------
    // Mulai kasus
    // ---------------------------------------------------------
    function mulai(kasus, nomor, total) {
        nomorMain++;
        const w = kasus.workspace;
        const pengirim = w.kontak.find(x => x.pesan.some(p => p.file));
        const fileAwal = pengirim.pesan.find(p => p.file).file;
        k = {
            kasus, w, pengirim: pengirim.id, fileAwal,
            fileSusulan: kasus.files.find(f => f.id !== fileAwal).id,
            kontak: w.kontak.map(x => ({
                ...x, pesan: [...x.pesan], pilihan: x.pilihan.map((p, no) => ({ ...p, no })),
                baru: x.id === pengirim.id ? 1 : 0
            })),
            app: 'pesan', aktif: null, info: false, mengetik: null, panggilan: null,
            cek: Object.fromEntries(kasus.files.map(f => [f.id, { sumber: false, jenis: false, tanya: false }])),
            catatan: Peta.temuan(),
            asliTerkirim: false, sudahDitagih: false, akibat: null, akhir: null, selesai: false,
            bus: w.busMenit
        };
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('workspacePanel').classList.add('ws-baru');
        aturLatar('kerja-chat');
        layar().innerHTML = `
            <div class="kz hz">
                <img class="hz-latar" src="${ASET}halte_wide.png" alt="">
                <div class="kz-fokus"></div>
                <img class="hz-tangan" src="${ASET}tangan_hp.png" alt="">
                <section class="hz-layar" id="hzLayar" aria-label="Layar HP">
                    <div class="hz-status"><span>${escapeHTML(w.waktu.split(', ').pop())}</span><span id="hzBus"></span></div>
                    <div class="hz-isi" id="hzIsi"></div>
                    <nav class="hz-taskbar" id="hzTaskbar" aria-label="Aplikasi"></nav>
                </section>
                <aside class="kz-catatan" aria-labelledby="hzCatatanJudul">
                    <h2 id="hzCatatanJudul">${escapeHTML(T().catatanJudul)}</h2>
                    <ul id="hzCatatan" aria-live="polite"></ul>
                    ${tombol('keluar', escapeHTML(T().keluar), 'btn btn-primary kz-keluar')}
                </aside>
            </div>`;
        layar().onclick = e => {
            if (e.target.closest('[data-tutup-ov]') && !e.target.closest('.hz-ov')) return tutupOv();
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        layar().onkeydown = e => { if (e.key === 'Escape' && el('hzOv')) { e.preventDefault(); tutupOv(); } };
        gambar();
        hitungBus();   // tidak ditunggu
    }

    // Jam bus cuma suasana: tidak memaksa pemain keluar
    async function hitungBus() {
        el('hzBus').textContent = T().bus(k.bus);
        while (k.bus > 1) {
            await tunggu(50000);
            if (k.selesai) return;
            k.bus--;
            el('hzBus').textContent = T().bus(k.bus);
        }
    }

    // ---------------------------------------------------------
    // Menggambar layar HP
    // ---------------------------------------------------------
    function gambar() {
        const ingat = kunciFokus();
        const redup = !!k.akibat;
        el('hzTaskbar').innerHTML = APP.map(a => `<button type="button" data-aksi="app" data-id="${a}"
            ${a === k.app ? 'aria-current="page"' : ''} ${redup ? 'disabled' : ''}>${IKON[a]}<span>${escapeHTML(T().app[a])}</span></button>`).join('');
        el('hzIsi').innerHTML = k.akibat ? gambarAkibat()
            : k.app === 'kontak' ? gambarKontak()
            : k.app === 'telepon' ? gambarTelepon()
            : k.aktif ? gambarObrolan() : gambarDaftar();
        gambarCatatan();
        pulihkanFokus(ingat);
        const daftar = el('hzObrolan');
        if (daftar) daftar.scrollTop = daftar.scrollHeight;
    }

    function gambarCatatan() {
        el('hzCatatan').innerHTML = k.catatan.length
            ? k.catatan.map(c => `<li>${escapeHTML(c)}</li>`).join('')
            : `<li class="kz-kosong">${escapeHTML(T().catatanKosong)}</li>`;
    }

    function catat(teks) {
        if (k.catatan.includes(teks)) return;
        k.catatan.push(teks);
        gambarCatatan();
    }

    // Teks pratinjau di daftar (belum di-escape)
    function ringkas(x) {
        if (k.mengetik === x.id) return 'sedang mengetik...';
        const p = x.pesan[x.pesan.length - 1];
        if (!p) return '';
        if (p.file) return T().mengirimFile;
        if (p.dari === 'saya') return `Kamu: ${p.teks}`;
        if (p.dari === 'dia') return p.teks;
        return `${p.dari}: ${p.teks}`;
    }

    function gambarDaftar() {
        return `<h2 class="hz-judul">${escapeHTML(T().app.pesan)}</h2>
            <ul class="hz-daftar">${k.kontak.map(x => `
                <li><button type="button" class="hz-baris ${x.baru ? 'baru' : ''}" data-aksi="obrolan" data-id="${escapeHTML(x.id)}">
                    <i aria-hidden="true"></i>
                    <span><strong>${escapeHTML(x.nama)}</strong><span>${escapeHTML(ringkas(x))}</span></span>
                    ${x.baru ? `<b class="hz-titik"><span class="ws-suara">${x.baru} pesan baru</span></b>` : ''}
                </button></li>`).join('')}
            </ul>`;
    }

    function kepala(x) {
        const sub = tersimpan(x) ? (x.info.find(t => /anggota/.test(t)) || T().diKontak) : T().bukanKontak;
        return `<header class="hz-kepala">
            ${tombol('daftar', '‹', 'hz-kembali')}
            <i aria-hidden="true"></i>
            <p><strong>${escapeHTML(x.nama)}</strong><span>${escapeHTML(sub)}</span></p>
            <button type="button" class="hz-info" data-aksi="info" aria-label="Info kontak ${escapeHTML(x.nama)}">i</button>
        </header>`;
    }

    function kartuFile(f, segar) {
        const ket = !f.status ? f.size
            : f.aksi === 'delete' ? 'Dihapus'
            : f.jebakan ? 'Sudah dipasang' : 'Sudah dibuka';
        const bisa = !f.status && !k.selesai;
        return `<div class="hz-file ${segar ? 'muncul' : ''}">
            <span class="hz-ext" aria-hidden="true">FILE</span>
            <div><strong>${escapeHTML(f.shownName)}</strong><span>${escapeHTML(ket)}</span></div>
            ${bisa ? `<div class="hz-tombol-file">
                ${tombol('buka', 'Buka', 'kz-pil utama', f.id)}
                ${tombol('properti', 'Info', 'kz-pil', f.id)}
                ${tombol('hapus', 'Hapus', 'kz-pil bahaya', f.id)}
            </div>` : ''}
        </div>`;
    }

    function gelembung(p) {
        if (p.file) return kartuFile(file(p.file), p.segar);
        const kelas = `hz-gel ${p.dari === 'saya' ? 'saya' : ''} ${p.segar ? 'muncul' : ''}`;
        const nama = ['saya', 'dia'].includes(p.dari) ? '' : `<small>${escapeHTML(p.dari)}</small>`;
        return `<div class="${kelas}">${nama}${escapeHTML(p.teks)}</div>`;
    }

    function gambarObrolan() {
        const x = kontak(k.aktif);
        x.baru = 0;
        if (k.info) {
            return `${kepala(x)}<div class="hz-kartu"><h3>${escapeHTML(T().infoKontak)}</h3>
                <ul>${x.info.map(t => `<li>${escapeHTML(t)}</li>`).join('')}</ul></div>`;
        }
        const banner = !tersimpan(x) && !x.diblokir
            ? `<div class="hz-banner"><span>${escapeHTML(T().bukanKontak)}</span>${tombol('blokir', escapeHTML(T().blokir), 'hz-blokir')}</div>` : '';
        const bawah = x.diblokir ? `<p class="hz-catatan-bawah">${escapeHTML(T().sudahDiblokir)}</p>`
            : k.mengetik === x.id || k.selesai ? ''
            : x.pilihan.map((p, i) => tombol('balas', escapeHTML(p.teks), 'hz-balas', i)).join('');
        const isi = `${kepala(x)}${banner}
            <div class="hz-gel-daftar" id="hzObrolan">${x.pesan.map(gelembung).join('')}${k.mengetik === x.id ? '<p class="hz-mengetik">sedang mengetik...</p>' : ''}</div>
            <div class="hz-bawah">${bawah}</div>`;
        x.pesan.forEach(p => { p.segar = false; });
        return isi;
    }

    function gambarKontak() {
        return `<h2 class="hz-judul">${escapeHTML(T().app.kontak)}</h2>
        <ul class="hz-daftar">${k.w.bukuKontak.map((x, i) => `
                <li><button type="button" class="hz-baris" data-aksi="kontak" data-id="${i}"><i aria-hidden="true"></i>
                    <span><strong>${escapeHTML(x.nama)}</strong><span>${escapeHTML(x.isi)}</span></span></button></li>`).join('')}
            </ul>`;
    }

    function gambarTelepon() {
        const p = k.panggilan;
        if (!p) {
            return `<h2 class="hz-judul">${escapeHTML(T().app.telepon)}</h2>
                <ul class="hz-daftar">${k.w.telepon.map((x, i) => `
                    <li><button type="button" class="hz-baris" data-aksi="telepon" data-id="${i}"><i aria-hidden="true"></i>
                        <span><strong>${escapeHTML(x.nama)}</strong><span>${escapeHTML(T().app.telepon)}</span></span></button></li>`).join('')}
                </ul>`;
        }
        const x = k.w.telepon[p.i];
        return `<div class="hz-panggil">
            <p class="hz-panggil-nama"><span>${escapeHTML(T().memanggil)}</span><strong>${escapeHTML(x.nama)}</strong></p>
            <div class="hz-gel-daftar">${p.isi.map(gelembung).join('')}</div>
            ${tombol('tutup-telepon', escapeHTML(T().tutupTelepon), 'hz-tutup')}
        </div>`;
    }

    function gambarAkibat() {
        const x = kontak(k.w.akibat.kontak);
        return `${kepala(x)}
            <p class="kz-banner hz-akibat-banner" role="alert">${escapeHTML(k.w.akibat.banner)}</p>
            <div class="hz-gel-daftar" id="hzObrolan">${k.akibat.pesan.map(p => gelembung({ ...p, dari: p.saya ? 'saya' : 'dia' })).join('')}</div>`;
    }

    // ---------- Overlay di dalam layar HP ----------
    function bukaOv(isi, kelas = '') {
        tutupOv(false);
        k.fokusLama = document.activeElement;
        el('hzLayar').insertAdjacentHTML('beforeend', `
            <div class="hz-ov-latar ${kelas}" id="hzOv" data-tutup-ov>
                <div class="hz-ov" role="dialog" aria-modal="true" aria-labelledby="hzOvJudul" tabindex="-1">${isi}</div>
            </div>`);
        const tombolPertama = el('hzOv').querySelector('.hz-ov button');
        (tombolPertama || el('hzOv').querySelector('.hz-ov')).focus({ preventScroll: true });
    }

    function tutupOv(pulihkan = true) {
        const o = el('hzOv');
        if (!o) return;
        o.remove();
        if (pulihkan && k.fokusLama && document.contains(k.fokusLama)) k.fokusLama.focus({ preventScroll: true });
    }

    async function toast(judul) {
        const lama = el('hzToast');
        if (lama) lama.remove();
        el('hzLayar').insertAdjacentHTML('beforeend', `<div class="kz-toast hz-toast" id="hzToast" role="status"><strong>${escapeHTML(judul)}</strong></div>`);
        const ini = el('hzToast');
        await tunggu(3200);
        ini.remove();
    }

    async function notif(x, teks) {
        const lama = el('hzNotif');
        if (lama) lama.remove();
        el('hzLayar').insertAdjacentHTML('beforeend', `
            <button type="button" class="hz-notif" id="hzNotif" data-aksi="obrolan" data-id="${escapeHTML(x.id)}">
                ${IKON.pesan}<span><small>${escapeHTML(x.nama)}</small>${escapeHTML(teks)}</span></button>`);
        const ini = el('hzNotif');
        await tunggu(5000);
        ini.remove();
    }

    // ---------------------------------------------------------
    // Pesan masuk
    // ---------------------------------------------------------
    function masuk(idKontak, pesan) {
        const x = kontak(idKontak);
        const dilihat = k.app === 'pesan' && k.aktif === idKontak && !k.info && !k.akibat;
        x.pesan.push({ ...pesan, segar: dilihat });
        const teks = pesan.file ? `${T().mengirimFile}: ${file(pesan.file).shownName}` : pesan.teks;
        suara(`${x.nama}: ${teks}`);
        bunyi('notif-chat');
        if (!dilihat) {
            x.baru++;
            if (!k.akibat) notif(x, teks);
        }
        if (!k.akibat) gambar();
    }

    async function ketikLalu(idKontak, daftarPesan) {
        for (const p of daftarPesan) {
            k.mengetik = idKontak;
            if (!k.akibat) gambar();
            await tunggu(1100);
            k.mengetik = null;
            masuk(idKontak, p);
            await tunggu(350);
        }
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
        f.jebakan = data.is_malware;   // baru diketahui setelah diputuskan
        // nextScenario() di game.js mengecek f.status
        f.status = { malware_opened: 'INFECTED', false_alarm: 'FALSE_ALARM' }[data.outcome]
            || (aksiFile === 'open' ? 'OPENED_SAFE' : 'QUARANTINED_CORRECT');
        setScore(data.current_score);
        if (data.scenario_done) k.akhir = data;
        k.teksSetelahKeputusan = data.after_decision || null;
        tutupOv(false);
        gambar();
        return data;
    }

    async function kirimAsli(pembuka) {
        if (k.asliTerkirim) return;
        k.asliTerkirim = true;
        // Datang dari kontak yang sudah tersimpan -> sumbernya dianggap sudah dicek
        if (await periksa(k.fileSusulan, 'sumber')) k.cek[k.fileSusulan].sumber = true;
        await ketikLalu('rina', [...pembuka.map(teks => ({ dari: 'dia', teks })), { dari: 'dia', file: k.fileSusulan }]);
    }

    // Undangan asli sudah beres tapi file dari nomor baru belum diputuskan -> nomor itu menagih
    async function tagih() {
        const belum = () => !file(k.fileAwal).status && !kontak(k.pengirim).diblokir && !k.selesai;
        if (!belum() || k.sudahDitagih) return;
        k.sudahDitagih = true;
        await tunggu(1500);
        if (belum()) ketikLalu(k.pengirim, [{ dari: 'dia', teks: k.w.tagih }]);
    }

    async function setelahFileNomorBaru() {
        await tunggu(900);
        if (!file(k.fileAwal).jebakan) return;
        const teks = k.teksSetelahKeputusan || {};
        if (!k.asliTerkirim && teks.rinaPeringatan) await kirimAsli(teks.rinaPeringatan);
        else if (k.asliTerkirim && teks.rinaMakasih) await ketikLalu('rina', [{ dari: 'dia', teks: teks.rinaMakasih }]);
    }

    // Pilihan bertanya ke Rina dipakai sekali, lewat chat atau telepon
    function pakaiPilihan(idKontak, no) {
        const x = kontak(idKontak);
        x.pilihan = x.pilihan.filter(p => p.no !== no);
    }

    function catatTanya(data, siapa) {
        if (!data.checked_file) return;
        if (!file(data.checked_file).status) {
            file(data.checked_file).inspected = true;
            k.cek[data.checked_file].tanya = true;
        }
        catat(`${siapa}: "${data.replies[0]}"`);
    }

    async function ngobrolDiTelepon(x, panggilan) {
        const masih = () => k.panggilan === panggilan;
        await tunggu(1100);
        const orang = kontak(x.id);
        const p = orang && orang.pilihan.find(q => q.no === x.pilihan);
        if (!masih() || !p) return;   // sudah ditutup, atau sudah ditanya lewat chat
        const data = await sessionRequest('ask', { scenario_id: k.kasus.id, person_id: x.id, choice: p.no });
        if (!data) return;
        // Pertanyaan sudah tercatat di server, jadi jawabannya tetap dicatat walau telepon ditutup
        pakaiPilihan(x.id, p.no);
        if (masih()) {
            panggilan.isi.push({ dari: 'saya', teks: data.question, segar: true });
            gambar();
            await tunggu(1200);
        }
        if (masih()) {
            panggilan.isi.push(...data.replies.map(teks => ({ dari: 'dia', teks, segar: true })));
            gambar();
            suara(`${x.nama}: ${data.replies.join(' ')}`);
        }
        catatTanya(data, `${x.nama} lewat telepon`);
        if (data.sent_file && !k.asliTerkirim) kirimAsli([]);
    }

    // APK dipasang: akun chat dipakai orang lain (skor sudah dihitung server)
    async function adeganAkibat() {
        el('hzIsi').innerHTML = `<div class="hz-memasang" role="status"><span class="hz-putar" aria-hidden="true"></span><p>${escapeHTML(T().memasang)}</p></div>`;
        suara(T().memasang);
        await tunggu(1400);
        if (k.selesai) return;
        k.akibat = { pesan: [] };
        k.app = 'pesan';
        k.aktif = k.w.akibat.kontak;
        k.info = false;
        el('hzLayar').classList.add('kedip');
        gambar();
        suara(k.w.akibat.banner);
        for (const p of k.w.akibat.pesan) {
            await tunggu(1600);
            if (k.selesai) return;
            k.akibat.pesan.push({ ...p, segar: true });
            gambar();
            k.akibat.pesan.forEach(x => { x.segar = false; });
            suara(`${p.saya ? 'Akunmu' : 'Ibu'}: ${p.teks}`);
        }
    }

    // ---------------------------------------------------------
    // Masukin HP, bus datang, penutup
    // ---------------------------------------------------------
    async function masukinHp() {
        const terlihat = id => k.kontak.some(x => x.pesan.some(p => p.file === id));
        const belum = k.kasus.files.filter(f => !f.status);
        if (belum.some(f => terlihat(f.id))) {
            const t = teksUmum.keluarKasus;
            if (!await tanyaDialog({ judul: t.chat.judul, teks: t.chat.teks, batal: t.kembali, ya: t.chat.lanjut })) return;
        }
        k.selesai = true;
        nomorMain++;   // pesan yang masih tertunda dibatalkan
        belum.forEach(f => { f.status = 'BELUM_DIPUTUSKAN'; });
        aturLatar('keluar-chat');
        bunyi('keluar');
        layar().innerHTML = `<div class="kz kz-rapat">
            <img class="kz-latar-penuh" src="${ASET}halte_wide.png" alt="Halte, bus datang">
            <p class="kz-jam hz-bus-datang" role="status">${escapeHTML(T().busDatang)}</p></div>`;
        await tunggu(matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 2200);
        penutup(belum.filter(f => terlihat(f.id)).length);
    }

    function penutup(jumlahBelum) {
        const a = k.akhir;
        const files = k.kasus.files;
        const bahaya = files.some(f => f.status === 'INFECTED');
        const hitung = kunci => files.filter(f => kunci(k.cek[f.id])).length;
        // Tanpa jawaban server (keluar lebih dulu), tanda dihitung dari pemeriksaan di layar ini
        const signs = a ? a.signs : {
            sumber: { found: hitung(c => c.sumber || c.tanya), total: files.length },
            jenis: { found: hitung(c => c.jenis), total: files.length },
            checksum: { found: 0, total: 0 }
        };
        let judul = a ? a.lesson_title : k.w.penutup.awal;
        let teks = a ? a.lesson_body : (jumlahBelum ? `${jumlahBelum} ${T().penutupBelum}` : '');
        if (bahaya) {
            judul = k.w.penutup.bahaya;
            teks = a ? a.ending : `${k.w.akibat.banner}.`;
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
            k.aktif = null;
            k.info = false;
            gambar();
            fokus(`[data-aksi="app"][data-id="${id}"]`);
        },
        obrolan(id) {
            if (!kontak(id) || k.akibat) return;
            const n = el('hzNotif');
            if (n) n.remove();
            k.app = 'pesan';
            k.aktif = id;
            k.info = false;
            gambar();
            fokus('.hz-kembali');
        },
        daftar() {
            if (k.akibat) return;
            if (k.info) { k.info = false; gambar(); fokus('[data-aksi="info"]'); return; }
            const tadi = k.aktif;
            k.aktif = null;
            gambar();
            fokus(`[data-aksi="obrolan"][data-id="${tadi}"]`);
        },
        async info() {
            if (k.akibat || !k.aktif) return;
            const x = kontak(k.aktif);
            k.info = true;
            gambar();
            fokus('.hz-kembali');
            catat(`${x.nama}: ${x.info.join(', ')}`);
            if (x.id === k.pengirim && !file(k.fileAwal).status && !k.cek[k.fileAwal].sumber && await periksa(k.fileAwal, 'sumber')) {
                k.cek[k.fileAwal].sumber = true;
            }
        },
        kontak(i) {
            const x = k.w.bukuKontak[Number(i)];
            if (x) catat(`${x.nama} di kontak: ${x.isi}`);
        },
        async balas(i) {
            const x = kontak(k.aktif), p = x && x.pilihan[Number(i)];
            if (!p || k.mengetik) return;
            const data = await sessionRequest('ask', { scenario_id: k.kasus.id, person_id: x.id, choice: p.no });
            if (!data) return;
            pakaiPilihan(x.id, p.no);
            x.pesan.push({ dari: 'saya', teks: p.teks, segar: true });
            suara(`Kamu: ${p.teks}`);
            gambar();
            fokus('.hz-kembali');
            catatTanya(data, x.nama);
            // Tidak ditunggu: selama dia mengetik, pemain tetap bisa pindah obrolan
            if (data.sent_file && !k.asliTerkirim) kirimAsli(data.replies);
            else ketikLalu(x.id, data.replies.map(teks => ({ dari: 'dia', teks })));
        },
        telepon(i) {
            const x = k.w.telepon[Number(i)];
            if (!x) return;
            k.panggilan = { i: Number(i), isi: [] };
            gambar();
            fokus('[data-aksi="tutup-telepon"]');
            suara(`${T().memanggil} ${x.nama}`);
            ngobrolDiTelepon(x, k.panggilan);   // tidak ditunggu, supaya Tutup tetap bisa ditekan
        },
        'tutup-telepon'() {
            k.panggilan = null;
            gambar();
            fokus('[data-aksi="app"][data-id="telepon"]');
        },
        async properti(id) {
            const f = file(id);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            k.cek[f.id].jenis = true;
            const dari = k.kontak.find(x => x.pesan.some(p => p.file === f.id));
            catat(`Nama file asli: ${b.real_name} (${b.file_type})`);
            const baris = d => d.map(([judul, isi]) => `<div><dt>${judul}</dt><dd>${escapeHTML(isi)}</dd></div>`).join('');
            bukaOv(`
                <h3 id="hzOvJudul">${escapeHTML(T().infoFile)}</h3>
                <dl class="kz-fakta">${baris([['Nama', b.real_name], ['Jenis', b.file_type], ['Ukuran', b.size],
                    ['Dari', dari ? `${dari.nama}${tersimpan(dari) ? ' (kontak tersimpan)' : ''}` : '-']])}</dl>
                <details><summary>Detail teknis</summary>
                    <dl class="kz-fakta">${baris([['Isi awal file', b.magic_bytes], ['Izin file', b.permission], ['Kode SHA-256', b.sha256]])}</dl></details>`, 'bawah');
        },
        async buka(id) {
            const f = file(id);
            const cek = await sessionRequest('preview', { file_id: f.id });
            if (!cek) return;
            k.fileAktif = f.id;
            if (cek.needs_install) {
                // Seperti di HP asli: membuka APK belum memasang apa pun
                const t = k.w.dialogPasang;
                bukaOv(`<h3 id="hzOvJudul">${escapeHTML(t.judul)}</h3><p>${escapeHTML(t.teks)}</p>
                    <div class="hz-ov-aksi">${tombol('tutup-ov', escapeHTML(t.batal), 'kz-pil')}${tombol('pasang', escapeHTML(t.ya), 'kz-pil utama', f.id)}</div>`, 'tengah');
                return;
            }
            if (!await putuskan(f.id, 'open')) return;
            const u = k.w.undangan;
            bukaOv(`<p class="hz-undangan-kecil">${escapeHTML(u.judul)}</p>
                <h3 id="hzOvJudul" class="hz-undangan-nama">${escapeHTML(u.nama)}</h3>
                <p>${escapeHTML(u.isi)}</p>
                <p class="hz-undangan-file">${escapeHTML((f.bukti && f.bukti.real_name) || f.shownName)}</p>
                <div class="hz-ov-aksi">${tombol('tutup-ov', 'Tutup', 'kz-pil')}</div>`, 'tengah undangan');
            tagih();   // tidak ditunggu
        },
        async pasang(id) {
            // Keputusan "open" untuk APK baru dikirim di sini
            const data = await putuskan(id, 'open');
            if (data && data.outcome === 'malware_opened') adeganAkibat();   // tidak ditunggu
        },
        'tutup-ov'() { tutupOv(); },
        async hapus(id) {
            const f = file(id);
            if (!await putuskan(f.id, 'delete')) return;
            toast(T().dihapus);
            suara(T().dihapus);
            fokus('.hz-kembali');
            if (f.id === k.fileAwal) { setelahFileNomorBaru(); return; }   // tidak ditunggu
            (async () => {
                await ketikLalu('rina', T().rinaTanya.map(teks => ({ dari: 'dia', teks })));
                tagih();
            })();
        },
        async blokir() {
            const x = kontak(k.aktif);
            if (!x || tersimpan(x) || x.diblokir) return;
            const f = file(k.fileAwal);
            if (x.id === k.pengirim && !f.status) {
                // Dicatat sebagai cek sumber dulu, lalu file dari nomor ini dihapus
                if (!await periksa(f.id, 'sumber')) return;
                k.cek[f.id].sumber = true;
                if (!await putuskan(f.id, 'delete')) return;
                setelahFileNomorBaru();   // tidak ditunggu
            }
            x.diblokir = true;
            gambar();
            fokus('.hz-kembali');
            toast(T().diblokir);
            suara(T().diblokir);
        },
        keluar() { return masukinHp(); }
    };

    function jalankan(nama, id) {
        if (!aksi[nama] || k.selesai) return;
        // Masukin HP menunggu dialog pemain, jadi tidak memegang kunci permintaan server
        if (nama === 'keluar') return aksi.keluar();
        withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();
