/* =========================================================
   LEADERBOARD.JS — Tabel papan peringkat di Beranda
   Data HANYA dari server (GET /api/leaderboard). Tidak ada salinan di
   localStorage, jadi semua pengunjung melihat papan peringkat yang sama.
   Menampilkan 15 skor terbesar dengan nama peserta-001, peserta-002, dst.
   ========================================================= */

const LEADERBOARD_LIMIT = 15; // sama dengan LIMIT_LEADERBOARD di backend/app/leaderboard/repository.py

// Nilai server tetap RENDAH/SEDANG/TINGGI; labelnya kebiasaan aman, sama dengan halaman hasil
const LABEL_RISIKO = { RENDAH: 'Baik', SEDANG: 'Perlu latihan', TINGGI: 'Rawan' };

function tampilkanPesanLeaderboard(container, pesan) {
    container.innerHTML = `<tr><td colspan="5" class="tabel-pesan">${escapeHTML(pesan)}</td></tr>`;
}

// Server menyimpan durasi sebagai "mm:ss" (atau "hh:mm:ss")
function formatWaktuMain(teks) {
    const bagian = String(teks || '').split(':').map(Number);
    if (bagian.length < 2 || bagian.some(n => !Number.isFinite(n))) return String(teks || '-');
    const detik = bagian.pop();
    const menit = bagian.reduce((total, n) => total * 60 + n, 0);
    return `${menit} mnt ${String(detik).padStart(2, '0')} dtk`;
}

async function renderHomeLeaderboard() {
    const container = document.getElementById('homeLeaderboardList');
    if (!container) return;
    const catatan = document.getElementById('homeLeaderboardNote');

    const lb = await apiFetchJSON(`/api/leaderboard?limit=${LEADERBOARD_LIMIT}`);
    if (!Array.isArray(lb)) {
        tampilkanPesanLeaderboard(container, 'Papan peringkat belum bisa dimuat. Coba muat ulang halaman.');
        return;
    }
    if (lb.length === 0) {
        tampilkanPesanLeaderboard(container, 'Belum ada skor. Jadilah peserta pertama yang menyelesaikan simulasi.');
        return;
    }

    const baris = lb.slice(0, LEADERBOARD_LIMIT);
    container.innerHTML = baris.map((item, idx) => {
        const skor = Number(item.score) || 0;
        const risiko = LABEL_RISIKO[item.risk] ? item.risk : (skor > 80 ? 'RENDAH' : (skor > 50 ? 'SEDANG' : 'TINGGI'));
        return `
            <tr${idx < 3 ? ' class="teratas"' : ''}>
                <td>${idx + 1}</td>
                <td>${escapeHTML(item.name)}</td>
                <td>${skor}</td>
                <td class="kol-waktu">${escapeHTML(formatWaktuMain(item.time))}</td>
                <td><span class="label-risiko ${risiko.toLowerCase()}">${LABEL_RISIKO[risiko]}</span></td>
            </tr>
        `;
    }).join('');
    if (catatan) catatan.textContent = `Menampilkan ${baris.length} dari ${LEADERBOARD_LIMIT}`;
}

document.addEventListener('DOMContentLoaded', () => {
    renderHomeLeaderboard();
});
