/* =========================================================================
   TEAM_DATA.JS - Profil Tim untuk pop-up "Profil Tim Pengembang"
   - SATGAS_TEAM dibaca openTeamCredits() di common.js.
   - Bank soal TIDAK ada di frontend: soal & kunci jawaban hanya di server
     (data/skenario.json), diambil game.js lewat /api/session/start.
   ========================================================================= */

const SATGAS_TEAM = [
    { 
        name: "Muhammad Fardan", 
        instagram: "@bymfn_", 
        role: "Project Leader & UI/UX Designer", 
        badge: "Project lead & frontend",
        warna: "accent",
        specialty: "Arsitektur antarmuka interaktif, alur pengguna, dan konsep Dasar Keamanan Siber (DKS)." 
    },
    { 
        name: "Muhamad Yazid Firdaus", 
        instagram: "@zyffa_", 
        role: "Linux & Infrastructure Specialist", 
        badge: "Linux & Nginx infra",
        warna: "safe",
        specialty: "Konfigurasi server Nginx, manajemen permission file Linux, dan utilitas sistem." 
    },
    { 
        name: "Kaysan Nawfal", 
        instagram: "@kaysan_220", 
        role: "Backend & Logic Developer", 
        badge: "Python & scoring logic",
        warna: "warning",
        specialty: "Algoritma perhitungan skor risiko, aturan bobot keputusan, dan validasi edge case." 
    },
    { 
        name: "Rohit Al Bukhori", 
        instagram: "@rht.alb_", 
        role: "Scenario & Data Handling Developer", 
        badge: "Threat scenario & data",
        warna: "ungu",
        specialty: "Perancangan skenario ancaman, data dummy, dan panduan keamanan dunia nyata." 
    }
];
