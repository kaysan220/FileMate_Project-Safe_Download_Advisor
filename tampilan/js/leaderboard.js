/* =========================================================
   LEADERBOARD.JS — Render Papan Peringkat Anonim (Tactical Roster UI)
   Data HANYA dari server (GET /api/leaderboard). Tidak ada salinan di
   localStorage, jadi semua pengunjung melihat papan peringkat yang sama.
   Menampilkan 15 skor terbesar dengan nama peserta-001, peserta-002, dst.
   ========================================================= */

const LEADERBOARD_LIMIT = 15; // sama dengan LIMIT_LEADERBOARD di backend/app/leaderboard/repository.py

function tampilkanPesanLeaderboard(container, pesan) {
    container.innerHTML = `<p style="font-size: 0.84rem; color: var(--text-muted); padding: 12px 10px; text-align: center;">${escapeHTML(pesan)}</p>`;
}

async function renderHomeLeaderboard() {
    const container = document.getElementById('homeLeaderboardList');
    if (!container) return;

    const lb = await apiFetchJSON(`/api/leaderboard?limit=${LEADERBOARD_LIMIT}`);
    if (!Array.isArray(lb)) {
        tampilkanPesanLeaderboard(container, 'Papan peringkat tidak dapat dimuat.');
        return;
    }
    if (lb.length === 0) {
        tampilkanPesanLeaderboard(container, 'Belum ada skor. Jadilah agen pertama yang menyelesaikan simulasi!');
        return;
    }

    // Header kolom tabel kecil agar sejajar rapi
    let html = `
        <div style="display: grid; grid-template-columns: 34px 1fr auto; gap: 10px; padding: 0 10px 6px 10px; border-bottom: 1px solid var(--border-color); font-size: 0.68rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px;">
            <span>Rank</span>
            <span>Peserta</span>
            <span style="text-align: right;">Skor &amp; Waktu</span>
        </div>
    `;

    lb.slice(0, LEADERBOARD_LIMIT).forEach((item, idx) => {
        const rank = idx + 1;
        const safeScore = Number(item.score) || 0;
        const scoreColor = safeScore > 80 ? 'var(--safe)' : (safeScore > 50 ? 'var(--warning)' : 'var(--danger)');
        const riskLabel = item.risk || (safeScore > 80 ? 'RENDAH' : (safeScore > 50 ? 'SEDANG' : 'TINGGI'));

        // Warna medali lencana peringkat 1, 2, 3
        let rankBadgeStyle = `background: var(--bg-main); color: var(--text-muted); border: 1px solid var(--border-color);`;
        let rowBorderStyle = `border: 1px solid var(--border-color);`;

        if (rank === 1) {
            rankBadgeStyle = `background: rgba(251, 191, 36, 0.16); color: #FBBF24; border: 1px solid rgba(251, 191, 36, 0.55);`;
            rowBorderStyle = `border: 1px solid rgba(251, 191, 36, 0.35);`;
        } else if (rank === 2) {
            rankBadgeStyle = `background: rgba(148, 163, 184, 0.18); color: #E2E8F0; border: 1px solid rgba(148, 163, 184, 0.5);`;
        } else if (rank === 3) {
            rankBadgeStyle = `background: rgba(217, 119, 6, 0.16); color: #F59E0B; border: 1px solid rgba(217, 119, 6, 0.45);`;
        }

        html += `
            <div style="display: grid; grid-template-columns: 34px 1fr auto; align-items: center; gap: 10px; padding: 10px 12px; background: var(--bg-subtle); border-radius: 9px; ${rowBorderStyle} transition: transform 0.15s ease;">
                <div class="mono" style="width: 30px; height: 30px; border-radius: 7px; display: flex; align-items: center; justify-content: center; font-size: 0.78rem; font-weight: 800; ${rankBadgeStyle}">
                    #${rank}
                </div>

                <div style="min-width: 0;">
                    <strong class="mono" style="font-size: 0.9rem; color: var(--text-primary); display: block; line-height: 1.2;">
                        ${escapeHTML(item.name)}
                    </strong>
                    <span style="font-size: 0.68rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 4px; margin-top: 2px;">
                        Risiko: <strong style="color: ${scoreColor};">${escapeHTML(riskLabel)}</strong>
                    </span>
                </div>

                <div style="text-align: right;">
                    <strong class="mono" style="font-size: 0.92rem; color: ${scoreColor}; display: block; line-height: 1.2;">
                        ${safeScore} Pts
                    </strong>
                    <span class="mono" style="font-size: 0.71rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 3px; margin-top: 2px;">
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        ${escapeHTML(item.time)}
                    </span>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', () => {
    renderHomeLeaderboard();
});