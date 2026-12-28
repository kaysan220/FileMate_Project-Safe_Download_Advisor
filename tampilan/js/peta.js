// Benda selain perangkat cuma menampilkan teks, tanpa skor dan tanpa request ke server.
const Peta = (() => {
    const ASET = '../tampilan/aset/peta/';
    const LEBAR = 960, TINGGI = 540;
    const KUNCI_PETUNJUK = 'filemate_petunjuk_peta';

    let buka = null;   // membuka workspace kasus yang sedang tampil
    let jenis = '';
    let sedangMasuk = false;
    let temuan = [];   // teks gelembung yang sudah dibaca, masuk ke Catatan temuan
    let jenisSentuhan = 'mouse';
    const el = id => document.getElementById(id);
    const persen = (n, total) => `${(n / total * 100).toFixed(3)}%`;
    const posisi = ([x, y, w, h]) =>
        `left:${persen(x, LEBAR)};top:${persen(y, TINGGI)};width:${persen(w, LEBAR)};height:${persen(h, TINGGI)}`;
    // Titik benda 12px, titik perangkat (ada notifikasi) 16px, seperti frame Figma
    const titik = ([x, y], id) => `<span class="peta-titik${id === 'perangkat' ? '' : ' kecil'}" data-titik="${id}" aria-hidden="true" style="left:${persen(x, LEBAR)};top:${persen(y, TINGGI)}"></span>`;
    // Label di atas benda kalau bendanya menempel di bawah layar
    const labelAtas = ([, y, , h]) => (y + h > TINGGI * 0.7 ? ' label-atas' : '');
    const gerakDikurangi = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

    function gambarBenda(g) {
        const [, , w, h] = g.kotak;
        // Diputar 90°: gambar asli tegak, jadi lebar dan tingginya ditukar di dalam kotak yang sudah mendatar
        const isiGambar = g.putar === 90
            ? `<img src="${ASET}${g.src}" alt="" style="position:absolute;left:50%;top:50%;width:${(h / w * 100).toFixed(2)}%;height:${(w / h * 100).toFixed(2)}%;transform:translate(-50%,-50%) rotate(90deg)">`
            : `<img src="${ASET}${g.src}" alt=""${g.putar ? ` style="transform:rotate(${g.putar}deg)"` : ''}>`;
        const isi = g.isi ? `<p><strong>${escapeHTML(g.isi[0])}</strong><span>${escapeHTML(g.isi[1])}</span></p>` : '';
        const untuk = g.untuk === undefined ? '' : ` data-untuk="${g.untuk}"`;
        return `<div class="peta-benda"${untuk} style="${posisi(g.kotak)}">${isiGambar}${isi}</div>`;
    }

    function layarMini(l) {
        if (!l) return '';
        const ikon = `<ul class="mini-ikon">${l.ikon.map(n => `<li><i aria-hidden="true"></i>${escapeHTML(n)}</li>`).join('')}</ul>`;
        const atas = l.jam ? `<p class="mini-status">${escapeHTML(l.jam)}</p><p class="mini-judul">${escapeHTML(l.judul)}</p>` : '';
        return `<div class="peta-layar${l.jam ? ' hp-mini' : ''}" style="${posisi(l.kotak)}" aria-hidden="true">${atas}${ikon}</div>`;
    }

    // Gambar tempat tanpa hotspot; workspace memakainya lagi sebagai latar yang diperbesar
    function isiAdegan(t) {
        return `<img class="peta-latar" src="${ASET}${t.latar}" alt="">
                ${t.malam ? '<div class="peta-gelap" aria-hidden="true"></div><div class="peta-meja" aria-hidden="true"></div>' : ''}
                ${(t.gambar || []).map(gambarBenda).join('')}
                ${layarMini(t.layar)}`;
    }

    function adegan(jenis, kasus) {
        const statis = TAMPILAN_UI.tempat[jenis];
        const t = kasus ? {
            ...statis,
            gambar: statis.gambar.map(g => Number.isInteger(g.untuk) && kasus.workspace.tempat.benda[g.untuk]
                ? { ...g, isi: kasus.workspace.tempat.benda[g.untuk].isi }
                : g)
        } : statis;
        return `<div class="peta-gambar ${t.malam ? 'malam' : ''}" aria-hidden="true">${isiAdegan(t)}</div>`;
    }

    function tampilkan(kasus, nomor, semuaKasus, bukaWorkspace) {
        const statis = TAMPILAN_UI.tempat[kasus.workspace.jenis];
        const w = kasus.workspace;
        const t = {
            ...statis,
            ...w.tempat,
            waktu: w.waktu,
            gambar: statis.gambar.map(g => Number.isInteger(g.untuk) && w.tempat.benda[g.untuk]
                ? { ...g, isi: w.tempat.benda[g.untuk].isi }
                : g),
            benda: w.tempat.benda.map(b => ({
                ...statis.benda.find(x => x.id === b.id),
                ...b
            }))
        };
        buka = bukaWorkspace;
        jenis = kasus.workspace.jenis;
        sedangMasuk = false;
        aturLatar(`peta-${jenis}`);
        temuan = [];
        aturHud(t);
        el('wsKasus').textContent = `Kasus ${nomor} dari ${semuaKasus.length}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('workspacePanel').classList.add('ws-peta');

        // Benda yang punya gambar sendiri menyala mengikuti bentuk gambarnya, bukan kotak
        const adaGambar = id => ((t.gambar || []).some(g => g.untuk === id) ? ' ada-gambar' : '');
        const hotspot = (b, i) => `<button type="button" class="peta-hotspot${labelAtas(b.kotak)}${adaGambar(i)}" data-benda="${i}" data-label="${escapeHTML(b.label)}"
            style="${posisi(b.kotak)}" aria-label="${escapeHTML(b.label)}" aria-expanded="false"></button>`;
        const daftarTempat = semuaKasus.map((s, i) => {
            const nama = s.workspace.tempat.nama;
            if (i + 1 < nomor) return `<li><span>${escapeHTML(nama)}</span><small>Selesai</small></li>`;
            if (i + 1 > nomor) return `<li><span>${escapeHTML(nama)}</span><small>Nanti</small></li>`;
            return `<li><button type="button" class="peta-tempat" data-perangkat>
                <span>${escapeHTML(nama)}</span><small>Buka ${escapeHTML(t.perangkat.label.toLowerCase())}</small></button></li>`;
        }).join('');

        let petunjuk = '';
        try {
            if (!localStorage.getItem(KUNCI_PETUNJUK)) {
                const p = teksUmum.petunjukAwal;
                petunjuk = `<div class="peta-petunjuk" id="petaPetunjuk" role="note"><strong>${escapeHTML(p.judul)}</strong><span>${escapeHTML(p.teks)}</span></div>`;
                localStorage.setItem(KUNCI_PETUNJUK, '1');
            }
        } catch (e) { /* mode privat: petunjuk tidak ditampilkan */ }

        el('wsPeta').innerHTML = `
            <div class="peta-gambar ${t.malam ? 'malam' : ''}" id="petaGambar">
                ${isiAdegan(t)}
                ${t.benda.map(hotspot).join('')}
                <button type="button" class="peta-hotspot${labelAtas(t.perangkat.kotak)}${adaGambar('perangkat')}" data-perangkat data-label="${escapeHTML(t.perangkat.label)}" style="${posisi(t.perangkat.kotak)}"
                    aria-label="Buka ${escapeHTML(t.perangkat.label.toLowerCase())}, ada notifikasi baru"></button>
                ${titik(t.perangkat.titik, 'perangkat')}
                ${t.benda.map((b, i) => titik(b.titik, i)).join('')}
                <p class="peta-tugas">${escapeHTML(t.tugas)}</p>
                ${petunjuk}
                <div class="peta-gelembung" id="wsGelembung" role="status" hidden></div>
            </div>
            <div class="peta-kecil">
                <p class="peta-tugas-kecil">${escapeHTML(t.tugas)}</p>
                <ol class="peta-daftar" aria-label="Tempat hari ini">${daftarTempat}</ol>
                <div class="peta-lain">
                    ${t.benda.map((b, i) => `<button type="button" class="btn btn-ghost btn-sm" data-benda="${i}" aria-expanded="false">${escapeHTML(b.label)}</button>`).join('')}
                </div>
                <p class="peta-gelembung-kecil" id="wsGelembungKecil" role="status" hidden></p>
            </div>`;
        const wadah = el('wsPeta');
        wadah.onpointerdown = e => { jenisSentuhan = e.pointerType; };
        wadah.onclick = e => {
            const p = el('petaPetunjuk');
            if (p) p.remove();
            const t2 = e.target.closest('[data-perangkat], [data-benda]');
            const disentuh = wadah.querySelector('.disentuh');
            if (disentuh && disentuh !== t2) disentuh.classList.remove('disentuh');
            if (!t2) return tutupGelembung();
            // Layar sentuh tidak punya hover: ketukan pertama menampilkan nama benda, ketukan kedua membukanya
            if (jenisSentuhan === 'touch' && t2.classList.contains('peta-hotspot') && !t2.classList.contains('disentuh')) {
                tutupGelembung();
                t2.classList.add('disentuh');
                return;
            }
            if (t2.hasAttribute('data-perangkat')) return masuk(t.perangkat.kotak);
            if (t2.getAttribute('aria-expanded') !== 'true') bunyi(bendaKertas(t, Number(t2.dataset.benda)) ? 'kertas' : 'ketuk');
            tukarGelembung(t2, t.benda[Number(t2.dataset.benda)]);
        };
        wadah.onkeydown = e => {
            if (e.key === 'Escape' && !el('wsGelembung').hidden) { e.preventDefault(); tutupGelembung(true); }
        };
    }

    // Notes, amplop, dan poster berbunyi kertas; benda lain berbunyi ketukan
    const bendaKertas = (t, i) => (t.gambar || []).some(g => g.untuk === i && /catatan|amplop|poster/.test(g.src));

    function tukarGelembung(tombol, benda) {
        if (tombol.getAttribute('aria-expanded') === 'true') return tutupGelembung();
        tutupGelembung();
        tombol.setAttribute('aria-expanded', 'true');
        tombol.classList.add('aktif');
        el('wsGelembungKecil').textContent = benda.teks;
        el('wsGelembungKecil').hidden = false;
        const g = el('wsGelembung');
        const [x, y, w, h] = benda.kotak;
        // Di bawah bendanya, kecuali benda yang letaknya rendah
        const bawah = y + h < TINGGI * 0.6;
        const tengah = Math.min(Math.max((x + w / 2) / LEBAR, 0.16), 0.84);
        g.textContent = benda.teks;
        if (!temuan.includes(benda.teks)) temuan.push(benda.teks);
        const t = el('wsPeta').querySelector(`[data-titik="${tombol.dataset.benda}"]`);
        if (t) t.classList.add('dicek');
        g.style.left = `${(tengah * 100).toFixed(2)}%`;
        g.style.top = bawah ? persen(y + h + 8, TINGGI) : '';
        g.style.bottom = bawah ? '' : persen(TINGGI - y + 8, TINGGI);
        g.hidden = false;
    }

    function tutupGelembung(kembalikanFokus = false) {
        const aktif = el('wsPeta').querySelectorAll('[aria-expanded="true"]');
        aktif.forEach(b => { b.setAttribute('aria-expanded', 'false'); b.classList.remove('aktif'); });
        el('wsGelembung').hidden = true;
        el('wsGelembungKecil').hidden = true;
        if (kembalikanFokus) {
            const b = [...aktif].find(x => x.offsetParent);
            if (b) b.focus();
        }
    }

    // Kamera mendekat ke perangkat, lalu workspace dibuka
    function masuk(kotak) {
        if (sedangMasuk) return;
        sedangMasuk = true;
        tutupGelembung();
        bunyi('masuk');
        const gambar = el('petaGambar');
        const selesai = () => {
            el('workspacePanel').classList.remove('ws-peta');
            el('wsPeta').innerHTML = '';
            buka();
            const pertama = [...el('workspacePanel').querySelectorAll('#wsLayar [data-aksi]')].find(b => b.offsetParent);
            if (pertama) pertama.focus({ preventScroll: true });
        };
        if (!gambar || !gambar.offsetParent || gerakDikurangi()) return selesai();
        const [x, y, w, h] = kotak;
        const skala = Math.min(LEBAR / w, TINGGI / h) * 0.8;
        gambar.style.transformOrigin = `${persen(x + w / 2, LEBAR)} ${persen(y + h / 2, TINGGI)}`;
        gambar.classList.add('mendekat');
        gambar.style.transform = `scale(${skala.toFixed(3)})`;
        setTimeout(selesai, 480);
    }

    function izinFile(b) {
        const izin = b.permission || '';
        if (/x/.test(izin)) return `${izin} (bisa dijalankan)`;
        if (/\.apk$/i.test(b.real_name || '')) return `${izin} (baru jalan setelah dipasang)`;
        return `${izin} (tidak bisa dijalankan)`;
    }
    // Nama dan kode panjang boleh patah baris di layar sempit
    const namaFile = teks => escapeHTML(teks).replace(/_/g, '_<wbr>');
    const kodeFile = teks => (String(teks || '').match(/.{1,8}/g) || []).map(escapeHTML).join('<wbr>');

    return { tampilkan, adegan, temuan: () => [...temuan], izinFile, namaFile, kodeFile };
})();
