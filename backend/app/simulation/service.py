# State simulasi disimpan di memori; gunakan satu worker Gunicorn.
import secrets
import threading
import time

from flask import current_app

from ..common.sanitize import sensor_nama
from ..leaderboard import repository as skor_repo
from ..log_kejadian import catat_aman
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


# Utilitas internal.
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


def _pastikan_skenario_aktif(data, scenario_id):
    scenario_id = str(scenario_id or "")
    if scenario_id in data["skenario_ditinggalkan"] or scenario_id in data["skenario_terputus"]:
        raise SesiError("Skenario ini sudah ditinggalkan.", 409)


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
        data = _sesi.pop(str(sid or ""), None)
    if data is not None:
        catat_aman("sesi", "info", "Simulasi dibatalkan", data["kode_peserta"])
    return data is not None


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
        return "Dibuka", "Malware Terpicu (-20 Pts)"
    if outcome == "false_alarm":
        return "Hapus", "Salah Hapus File Aman (-5 Pts)"
    return ("Dibuka", "Tepat (File Aman)") if aksi == "open" else ("Hapus", "Tepat (Ancaman Dihapus)")


def _catat_periksa(data, file_id, aturan):
    data["diperiksa"].add(file_id)
    if file_id not in data["keputusan"]:
        data["aturan_dicek"].setdefault(file_id, set()).add(aturan)


def _kasus_browser(sken):
    return (sken.get("workspace") or {}).get("jenis") == "browser"


def _file_tidak_dipakai(data, sken, file_id):
    if not _kasus_browser(sken) or file_id in data["keputusan"]:
        return False
    if sken["id"] in data["skenario_terputus"]:
        return False
    return (
        sken["id"] in data["langganan"]
        or (
            file_id not in data["diunduh"]
            and any(f["id"] in data["keputusan"] for f in sken["files"])
        )
    )


def _info_kasus(data, sken, counts=None):
    counts = counts or _hitung_status_file(data, sken)
    subscribed = sken["id"] in data["langganan"]
    no_choice = (
        _kasus_browser(sken)
        and not subscribed
        and not any(f["id"] in data["keputusan"] for f in sken["files"])
    )
    return {
        "unused_files": counts["unused"],
        "subscribed": subscribed,
        "no_choice": no_choice,
    }


def _temuan_skenario(data, sken):
    """Temuan pemain di 1 skenario, plus daftar aturan yang terlewat."""
    signs = {nama: {"found": 0, "total": 0} for nama in URUTAN_ATURAN if nama != "konteks"}
    terlewat, berisiko = [], 0
    for f in sken["files"]:
        risiko = nilai_risiko_file(f)
        berisiko += risiko["kategori"] == "TINGGI"
        if sken["id"] in data["skenario_terputus"] and f["id"] not in data["keputusan"]:
            continue
        tidak_dipakai = _file_tidak_dipakai(data, sken, f["id"])
        dicek = data["aturan_dicek"].get(f["id"], set())
        for a in risiko["aturan"]:
            # Konteks tidak dihitung: server tidak tahu pemain menyadarinya atau tidak
            if a["status"] != COCOK or a["nama"] == "konteks":
                continue
            if tidak_dipakai and a["nama"] not in dicek:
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
        f["id"] in data["keputusan"]
        and _hasil_keputusan(bool(f.get("isMalware")), data["keputusan"][f["id"]]) == "malware_opened"
        for f in sken["files"]
    )
    return {
        "ending_type": "bad" if ada_insiden else "good",
        "ending": sken.get("badEnding" if ada_insiden else "goodEnding", ""),
        "lesson_title": sken.get("lessonTitle", ""),
        "lesson_body": sken.get("lessonBody", ""),
        "real_life_tip": sken.get("realLifeTip", ""),
    }


def _hasil_filemate(sken, data):
    """Analisis FileMate untuk file utama workspace; hanya kirim di pembahasan."""
    workspace = sken.get("workspace")
    if not workspace:
        return None
    files = sken.get("files", [])
    if not files:
        return None
    file = next(
        (
            f for f in files
            if f.get("isMalware") and data["keputusan"].get(f["id"]) == "open"
        ),
        None,
    )
    if file is None:
        file = max(files, key=lambda f: nilai_risiko_file(f)["skor"])

    analisis = nilai_risiko_file(file)
    return {
        "file": file.get("realName", file["id"]),
        "risk_score": analisis["skor"],
        "risk_category": analisis["kategori"],
        "checks": [
            {
                "rule": aturan["nama"],
                "weight": aturan["bobot"],
                "status": aturan["status"],
                "reason": aturan["alasan"],
            }
            for aturan in analisis["aturan"]
        ],
    }


def _hitung_status_file(data, sken):
    """Setiap file hanya masuk satu kategori status akhir."""
    counts = {
        "reported": 0, "deleted": 0, "opened": 0,
        "interrupted": 0, "unused": 0, "undecided": 0,
    }
    for file in sken["files"]:
        file_id = file["id"]
        aksi = data["keputusan"].get(file_id)
        if aksi == "delete":
            counts["deleted"] += 1
        elif aksi == "open":
            counts["opened"] += 1
        elif _file_tidak_dipakai(data, sken, file_id):
            counts["unused"] += 1
        elif file_id in data["laporan"]:
            counts["reported"] += 1
        elif sken["id"] in data["skenario_terputus"]:
            counts["interrupted"] += 1
        else:
            counts["undecided"] += 1
    return counts


def _jumlah_belum_diputuskan(data, sken):
    if sken["id"] in data["skenario_terputus"]:
        return 0
    return sum(
        f["id"] not in data["keputusan"] and not _file_tidak_dipakai(data, sken, f["id"])
        for f in sken["files"]
    )


# API layanan.
def mulai_sesi(username=""):
    skenario = scenario_mod.pilih_skenario()
    sekarang = time.time()
    sid = secrets.token_urlsafe(16)

    with _kunci:
        _bersihkan_kedaluwarsa(sekarang)
        if len(_sesi) >= current_app.config["MAKS_SESI_AKTIF"]:
            raise SesiError("Server sedang penuh, coba lagi beberapa saat.", 503)
        # Lepaskan nomor peserta jika sesi dibatalkan.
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
            # Data rahasia hanya disimpan di server.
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
            "laporan": set(),     # file_id yang dilaporkan ke IT
            "skenario_ditinggalkan": set(),
            "skenario_terputus": set(),
            "aturan_dicek": {},   # file_id -> aturan yang dicek sebelum file diputuskan
            "impulsif": 0,        # keputusan tanpa memeriksa file lebih dulu
            "hint": set(),        # scenario_id yang hint-nya sudah dibuka
            "diunduh": set(),
            "langganan": set(),
            "ditanya": set(),
        }

    catat_aman("sesi", "info", "Simulasi dimulai", kode_peserta)
    return {
        "session_id": sid,
        "participant_code": kode_peserta,
        "current_score": 100,
        "scenarios": [scenario_mod.versi_publik(s) for s in skenario],
    }


def ambil_teks_umum():
    return scenario_mod.muat_teks_umum()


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
        _pastikan_skenario_aktif(data, info["scenario_id"])
        sken = data["skenario"][info["scenario_id"]]
        if _kasus_browser(sken):
            if sken["id"] in data["langganan"]:
                raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
            data["diunduh"].add(file_id)
        _catat_periksa(data, file_id, ATURAN_ALAT[alat])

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


def unduh(sid, file_id):
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        sken = data["skenario"][info["scenario_id"]]
        if not _kasus_browser(sken):
            raise SesiError("File ini bukan bagian dari kasus browser.", 404)
        _pastikan_skenario_aktif(data, sken["id"])
        if sken["id"] in data["langganan"]:
            raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
        if all(f["id"] in data["keputusan"] for f in sken["files"]):
            raise SesiError("Kasus ini sudah selesai.", 409)
        data["diunduh"].add(file_id)
    return {"file_id": file_id, "downloaded": True}


def berlangganan(sid, scenario_id):
    scenario_id = str(scenario_id or "")
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(scenario_id)
        if sken is None or not _kasus_browser(sken):
            raise SesiError("Kasus browser tidak ditemukan.", 404)
        _pastikan_skenario_aktif(data, sken["id"])
        if scenario_id not in data["langganan"] and all(
            f["id"] in data["keputusan"] for f in sken["files"]
        ):
            raise SesiError("Kasus ini sudah selesai.", 409)
        data["langganan"].add(scenario_id)
    return {"scenario_id": scenario_id, "subscribed": True}


def tanya(sid, scenario_id, id_orang, pilihan=None):
    """Bertanya ke orang di workspace. Balasannya baru dikirim setelah ditanya."""
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(str(scenario_id or ""))
        pertanyaan_konfirmasi = scenario_mod.pertanyaan_konfirmasi(sken) if sken else None
        kunci_pertanyaan = (
            (sken["id"], *pertanyaan_konfirmasi) if pertanyaan_konfirmasi else None
        )
        ditanya_sebelumnya = (
            kunci_pertanyaan is not None and kunci_pertanyaan in data["ditanya"]
        )
        jawaban = (
            scenario_mod.jawaban_orang(
                sken,
                id_orang,
                pilihan,
                setelah_konfirmasi=ditanya_sebelumnya,
                diulang=(
                    ditanya_sebelumnya
                    and (id_orang, pilihan) == pertanyaan_konfirmasi
                ),
            )
            if sken else None
        )
        if jawaban is None:
            raise SesiError("Pertanyaan tidak ada di sesi ini.", 404)
        _pastikan_skenario_aktif(data, sken["id"])
        mengonfirmasi = (
            pertanyaan_konfirmasi is not None
            and (id_orang, pilihan) == pertanyaan_konfirmasi
        )
        if mengonfirmasi and not ditanya_sebelumnya:
            data["ditanya"].add(kunci_pertanyaan)
        if jawaban["checked_file"]:
            _catat_periksa(data, jawaban["checked_file"], "sumber")
        jawaban.update({
            "repeated": bool(mengonfirmasi and ditanya_sebelumnya),
            "new_choices": (
                scenario_mod.pilihan_setelah_konfirmasi(sken) if mengonfirmasi else None
            ),
        })
    return jawaban


def coba_buka(sid, file_id):
    """Apakah membuka file memunculkan dialog pasang. Tidak dihitung sebagai pemeriksaan atau keputusan."""
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        _pastikan_skenario_aktif(data, info["scenario_id"])
        file = next(f for f in data["skenario"][info["scenario_id"]]["files"] if f["id"] == file_id)
    return {"file_id": file_id, "needs_install": file.get("realExt") == ".apk"}


def laporkan(sid, file_id):
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        sken = data["skenario"][info["scenario_id"]]
        reply = _balasan_it(sken, file_id)
        if file_id in data["laporan"]:
            return {"file_id": file_id, "reported": True, "inspected": True, "reply": reply}
        _pastikan_skenario_aktif(data, info["scenario_id"])
        if file_id in data["keputusan"]:
            raise SesiError("File ini sudah diputuskan.", 409)
        data["laporan"].add(file_id)
        _catat_periksa(data, file_id, "sumber")
    return {"file_id": file_id, "reported": True, "inspected": True, "reply": reply}


def _balasan_it(sken, file_id):
    file = next((f for f in sken["files"] if f["id"] == file_id), None)
    return ((file or {}).get("fakta") or {}).get("balasanIT") or ""


def tinggalkan_skenario(sid, scenario_id):
    scenario_id = str(scenario_id or "")
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(scenario_id)
        if sken is None:
            raise SesiError("Skenario tidak ada di sesi ini.", 404)
        data["skenario_ditinggalkan"].add(scenario_id)
        counts = _hitung_status_file(data, sken)
        temuan = _temuan_skenario(data, sken)[0]
    return {
        "scenario_id": scenario_id,
        "left": True,
        "undecided_files": _jumlah_belum_diputuskan(data, sken),
        "interrupted_files": counts["interrupted"],
        "signs": temuan["signs"],
        **_info_kasus(data, sken, counts),
        **_pembahasan_skenario(data, sken),
        "real_case": sken.get("workspace", {}).get("kasusNyata"),
        "filemate": _hasil_filemate(sken, data),
    }


def putuskan(sid, file_id, aksi):
    if aksi not in AKSI_VALID:
        raise SesiError("Aksi harus 'open' atau 'delete'.")
    file_id = str(file_id or "")
    with _kunci:
        data = _ambil(sid)
        info = data["file"].get(file_id)
        if info is None:
            raise SesiError("File tidak ada di sesi ini.", 404)
        _pastikan_skenario_aktif(data, info["scenario_id"])
        if file_id in data["keputusan"]:
            raise SesiError("Keputusan untuk file ini sudah dikunci.", 409)
        sken = data["skenario"][info["scenario_id"]]
        if _kasus_browser(sken):
            if sken["id"] in data["langganan"]:
                raise SesiError("Kasus ini sudah diselesaikan dengan berlangganan.", 409)
            data["diunduh"].add(file_id)
        data["keputusan"][file_id] = aksi
        data["urutan_keputusan"].append(file_id)
        if file_id not in data["diperiksa"]:
            data["impulsif"] += 1

        if aksi == "open" and info["isMalware"]:
            data["skenario_terputus"].add(info["scenario_id"])
        skenario_selesai = (
            info["scenario_id"] in data["skenario_terputus"]
            or all(f["id"] in data["keputusan"] for f in sken["files"])
        )
        skor = _skor_saat_ini(data)
        pembahasan = None
        if skenario_selesai:
            pembahasan = {
                **_pembahasan_skenario(data, sken),
                "signs": _temuan_skenario(data, sken)[0]["signs"],
                "real_case": sken.get("workspace", {}).get("kasusNyata"),
                "filemate": _hasil_filemate(sken, data),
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
    if aksi == "open":
        hasil["real_name"] = info["realName"]
    setelah_keputusan = scenario_mod.teks_setelah_keputusan(sken, file_id)
    if setelah_keputusan:
        hasil["after_decision"] = setelah_keputusan
    if pembahasan:
        hasil.update(pembahasan)
    outcome = _hasil_keputusan(malware, aksi)
    label_hasil = {
        "malware_opened": "jebakan terbuka",
        "false_alarm": "file aman terhapus",
        "safe": "keputusan aman",
    }[outcome]
    catat_aman(
        "keputusan",
        "peringatan" if outcome == "malware_opened" else "info",
        f"{sken.get('title') or sken.get('id')}: {info['realName']} "
        f"{'dibuka' if aksi == 'open' else 'dihapus'} ({label_hasil})",
        data["kode_peserta"],
    )
    return hasil


def minta_hint(sid, scenario_id):
    with _kunci:
        data = _ambil(sid)
        sken = data["skenario"].get(str(scenario_id or ""))
        if sken is None:
            raise SesiError("Skenario tidak ada di sesi ini.", 404)
        _pastikan_skenario_aktif(data, sken["id"])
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
            aksi = data["keputusan"].get(f["id"])
            if aksi is None:
                continue
            outcome = _hasil_keputusan(bool(f.get("isMalware")), aksi)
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
        counts = _hitung_status_file(data, sken)
        belum_diputuskan = _jumlah_belum_diputuskan(data, sken)
        ringkasan.append({
            "scenario_id": scen_id,
            "type": sken.get("type", ""),
            "title": sken.get("title", ""),
            "mistakes": salah,
            "undecided_files": belum_diputuskan,
            "interrupted_files": counts["interrupted"],
            "counts": counts,
            **_info_kasus(data, sken, counts),
            **temuan,
            **_pembahasan_skenario(data, sken),
            "filemate": _hasil_filemate(sken, data),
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
    jumlah_belum_diputuskan = sum(s["undecided_files"] for s in ringkasan)
    jumlah_terputus = sum(s["interrupted_files"] for s in ringkasan)
    counts = {
        status: sum(s["counts"][status] for s in ringkasan)
        for status in ("reported", "deleted", "opened", "interrupted", "unused", "undecided")
    }
    hasil = {
        "score": skor,
        "risk_category": kategori,
        "time": _format_waktu(durasi),
        "seconds": durasi,
        "malware_opened": malware_dibuka,
        "false_alarm": salah_hapus,
        "undecided_files": jumlah_belum_diputuskan,
        "interrupted_files": jumlah_terputus,
        "counts": counts,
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
            "aturan_terlewat": hasil["weakest_rule"],
            "jebakan_dibuka": [
                file_id
                for file_id in data["urutan_keputusan"]
                if data["file"][file_id]["isMalware"]
                and data["keputusan"].get(file_id) == "open"
            ],
            "nama": None,          # diisi saat disimpan ke leaderboard
            "kode_peserta": data["kode_peserta"],
            "feedback": False,     # feedback hanya boleh 1x per sesi
        }
    catat_aman(
        "sesi",
        "info",
        f"Simulasi selesai: skor {skor}, kategori {kategori}, "
        f"{jumlah_belum_diputuskan} file belum diputuskan",
        data["kode_peserta"],
    )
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


def metadata_skor(sid):
    """Metadata internal skor untuk disimpan; tidak ditambahkan ke respons sesi."""
    with _kunci:
        data = _ambil_hasil(sid)
        return {
            "aturan_terlewat": data["aturan_terlewat"],
            "jebakan_dibuka": list(data["jebakan_dibuka"]),
        }


def simpan_hasil(sid, username):
    """Menandai hasil sesi disimpan ke leaderboard (hanya 1x). Skor berasal dari server."""
    with _kunci:
        data = _ambil_hasil(sid)
        if data["nama"] is not None:
            raise SesiError("Skor sesi ini sudah disimpan ke leaderboard.", 409)
        if data["hasil"]["undecided_files"] > 0:
            raise SesiError("Masih ada file yang belum kamu putuskan, jadi skor ini tidak masuk papan peringkat.", 400)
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
