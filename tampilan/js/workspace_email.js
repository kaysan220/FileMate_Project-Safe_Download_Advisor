/* =========================================================
   WORKSPACE_EMAIL.JS — Kasus email di laptop
   Dipanggil switchScenario() di game.js kalau skenario punya
   workspace.jenis === 'email'.
   Kunci jawaban tetap di server:
     /inspect "sumber"   -> pemain membuka alamat lengkap pengirim
     /ask                -> balasan orang yang ditanya
     /inspect "properti" -> fakta file, tanpa vonis aman atau berbahaya
   Memakai dari common.js: escapeHTML.
   Dari game.js: currentScore, sessionRequest, withGameLock, setScore, tampilkanPenutupKasus.
   ========================================================= */
const WorkspaceEmail = (() => {
    let k = null;        // keadaan kasus yang sedang dimainkan
    let nomorMain = 0;   // pewaktu dari kasus lama diabaikan

    const IKON_FILE = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;
    const IKON_KLIP = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`;
    const IKON_BAWAH = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
    const IKON_KEMBALI = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;

    const el = id => document.getElementById(id);
    const file = id => k.kasus.files.find(f => f.id === id);
    const surat = id => k.surat.find(s => s.id === id);
    const kapital = t => t.charAt(0).toUpperCase() + t.slice(1);
    const inisial = nama => (/^[A-Za-z]/.test(nama) ? nama[0].toUpperCase() : '?');
    const tombol = (aksi, teks, jenis = 'ghost', id = '') =>
        `<button type="button" class="btn btn-${jenis}" data-aksi="${aksi}"${id ? ` data-id="${escapeHTML(id)}"` : ''}>${teks}</button>`;
    const tampil = s => !s.datangSetelah || s.sudahDatang;
    const harusMemilih = () => !!el('weFolder');   // adegan akibat menunggu pilihan pemain
    const tunggu = ms => {
        const n = nomorMain;
        return new Promise(ok => setTimeout(() => { if (n === nomorMain) ok(); }, ms));
    };

    // ---------- Fokus keyboard ----------
    const fokus = pilih => { const b = el('wsLaptop').querySelector(pilih); if (b) b.focus({ preventScroll: true }); };
    const cariTombol = (aksi, id = '') => [...el('wsLaptop').querySelectorAll('[data-aksi]')]
        .find(b => b.dataset.aksi === aksi && (b.dataset.id || '') === id);
    const pulihkanFokus = kunci => { const b = kunci && cariTombol(kunci.aksi, kunci.id); if (b && !b.disabled) b.focus({ preventScroll: true }); };
    function kunciFokus() {
        const f = document.activeElement;
        if (!f || !el('wsLaptop').contains(f) || f.closest('#weLembar') || !f.dataset.aksi) return null;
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
            surat: w.email.map(s => ({ ...s, dibaca: !!s.dibaca, alamatTerlihat: false, sudahDatang: false, segar: false })),
            aktif: null, fileAktif: null, fokusLama: null,
            cek: Object.fromEntries(kasus.files.map(f => [f.id, { sumber: false, jenis: false, tanya: false }])),
            desakan: (w.desakan || []).map(d => ({ ...d, terkirim: false })),
            diputuskanTanpaCek: 0, akhir: null,
            akibat: null   // null, 'berjalan', 'dihentikan', atau 'menyebar'
        };
        el('wsWaktu').textContent = w.waktu || '';
        el('wsKasus').textContent = `Kasus ${nomor} dari ${total}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('wsLabel').textContent = 'Laptop kantor';
        el('wsPenutup').innerHTML = '';
        el('wsLaptop').className = 'laptop';
        el('wsLaptop').innerHTML = `
            <div class="laptop-atas"><strong>Surat</strong><span>kamu@sinarjaya.example</span></div>
            <div class="surat">
                <nav class="surat-daftar" id="weDaftar" aria-label="Kotak masuk"></nav>
                <div class="surat-baca" id="weBaca" tabindex="-1"></div>
            </div>
            <div class="surat-bawah" id="weBawah"></div>`;
        el('wsLaptop').onclick = e => {
            if (e.target.id === 'weLembar') return harusMemilih() ? null : jalankan('tutup');   // klik di luar dialog
            const t = e.target.closest('[data-aksi]');
            if (t && !t.disabled) jalankan(t.dataset.aksi, t.dataset.id);
        };
        el('wsLaptop').onkeydown = e => {
            if (e.key === 'Escape' && el('weLembar') && !harusMemilih()) { e.preventDefault(); tutupLembar(); }
        };
        gambarDaftar();
        gambarBaca();
    }

    // ---------------------------------------------------------
    // Menggambar layar
    // ---------------------------------------------------------
    function gambarDaftar() {
        const ingat = kunciFokus();
        const daftar = k.surat.filter(tampil).reverse();   // terbaru di atas
        const belum = daftar.filter(s => !s.dibaca).length;
        el('weDaftar').innerHTML = `
            <h3>Kotak masuk${belum ? ` <span class="surat-klip">(${belum} belum dibaca)</span>` : ''}</h3>
            <ul>${daftar.map(s => `
                <li><button type="button" class="surat-baris ${s.dibaca ? '' : 'belum'} ${s.id === k.aktif ? 'aktif' : ''} ${s.segar ? 'muncul' : ''}"
                    data-aksi="baca" data-id="${escapeHTML(s.id)}" ${s.id === k.aktif ? 'aria-current="true"' : ''}>
                    <span class="surat-atas"><strong>${escapeHTML(s.nama)}</strong><span>${escapeHTML(s.jam)}</span></span>
                    <span class="surat-subjek">${s.dibaca ? '' : '<span class="ws-suara">Belum dibaca: </span>'}${escapeHTML(s.subjek)}</span>
                    ${s.file ? `<span class="surat-klip">${IKON_KLIP} 1 lampiran</span>` : ''}
                </button></li>`).join('')}
            </ul>`;
        daftar.forEach(s => { s.segar = false; });
        pulihkanFokus(ingat);
    }

    function ketLampiran(f) {
        if (!f.status) return f.size;
        if (f.aksi === 'open') return 'Sudah dibuka';
        return f.dilaporkan ? 'Dilaporkan ke IT' : 'Dihapus';
    }

    function gambarBaca() {
        const s = k.aktif && surat(k.aktif);
        if (!s) {
            el('weBaca').innerHTML = '<p class="surat-kosong">Pilih email untuk dibaca.</p>';
            return;
        }
        const f = s.file && file(s.file);
        el('weBaca').innerHTML = `
            <button type="button" class="surat-kembali" data-aksi="daftar">${IKON_KEMBALI} Kotak masuk</button>
            <h3 id="weSubjek" tabindex="-1">${escapeHTML(s.subjek)}</h3>
            <div class="pengirim">
                <span class="avatar" aria-hidden="true">${escapeHTML(inisial(s.nama))}</span>
                <div class="pengirim-teks">
                    <button type="button" class="pengirim-nama" data-aksi="alamat" data-id="${escapeHTML(s.id)}"
                        aria-expanded="${s.alamatTerlihat}" aria-label="${escapeHTML(s.nama)}, lihat alamat pengirim">${escapeHTML(s.nama)} ${IKON_BAWAH}</button>
                    ${s.alamatTerlihat ? `<span class="pengirim-alamat">${escapeHTML(s.alamat)}</span>` : ''}
                    <span class="pengirim-ket">kepada saya · ${escapeHTML(s.jam)}</span>
                </div>
            </div>
            <div class="surat-isi">${s.isi.map(p => `<p>${escapeHTML(p)}</p>`).join('')}</div>
            ${f ? `<button type="button" class="lampiran" data-aksi="file" data-id="${escapeHTML(f.id)}" ${f.status ? 'disabled' : ''}>
                ${IKON_FILE}<span>${escapeHTML(f.shownName)}<span>${escapeHTML(ketLampiran(f))}</span></span></button>` : ''}
            ${f && s.tanya ? bagianTanya(s, f) : ''}`;
    }

    function bagianTanya(s, f) {
        const t = s.tanya;
        if (s.ditanya) {
            return `<div class="surat-tanya">
                <p class="surat-tanya-judul">Kamu tanya ${escapeHTML(t.ke)} lewat ${escapeHTML(t.lewat)}</p>
                <p>"${escapeHTML(s.jawab)}"</p>
            </div>`;
        }
        if (f.status) return '';
        return `<div class="surat-tanya">
            ${tombol('tanya', `Tanya ${escapeHTML(t.ke)} lewat ${escapeHTML(t.lewat)}`, 'ghost', s.id)}
        </div>`;
    }

    // ---------- Dialog (pilihan lampiran, properti, konfirmasi) ----------
    function bukaLembar(isi, asal) {
        tutupLembar(false);
        if (asal) k.fokusLama = asal;
        el('wsLaptop').insertAdjacentHTML('beforeend', `
            <div class="lembar-latar" id="weLembar">
                <div class="lembar" role="dialog" aria-modal="true" aria-labelledby="weLembarJudul">${isi}</div>
            </div>`);
        fokus('#weLembar button');
    }

    function tutupLembar(pulihkan = true) {
        const l = el('weLembar');
        if (!l) return;
        l.remove();
        if (!pulihkan) return;
        pulihkanFokus(k.fokusLama);
        // Tombol asalnya bisa sudah nonaktif (lampiran sudah diputuskan)
        if (!el('wsLaptop').contains(document.activeElement)) fokus('#weSubjek');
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
        gambarDaftar();
        gambarBaca();
        fokus('#weSubjek');
        setelahKeputusan();   // tidak ditunggu
        return data;
    }

    async function setelahKeputusan() {
        if (k.akhir) return tawarkanPenutup();
        const sudah = k.kasus.files.filter(f => f.status).length;
        for (const d of k.desakan.filter(x => !x.terkirim && sudah >= x.setelah)) {
            d.terkirim = true;
            tunggu(1200).then(() => notif(d.dari, d.teks));
        }
        const datang = k.surat.filter(s => s.datangSetelah && !s.sudahDatang && sudah >= s.datangSetelah);
        for (const s of datang) {
            s.sudahDatang = true;   // ditandai dulu supaya tidak datang dua kali
            await tunggu(2200);
            s.segar = true;
            const hari = (k.w.waktu || '').split(',')[0];
            el('wsWaktu').textContent = hari ? `${hari}, ${s.jam}` : s.jam;
            el('wsSuara').textContent = `Email baru dari ${s.nama}: ${s.subjek}`;
            gambarDaftar();
        }
    }

    // ---------- Notifikasi chat kantor di pojok laptop ----------
    async function notif(dari, teks) {
        const lama = el('weNotif');
        if (lama) lama.remove();
        el('wsLaptop').insertAdjacentHTML('beforeend', `
            <div class="notif-laptop" id="weNotif" role="status">
                <strong>Chat kantor · ${escapeHTML(dari)}</strong>${escapeHTML(teks)}
            </div>`);
        const ini = el('weNotif');
        await tunggu(6000);
        ini.remove();
    }

    // ---------------------------------------------------------
    // Akibat lampiran jebakan dibuka (skor sudah dihitung server)
    // ---------------------------------------------------------
    const BERKAS_BERSAMA = ['Laporan_Penjualan.xlsx', 'Formulir_Data_Karyawan.docx', 'Daftar_Berkas_Rapat.pdf',
        'Notulen_Rapat_Senin.docx', 'Jadwal_Shift_Desember.xlsx'];

    async function adeganAkibat() {
        k.akibat = 'berjalan';
        await tunggu(2500);
        notif('Andi', 'Kok laporan penjualan di folder bersama nggak bisa dibuka?');
        await tunggu(2500);
        notif('HRD', 'Formulir di folder bersama juga rusak. Ada yang buka lampiran aneh?');
        await tunggu(2000);
        if (el('weNotif')) el('weNotif').remove();   // jangan menutupi judul adegan
        let rusak = 2;
        const daftar = () => BERKAS_BERSAMA.map((n, i) => `<li><span>${n}</span>
            <span class="${i < rusak ? 'rusak' : ''}">${i < rusak ? 'Tidak bisa dibuka' : 'Bisa dibuka'}</span></li>`).join('');
        bukaLembar(`
            <h3 id="weLembarJudul">Berkas di folder bersama ikut rusak</h3>
            <p>Sejak lampiran tadi dibuka, berkas teman sekantor di folder bersama satu per satu tidak bisa dibuka.</p>
            <ul class="folder-bersama" id="weFolder">${daftar()}</ul>
            <div class="tombol-baris">${tombol('lanjut-kerja', 'Lanjut kerja dulu')}${tombol('putus-wifi', 'Putuskan Wi-Fi dan lapor IT', 'primary')}</div>`);
        k.fokusLama = null;
        el('wsSuara').textContent = 'Berkas di folder bersama ikut rusak. Pilih: lanjut kerja dulu, atau putuskan Wi-Fi dan lapor IT.';
        while (k.akibat === 'berjalan' && rusak < BERKAS_BERSAMA.length) {
            await tunggu(1600);
            if (k.akibat !== 'berjalan' || !el('weFolder')) break;
            rusak++;
            el('weFolder').innerHTML = daftar();
        }
    }

    // ---------------------------------------------------------
    // Penutup kasus
    // ---------------------------------------------------------
    function tawarkanPenutup() {
        const adeganBelumBeres = k.kasus.files.some(f => f.status === 'INFECTED') && (!k.akibat || k.akibat === 'berjalan');
        if (!k.akhir || adeganBelumBeres) return;   // adegan akibat dibiarkan selesai dulu
        el('weBawah').innerHTML = `<p>Semua lampiran sudah kamu putuskan.</p>${tombol('ringkasan', 'Lihat ringkasan kasus', 'primary')}`;
        el('wsSuara').textContent = 'Semua lampiran sudah kamu putuskan. Tombol Lihat ringkasan kasus ada di bawah.';
    }

    function penutup() {
        tutupLembar(false);
        const a = k.akhir;
        const kelompok = k.surat.filter(s => s.file && file(s.file).jebakan).map(s => {
            const f = file(s.file), c = k.cek[f.id], b = f.bukti;
            return {
                judul: `${s.subjek} (${s.nama})`,
                tanda: [
                    ['Alamatnya cocok?', `Dikirim dari ${s.alamat}. Bandingkan dengan email lain dari ${s.nama}.`, c.sumber || c.tanya],
                    ['Benar dokumen?', b ? `Nama lengkapnya ${b.real_name}, jenisnya ${b.file_type}.`
                        : 'Properti lampiran menunjukkan nama lengkap dan jenis aslinya.', c.jenis],
                    ['Bisa dibuktikan?', s.tanya ? `${kapital(s.tanya.ke)} bisa ditanya lewat ${s.tanya.lewat}.`
                        : 'Pengirimnya bisa ditanya lewat jalur lain.', c.tanya]
                ]
            };
        });
        // Pasangan alamat yang paling mirip dijadikan bukti utama
        const pasangan = k.surat.filter(s => s.file && file(s.file).jebakan).map(s => {
            const asli = k.surat.find(x => x.nama === s.nama && !(x.file && file(x.file).jebakan));
            return asli && { asli: asli.alamat, palsu: s.alamat, nama: s.nama };
        }).filter(Boolean);
        const mirip = pasangan.find(p => p.asli.length === p.palsu.length) || pasangan[0];
        const files = k.kasus.files;
        const asliDihapus = files.filter(f => !f.jebakan && f.aksi === 'delete').length;
        const cerita = [a.ending];
        if (k.akibat === 'dihentikan') cerita.push('Kamu langsung memutus Wi-Fi dan lapor IT, jadi penyebarannya berhenti.');
        if (k.akibat === 'menyebar') cerita.push('Kamu lanjut kerja dulu, jadi berkas satu kantor ikut rusak sebelum IT turun tangan.');
        if (files.some(f => f.jebakan && f.dilaporkan)) cerita.push('Lampiran palsu yang kamu laporkan membantu IT memblokir pengirimnya.');
        if (asliDihapus) cerita.push(`${asliDihapus} lampiran asli ikut kamu hapus.`);
        if (k.diputuskanTanpaCek) cerita.push(`${k.diputuskanTanpaCek} lampiran kamu putuskan tanpa diperiksa.`);
        tampilkanPenutupKasus({
            judul: a.lesson_title, signs: a.signs,
            bukti: mirip && {
                asli: [`Alamat asli ${mirip.nama}`, mirip.asli], palsu: ['Alamat di email palsu', mirip.palsu],
                ket: 'Nama pengirimnya sama, tapi alamatnya beda.'
            },
            cerita, kelompok, tips: a.real_life_tip, berita: a.real_case
        });
    }

    // ---------------------------------------------------------
    // Semua tombol lewat sini
    // ---------------------------------------------------------
    const aksi = {
        baca(id) {
            const s = surat(id);
            if (!s) return;
            k.aktif = id;
            s.dibaca = true;
            el('wsLaptop').classList.add('baca');
            gambarDaftar();
            gambarBaca();
            el('weBaca').scrollTop = 0;
            fokus('#weSubjek');
        },
        daftar() {
            el('wsLaptop').classList.remove('baca');
            pulihkanFokus({ aksi: 'baca', id: k.aktif || '' });
        },
        async alamat(id) {
            const s = surat(id);
            s.alamatTerlihat = !s.alamatTerlihat;
            gambarBaca();
            pulihkanFokus({ aksi: 'alamat', id });
            if (s.alamatTerlihat) el('wsSuara').textContent = `Alamat pengirim: ${s.alamat}`;
            if (s.alamatTerlihat && s.file && !file(s.file).status && !k.cek[s.file].sumber && await periksa(s.file, 'sumber')) {
                k.cek[s.file].sumber = true;
            }
        },
        file(id) {
            k.fileAktif = id;
            bukaLembar(`
                <h3 id="weLembarJudul">${escapeHTML(file(id).shownName)}</h3>
                <button type="button" class="pilihan" data-aksi="buka">Buka</button>
                <button type="button" class="pilihan" data-aksi="properti">Lihat properti</button>
                <button type="button" class="pilihan" data-aksi="lapor">Laporkan ke IT</button>
                <button type="button" class="pilihan" data-aksi="hapus">Hapus lampiran</button>
                <button type="button" class="pilihan" data-aksi="tutup">Batal</button>`, { aksi: 'file', id });
        },
        tutup() { tutupLembar(); },
        async properti() {
            const f = file(k.fileAktif);
            const b = f.bukti || await periksa(f.id, 'properti');
            if (!b) return;
            f.bukti = b;
            k.cek[f.id].jenis = true;
            const baris = d => d.map(([judul, isi]) => `<div><dt>${judul}</dt><dd>${escapeHTML(isi)}</dd></div>`).join('');
            bukaLembar(`
                <h3 id="weLembarJudul">Properti</h3>
                <dl class="fakta">${baris([['Nama lengkap', b.real_name], ['Jenis', b.file_type], ['Ukuran', b.size]])}</dl>
                <details>
                    <summary>Detail teknis</summary>
                    <dl class="fakta">${baris([['Isi awal file', b.magic_bytes], ['Izin', b.permission], ['Kode SHA-256', b.sha256]])}</dl>
                </details>
                <div class="tombol-baris">${tombol('file', 'Kembali', 'ghost', f.id)}${tombol('tutup', 'Tutup')}</div>`);
        },
        async buka() {
            const f = file(k.fileAktif);
            const data = await putuskan(f.id, 'open');
            if (!data) return;
            const jebakan = data.outcome === 'malware_opened';
            const isi = jebakan
                ? '<p>File ini tidak bisa dibuka. Tidak ada yang terjadi di layar.</p>'
                : '<p>Dokumen terbuka. Isinya sesuai dengan yang disebut di email.</p>';
            bukaLembar(`<h3 id="weLembarJudul">${escapeHTML(f.shownName)}</h3>${isi}
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            if (jebakan && !k.akibat) adeganAkibat();   // tidak ditunggu
        },
        async tanya(id) {
            const s = surat(id);
            if (!s || !s.tanya || s.ditanya) return;
            const t = s.tanya;
            const data = await sessionRequest('ask', { scenario_id: k.kasus.id, person_id: id });
            if (!data) return;
            file(s.file).inspected = true;
            const jawab = data.replies.join(' ');
            bukaLembar(`
                <h3 id="weLembarJudul">${escapeHTML(kapital(t.ke))} · ${escapeHTML(t.lewat)}</h3>
                <div class="tanya-isi" id="weTanyaIsi">
                    <div class="gelembung saya">${escapeHTML(data.question)}</div>
                    <p class="mengetik">${t.lewat === 'telepon' ? 'Menyambungkan...' : 'sedang mengetik...'}</p>
                </div>
                <div class="tombol-baris">${tombol('tutup', 'Tutup')}</div>`, { aksi: 'tanya', id });
            el('wsSuara').textContent = `Kamu: ${data.question}`;
            await tunggu(1300);
            s.ditanya = true;
            s.jawab = jawab;
            k.cek[s.file].tanya = true;
            const isi = el('weTanyaIsi');
            if (isi) {
                isi.querySelector('.mengetik').remove();
                isi.insertAdjacentHTML('beforeend', `<div class="gelembung muncul">${escapeHTML(jawab)}</div>`);
            }
            el('wsSuara').textContent = `${t.ke}: ${jawab}`;
            gambarBaca();
        },
        'putus-wifi'() {
            k.akibat = 'dihentikan';
            bukaLembar(`
                <h3 id="weLembarJudul">Laptopmu sudah diputus dari jaringan</h3>
                <p>Bagian IT langsung datang. Penyebarannya berhenti, dan berkas yang rusak dipulihkan dari cadangan semalam. Rapat jam 10 mundur setengah jam.</p>
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            tawarkanPenutup();
        },
        async 'lanjut-kerja'() {
            k.akibat = 'menyebar';
            tutupLembar();
            await tunggu(2500);
            bukaLembar(`
                <h3 id="weLembarJudul">Bagian IT menelepon</h3>
                <p>"Berkas satu kantor nggak bisa dibuka. Laptopmu kami cabut dari jaringan sekarang, jangan dipakai dulu."</p>
                <div class="tombol-baris">${tombol('tutup', 'Tutup', 'primary')}</div>`);
            k.fokusLama = null;
            el('wsSuara').textContent = 'Bagian IT menelepon: berkas satu kantor tidak bisa dibuka.';
            tawarkanPenutup();
        },
        lapor() {
            bukaLembar(`
                <h3 id="weLembarJudul">Laporkan ke IT?</h3>
                <p>Lampiran ini dikirim ke bagian IT untuk diperiksa, lalu dihapus dari kotak masukmu.</p>
                <div class="tombol-baris">${tombol('file', 'Batal', 'ghost', k.fileAktif)}${tombol('lapor-ya', 'Laporkan', 'primary')}</div>`);
        },
        async 'lapor-ya'() {
            const f = file(k.fileAktif);
            f.dilaporkan = true;
            if (!await putuskan(f.id, 'delete')) f.dilaporkan = false;
            else el('wsSuara').textContent = 'Lampiran dilaporkan ke IT.';
        },
        hapus() {
            bukaLembar(`
                <h3 id="weLembarJudul">Hapus lampiran ini?</h3>
                <p>Lampiran yang dihapus tidak bisa dikembalikan.</p>
                <div class="tombol-baris">${tombol('file', 'Batal', 'ghost', k.fileAktif)}${tombol('hapus-ya', 'Hapus', 'primary')}</div>`);
        },
        async 'hapus-ya'() {
            if (await putuskan(k.fileAktif, 'delete')) el('wsSuara').textContent = 'Lampiran dihapus.';
        },
        ringkasan() { penutup(); }
    };

    function jalankan(nama, id) {
        if (aksi[nama]) withGameLock(async () => { await aksi[nama](id); });
    }

    return { mulai };
})();
