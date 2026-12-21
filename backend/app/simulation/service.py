# =====================================================================
# LAYANAN SESI SIMULASI — state sesi, penilaian keputusan, hint, skor
#
# Kunci jawaban (isMalware, payloadStatus, hint, ending, pembahasan)
# hanya disimpan di server. Browser cukup mengirim keputusan
# "open"/"delete" per file, server yang menilai & menghitung skor.
#
# Alur:
#   mulai_sesi()     -> 3 skenario versi publik (tanpa kunci jawaban) + memesan nomor
#                       peserta terkecil yang kosong (peserta-001 dst.)
#   periksa()        -> catat file diperiksa (X-Ray / SHA-256); X-Ray mengirim bukti
#                       forensik file ITU saja (status ancaman + payload)
#   putuskan()       -> nilai 1 keputusan; jika 1 skenario selesai, kirim ending + pembahasan
#   minta_hint()     -> teks hint (penalti dihitung 1x per skenario)
#   batalkan_sesi()  -> pemain keluar sebelum selesai: sesi & nomornya dilepas
#   selesaikan()     -> skor akhir, diagnosis per jenis, riwayat; hasil disimpan sementara
#   ambil_hasil()    -> hasil akhir untuk ditampilkan di result.html
#   simpan_hasil()   -> hasil yang sudah selesai disimpan 1x ke leaderboard
#                       (nomor peserta + nama pseudo A****M, nama asli tidak disimpan)
#   ambil_data_feedback() -> inisial & skor untuk feedback (1x per sesi)
#
# CATATAN DEPLOY: state disimpan di memori proses. Jalankan gunicorn
# dengan 1 worker (boleh banyak thread), atau pindahkan ke SQLite/Redis
# bila nanti butuh banyak worker.
# =====================================================================
import secrets
import threading
import time

from flask import current_app

from ..common.sanitize import sensor_nama
from ..leaderboard import repository as skor_repo
from ..scoring.calculator import BOBOT_ATURAN, COCOK, URUTAN_ATURAN, kategori_risiko, nilai, nilai_risiko_file
from . import scenario as scenario_mod

AKSI_VALID = ("open", "delete")
# properti = fakta file tanpa vonis; sumber = mengecek pengirim atau bertanya ke orangnya
ALAT_PERIKSA = ("xray", "hash", "properti", "sumber")
ATURAN_ALAT = {"sumber": "sumber", "properti": "jenis", "xray": "jenis", "hash": "checksum"}
JENIS_KESALAHAN = ("SPOOFING", "HASH", "FATIGUE", "IMPULSIVE")

_sesi = {}   # sid -> state sesi yang sedang dimainkan
_hasil = {}  # sid -> hasil akhir yang menunggu disimpan ke leaderboard
_kunci = threading.Lock()


class SesiError(Exception):
    """Kesalahan yang aman ditampilkan ke pengguna (status 4xx)."""

    def __init__(self, pesan, status=400):
        super().__init__(pesan)
        self.status = status


# ---------------------------------------------------------------------
# Utilitas internal
# ---------------------------------------------------------------------
def _bersihkan_kedaluwarsa(sekarang):
    ttl = current_app.config["SESSION_TTL_DETIK"]
    for sid in [s for s, d in _sesi.items() if sekarang - d["mulai"] > ttl]:
        del _sesi[sid]
    for sid in [s for s, d in _hasil.items() if sekarang - d["selesai"] > ttl]:
        del _hasil[sid]


def _ambil(sid):
    data = _sesi.get(str(sid or ""))
    if data is None:
        raise SesiError("Sesi tidak ditemukan atau sudah kedaluwarsa.", 404)
    return data


def _nomor_terpakai():
    """Nomor di leaderboard + nomor yang dipesan sesi berjalan / hasil yang belum disimpan.
    Hasil yang sudah disimpan cukup dihitung dari database, jadi setelah Reset Leaderboard
    nomornya ikut kosong. Dipanggil di dalam _kunci agar dua peserta tidak dapat nomor sama."""
    terpakai = skor_repo.nomor_tersimpan()
    belum_disimpan = [d for d in _hasil.values() if d["nama"] is None]
    for d in list(_sesi.values()) + belum_disimpan:
        nomor = skor_repo.nomor_dari_kode(d.get("kode_peserta"))
        if nomor is not None:
            terpakai.add(nomor)
    return terpakai


def nomor_peserta_berikutnya():
    """Pratinjau nomor untuk form registrasi (belum dipesan; dipesan saat mulai_sesi)."""
    with _kunci:
        _bersihkan_kedaluwarsa(time.time())
        try:
            return skor_repo.format_kode_peserta(skor_repo.nomor_kosong_terkecil(_nomor_terpakai()))
        except skor_repo.PesertaPenuhError:
            return None


def batalkan_sesi(sid):
    """Pemain keluar sebelum selesai -> sesi & nomor pesertanya dihapus (nomor dipakai ulang)."""
    with _kunci:
        return _sesi.pop(str(sid or ""), None) is not None


def _format_waktu(detik):
    detik = max(0, int(detik))
    return f"{detik // 60:02d}:{detik % 60:02d}"


def _hasil_keputusan(is_malware, aksi):
    """outcome: safe | malware_opened | false_alarm"""
    if is_malware and aksi == "open":
        return "malware_opened"
    if not is_malware and aksi == "delete":
        return "false_alarm"
    return "safe"


def _skor_saat_ini(data):
    malware = sum(1 for fid, aksi in data["keputusan"].items()
                  if _hasil_keputusan(data["file"][fid]["isMalware"], aksi) == "malware_opened")
    salah_hapus = sum(1 for fid, aksi in data["keputusan"].items()
                      if _hasil_keputusan(data["file"][fid]["isMalware"], aksi) == "false_alarm")
    return nilai(malware, salah_hapus, len(data["hint"]))[0]


def _catatan_riwayat(aksi, outcome):
    if outcome == "malware_opened":
        return "Dibuka", "Malware Terpicu (-15 Pts)"
    if outcome == "false_alarm":
        return "Hapus", "Salah Hapus File Aman (-5 Pts)"
    return ("Dibuka", "Tepat (File Aman)") if aksi == "open" else ("Hapus", "Tepat (Ancaman Dihapus)")


def _catat_periksa(data, file_id, aturan):
    data["diperiksa"].add(file_id)
    if file_id not in data["keputusan"]:
        data["aturan_dicek"].setdefault(file_id, set()).add(aturan)


def _temuan_skenario(data, sken):
    """Temuan pemain di 1 skenario, plus daftar aturan yang terlewat."""
    signs = {nama: {"found": 0, "total": 0} for nama in URUTAN_ATURAN if nama != "konteks"}
    terlewat, berisiko = [], 0
    for f in sken["files"]:
        risiko = nilai_risiko_file(f)
        berisiko += risiko["kategori"] == "TINGGI"
        dicek = data["aturan_dicek"].get(f["id"], set())
        for a in risiko["aturan"]:
            # Konteks tidak dihitung: server tidak tahu pemain menyadarinya atau tidak
            if a["status"] != COCOK or a["nama"] == "konteks":
                continue
            signs[a["nama"]]["total"] += 1
            if a["nama"] in dicek:
                signs[a["nama"]]["found"] += 1
            else:
                terlewat.append(a["nama"])
    temuan = {
        "files_total": len(sken["files"]),
        "high_risk_files": berisiko,
        "signs": signs,
    }
    return temuan, terlewat


def _aturan_terlemah(terlewat):
    """Aturan yang paling sering terlewat; kalau seri, yang bobotnya paling besar."""
    if not terlewat:
        return None
    return max(URUTAN_ATURAN, key=lambda nama: (terlewat.count(nama), BOBOT_ATURAN[nama]))


def _pembahasan_skenario(data, sken):
    """Ending + pembahasan 1 skenario. Ending buruk jika ada malware yang dibuka."""
    ada_insiden = any(
        _hasil_keputusan(bool(f.get("isMalware")), data["keputusan"].get(f["id"], "open")) == "malware_opened"
        for f in sken["files"]
    )
    return {
        "ending_type": "bad" if ada_insiden else "good",
        "ending": sken.get("badEnding" if ada_insiden else "goodEnding", ""),
        "lesson_title": sken.get("lessonTitle", ""),
        "lesson_body": sken.get("lessonBody", ""),
        "real_life_tip": sken.get("realLifeTip", ""),
    }


# ---------------------------------------------------------------------
# API layanan
# ---------------------------------------------------------------------
def mulai_sesi(username=""):
    skenario = scenario_mod.pilih_skenario()
    sekarang = time.time()
    sid = secrets.token_urlsafe(16)

    with _kunci:
        _bersihkan_kedaluwarsa(sekarang)
        if len(_sesi) >= current_app.config["MAKS_SESI_AKTIF"]:
            raise SesiError("Server sedang penuh, coba lagi beberapa saat.", 503)
        # Nomor peserta dipesan saat mulai (langsung tampil ke pemain). Bila pemain batal,
        # nomor dilepas dan dipakai peserta berikutnya, jadi nomor di leaderboard tetap berurutan.
        try:
            kode_peserta = skor_repo.format_kode_peserta(skor_repo.nomor_kosong_terkecil(_nomor_terpakai()))
        except skor_repo.PesertaPenuhError as e:
            raise SesiError(str(e), 409) from e
        _sesi[sid] = {
            "nama": sensor_nama(username),
            "kode_peserta": kode_peserta,
            "mulai": sekarang,
            "skenario": {s["id"]: s for s in skenario},
            "urutan": [s["id"] for s in skenario],
            # file_id -> data rahasia yang hanya diketahui server
            "file": {
                f["id"]: {
                    "scenario_id": s["id"],
                    "isMalware": bool(f.get("isMalware")),
                    "payloadStatus": f.get("payloadStatus", ""),
                    "realName": f.get("realName", f["id"]),
                }
                for s in skenario for f in s["files"]
            },
            "keputusan": {},      # file_id -> "open"/"delete"
            "urutan_keputusan": [],  # file_id sesuai urutan diputuskan (untuk riwayat)
            "diperiksa": set(),   # file_id yang sudah diperiksa (dicatat server, bukan kata browser)
            "aturan_dicek": {},   # file_id -> aturan yang dicek sebelum file diputuskan
            "impulsif": 0,        # keputusan tanpa memeriksa file lebih dulu
            "hint": set(),        # scenario_id yang hint-nya sudah dibuka
        }

    return {
        "session_id": sid,
        "participant_code": kode_peserta,
        "current_score": 100,
        "scenarios": [scenario_mod.versi_publik(s) for s in skenario],
    }


def periksa(sid, file_id, alat):
    """Mencatat bahwa file diperiksa. Bukti X-Ray hanya dikirim untuk file yang diperiksa,
    jadi kunci jawaban tidak pernah terkirim sekaligus di awal sesi."""
    if alat not in ALAT_PERIKSA:
        raise SesiError("Alat pemeriksa harus salah satu dari: " + ", ".join(ALAT_PERIKSA) + ".")
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        _catat_periksa(data, file_id, ATURAN_ALAT[alat])
        sken = data["skenario"][info["scenario_id"]]

    hasil = {"file_id": file_id, "tool": alat, "inspected": True}
    if alat == "xray":
        hasil.update({"is_threat": info["isMalware"], "payload_status": info["payloadStatus"]})
    elif alat == "properti":
        file = next(f for f in sken["files"] if f["id"] == file_id)
        hasil.update(scenario_mod.bukti_file(file))
    elif alat == "hash":
        # Di kasus workspace, kode file tidak ikut dikirim di awal sesi
        file = next(f for f in sken["files"] if f["id"] == file_id)
        hasil["sha256"] = file.get("hash", "")
    elif alat == "sumber":
        file = next(f for f in sken["files"] if f["id"] == file_id)
        hasil["source"] = file.get("fakta", {}).get("sumber", "")
    return hasil


def tanya(sid, scenario_id, id_orang, pilihan=None):
    """Bertanya ke orang di workspace. Balasannya baru dikirim setelah ditanya."""
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(str(scenario_id or ""))
        jawaban = scenario_mod.jawaban_orang(sken, id_orang, pilihan) if sken else None
        if jawaban is None:
            raise SesiError("Pertanyaan tidak ada di sesi ini.", 404)
        if jawaban["checked_file"]:
            _catat_periksa(data, jawaban["checked_file"], "sumber")
    return jawaban


def coba_buka(sid, file_id):
    """Apakah membuka file memunculkan dialog pasang. Tidak dihitung sebagai pemeriksaan atau keputusan."""
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        file = next(f for f in data["skenario"][info["scenario_id"]]["files"] if f["id"] == file_id)
    return {"file_id": file_id, "needs_install": file.get("realExt") == ".apk"}


def putuskan(sid, file_id, aksi):
    if aksi not in AKSI_VALID:
        raise SesiError("Aksi harus 'open' atau 'delete'.")
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        if file_id in data["keputusan"]:
            raise SesiError("Keputusan untuk file ini sudah dikunci.", 409)
        data["keputusan"][file_id] = aksi
        data["urutan_keputusan"].append(file_id)
        if file_id not in data["diperiksa"]:
            data["impulsif"] += 1

        sken = data["skenario"][info["scenario_id"]]
        skenario_selesai = all(f["id"] in data["keputusan"] for f in sken["files"])
        skor = _skor_saat_ini(data)
        pembahasan = None
        if skenario_selesai:
            pembahasan = {
                **_pembahasan_skenario(data, sken),
                "signs": _temuan_skenario(data, sken)[0]["signs"],
                "real_case": sken.get("workspace", {}).get("kasusNyata"),
            }

    malware = info["isMalware"]
    hasil = {
        "file_id": file_id,
        "action": aksi,
        "correct": (aksi == "delete") == malware,
        "is_malware": malware,
        "outcome": _hasil_keputusan(malware, aksi),
        "payload_status": info["payloadStatus"],
        "current_score": skor,
        "scenario_done": skenario_selesai,
    }
    if pembahasan:
        hasil.update(pembahasan)
    return hasil


def minta_hint(sid, scenario_id):
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(str(scenario_id or ""))
        if sken is None:
            raise SesiError("Skenario tidak ada di sesi ini.", 404)
        data["hint"].add(sken["id"])
        jumlah = len(data["hint"])
        skor = _skor_saat_ini(data)
    return {
        "scenario_id": sken["id"],
        "hint_author": sken.get("hintAuthor", ""),
        "hint_text": sken.get("hintText", ""),
        "hints_used": jumlah,
        "current_score": skor,
    }


def selesaikan(sid):
    """Menghitung skor akhir. Hasil disimpan sementara sampai pemain menyimpannya ke leaderboard."""
    sekarang = time.time()
    with _kunci:
        data = _ambil(sid)
        del _sesi[sid]

    malware_dibuka = salah_hapus = 0
    kesalahan = {k: 0 for k in JENIS_KESALAHAN}
    kesalahan["IMPULSIVE"] = data["impulsif"]
    ringkasan = []
    semua_terlewat = []
    for scen_id in data["urutan"]:
        sken = data["skenario"][scen_id]
        salah = 0
        for f in sken["files"]:
            # File yang belum diputuskan dianggap "dibuka" (perilaku asal klik)
            outcome = _hasil_keputusan(bool(f.get("isMalware")), data["keputusan"].get(f["id"], "open"))
            if outcome == "malware_opened":
                malware_dibuka += 1
                salah += 1
            elif outcome == "false_alarm":
                salah_hapus += 1
                salah += 1
        if sken.get("type") in kesalahan:
            kesalahan[sken["type"]] += salah
        temuan, terlewat = _temuan_skenario(data, sken)
        semua_terlewat += terlewat
        ringkasan.append({
            "scenario_id": scen_id,
            "type": sken.get("type", ""),
            "title": sken.get("title", ""),
            "mistakes": salah,
            **temuan,
            **_pembahasan_skenario(data, sken),
        })

    riwayat = []
    for fid in data["urutan_keputusan"]:
        info = data["file"][fid]
        aksi = data["keputusan"][fid]
        outcome = _hasil_keputusan(info["isMalware"], aksi)
        label_aksi, catatan = _catatan_riwayat(aksi, outcome)
        riwayat.append({
            "file": info["realName"],
            "stage": data["urutan"].index(info["scenario_id"]) + 1,
            "userAction": label_aksi,
            "correct": outcome == "safe",
            "note": catatan,
        })

    skor, kategori = nilai(malware_dibuka, salah_hapus, len(data["hint"]))
    durasi = int(sekarang - data["mulai"])
    hasil = {
        "score": skor,
        "risk_category": kategori,
        "time": _format_waktu(durasi),
        "seconds": durasi,
        "malware_opened": malware_dibuka,
        "false_alarm": salah_hapus,
        "hints_used": len(data["hint"]),
        "mistakes": kesalahan,
        "history": riwayat,
        "scenarios": ringkasan,
        "weakest_rule": _aturan_terlemah(semua_terlewat),
        "participant_code": data["kode_peserta"],
    }
    with _kunci:
        _hasil[sid] = {
            "selesai": sekarang,
            "hasil": hasil,
            "nama": None,          # diisi saat disimpan ke leaderboard
            "kode_peserta": data["kode_peserta"],
            "feedback": False,     # feedback hanya boleh 1x per sesi
        }
    return hasil


def _ambil_hasil(sid):
    data = _hasil.get(str(sid or ""))
    if data is None:
        raise SesiError("Hasil simulasi tidak ditemukan atau sudah kedaluwarsa. Silakan main lagi.", 404)
    return data


def ambil_hasil(sid):
    """Hasil akhir untuk ditampilkan di result.html (sumbernya server, bukan localStorage)."""
    with _kunci:
        data = _ambil_hasil(sid)
        return {
            **data["hasil"],
            "saved": data["nama"] is not None,
            "masked_name": data["nama"],
            "participant_code": data["kode_peserta"],
            "feedback_sent": data["feedback"],
        }


def simpan_hasil(sid, username):
    """Menandai hasil sesi disimpan ke leaderboard (hanya 1x). Skor berasal dari server."""
    with _kunci:
        data = _ambil_hasil(sid)
        if data["nama"] is not None:
            raise SesiError("Skor sesi ini sudah disimpan ke leaderboard.", 409)
        data["nama"] = sensor_nama(username)
        skor = data["hasil"]["score"]
        return {
            "participant_code": data["kode_peserta"],
            "masked_name": data["nama"],
            "score": skor,
            "time": data["hasil"]["time"],
            "risk_category": kategori_risiko(skor),
        }


def ambil_data_feedback(sid):
    """Inisial & skor untuk feedback diambil dari sesi di server (hanya 1x per sesi)."""
    with _kunci:
        data = _ambil_hasil(sid)
        if data["feedback"]:
            raise SesiError("Masukan untuk sesi ini sudah dikirim.", 409)
        data["feedback"] = True
        return {
            "user": data["nama"] or sensor_nama(""),
            "score": data["hasil"]["score"],
        }


def batalkan_feedback(sid):
    """Dipanggil bila pesan feedback kosong/gagal disimpan agar pemain bisa mencoba lagi."""
    with _kunci:
        data = _hasil.get(str(sid or ""))
        if data is not None:
            data["feedback"] = False
