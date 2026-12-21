# =====================================================================
# RUTE SIMULASI (dipakai tampilan/js/game.js)
#   Kunci jawaban & skor hanya di server:
#     GET  /api/session/next-participant -> pratinjau nomor peserta di form registrasi
#     POST /api/session/start            -> 3 skenario versi publik + nomor peserta
#     POST /api/session/<sid>/cancel     -> batal/keluar: nomor peserta dilepas
#     POST /api/session/<sid>/inspect    {file_id, tool: xray|hash|properti|sumber} -> bukti 1 file
#     POST /api/session/<sid>/ask        {scenario_id, person_id, choice} -> balasan orang yang ditanya
#     POST /api/session/<sid>/preview    {file_id} -> apakah file minta dipasang
#     POST /api/session/<sid>/decide     {file_id, action: open|delete}
#     POST /api/session/<sid>/hint       {scenario_id}
#     POST /api/session/<sid>/finish     -> skor akhir + diagnosis + riwayat
#   Dipakai tampilan/js/result.js:
#     GET  /api/session/<sid>/result     -> hasil akhir untuk ditampilkan
#     POST /api/session/<sid>/save       {username} -> simpan 1x ke leaderboard
#     POST /api/session/<sid>/feedback   {message}  -> feedback 1x (inisial & skor dari server)
#   Utilitas Linux (linux_utils.py, belum dipanggil frontend):
#     GET  /api/inspect?file=, /api/hash?file=
#   (GET /api/start-session lama DIHAPUS karena mengirim kunci jawaban)
# =====================================================================
from flask import Blueprint, request

from ..common.kiriman import MAKS_PANJANG_PESAN, cek_batas_kiriman
from ..common.responses import ambil_json, gagal, sukses
from ..common.sanitize import sanitasi_teks_csv
from ..feedback import repository as feedback_repo
from ..leaderboard import repository as skor_repo
from . import service
from .linux_utils import UtilitasLinuxError, jalankan_inspeksi_linux, jalankan_sha256sum_linux

bp = Blueprint("simulation", __name__, url_prefix="/api")


@bp.errorhandler(service.SesiError)
def _tangani_sesi_error(e):
    return gagal(e, e.status)


# ---------------------- Sesi simulasi (baru) -------------------------
@bp.post("/session/start")
def mulai():
    body = ambil_json()
    return sukses(service.mulai_sesi(body.get("username", "")), 201)


@bp.get("/session/next-participant")
def nomor_berikutnya():
    """Pratinjau nomor peserta di form registrasi; null bila kuota 999 habis."""
    return sukses({"participant_code": service.nomor_peserta_berikutnya()})


@bp.post("/session/<sid>/cancel")
def batal(sid):
    """Pemain keluar/batal sebelum selesai -> nomor pesertanya dilepas untuk peserta berikutnya."""
    return sukses({"cancelled": service.batalkan_sesi(sid)})


@bp.post("/session/<sid>/inspect")
def periksa(sid):
    body = ambil_json()
    return sukses(service.periksa(sid, body.get("file_id"), body.get("tool")))


@bp.post("/session/<sid>/ask")
def tanya(sid):
    body = ambil_json()
    return sukses(service.tanya(sid, body.get("scenario_id"), body.get("person_id"), body.get("choice")))


@bp.post("/session/<sid>/preview")
def coba_buka(sid):
    return sukses(service.coba_buka(sid, ambil_json().get("file_id")))


@bp.post("/session/<sid>/decide")
def putuskan(sid):
    body = ambil_json()
    return sukses(service.putuskan(sid, body.get("file_id"), body.get("action")))


@bp.post("/session/<sid>/hint")
def hint(sid):
    body = ambil_json()
    return sukses(service.minta_hint(sid, body.get("scenario_id")))


@bp.post("/session/<sid>/finish")
def selesai(sid):
    return sukses(service.selesaikan(sid))


@bp.get("/session/<sid>/result")
def hasil_akhir(sid):
    return sukses(service.ambil_hasil(sid))


@bp.post("/session/<sid>/save")
def simpan(sid):
    """Skor yang disimpan berasal dari hasil /finish di server, bukan dari browser."""
    service.ambil_hasil(sid)       # sesi tidak ada -> 404 tanpa memakai jatah kiriman
    cek_batas_kiriman("skor")      # anti-spam: batas simpan skor per IP
    hasil = service.simpan_hasil(sid, ambil_json().get("username", ""))
    skor_repo.simpan_skor(hasil["masked_name"], hasil["score"], hasil["time"], hasil["risk_category"],
                          kode_peserta=hasil["participant_code"])
    return sukses(hasil, 201)


@bp.post("/session/<sid>/feedback")
def feedback_sesi(sid):
    """Feedback terikat sesi: inisial & skor dari server, browser hanya mengirim pesan."""
    pesan = sanitasi_teks_csv(ambil_json().get("message"), max_len=MAKS_PANJANG_PESAN)
    if not pesan:
        return gagal("Pesan masukan tidak boleh kosong.", 400)
    service.ambil_hasil(sid)       # sesi tidak ada -> 404 tanpa memakai jatah kiriman
    cek_batas_kiriman("feedback")  # anti-spam: batas kirim masukan per IP
    data = service.ambil_data_feedback(sid)
    try:
        kode = feedback_repo.simpan_feedback(sanitasi_teks_csv(data["user"], max_len=10), data["score"], pesan)
    except Exception:
        service.batalkan_feedback(sid)
        raise
    return sukses({"saved": True, "kode_responden": kode}, 201)


# ---------------------- Utilitas Linux --------------------------------
@bp.get("/inspect")
def inspeksi():
    """`file --mime-type` + `ls -l` + `stat` terhadap file di data/dummy_files/."""
    return _utilitas_linux(jalankan_inspeksi_linux)


@bp.get("/hash")
def hash_file():
    """`sha256sum` terhadap file di data/dummy_files/."""
    return _utilitas_linux(jalankan_sha256sum_linux)


def _utilitas_linux(fungsi):
    """400 = nama file ditolak / tidak ada; 503 = perintah Linux gagal (pesan generik)."""
    try:
        return sukses(fungsi(request.args.get("file", "")))
    except (ValueError, FileNotFoundError) as e:
        return gagal(e, 400)
    except UtilitasLinuxError as e:
        return gagal(e, 503)
