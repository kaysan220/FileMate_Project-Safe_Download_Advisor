/* =========================================================================
   SCENARIO_DATA.JS - Data Tampilan yang Aman Dikirim ke Browser
   - SATGAS_TEAM : profil tim untuk pop-up "Profil Tim Pengembang".
   - Bank soal (SCENARIO_BANK) SUDAH DIPINDAH ke server: data/skenario.json.
     Kunci jawaban (isMalware, payloadStatus, hint, ending) tidak boleh
     ditulis di file ini lagi - game.js mengambil soal lewat /api/session/start.
   ========================================================================= */

const SATGAS_TEAM = [
    { 
        name: "Muhammad Fardan", 
        instagram: "@bymfn_", 
        role: "Project Leader & UI/UX Designer", 
        badge: "PROJECT LEAD & FRONTEND", 
        specialty: "Arsitektur antarmuka interaktif, alur pengguna, & konsep Dasar Keamanan Siber (DKS)." 
    },
    { 
        name: "Muhamad Yazid Firdaus", 
        instagram: "@zyffa_", 
        role: "Linux & Infrastructure Specialist", 
        badge: "LINUX & NGINX INFRA", 
        specialty: "Konfigurasi server Nginx, manajemen permission file Linux, & utilitas sistem." 
    },
    { 
        name: "Kaysan Nawfal", 
        instagram: "@kaysan_220", 
        role: "Backend & Logic Developer", 
        badge: "PYTHON & SCORING LOGIC", 
        specialty: "Algoritma perhitungan skor risiko, aturan bobot keputusan, & validasi edge-cases." 
    },
    { 
        name: "Rohit Al Bukhori", 
        instagram: "@rht.alb_", 
        role: "Scenario & Data Handling Developer", 
        badge: "THREAT SCENARIO & DATA", 
        specialty: "Perancangan bank skenario ancaman, pengacakan soal, & panduan keamanan dunia nyata." 
    }
];
