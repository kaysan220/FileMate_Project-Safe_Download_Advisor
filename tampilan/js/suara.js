// Efek suara simulasi. Sumber dan lisensi tiap file dicatat di CREDITS.md.
const Suara = (() => {
    const FOLDER = '../tampilan/aset/suara/';
    // Nama file di tampilan/aset/suara/; nama kosong dilewati supaya tidak ada 404 di console
    const FILE_SUARA = {
        alarm: 'alarm.mp3',
        getar: 'getar.mp3',
        'notif-email': 'notif-email.mp3',
        'notif-chat': 'notif-chat.mp3',
        ketuk: 'ketuk.mp3',
        kertas: 'kertas.mp3',
        masuk: 'masuk.mp3',
        keluar: 'keluar.mp3',
        hapus: 'hapus.mp3',
        'nada-rendah': 'nada-rendah.mp3',
        ting: 'ting.mp3'
    };
    const VOLUME = 0.4;
    const KUNCI = 'filemate_suara';

    const audio = {};
    const berulang = new Set();
    let terbuka = false;

    function nyala() {
        try { return localStorage.getItem(KUNCI) !== 'mati'; } catch (e) { return true; }
    }

    function ambil(nama) {
        if (!FILE_SUARA[nama]) return null;
        if (!audio[nama]) {
            const a = new Audio();
            a.preload = 'auto';
            a.volume = VOLUME;
            // File rusak atau salah nama: diam saja, simulasi tetap jalan
            a.addEventListener('error', () => { audio[nama] = false; });
            a.src = FOLDER + FILE_SUARA[nama];
            audio[nama] = a;
        }
        return audio[nama] || null;
    }

    function mainkan(a) {
        const janji = a.play();
        if (janji) janji.catch(() => {});
    }

    function putar(nama, opsi = {}) {
        if (opsi.ulang) berulang.add(nama);
        if (!terbuka || !nyala() || document.hidden) return;
        const a = ambil(nama);
        if (!a) return;
        a.loop = !!opsi.ulang;
        try { a.currentTime = 0; } catch (e) { /* belum dimuat */ }
        mainkan(a);
    }

    function jeda(nama) {
        const a = audio[nama];
        if (a) a.pause();
    }

    function berhenti(nama) {
        berulang.delete(nama);
        jeda(nama);
    }

    function lanjutkanBerulang() {
        if (!terbuka || !nyala() || document.hidden) return;
        berulang.forEach(nama => { const a = ambil(nama); if (a) { a.loop = true; mainkan(a); } });
    }

    function aturNyala(ya) {
        try { localStorage.setItem(KUNCI, ya ? 'nyala' : 'mati'); } catch (e) { /* mode privat: berlaku sampai halaman ditutup */ }
        if (!ya) Object.keys(audio).forEach(jeda);
        else { muatSemua(); lanjutkanBerulang(); }
    }

    function muatSemua() {
        if (terbuka && nyala()) Object.keys(FILE_SUARA).forEach(ambil);
    }

    // Dipanggil dari klik "Mulai hari": browser baru mengizinkan bunyi setelah ada klik
    function buka() {
        terbuka = true;
        muatSemua();
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) Object.keys(audio).forEach(jeda);
        else lanjutkanBerulang();
    });

    return { putar, berhenti, aturNyala, nyala, buka };
})();
window.Suara = Suara;
