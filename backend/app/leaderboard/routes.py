# =====================================================================
# RUTE LEADERBOARD & STATISTIK DASHBOARD
#   GET  /api/leaderboard?limit=15     (tampilan/js/leaderboard.js)
#   GET  /api/dashboard-stats          (tampilan/js/dashboard.js)
# Skor HANYA masuk lewat POST /api/session/<sid>/save (simulation/routes.py),
# dengan skor hasil hitungan server. POST /api/submit-score (skor dari browser)
# sudah DIHAPUS (SECURITY.md K-03).
# =====================================================================
from flask import Blueprint, jsonify, request

from ..common.sanitize import ke_int
from ..simulation.scenario import ringkasan_bank
from . import repository

bp = Blueprint("leaderboard", __name__, url_prefix="/api")


@bp.get("/leaderboard")
def leaderboard():
    limit = ke_int(request.args.get("limit"), default=repository.LIMIT_LEADERBOARD,
                   minimum=1, maksimum=repository.LIMIT_LEADERBOARD)
    return jsonify(repository.top_skor(limit))


@bp.get("/dashboard-stats")
def dashboard_stats():
    kategori, total = ringkasan_bank()
    stat = repository.statistik_skor()
    return jsonify({
        "total_skenario": total["skenario"],
        "total_file": total["file"],
        "total_malware": total["malware"],
        "total_aman": total["file"] - total["malware"],
        "kategori": kategori,
        **stat,
    })
