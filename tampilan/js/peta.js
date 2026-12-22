/* =========================================================
   PETA.JS — Layar peta sebelum tiap kasus workspace
   Dipanggil switchScenario() di game.js. Klik perangkat membuka
   workspace yang sudah ada; benda lain hanya menampilkan gelembung
   teks tanpa skor dan tanpa request ke server.
   Posisi diambil dari frame Figma 960 x 540, ditulis dalam persen.
   Memakai dari common.js: escapeHTML. Dari game.js: currentScore.
   ========================================================= */
const Peta = (() => {
    const ASET = '../tampilan/aset/peta/';
    const LEBAR = 960, TINGGI = 540;

    const TEMPAT = {
        email: {
            nama: 'Kantor', latar: 'kantor_wide.png',
            tugas: 'Rapikan berkas sebelum rapat jam 10. Laptop kamu ada notifikasi baru.',
            perangkat: { label: 'Buka laptop kerja', kotak: [495, 170, 145, 105], titik: [632, 163] },
            benda: [
                { label: 'Pintu ruang Bu Dewi', kotak: [326, 100, 170, 318], teks: 'Papan di pintu: Ruang Dewi Lestari · dewi@sinarjaya.example' },
                { label: 'Rak map SOP', kotak: [684, 92, 72, 72], teks: 'Map SOP: Email aneh? Lapor IT di ekstensi 112.' }
            ]
        },
        chat: {
            nama: 'Halte', latar: 'halte_wide.png',
            tugas: 'HP kamu bergetar. Ada pesan dari nomor yang nggak tersimpan.',
            gambar: [{ src: 'hp.png', kotak: [476, 276, 26, 46] }],
            perangkat: { label: 'Buka HP kamu', kotak: [466, 268, 46, 62], titik: [498, 262] },
            benda: [
                { label: 'Papan jadwal bus', kotak: [298, 56, 80, 72], teks: 'Jadwal: bus datang 5 menit lagi.' }
            ]
        },
        browser: {
            nama: 'Kamar', latar: 'kamar_wide.png', malam: true,
            tugas: 'Kamu mau edit video liburan, tapi aplikasinya berbayar.',
            gambar: [
                { src: 'catatan.png', kotak: [602, 404, 48, 40] },
                { src: 'catatan.png', kotak: [562, 142, 136, 113], isi: '<strong>Channel kamu</strong><span>1.204 subscriber</span>' },
                { src: 'laptop.png', kotak: [418, 270, 140, 120] }
            ],
            perangkat: { label: 'Buka laptop pribadi', kotak: [410, 262, 156, 136], titik: [552, 258] },
            benda: [
                { label: 'Poster channel', kotak: [562, 142, 136, 106], teks: 'Channel kamu: 1.204 subscriber.' },
                { label: 'Catatan di kasur', kotak: [592, 402, 66, 38], teks: 'Langganan EditVideo Pro: Rp99.000 per tahun.' }
            ]
        }
    };

    let buka = null;   // membuka workspace kasus yang sedang tampil
    const el = id => document.getElementById(id);
    const persen = (n, total) => `${(n / total * 100).toFixed(3)}%`;
    const posisi = ([x, y, w, h]) =>
        `left:${persen(x, LEBAR)};top:${persen(y, TINGGI)};width:${persen(w, LEBAR)};height:${persen(h, TINGGI)}`;

    function tampilkan(kasus, nomor, semuaKasus, bukaWorkspace) {
        const t = TEMPAT[kasus.workspace.jenis];
        buka = bukaWorkspace;
        const waktu = kasus.workspace.waktu || '';
        el('wsWaktu').textContent = waktu ? `${waktu} · ${t.nama}` : t.nama;
        el('wsKasus').textContent = `Kasus ${nomor} dari ${semuaKasus.length}`;
        el('wsSkor').textContent = `Skor ${currentScore}`;
        el('wsLabel').textContent = '';
        el('workspacePanel').classList.add('ws-peta');

        const hotspot = (b, i) => `<button type="button" class="peta-hotspot" data-benda="${i}"
            style="${posisi(b.kotak)}" aria-label="${escapeHTML(b.label)}" aria-expanded="false"></button>`;
        const daftarTempat = semuaKasus.map((s, i) => {
            const nama = TEMPAT[s.workspace.jenis].nama;
            if (i + 1 < nomor) return `<li><span>${escapeHTML(nama)}</span><small>Selesai</small></li>`;
            if (i + 1 > nomor) return `<li><span>${escapeHTML(nama)}</span><small>Nanti</small></li>`;
            return `<li><button type="button" class="peta-tempat" data-perangkat>
                <span>${escapeHTML(nama)}</span><small>${escapeHTML(t.perangkat.label)}</small></button></li>`;
        }).join('');

        el('wsPeta').innerHTML = `
            <div class="peta-gambar ${t.malam ? 'malam' : ''}">
                <img class="peta-latar" src="${ASET}${t.latar}" alt="${escapeHTML(t.nama)}">
                ${(t.gambar || []).map(g => `<div class="peta-benda" style="${posisi(g.kotak)}">
                    <img src="${ASET}${g.src}" alt="">${g.isi ? `<p>${g.isi}</p>` : ''}</div>`).join('')}
                ${t.benda.map(hotspot).join('')}
                <button type="button" class="peta-hotspot" data-perangkat style="${posisi(t.perangkat.kotak)}"
                    aria-label="${escapeHTML(t.perangkat.label)}, ada notifikasi baru"></button>
                <img class="peta-titik" src="${ASET}titik.svg" alt=""
                    style="left:${persen(t.perangkat.titik[0], LEBAR)};top:${persen(t.perangkat.titik[1], TINGGI)}">
                <p class="peta-tugas">${escapeHTML(t.tugas)}</p>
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
        wadah.onclick = e => {
            const t2 = e.target.closest('[data-perangkat], [data-benda]');
            if (!t2) return tutupGelembung();
            if (t2.hasAttribute('data-perangkat')) return masuk();
            tukarGelembung(t2, t.benda[Number(t2.dataset.benda)]);
        };
        wadah.onkeydown = e => {
            if (e.key === 'Escape' && !el('wsGelembung').hidden) { e.preventDefault(); tutupGelembung(true); }
        };
        window.scrollTo({ top: el('workspacePanel').offsetTop - 80 });
    }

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

    function masuk() {
        el('workspacePanel').classList.remove('ws-peta');
        el('wsPeta').innerHTML = '';
        buka();
        const pertama = [...el('workspacePanel').querySelectorAll('.hp [data-aksi], .laptop [data-aksi]')].find(b => b.offsetParent);
        if (pertama) pertama.focus({ preventScroll: true });
    }

    return { tampilkan };
})();
