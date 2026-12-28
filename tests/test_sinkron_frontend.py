# Tes sinkronisasi endpoint backend dan frontend.
import csv
import hashlib
import importlib.util
import io
import json
import os
import random
import re
import shutil
import sqlite3
import subprocess
import sys
import time
import tempfile
import unicodedata
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.admin import auth  # noqa: E402
from backend.app.admin import export  # noqa: E402
from backend.app.common import kiriman, waktu  # noqa: E402
from backend.app.common.sanitize import sanitasi_teks_csv, sensor_nama  # noqa: E402
from backend.app.feedback import repository as feedback_repo  # noqa: E402
from backend.app.leaderboard import repository as skor_repo  # noqa: E402
from backend.app import log_kejadian  # noqa: E402
from backend.app.scoring.calculator import (
    BOBOT_ATURAN,
    COCOK,
    URUTAN_ATURAN,
    kategori_risiko,
    kategori_risiko_file,
    nilai,
    nilai_risiko_file,
)  # noqa: E402
from backend.app.simulation import linux_utils, service  # noqa: E402

SKENARIO_JSON = os.path.join(ROOT, "data", "skenario.json")
TEKS_UMUM_JSON = os.path.join(ROOT, "data", "teks_umum.json")
TEAM_DATA_JS = os.path.join(ROOT, "tampilan", "js", "team_data.js")
DUMMY_DIR = os.path.join(ROOT, "data", "dummy_files")


class _DasarServer(unittest.TestCase):
    """create_app() dengan database & file admin sementara."""

    def _buat_app(self, config_tambahan=None):
        config = {"TESTING": True, "DB_PATH": self.db}
        config.update(config_tambahan or {})
        self.app = create_app(config)
        self.client = self.app.test_client()

    def setUp(self):
        kiriman.reset_batas_kiriman()
        self.addCleanup(kiriman.reset_batas_kiriman)
        # Mulai setiap tes dengan sesi kosong.
        for simpanan in (service._sesi, service._hasil):
            simpanan.clear()
            self.addCleanup(simpanan.clear)
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        p = mock.patch.object(auth, "LOCK_PATH", os.path.join(self.tmp, "admin_lock.json"))
        p.start()
        self.addCleanup(p.stop)
        # Tes mengatur sendiri password admin.
        p = mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": ""})
        p.start()
        self.addCleanup(p.stop)
        self.db = os.path.join(self.tmp, "test.db")
        self._buat_app()

    def putuskan_semua_file(self, sid, scenarios):
        for skenario in scenarios:
            for file in skenario["files"]:
                action = "delete" if service._sesi[sid]["file"][file["id"]]["isMalware"] else "open"
                r = self.client.post(
                    f"/api/session/{sid}/decide",
                    json={"file_id": file["id"], "action": action},
                )
                self.assertEqual(r.status_code, 200)


# Endpoint frontend.
class TesKontrakFrontend(_DasarServer):
    # Siapkan data leaderboard untuk pengujian.
    def isi_skor(self, nama, skor, waktu_main):
        with self.app.app_context():
            skor_repo.simpan_skor(sensor_nama(nama), skor, waktu_main, kategori_risiko(skor))

    def baca_feedback(self):
        with sqlite3.connect(self.db) as conn:
            return [{"inisial": i, "pesan": p}
                    for i, p in conn.execute("SELECT inisial_anonim, pesan FROM feedback ORDER BY id")]

    # Buat sesi lengkap untuk pengujian penyimpanan skor.
    def sesi_selesai(self, username=None):
        mulai = self.client.post("/api/session/start", json={}).get_json()["data"]
        sid = mulai["session_id"]
        self.putuskan_semua_file(sid, mulai["scenarios"])
        hasil = self.client.post(f"/api/session/{sid}/finish", json={}).get_json()["data"]
        if username is not None:
            r = self.client.post(f"/api/session/{sid}/save", json={"username": username})
            self.assertEqual(r.status_code, 201)
        return sid, hasil

    def kirim_feedback_sesi(self, sid, message="Simulasinya membantu!"):
        return self.client.post(f"/api/session/{sid}/feedback", json={"message": message})

    def mulai_sesi(self):
        r = self.client.post("/api/session/start", json={"username": "Rohit"})
        self.assertEqual(r.status_code, 201)
        return r.get_json()["data"]

    def sesi(self, sid, aksi, body=None):
        return self.client.post(f"/api/session/{sid}/{aksi}", json=body or {})

    def putuskan_kasus_dengan_benar(self, sid, sken):
        state = service._sesi[sid]
        for file in sken["files"]:
            aksi = "delete" if state["file"][file["id"]]["isMalware"] else "open"
            respons = self.sesi(sid, "decide", {"file_id": file["id"], "action": aksi})
            self.assertEqual(respons.status_code, 200)

    def selesaikan_kasus_lain(self, sid, browser_id):
        state = service._sesi[sid]
        for scenario_id in state["urutan"]:
            if scenario_id != browser_id:
                self.putuskan_kasus_dengan_benar(sid, state["skenario"][scenario_id])

    def mulai_sesi_browser(self):
        mulai = self.mulai_sesi()
        sken = next(
            s for s in mulai["scenarios"]
            if (s.get("workspace") or {}).get("jenis") == "browser"
        )
        return mulai, sken

    # Endpoint lama.
    def test_endpoint_lama_sudah_dihapus(self):
        # Endpoint lama menerima skor dari browser.
        r = self.client.post("/api/submit-score", json={"username": "Hacker", "score": 100, "time": "00:10"})
        self.assertEqual(r.status_code, 404)
        r = self.client.post("/api/submit-feedback", json={"user": "H****R", "score": 100, "message": "x"})
        self.assertEqual(r.status_code, 404)
        self.assertEqual(self.client.get("/api/leaderboard").get_json(), [])
        self.assertEqual(self.baca_feedback(), [])

    # Simpan skor melalui sesi.
    def test_nama_disensor_dan_dibersihkan(self):
        self.sesi_selesai(username="")
        self.sesi_selesai(username="<script>alert(1)</script>")
        # Database hanya menyimpan nama pseudo.
        nama = sorted(x["name"] for x in self.client.get("/api/leaderboard").get_json())
        self.assertEqual(nama, ["peserta-001", "peserta-002"])
        with sqlite3.connect(self.db) as conn:
            disimpan = sorted(r[0] for r in conn.execute("SELECT nama_anonim FROM scores"))
        # Pastikan nama disanitasi dan dipotong.
        self.assertEqual(disimpan, ["A****M", "S****P"])

    def test_simpan_skor_ditolak_jika_file_belum_diputuskan(self):
        sid = self.client.post("/api/session/start", json={}).get_json()["data"]["session_id"]
        self.sesi(sid, "finish")

        r = self.sesi(sid, "save", {"username": "Rohit"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(
            r.get_json()["message"],
            "Masih ada file yang belum kamu putuskan, jadi skor ini tidak masuk papan peringkat.",
        )
        self.assertFalse(self.client.get(f"/api/session/{sid}/result").get_json()["data"]["saved"])
        self.assertEqual(self.client.get("/api/leaderboard").get_json(), [])

    # Nomor peserta.
    def test_nomor_peserta_dipesan_saat_mulai(self):
        self.assertEqual(self.client.get("/api/session/next-participant").get_json()["data"],
                         {"participant_code": "peserta-001"})
        sesi = self.mulai_sesi()
        self.assertEqual(sesi["participant_code"], "peserta-001")
        self.assertEqual(self.client.get("/api/session/next-participant").get_json()["data"]["participant_code"],
                         "peserta-002")
        sid = sesi["session_id"]
        self.putuskan_semua_file(sid, sesi["scenarios"])
        self.assertEqual(self.sesi(sid, "finish").get_json()["data"]["participant_code"], "peserta-001")
        self.assertEqual(self.client.get(f"/api/session/{sid}/result").get_json()["data"]["participant_code"],
                         "peserta-001")
        simpan = self.sesi(sid, "save", {"username": "Rohit"}).get_json()["data"]
        self.assertEqual((simpan["participant_code"], simpan["masked_name"]), ("peserta-001", "R****T"))
        with sqlite3.connect(self.db) as conn:
            self.assertEqual(conn.execute("SELECT kode_peserta, nama_anonim FROM scores").fetchall(),
                             [("peserta-001", "R****T")])
        self.assertEqual(self.client.get("/api/leaderboard").get_json()[0]["name"], "peserta-001")

    def test_nomor_peserta_batal_dipakai_ulang(self):
        _, hasil = self.sesi_selesai(username="Rohit")
        self.assertEqual(hasil["participant_code"], "peserta-001")
        batal = self.mulai_sesi()
        self.assertEqual(batal["participant_code"], "peserta-002")
        r = self.sesi(batal["session_id"], "cancel")
        self.assertEqual(r.get_json()["data"], {"cancelled": True})
        self.assertEqual(self.sesi(batal["session_id"], "finish").status_code, 404)   # sesi sudah dihapus
        self.assertEqual(self.sesi(batal["session_id"], "cancel").get_json()["data"], {"cancelled": False})
        # Nomor peserta yang dibatalkan dapat digunakan kembali.
        self.assertEqual(self.mulai_sesi()["participant_code"], "peserta-002")
        # Sesi selesai mempertahankan nomornya.
        self.assertEqual(self.sesi_selesai()[1]["participant_code"], "peserta-003")

    def test_peserta_berjalan_bersamaan_tidak_bentrok(self):
        a, b = self.mulai_sesi(), self.mulai_sesi()
        self.assertEqual((a["participant_code"], b["participant_code"]), ("peserta-001", "peserta-002"))
        self.sesi(a["session_id"], "cancel")
        self.assertEqual(self.mulai_sesi()["participant_code"], "peserta-001")
        self.assertEqual(self.mulai_sesi()["participant_code"], "peserta-003")

    def test_peserta_maksimal_999(self):
        with sqlite3.connect(self.db) as conn:
            conn.executemany("INSERT INTO scores (kode_peserta, nama_anonim, skor, waktu, kategori_risiko) "
                             "VALUES (?, 'A****M', 80, '01:00', 'RENDAH')",
                             [(f"peserta-{i:03d}",) for i in range(1, 999)])
        terakhir = self.mulai_sesi()
        self.assertEqual(terakhir["participant_code"], "peserta-999")
        self.assertIsNone(self.client.get("/api/session/next-participant").get_json()["data"]["participant_code"])
        r = self.client.post("/api/session/start", json={"username": "Rohit"})
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.get_json()["message"], "Peserta sudah maksimal 999, harap reset jumlah peserta.")
        self.sesi(terakhir["session_id"], "cancel")           # batal -> nomor 999 kosong lagi
        self.assertEqual(self.mulai_sesi()["participant_code"], "peserta-999")
        with self.app.app_context():
            skor_repo.hapus_semua_skor()
            skor_repo.reset_jumlah_peserta()
        self.assertEqual(self.mulai_sesi()["participant_code"], "peserta-001")

    def test_batas_simpan_skor_per_ip(self):
        with mock.patch.dict(self.app.config, {"SUBMIT_BATAS_PER_IP": 2}):
            self.sesi_selesai(username="Agen1")
            self.sesi_selesai(username="Agen2")
            sid, _ = self.sesi_selesai()
            r = self.client.post(f"/api/session/{sid}/save", json={"username": "Agen3"})
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.get_json()["message"], "Terlalu banyak kiriman skor. Coba lagi nanti.")
            # Skor yang ditolak tetap dapat dicoba lagi.
            self.assertFalse(self.client.get(f"/api/session/{sid}/result").get_json()["data"]["saved"])
            # Batas skor dan feedback terpisah.
            self.assertEqual(self.kirim_feedback_sesi(sid).status_code, 201)
        self.assertEqual(len(self.client.get("/api/leaderboard").get_json()), 2)

    def test_sesi_palsu_tidak_memakai_jatah_kiriman(self):
        with mock.patch.dict(self.app.config, {"SUBMIT_BATAS_PER_IP": 1}):
            for _ in range(3):
                self.assertEqual(self.client.post("/api/session/palsu/save", json={"username": "x"}).status_code, 404)
            self.sesi_selesai(username="Asli")

    # Leaderboard.
    def test_leaderboard_sesuai_leaderboard_js(self):
        self.isi_skor("Fardan", 90, "01:28")
        self.isi_skor("Rohit", 90, "01:12")
        self.isi_skor("Yazid", 45, "02:05")
        lb = self.client.get("/api/leaderboard").get_json()
        self.assertIsInstance(lb, list)   # leaderboard.js memakai Array.isArray()
        # Tampilkan nama pseudo untuk data lama.
        self.assertEqual([x["name"] for x in lb], ["R****T", "F****N", "Y****D"])
        for baris in lb:
            self.assertEqual(set(baris), {"name", "score", "time", "risk"})
        self.assertEqual(lb[2], {"name": "Y****D", "score": 45, "time": "02:05", "risk": "TINGGI"})

    def test_leaderboard_maksimal_15_dan_limit(self):
        for i in range(18):
            self.isi_skor(f"Agen{i}", 100 - i * 5, "01:00")
        self.assertEqual(len(self.client.get("/api/leaderboard").get_json()), 15)
        self.assertEqual(len(self.client.get("/api/leaderboard?limit=3").get_json()), 3)
        self.assertEqual(len(self.client.get("/api/leaderboard?limit=abc").get_json()), 15)
        self.assertEqual(len(self.client.get("/api/leaderboard?limit=50").get_json()), 15)

    # Feedback melalui sesi.
    def test_feedback_sesi_kode_responden(self):
        sid1, _ = self.sesi_selesai(username="Rohit")
        sid2, _ = self.sesi_selesai()                     # tidak menyimpan skor -> inisial bawaan
        r = self.kirim_feedback_sesi(sid1)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.get_json(), {"status": "ok", "data": {"saved": True, "kode_responden": "P01"}})
        self.assertEqual(self.kirim_feedback_sesi(sid2).get_json()["data"]["kode_responden"], "P02")
        self.assertEqual([f["inisial"] for f in self.baca_feedback()], ["R****T", "A****M"])

    def test_feedback_disimpan_apa_adanya_dan_aman_saat_ekspor(self):
        sid, _ = self.sesi_selesai()
        pesan = '=HYPERLINK("http://jahat") <b>tebal</b>'
        self.kirim_feedback_sesi(sid, pesan)
        self.assertEqual(self.baca_feedback()[0]["pesan"], pesan)   # database tidak diubah
        with self.app.app_context():
            _, isi = export.buat_csv("feedback")
        self.assertEqual(list(csv.reader(isi.splitlines()))[1][-1], "'" + pesan)

    def test_feedback_kosong_ditolak_dan_bisa_dicoba_lagi(self):
        sid, _ = self.sesi_selesai()
        for pesan in ("", "   ", "\t\n"):
            with self.subTest(pesan=pesan):
                self.assertEqual(self.kirim_feedback_sesi(sid, pesan).status_code, 400)
        self.assertEqual(self.baca_feedback(), [])
        self.assertEqual(self.kirim_feedback_sesi(sid, "Pesan yang benar").status_code, 201)

    # Statistik dashboard.
    def test_dashboard_stats_sesuai_dashboard_js(self):
        self.isi_skor("Rohit", 90, "01:00")
        self.isi_skor("Yazid", 45, "02:00")
        st = self.client.get("/api/dashboard-stats").get_json()
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        semua_file = [fl for daftar in bank.values() for s in daftar for fl in s["files"]]
        malware = sum(1 for fl in semua_file if fl["isMalware"])
        # Field yang digunakan dashboard.js.
        self.assertEqual(
            {k: st[k] for k in ("total_skenario", "total_file", "total_malware", "total_aman",
                                "total_sesi", "rata_rata_skor")},
            {"total_skenario": sum(len(d) for d in bank.values()), "total_file": len(semua_file),
             "total_malware": malware, "total_aman": len(semua_file) - malware,
             "total_sesi": 2, "rata_rata_skor": 68},
        )
        self.assertEqual(st["sebaran_risiko"], {"RENDAH": 1, "SEDANG": 0, "TINGGI": 1})

    # Endpoint sesi.
    def test_start_tidak_mengirim_kunci_jawaban(self):
        data = self.mulai_sesi()
        self.assertEqual(len(data["scenarios"]), 3)
        self.assertEqual(data["current_score"], 100)
        teks = json.dumps(data)
        for rahasia in ("isMalware", "payloadStatus", "fakta", "sumberResmi", "jenisDiaku", "hintText",
                        "goodEnding", "badEnding", "lessonTitle", "lessonBody", "realLifeTip"):
            self.assertNotIn(rahasia, teks)
        # Field yang digunakan game.js.
        for s in data["scenarios"]:
            self.assertTrue({"id", "type", "title", "story", "path", "hintAuthor", "files"} <= set(s))
            self.assertIn(sum("isi" in f for f in s["files"]), (0, len(s["files"])))
            for f in s["files"]:
                if "workspace" in s:   # bukti file baru dikirim setelah pemain mengecek
                    expected = {"id", "shownName", "size"}
                    if s["workspace"]["jenis"] == "email":
                        expected.add("isi")
                    self.assertEqual(set(f), expected)
                    continue
                self.assertTrue({"id", "shownName", "realName", "fakeExt", "realExt", "mime",
                                 "magicBytes", "perm", "size", "hash", "expectedHash"} <= set(f))

    def test_urutan_kasus_tetap(self):
        jenis = [s["type"] for s in self.mulai_sesi()["scenarios"]]
        self.assertEqual(jenis, ["FATIGUE", "SPOOFING", "HASH"])

    def test_properti_dan_sumber_tanpa_vonis(self):
        sid = self.mulai_sesi()["session_id"]
        r = self.sesi(sid, "inspect", {"file_id": "cu1_f1", "tool": "properti"}).get_json()["data"]
        self.assertEqual((r["real_name"][-4:], r["file_type"]), (".apk", "Aplikasi Android"))
        self.assertNotIn("is_threat", r)
        self.assertNotIn("payload_status", r)
        r = self.sesi(sid, "inspect", {"file_id": "cu1_f1", "tool": "sumber"}).get_json()["data"]
        self.assertEqual(set(r), {"file_id", "tool", "inspected", "source"})

    def test_decide_open_mengirim_nama_asli_dengan_dan_tanpa_properti(self):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        id_per_tempat = {"Kantor": "ek1_f4", "Halte": "cu1_f1", "Kamar": "bt1_f1"}
        file_per_id = {
            file["id"]: file
            for daftar in bank.values() for skenario in daftar for file in skenario["files"]
        }

        for tempat, file_id in id_per_tempat.items():
            file_asli = file_per_id[file_id]
            for periksa_dulu in (False, True):
                with self.subTest(tempat=tempat, periksa_dulu=periksa_dulu):
                    sid = self.mulai_sesi()["session_id"]
                    if periksa_dulu:
                        properti = self.sesi(
                            sid, "inspect", {"file_id": file_id, "tool": "properti"}
                        ).get_json()["data"]
                        self.assertEqual(properti["real_name"], file_asli["realName"])

                    dibuka = self.sesi(
                        sid, "decide", {"file_id": file_id, "action": "open"}
                    ).get_json()["data"]
                    self.assertEqual(dibuka["real_name"], file_asli["realName"])
                    if file_id == "ek1_f4":
                        self.assertNotEqual(dibuka["real_name"], file_asli["shownName"])

        sid = self.mulai_sesi()["session_id"]
        dihapus = self.sesi(sid, "decide", {"file_id": "ek1_f1", "action": "delete"}).get_json()["data"]
        self.assertNotIn("real_name", dihapus)

    def test_start_tidak_membocorkan_jawaban_workspace(self):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        ws = {s["id"]: s["workspace"] for daftar in bank.values() for s in daftar}
        skenario_bank = [s for daftar in bank.values() for s in daftar]
        rahasia = [w["kasusNyata"]["teks"] for w in ws.values()]
        rahasia += [e["tanya"][x] for e in ws["email_kantor_01"]["email"] if e.get("tanya") for x in ("pesan", "jawab")]
        rahasia += [t for x in ws["chat_undangan_01"]["kontak"] for p in x["pilihan"] for t in p["balas"]]
        rahasia += [
            f["fakta"]["balasanIT"]
            for sken in skenario_bank
            for f in sken.get("files", [])
            if f.get("fakta", {}).get("balasanIT")
        ]
        rahasia += [
            teks
            for sken in skenario_bank
            for f in sken.get("files", [])
            for data in [(f.get("fakta") or {}).get("setelahKonfirmasi") or {}]
            for pilihan in data.get("pilihan", [])
            for teks in [pilihan["teks"], *pilihan.get("balas", [])]
        ]
        rahasia += [
            teks
            for sken in skenario_bank
            for f in sken.get("files", [])
            for teks in ((f.get("fakta") or {}).get("setelahKonfirmasi") or {}).get("rinaTeleponLagi", [])
        ]
        kiriman = json.dumps(self.mulai_sesi()["scenarios"], ensure_ascii=False)
        for teks in rahasia:
            self.assertNotIn(json.dumps(teks, ensure_ascii=False), kiriman)
        for kunci in ("filePenipu", "fileAsli", "kasusNyata", "setelahKeputusan", "setelahKonfirmasi",
                      "balasanIT", "kirimAsli", "balas", "jawab"):
            self.assertNotIn(f'"{kunci}"', kiriman)
        self.assertNotIn("penipu", kiriman)
        self.assertNotIn("setelahKeputusan", kiriman)
        after_decision = ws["chat_undangan_01"]["setelahKeputusan"]
        for teks in (after_decision["rinaMakasih"], *after_decision["rinaPeringatan"]):
            self.assertNotIn(json.dumps(teks, ensure_ascii=False), kiriman)
        unduhan = next(s for s in json.loads(kiriman) if s["type"] == "HASH")["workspace"]["unduhan"]
        self.assertTrue(all(set(u) == {"file"} for u in unduhan))

    def test_teks_umum_dimuat_dari_file_terpisah(self):
        with open(TEKS_UMUM_JSON, encoding="utf-8") as f:
            teks = json.load(f)
        r = self.client.get("/api/simulation/texts")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["data"], teks)

    def test_isi_dokumen_kantor_dikirim_untuk_semua_file(self):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        skenario = next(s for s in bank["FATIGUE"] if s["id"] == "email_kantor_01")
        expected = {f["id"]: f["isi"] for f in skenario["files"]}
        self.assertEqual(len(expected), 5)
        data = self.mulai_sesi()
        publik = next(s for s in data["scenarios"] if s["id"] == "email_kantor_01")
        actual = {f["id"]: f["isi"] for f in publik["files"]}
        self.assertEqual(actual, expected)

    def test_teks_setelah_keputusan_hanya_dikirim_setelah_file_terkait_diputuskan(self):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        skenario = next(s for s in bank["SPOOFING"] if s["id"] == "chat_undangan_01")
        teks = skenario["workspace"]["setelahKeputusan"]
        sid = self.mulai_sesi()["session_id"]

        tidak_terkait = self.sesi(sid, "decide", {"file_id": "cu1_f2", "action": "open"}).get_json()["data"]
        self.assertNotIn("after_decision", tidak_terkait)
        terkait = self.sesi(sid, "decide", {"file_id": "cu1_f1", "action": "delete"}).get_json()["data"]
        self.assertEqual(terkait["after_decision"], teks)

    def test_tanya_orang_dicatat_sebagai_sumber(self):
        sid = self.mulai_sesi()["session_id"]
        r = self.sesi(sid, "ask", {"scenario_id": "email_kantor_01", "person_id": "e4"}).get_json()["data"]
        self.assertEqual(r["checked_file"], "ek1_f4")
        self.assertTrue(r["question"] and r["replies"][0].startswith("Nggak ada"))
        chat = {"scenario_id": "chat_undangan_01", "person_id": "rina", "choice": 0}
        r = self.sesi(sid, "ask", chat).get_json()["data"]
        self.assertEqual((r["checked_file"], r["sent_file"]), ("cu1_f1", "cu1_f2"))
        r = self.sesi(sid, "ask", {**chat, "person_id": "nomor_baru"}).get_json()["data"]
        self.assertEqual((r["checked_file"], r["sent_file"]), (None, None))
        for salah in ({"choice": 9}, {"choice": -1}, {"choice": "0"}, {"choice": None}, {"person_id": "x"},
                      {"person_id": ["rina"]}, {"scenario_id": "x"}):
            with self.subTest(salah=salah):
                self.assertEqual(self.sesi(sid, "ask", {**chat, **salah}).status_code, 404)
        hasil = self.sesi(sid, "finish").get_json()["data"]
        ditemukan = [s["signs"]["sumber"]["found"] for s in hasil["scenarios"]]
        self.assertEqual(ditemukan, [1, 1, 0])

    def test_pilihan_setelah_tanya_rina_dan_jawaban_telepon_ulang(self):
        sid = self.mulai_sesi()["session_id"]
        sken = service._sesi[sid]["skenario"]["chat_undangan_01"]
        fakta = next(f["fakta"] for f in sken["files"] if f["id"] == sken["workspace"]["filePenipu"])
        setelah = fakta["setelahKonfirmasi"]
        self.assertEqual(
            self.sesi(sid, "ask", {
                "scenario_id": sken["id"], "person_id": "nomor_baru", "choice": 2,
            }).status_code,
            404,
        )

        tanya_rina = {
            "scenario_id": sken["id"], "person_id": "rina", "choice": 0,
        }
        pertama = self.sesi(sid, "ask", tanya_rina).get_json()["data"]
        self.assertFalse(pertama["repeated"])
        self.assertEqual(pertama["checked_file"], sken["workspace"]["filePenipu"])
        self.assertEqual(pertama["sent_file"], sken["workspace"]["fileAsli"])
        self.assertEqual(
            pertama["new_choices"],
            {
                "person_id": "nomor_baru",
                "choices": [
                    {"choice": 2, "text": setelah["pilihan"][0]["teks"]},
                    {"choice": 3, "text": setelah["pilihan"][1]["teks"]},
                ],
            },
        )

        pilihan_baru = self.sesi(sid, "ask", {
            "scenario_id": sken["id"], "person_id": "nomor_baru", "choice": 2,
        }).get_json()["data"]
        self.assertEqual(pilihan_baru["question"], setelah["pilihan"][0]["teks"])
        self.assertEqual(pilihan_baru["replies"], setelah["pilihan"][0]["balas"])
        self.assertIsNone(pilihan_baru["new_choices"])
        self.assertFalse(pilihan_baru["repeated"])

        ulang = self.sesi(sid, "ask", tanya_rina).get_json()["data"]
        self.assertTrue(ulang["repeated"])
        self.assertEqual(ulang["replies"], setelah["rinaTeleponLagi"])
        self.assertIsNone(ulang["checked_file"])
        self.assertIsNone(ulang["sent_file"])
        self.assertEqual(ulang["new_choices"], pertama["new_choices"])
        self.assertEqual(
            self.sesi(sid, "ask", {
                "scenario_id": sken["id"], "person_id": "nomor_baru", "choice": 3,
            }).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "ask", {
                "scenario_id": sken["id"], "person_id": "nomor_baru", "choice": 4,
            }).status_code,
            404,
        )

    def test_report_tanpa_balasan_it_mengirim_string_kosong(self):
        sid = self.mulai_sesi()["session_id"]
        respons = self.sesi(sid, "report", {"file_id": "bt1_f1"})
        self.assertEqual(respons.status_code, 200)
        self.assertEqual(respons.get_json()["data"]["reply"], "")

    def test_report_dan_leave_dicatat_server_tanpa_menganggap_file_open(self):
        data = self.mulai_sesi()
        sid = data["session_id"]
        sken = next(s for s in data["scenarios"] if s["id"] == "email_kantor_01")
        file_id = "ek1_f4"

        laporan = self.sesi(sid, "report", {"file_id": file_id})
        self.assertEqual(laporan.status_code, 200)
        self.assertEqual(laporan.get_json()["data"],
                         {"file_id": file_id, "reported": True, "inspected": True,
                          "reply": "Email ini dari tagihan@mitranlaga.example. Alamat PT Mitra Niaga yang terdaftar di kami tagihan@mitraniaga.example."})
        self.assertNotIn(file_id, service._sesi[sid]["keputusan"])
        ulang = self.sesi(sid, "report", {"file_id": file_id})
        self.assertEqual(ulang.status_code, 200)
        self.assertEqual(ulang.get_json()["data"]["reply"], laporan.get_json()["data"]["reply"])

        ditinggalkan = self.sesi(sid, "leave", {"scenario_id": sken["id"]})
        self.assertEqual(ditinggalkan.status_code, 200)
        data_ditinggalkan = ditinggalkan.get_json()["data"]
        self.assertEqual(data_ditinggalkan["undecided_files"], len(sken["files"]))
        self.assertEqual(
            data_ditinggalkan["signs"],
            service._temuan_skenario(service._sesi[sid], service._sesi[sid]["skenario"][sken["id"]])[0]["signs"],
        )
        self.assertEqual(data_ditinggalkan["interrupted_files"], 0)
        self.assertEqual(data_ditinggalkan["undecided_files"], len(sken["files"]))
        sken_asli = service._sesi[sid]["skenario"][sken["id"]]
        file_tertinggi = max(
            sken_asli["files"], key=lambda file: nilai_risiko_file(file)["skor"]
        )
        self.assertEqual(data_ditinggalkan["filemate"]["file"], file_tertinggi["realName"])
        for field in ("ending_type", "ending", "lesson_title", "lesson_body", "real_life_tip",
                      "signs", "real_case", "filemate"):
            self.assertIn(field, data_ditinggalkan)
        self.assertEqual(data_ditinggalkan["ending_type"], "good")
        self.assertEqual(self.sesi(sid, "leave", {"scenario_id": "tidak-ada"}).status_code, 404)
        self.assertEqual(self.sesi(sid, "decide", {"file_id": file_id, "action": "open"}).status_code, 409)
        self.assertEqual(self.sesi(sid, "inspect", {"file_id": file_id, "tool": "sumber"}).status_code, 409)

        hasil = self.sesi(sid, "finish").get_json()["data"]
        jumlah_file = sum(len(s["files"]) for s in data["scenarios"])
        self.assertEqual(hasil["undecided_files"], jumlah_file)
        self.assertEqual((hasil["score"], hasil["malware_opened"], hasil["false_alarm"]), (100, 0, 0))
        self.assertEqual(hasil["history"], [])
        self.assertEqual(sum(s["undecided_files"] for s in hasil["scenarios"]), jumlah_file)

    def test_filemate_membahas_jebakan_yang_dibuka_di_decide_dan_leave(self):
        state = random.getstate()
        random.seed(20261226)
        urutan_file = set()
        try:
            for file_id, nama in (
                ("ek1_f4", "Tagihan_Jatuh_Tempo.pdf.exe"),
                ("ek1_f5", "Revisi_Rapat.pdf.exe"),
            ):
                for _ in range(8):
                    mulai = self.mulai_sesi()
                    sid = mulai["session_id"]
                    sken_publik = next(
                        sken for sken in mulai["scenarios"]
                        if sken["id"] == "email_kantor_01"
                    )
                    sken = service._sesi[sid]["skenario"][sken_publik["id"]]
                    urutan_file.add(tuple(file["id"] for file in sken["files"]))
                    jebakan = next(file for file in sken["files"] if file["id"] == file_id)
                    self.assertTrue(jebakan["isMalware"])
                    self.assertNotIn("filemate", mulai)

                    dibuka = self.sesi(
                        sid, "decide", {"file_id": file_id, "action": "open"}
                    )
                    self.assertEqual(dibuka.status_code, 200)
                    hasil_buka = dibuka.get_json()["data"]
                    self.assertTrue(hasil_buka["scenario_done"])
                    self.assertEqual(hasil_buka["filemate"]["file"], nama)

                    ditinggalkan = self.sesi(
                        sid, "leave", {"scenario_id": sken_publik["id"]}
                    )
                    self.assertEqual(ditinggalkan.status_code, 200)
                    self.assertEqual(
                        ditinggalkan.get_json()["data"]["filemate"]["file"], nama
                    )
                    self.assertEqual(self.sesi(sid, "finish").status_code, 200)
        finally:
            random.setstate(state)
        self.assertGreater(len(urutan_file), 1)

    def test_jebakan_memutus_kasus_dan_sisa_tidak_menghalangi_simpan(self):
        self.assertEqual(os.path.realpath(self.app.config["SKENARIO_PATH"]), os.path.realpath(SKENARIO_JSON))
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        kasus_publik = next(s for s in mulai["scenarios"] if s["type"] == "FATIGUE")
        kasus = service._sesi[sid]["skenario"][kasus_publik["id"]]
        jebakan = next(f for f in kasus["files"] if f["isMalware"])
        dilaporkan = next(f for f in kasus["files"] if f["id"] != jebakan["id"])
        self.assertEqual(self.sesi(sid, "report", {"file_id": dilaporkan["id"]}).status_code, 200)

        dibuka = self.sesi(sid, "decide", {"file_id": jebakan["id"], "action": "open"})
        self.assertEqual(dibuka.status_code, 200)
        self.assertTrue(dibuka.get_json()["data"]["scenario_done"])
        for file in kasus["files"]:
            if file["id"] not in (jebakan["id"], dilaporkan["id"]):
                self.assertEqual(
                    self.sesi(sid, "decide", {"file_id": file["id"], "action": "delete"}).status_code,
                    409,
                )

        ditinggalkan = self.sesi(sid, "leave", {"scenario_id": kasus["id"]})
        self.assertEqual(ditinggalkan.status_code, 200)
        data_ditinggalkan = ditinggalkan.get_json()["data"]
        self.assertEqual(data_ditinggalkan["undecided_files"], 0)
        self.assertEqual(data_ditinggalkan["interrupted_files"], len(kasus["files"]) - 2)
        self.assertTrue(data_ditinggalkan["ending"] and data_ditinggalkan["lesson_title"])

        aturan_kasus = [
            a["nama"] for a in nilai_risiko_file(jebakan)["aturan"]
            if a["status"] == COCOK and a["nama"] != "konteks"
        ]
        temuan = data_ditinggalkan["signs"]
        for aturan in ("sumber", "jenis", "checksum"):
            self.assertEqual(temuan[aturan]["found"], 0)
            self.assertEqual(temuan[aturan]["total"], aturan_kasus.count(aturan))

        for sken in mulai["scenarios"]:
            if sken["id"] != kasus["id"]:
                self.putuskan_kasus_dengan_benar(sid, service._sesi[sid]["skenario"][sken["id"]])

        aturan_terlewat = [
            a["nama"]
            for sken in service._sesi[sid]["skenario"].values()
            for file in sken["files"]
            if sken["id"] != kasus["id"] or file["id"] == jebakan["id"]
            for a in nilai_risiko_file(file)["aturan"]
            if a["status"] == COCOK and a["nama"] != "konteks"
        ]
        hasil = self.sesi(sid, "finish").get_json()["data"]
        self.assertEqual(hasil["score"], 80)
        self.assertEqual(hasil["undecided_files"], 0)
        self.assertEqual(hasil["interrupted_files"], len(kasus["files"]) - 2)
        hasil_kasus = next(s for s in hasil["scenarios"] if s["scenario_id"] == kasus["id"])
        self.assertEqual(hasil_kasus["counts"]["reported"], 1)
        self.assertEqual(hasil_kasus["counts"]["interrupted"], hasil_kasus["interrupted_files"])
        self.assertEqual(hasil["counts"]["interrupted"], hasil["interrupted_files"])
        self.assertEqual(
            max(URUTAN_ATURAN, key=lambda a: (aturan_terlewat.count(a), BOBOT_ATURAN[a]))
            if aturan_terlewat else None,
            hasil["weakest_rule"],
        )
        simpan = self.sesi(sid, "save", {"username": "Rohit"})
        self.assertEqual(simpan.status_code, 201)
        self.assertEqual(simpan.get_json()["data"]["score"], 80)

    def test_kasus_dilewati_tanpa_jebakan_tetap_menghalangi_simpan(self):
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        dilewati = mulai["scenarios"][0]
        for sken in mulai["scenarios"][1:]:
            self.putuskan_kasus_dengan_benar(sid, service._sesi[sid]["skenario"][sken["id"]])

        hasil = self.sesi(sid, "finish").get_json()["data"]
        kasus_hasil = next(s for s in hasil["scenarios"] if s["scenario_id"] == dilewati["id"])
        self.assertEqual(kasus_hasil["interrupted_files"], 0)
        self.assertEqual(kasus_hasil["undecided_files"], len(dilewati["files"]))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 400)

    def test_kasus_diputuskan_sebagian_tanpa_jebakan_tetap_menghalangi_simpan(self):
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        kasus = next(s for s in mulai["scenarios"] if s["type"] == "FATIGUE")
        kasus_asli = service._sesi[sid]["skenario"][kasus["id"]]
        aman = next(f for f in kasus_asli["files"] if not f["isMalware"])
        for sken in mulai["scenarios"]:
            if sken["id"] != kasus["id"]:
                self.putuskan_kasus_dengan_benar(sid, service._sesi[sid]["skenario"][sken["id"]])
        self.assertEqual(self.sesi(sid, "decide", {"file_id": aman["id"], "action": "open"}).status_code, 200)

        hasil = self.sesi(sid, "finish").get_json()["data"]
        kasus_hasil = next(s for s in hasil["scenarios"] if s["scenario_id"] == kasus["id"])
        self.assertGreater(kasus_hasil["undecided_files"], 0)
        self.assertEqual(kasus_hasil["interrupted_files"], 0)
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 400)

    def test_jebakan_di_satu_kasus_tidak_membebaskan_kasus_lain_yang_dilewati(self):
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        kasus = next(s for s in mulai["scenarios"] if s["type"] == "FATIGUE")
        kasus_asli = service._sesi[sid]["skenario"][kasus["id"]]
        jebakan = next(f for f in kasus_asli["files"] if f["isMalware"])
        self.assertEqual(self.sesi(sid, "decide", {"file_id": jebakan["id"], "action": "open"}).status_code, 200)
        self.assertEqual(self.sesi(sid, "leave", {"scenario_id": kasus["id"]}).status_code, 200)

        hasil = self.sesi(sid, "finish").get_json()["data"]
        hasil_per_kasus = {s["scenario_id"]: s for s in hasil["scenarios"]}
        self.assertEqual(hasil_per_kasus[kasus["id"]]["interrupted_files"], len(kasus["files"]) - 1)
        kasus_dilewati = next(s for s in hasil["scenarios"] if s["scenario_id"] != kasus["id"])
        self.assertGreater(kasus_dilewati["undecided_files"], 0)
        self.assertGreater(hasil["interrupted_files"], 0)
        self.assertGreater(hasil["undecided_files"], 0)
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 400)

    def test_filemate_dikirim_dari_server_saat_pembahasan_bukan_saat_start(self):
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        kiriman_start = json.dumps(mulai, ensure_ascii=False)
        self.assertNotIn("filemate", kiriman_start)
        self.assertNotIn("isMalware", kiriman_start)

        sken_publik = next(s for s in mulai["scenarios"] if "workspace" in s)
        sken_asli = service._sesi[sid]["skenario"][sken_publik["id"]]
        file_utama = max(
            sken_asli["files"], key=lambda f: nilai_risiko_file(f)["skor"]
        )
        filemate_expected = nilai_risiko_file(file_utama)

        respons_akhir = None
        for index, file in enumerate(sken_publik["files"]):
            action = "delete" if service._sesi[sid]["file"][file["id"]]["isMalware"] else "open"
            respons = self.sesi(sid, "decide", {"file_id": file["id"], "action": action})
            self.assertEqual(respons.status_code, 200)
            respons_akhir = respons.get_json()["data"]
            if index < len(sken_publik["files"]) - 1:
                self.assertNotIn("filemate", respons_akhir)
        self.assertTrue(respons_akhir["scenario_done"])
        self.assertEqual(respons_akhir["filemate"]["file"], file_utama["realName"])
        self.assertEqual(respons_akhir["filemate"]["risk_score"], filemate_expected["skor"])
        self.assertEqual(respons_akhir["filemate"]["risk_category"], filemate_expected["kategori"])
        self.assertEqual(
            respons_akhir["filemate"]["checks"],
            [{"rule": a["nama"], "weight": a["bobot"], "status": a["status"], "reason": a["alasan"]}
             for a in filemate_expected["aturan"]],
        )

        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        sken_hasil = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken_publik["id"])
        self.assertEqual(sken_hasil["filemate"], respons_akhir["filemate"])
        kiriman_hasil = json.dumps(hasil, ensure_ascii=False)
        for rahasia in ('"isMalware"', '"payloadStatus"', '"fakta"'):
            self.assertNotIn(rahasia, kiriman_hasil)

    def test_counts_result_mencakup_status_file_tanpa_tumpang_tindih(self):
        mulai = self.mulai_sesi()
        sid = mulai["session_id"]
        sken_pertama = mulai["scenarios"][0]
        sken_pertama_asli = service._sesi[sid]["skenario"][sken_pertama["id"]]
        file_aman = next(file for file in sken_pertama_asli["files"] if not file["isMalware"])
        ids = [file_aman["id"]] + [
            file["id"] for file in sken_pertama["files"] if file["id"] != file_aman["id"]
        ]

        self.assertEqual(self.sesi(sid, "report", {"file_id": ids[0]}).status_code, 200)
        self.assertEqual(self.sesi(sid, "decide", {"file_id": ids[0], "action": "open"}).status_code, 200)
        self.assertEqual(self.sesi(sid, "decide", {"file_id": ids[1], "action": "delete"}).status_code, 200)
        self.assertEqual(self.sesi(sid, "report", {"file_id": ids[2]}).status_code, 200)

        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        counts = hasil["counts"]
        jumlah_file = sum(len(s["files"]) for s in mulai["scenarios"])
        self.assertEqual(
            counts,
            {"reported": 1, "deleted": 1, "opened": 1, "interrupted": 0, "unused": 0,
             "undecided": jumlah_file - 3},
        )
        per_skenario = {s["scenario_id"]: s for s in hasil["scenarios"]}
        self.assertEqual(
            per_skenario[sken_pertama["id"]]["counts"],
            {"reported": 1, "deleted": 1, "opened": 1, "interrupted": 0, "unused": 0,
             "undecided": len(ids) - 3},
        )
        for sken in hasil["scenarios"]:
            self.assertEqual(sum(sken["counts"].values()), sken["files_total"])
        for status in counts:
            self.assertEqual(counts[status], sum(s["counts"][status] for s in hasil["scenarios"]))

    def test_browser_langganan_saja_menyimpan_semua_file_sebagai_tidak_dipakai(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        berlangganan = self.sesi(sid, "subscribe", {"scenario_id": sken["id"]})
        self.assertEqual(berlangganan.status_code, 200)
        self.assertEqual(berlangganan.get_json()["data"],
                         {"scenario_id": sken["id"], "subscribed": True})
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": sken["id"]}).status_code,
            200,
        )
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((hasil["score"], hasil["counts"]["unused"], hasil["undecided_files"]),
                         (100, 2, 0))
        self.assertEqual((ringkasan["unused_files"], ringkasan["subscribed"], ringkasan["no_choice"]),
                         (2, True, False))
        self.assertTrue(all(tanda["total"] == 0 for tanda in ringkasan["signs"].values()))
        self.assertEqual(
            self.sesi(sid, "save", {"username": "Rohit"}).status_code,
            201,
        )

    def test_browser_langganan_ditolak_jika_semua_file_sudah_diputuskan(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.putuskan_kasus_dengan_benar(sid, service._sesi[sid]["skenario"][sken["id"]])

        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": sken["id"]}).status_code,
            409,
        )

    def test_browser_unused_yang_diperiksa_tetap_dihitung_di_signs(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "inspect", {"file_id": "bt1_f1", "tool": "sumber"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": sken["id"]}).status_code,
            200,
        )
        temuan, terlewat = service._temuan_skenario(
            service._sesi[sid], service._sesi[sid]["skenario"][sken["id"]]
        )
        self.assertEqual(temuan["signs"]["sumber"], {"found": 1, "total": 1})
        self.assertEqual(temuan["signs"]["checksum"], {"found": 0, "total": 0})
        self.assertNotIn("checksum", terlewat)
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual(ringkasan["unused_files"], 2)
        self.assertEqual(ringkasan["signs"]["sumber"], {"found": 1, "total": 1})

    def test_browser_unduh_dan_buka_versi_gratis_tidak_menghitung_file_lain(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f2"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f2", "action": "open"}).status_code,
            200,
        )
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((hasil["score"], ringkasan["unused_files"], ringkasan["undecided_files"]),
                         (100, 1, 0))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 201)

    def test_browser_unduh_dan_hapus_versi_palsu_tidak_menghitung_file_lain(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f1"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f1", "action": "delete"}).status_code,
            200,
        )
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((hasil["score"], ringkasan["unused_files"], ringkasan["undecided_files"]),
                         (100, 1, 0))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 201)

    def test_browser_membuka_versi_palsu_mengakhiri_kasus(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f1", "action": "open"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": sken["id"]}).status_code,
            409,
        )
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f2"}).status_code,
            409,
        )
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((hasil["score"], ringkasan["unused_files"], ringkasan["interrupted_files"]),
                         (80, 0, 1))

    def test_browser_dua_file_diunduh_dan_satu_diputuskan_masih_menghalangi_simpan(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        for file_id in ("bt1_f1", "bt1_f2"):
            self.assertEqual(
                self.sesi(sid, "download", {"file_id": file_id}).status_code,
                200,
            )
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f2", "action": "open"}).status_code,
            200,
        )
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((ringkasan["undecided_files"], ringkasan["unused_files"]), (1, 0))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 400)

    def test_browser_tanpa_tindakan_tetap_menghitung_file_belum_diputuskan(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        ditinggalkan = self.sesi(sid, "leave", {"scenario_id": sken["id"]})
        self.assertEqual((ditinggalkan.get_json()["data"]["unused_files"],
                          ditinggalkan.get_json()["data"]["no_choice"]), (0, True))
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        ringkasan = next(s for s in hasil["scenarios"] if s["scenario_id"] == sken["id"])
        self.assertEqual((ringkasan["undecided_files"], ringkasan["unused_files"],
                          ringkasan["no_choice"]), (2, 0, True))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 400)

    def test_browser_hapus_versi_gratis_lalu_langganan_mempertahankan_penalti(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f2", "action": "delete"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": sken["id"]}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "inspect", {"file_id": "bt1_f1", "tool": "hash"}).status_code,
            409,
        )
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f1"}).status_code,
            409,
        )
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f1", "action": "delete"}).status_code,
            409,
        )
        ditinggalkan = self.sesi(sid, "leave", {"scenario_id": sken["id"]})
        self.assertEqual(ditinggalkan.status_code, 200)
        self.assertEqual((ditinggalkan.get_json()["data"]["unused_files"],
                          ditinggalkan.get_json()["data"]["subscribed"]), (1, True))
        self.selesaikan_kasus_lain(sid, sken["id"])
        self.sesi(sid, "finish")
        hasil = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        self.assertEqual(hasil["score"], 95)
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 201)

    def test_browser_decide_tanpa_unduh_berhasil_dan_menandai_unduhan(self):
        mulai, _ = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f2", "action": "open"}).status_code,
            200,
        )
        self.assertIn("bt1_f2", service._sesi[sid]["diunduh"])

    def test_browser_validasi_unduh_dan_inspect_otomatis_menandai_unduhan(self):
        mulai, sken = self.mulai_sesi_browser()
        sid = mulai["session_id"]
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "tidak-ada"}).status_code,
            404,
        )
        file_lain = next(
            fid for fid, info in service._sesi[sid]["file"].items()
            if info["scenario_id"] != sken["id"]
        )
        self.assertEqual(self.sesi(sid, "download", {"file_id": file_lain}).status_code, 404)
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": "tidak-ada"}).status_code,
            404,
        )
        self.assertEqual(
            self.sesi(sid, "subscribe", {"scenario_id": service._sesi[sid]["urutan"][0]}).status_code,
            404,
        )
        respons = self.sesi(sid, "download", {"file_id": "bt1_f1"})
        self.assertEqual(respons.get_json()["data"],
                         {"file_id": "bt1_f1", "downloaded": True})
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f1"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "inspect", {"file_id": "bt1_f2", "tool": "properti"}).status_code,
            200,
        )
        self.assertIn("bt1_f2", service._sesi[sid]["diunduh"])
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f1", "action": "delete"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "decide", {"file_id": "bt1_f2", "action": "open"}).status_code,
            200,
        )
        self.assertEqual(
            self.sesi(sid, "download", {"file_id": "bt1_f1"}).status_code,
            409,
        )

    def test_frontend_menggunakan_filemate_dan_counts_dari_api(self):
        def baca_tampilan(nama):
            path = os.path.join(ROOT, "tampilan", "js", nama)
            with open(path, encoding="utf-8") as f:
                return f.read()

        self.assertNotIn("contohFileMate", baca_tampilan("tampilan_config.js"))
        for nama in ("workspace_email.js", "workspace_chat.js", "workspace_browser.js"):
            self.assertIn("filemate: a && a.filemate", baca_tampilan(nama))
        self.assertIn("s.counts", baca_tampilan("result.js"))
        chat = baca_tampilan("workspace_chat.js")
        blokir = re.search(r"async blokir\(\) \{(.*?)\n\s*\},\n\s*keluar\(\)", chat, re.S)
        self.assertIsNotNone(blokir)
        badan_blokir = blokir.group(1)
        self.assertLess(badan_blokir.index("sessionRequest('report'"), badan_blokir.index("putuskan(f.id, 'delete')"))
        self.assertLess(badan_blokir.index("if (!laporan) return;"), badan_blokir.index("putuskan(f.id, 'delete')"))
        for nama in ("workspace_email.js", "workspace_chat.js", "workspace_browser.js"):
            source = baca_tampilan(nama)
            self.assertIn("sessionRequest('leave'", source)
            self.assertIn("hasilKeluar.signs", source)
        office = baca_tampilan("workspace_email.js")
        self.assertIn("sessionRequest('report'", office)
        browser = baca_tampilan("workspace_browser.js")
        langganan = re.search(r"async langganan\(\) \{(.*?)\n\s*\},\n\s*cari\(", browser, re.S)
        self.assertIsNotNone(langganan)
        self.assertIn("sessionRequest('subscribe'", langganan.group(1))
        self.assertNotIn("sessionRequest('report'", langganan.group(1))

    def test_teks_workspace_dari_skenario_dan_deteksi_merek_link(self):
        def baca_tampilan(nama):
            path = os.path.join(ROOT, "tampilan", "js", nama)
            with open(path, encoding="utf-8") as f:
                return f.read()

        config = baca_tampilan("tampilan_config.js")
        api = baca_tampilan("api.js")
        inspector = baca_tampilan("inspector.js")
        office = baca_tampilan("workspace_email.js")
        chat = baca_tampilan("workspace_chat.js")
        browser = baca_tampilan("workspace_browser.js")

        self.assertIn("k.w.pengingat", office)
        self.assertIn("k.w.penutup.belum", office)
        self.assertNotIn("T().pengingat", office)
        self.assertIn("k.w.rinaTanya", chat)
        self.assertIn("k.w.tersimpan", chat)
        self.assertIn("k.w.penutup.belum", chat)
        self.assertIn("k.w.pencarian.alamat", browser)
        self.assertIn("k.w.video", browser)
        self.assertIn("k.w.download", browser)
        self.assertIn("k.w.properti", browser)
        self.assertIn("k.w.penutup.belum", browser)
        self.assertNotIn("rinaTanya", config)
        self.assertIn("apiKirimJSON(endpoint, data)", api)
        self.assertNotIn("CONTOH_LANJUT_UMUM", inspector)
        self.assertIn("DAFTAR_MEREK", inspector)
        self.assertIn("function cekMirip(host)", inspector)
        self.assertIn("const mirip = cekMirip(r.host);", inspector)
        self.assertNotIn("CONTOH — menunggu backend item #", inspector)
        with open(os.path.join(ROOT, "page", "result.html"), encoding="utf-8") as f:
            result_html = f.read()
        self.assertIn("id=\"saveStatusText\"", result_html)
        self.assertIn("hasil.body.message", baca_tampilan("result.js"))

        mulai = self.mulai_sesi()
        workspace = {s["workspace"]["jenis"]: s["workspace"] for s in mulai["scenarios"]}
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        chat_json = next(s["workspace"] for s in bank["SPOOFING"] if s["id"] == "chat_undangan_01")
        browser_json = next(s["workspace"] for s in bank["HASH"] if s["id"] == "browser_tutorial_01")
        email_json = next(s["workspace"] for s in bank["FATIGUE"] if s["id"] == "email_kantor_01")
        self.assertEqual(workspace["chat"]["rinaTanya"], chat_json["rinaTanya"])
        self.assertEqual(workspace["browser"]["pencarian"]["alamat"], browser_json["pencarian"]["alamat"])
        self.assertEqual(workspace["email"]["pengingat"], email_json["pengingat"])

    def test_preview_tidak_mengunci_atau_mencatat(self):
        sid = self.mulai_sesi()["session_id"]
        for fid, pasang in (("cu1_f1", True), ("cu1_f2", False)):
            r = self.sesi(sid, "preview", {"file_id": fid}).get_json()["data"]
            self.assertEqual(r, {"file_id": fid, "needs_install": pasang})
        self.assertEqual(self.sesi(sid, "preview", {"file_id": "x"}).status_code, 404)
        self.assertEqual(self.sesi(sid, "decide", {"file_id": "cu1_f1", "action": "delete"}).status_code, 200)
        self.assertEqual(self.sesi(sid, "finish").get_json()["data"]["mistakes"]["IMPULSIVE"], 1)

    def test_inspect_xray_hanya_untuk_file_yang_diperiksa(self):
        data = self.mulai_sesi()
        sid, f = data["session_id"], data["scenarios"][0]["files"][0]
        r = self.sesi(sid, "inspect", {"file_id": f["id"], "tool": "xray"}).get_json()["data"]
        self.assertEqual(set(r), {"file_id", "tool", "inspected", "is_threat", "payload_status"})
        r = self.sesi(sid, "inspect", {"file_id": f["id"], "tool": "hash"}).get_json()["data"]
        self.assertNotIn("is_threat", r)   # Cek SHA-256 tidak membocorkan status ancaman
        self.assertEqual(set(r), {"file_id", "tool", "inspected", "sha256"})
        self.assertEqual(self.sesi(sid, "inspect", {"file_id": f["id"], "tool": "x"}).status_code, 400)
        self.assertEqual(self.sesi(sid, "inspect", {"file_id": "palsu", "tool": "xray"}).status_code, 404)
        self.assertEqual(self.sesi("sesi-palsu", "inspect", {"file_id": f["id"], "tool": "xray"}).status_code, 404)

    def main_dengan_cek(self, dicek):
        """Main penuh dengan semua keputusan benar; pemeriksaan terlambat tidak dihitung."""
        data = self.mulai_sesi()
        sid = data["session_id"]
        for fid, alat in dicek:
            self.sesi(sid, "inspect", {"file_id": fid, "tool": alat})
        for s in data["scenarios"]:
            for f in s["files"]:
                action = "delete" if service._sesi[sid]["file"][f["id"]]["isMalware"] else "open"
                self.sesi(sid, "decide", {"file_id": f["id"], "action": action})
                self.sesi(sid, "inspect", {"file_id": f["id"], "tool": "sumber"})   # terlambat, tidak dihitung
        self.sesi(sid, "finish")
        return self.client.get(f"/api/session/{sid}/result").get_json()["data"]

    def test_temuan_per_kasus_dan_aturan_terlemah(self):
        def temuan(r):
            return {s["type"]: tuple((s["signs"][n]["found"], s["signs"][n]["total"]) for n in ("sumber", "jenis", "checksum"))
                    for s in r["scenarios"]}

        r = self.main_dengan_cek([])
        self.assertEqual(temuan(r), {
            "FATIGUE": ((0, 2), (0, 2), (0, 0)), "SPOOFING": ((0, 1), (0, 1), (0, 0)), "HASH": ((0, 1), (0, 0), (0, 1))})
        self.assertEqual([(s["high_risk_files"], s["files_total"]) for s in r["scenarios"]], [(2, 5), (1, 2), (1, 2)])
        self.assertEqual(r["weakest_rule"], "sumber")   # terlewat 4x, jenis 3x, checksum 1x
        self.assertEqual(r["score"], 100)

        sumber = [(f, "sumber") for f in ("ek1_f4", "ek1_f5", "cu1_f1", "bt1_f1")]
        r = self.main_dengan_cek(sumber + [("ek1_f1", "properti")])   # file aman tidak punya tanda
        self.assertEqual(temuan(r), {
            "FATIGUE": ((2, 2), (0, 2), (0, 0)), "SPOOFING": ((1, 1), (0, 1), (0, 0)), "HASH": ((1, 1), (0, 0), (0, 1))})
        self.assertEqual(r["weakest_rule"], "jenis")

        jenis = [(f, "properti") for f in ("ek1_f4", "ek1_f5", "cu1_f1")]
        self.assertEqual(self.main_dengan_cek(sumber + jenis)["weakest_rule"], "checksum")
        # sumber dan jenis sama-sama terlewat 1x -> bobot jenis lebih besar
        r = self.main_dengan_cek(sumber[:2] + sumber[3:] + jenis[:2] + [("bt1_f1", "hash")])
        self.assertEqual(r["weakest_rule"], "jenis")
        r = self.main_dengan_cek(sumber + jenis + [("bt1_f1", "hash")])
        self.assertIsNone(r["weakest_rule"])
        self.assertEqual(r["mistakes"]["IMPULSIVE"], 5)   # file aman yang tidak diperiksa tetap tercatat
        self.assertEqual(r["score"], 100)   # mengecek tidak mengubah skor

    def test_tanda_dikirim_hanya_saat_kasus_selesai(self):
        data = self.mulai_sesi()
        sid, s = data["session_id"], data["scenarios"][1]
        self.sesi(sid, "inspect", {"file_id": "cu1_f1", "tool": "sumber"})
        r = []
        for f in s["files"]:
            action = "delete" if service._sesi[sid]["file"][f["id"]]["isMalware"] else "open"
            r.append(self.sesi(sid, "decide", {"file_id": f["id"], "action": action}).get_json()["data"])
        self.assertNotIn("signs", r[0])
        self.assertEqual(r[1]["signs"], {"sumber": {"found": 1, "total": 1}, "jenis": {"found": 0, "total": 1},
                                         "checksum": {"found": 0, "total": 0}})

    def test_alur_main_sampai_simpan_dan_feedback(self):
        data = self.mulai_sesi()
        sid = data["session_id"]
        # Hint kedua tidak menambah penalti.
        s1 = data["scenarios"][0]
        self.assertEqual(self.sesi(sid, "hint", {"scenario_id": s1["id"]}).get_json()["data"]["current_score"], 95)
        self.assertEqual(self.sesi(sid, "hint", {"scenario_id": s1["id"]}).get_json()["data"]["current_score"], 95)
        terakhir = None
        for f in s1["files"]:
            self.sesi(sid, "inspect", {"file_id": f["id"], "tool": "xray"})
            r = self.sesi(sid, "decide", {"file_id": f["id"], "action": "delete"})
            self.assertEqual(r.status_code, 200)
            terakhir = r.get_json()["data"]
            self.assertIn(terakhir["outcome"], ("safe", "false_alarm"))
        self.assertTrue(terakhir["scenario_done"])
        self.assertEqual(terakhir["ending_type"], "good")   # tidak ada malware yang dibuka
        self.assertTrue(terakhir["ending"] and terakhir["lesson_title"])
        # Keputusan tidak dapat diubah.
        self.assertEqual(self.sesi(sid, "decide", {"file_id": s1["files"][0]["id"], "action": "open"}).status_code, 409)
        # File dibuka tanpa pemeriksaan.
        for s in data["scenarios"][1:]:
            for f in s["files"]:
                action = "delete" if service._sesi[sid]["file"][f["id"]]["isMalware"] else "open"
                self.sesi(sid, "decide", {"file_id": f["id"], "action": action})

        hasil = self.sesi(sid, "finish").get_json()["data"]
        jumlah_impulsif = sum(len(s["files"]) for s in data["scenarios"][1:])
        self.assertEqual(hasil["mistakes"]["IMPULSIVE"], jumlah_impulsif)
        self.assertEqual(hasil["hints_used"], 1)
        self.assertEqual(hasil["score"], max(0, 100 - 5 - hasil["malware_opened"] * 20 - hasil["false_alarm"] * 5))
        self.assertEqual(self.sesi(sid, "decide", {"file_id": "x", "action": "open"}).status_code, 404)

        r = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        self.assertEqual((r["score"], r["saved"], r["feedback_sent"]), (hasil["score"], False, False))
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 201)
        self.assertEqual(self.sesi(sid, "save", {"username": "Rohit"}).status_code, 409)   # refresh -> tidak dobel
        lb = self.client.get("/api/leaderboard").get_json()
        self.assertEqual(lb, [{"name": "peserta-001", "score": hasil["score"], "time": hasil["time"],
                               "risk": hasil["risk_category"]}])
        self.assertEqual(self.sesi(sid, "feedback", {"message": "Seru!"}).status_code, 201)
        self.assertEqual(self.sesi(sid, "feedback", {"message": "Lagi"}).status_code, 409)
        self.assertEqual(self.baca_feedback()[0]["inisial"], "R****T")

    # Cap waktu penyimpanan dan ekspor.
    def test_ekspor_mencatat_jam_dan_tanggal(self):
        with mock.patch.object(waktu, "datetime", _JamTetap):
            sid, hasil = self.sesi_selesai(username="Rohit")
            self.assertEqual(self.kirim_feedback_sesi(sid, "Mantap").status_code, 201)
            with self.app.app_context():
                nama_skor, isi_skor = export.buat_csv("scores")
                nama_fb, isi_fb = export.buat_csv("feedback")
                admin_feedback = [feedback_repo.ke_dict(r) for r in feedback_repo.semua_feedback()]

        self.assertEqual(nama_skor, "hasil_2026-12-01_14-30-05.csv")
        self.assertEqual(nama_fb, "feedback_user_2026-12-01_14-30-05.csv")
        skor = list(csv.reader(isi_skor.splitlines()))
        self.assertEqual(skor[0], export.KOLOM_EKSPOR["scores"])
        self.assertEqual(skor[1], ["peserta-001", "R****T", str(hasil["score"]), hasil["time"], hasil["risk_category"],
                                   "14:30:05", "01-12-2026"])
        fb = list(csv.reader(isi_fb.splitlines()))
        self.assertEqual(fb[0], export.KOLOM_EKSPOR["feedback"])
        self.assertEqual(fb[1], ["P01", "R****T", str(hasil["score"]), "14:30:05", "01-12-2026", "Mantap"])
        # Format waktu yang digunakan panel admin.
        self.assertEqual(admin_feedback[0]["waktu_input"], "2026-12-01 14:30:05")


# Waktu tetap untuk pengujian.
class _JamTetap(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime(2026, 12, 1, 14, 30, 5, tzinfo=tz)


# Endpoint admin.
class TesAdmin(_DasarServer):
    HASH_BENAR = hashlib.sha256(b"password-admin-uji").hexdigest()
    HASH_SALAH = hashlib.sha256(b"salah").hexdigest()

    def login(self, h, ip="127.0.0.1"):
        return self.client.post("/api/admin/login", json={"password_hash": h},
                                environ_base={"REMOTE_ADDR": ip})

    def csrf_header(self):
        token = self.client.get("/api/admin/status").get_json()["data"]["csrf_token"]
        return {"X-CSRF-Token": token}

    def admin_post(self, path):
        return self.client.post(path, headers=self.csrf_header())

    def pasang_password(self, client_hash=None):
        """Seperti hasil `python backend/atur_password_admin.py` (hash di .env)."""
        nilai = auth.buat_hash_password(client_hash or self.HASH_BENAR)
        p = mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": nilai})
        p.start()
        self.addCleanup(p.stop)
        return nilai

    def test_alur_login_dan_data(self):
        self.pasang_password()
        st = self.client.get("/api/admin/status").get_json()["data"]
        self.assertTrue(st["has_password"])
        self.assertFalse(st["blocked"])
        self.assertNotIn("csrf_token", st)
        self.assertEqual(self.client.get("/api/admin/feedback").status_code, 401)  # belum login

        r = self.login(self.HASH_BENAR)
        token = r.get_json()["data"]["csrf_token"]
        self.assertEqual(len(token), 43)
        self.assertEqual(self.client.get("/api/admin/status").get_json()["data"]["csrf_token"], token)
        self.assertEqual(self.client.get("/api/admin/feedback").get_json(), {"status": "ok", "data": []})

        unduh = self.client.get("/api/admin/export/scores")
        self.assertEqual(unduh.status_code, 200)
        self.assertTrue(unduh.data.startswith("﻿".encode("utf-8")))         # BOM agar terbaca Excel
        self.assertIn('attachment; filename="hasil_', unduh.headers["Content-Disposition"])
        self.assertEqual(self.client.get("/api/admin/export/lain").status_code, 404)
        self.assertEqual(self.admin_post("/api/admin/clear/scores").get_json()["data"],
                         {"cleared": "scores", "deleted": 0})
        self.assertEqual(self.admin_post("/api/admin/clear/peserta").status_code, 404)  # sudah digabung
        # Reset leaderboard juga mengatur ulang nomor peserta.
        def simpan_baru():
            mulai = self.client.post("/api/session/start", json={}).get_json()["data"]
            sid = mulai["session_id"]
            self.putuskan_semua_file(sid, mulai["scenarios"])
            self.client.post(f"/api/session/{sid}/finish", json={})
            return self.client.post(f"/api/session/{sid}/save", json={"username": "Rohit"}).get_json()["data"]
        simpan_baru()
        simpan_baru()
        self.admin_post("/api/admin/clear/scores")
        self.assertEqual(simpan_baru()["participant_code"], "peserta-001")

        self.client.post("/api/admin/logout", headers=self.csrf_header())
        self.assertEqual(self.client.get("/api/admin/feedback").status_code, 401)
        self.assertEqual(self.login(self.HASH_SALAH).status_code, 401)
        self.assertEqual(self.login(self.HASH_BENAR).status_code, 200)
        self.assertEqual(self.client.get("/api/admin/feedback").status_code, 200)

    def test_write_admin_memerlukan_login_dan_token_csrf(self):
        self.pasang_password()
        self.assertEqual(self.client.post("/api/admin/clear/scores").status_code, 401)
        self.assertEqual(self.client.post("/api/admin/logout").status_code, 200)
        token = self.login(self.HASH_BENAR).get_json()["data"]["csrf_token"]

        tanpa_token = self.client.post("/api/admin/clear/scores")
        self.assertEqual(tanpa_token.status_code, 403)
        self.assertIn("Token CSRF", tanpa_token.get_json()["message"])
        salah = self.client.post(
            "/api/admin/clear/scores", headers={"X-CSRF-Token": "token-yang-salah"}
        )
        self.assertEqual(salah.status_code, 403)
        benar = self.client.post(
            "/api/admin/clear/scores", headers={"X-CSRF-Token": token}
        )
        self.assertEqual(benar.status_code, 200)

        for metode in ("put", "patch", "delete"):
            respons = getattr(self.client, metode)("/api/admin/clear/scores")
            self.assertEqual(respons.status_code, 403, metode)

    def test_token_csrf_lama_ditolak_setelah_login_ulang(self):
        self.pasang_password()
        token_lama = self.login(self.HASH_BENAR).get_json()["data"]["csrf_token"]
        self.assertEqual(
            self.client.post("/api/admin/logout", headers={"X-CSRF-Token": token_lama}).status_code,
            200,
        )
        token_baru = self.login(self.HASH_BENAR).get_json()["data"]["csrf_token"]
        self.assertNotEqual(token_lama, token_baru)
        self.assertEqual(
            self.client.post("/api/admin/clear/scores", headers={"X-CSRF-Token": token_lama}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/admin/clear/scores", headers={"X-CSRF-Token": token_baru}).status_code,
            200,
        )

    def test_sesi_lama_tanpa_token_csrf_dikeluarkan(self):
        self.pasang_password()
        sekarang = int(time.time())
        with self.client.session_transaction() as sesi:
            sesi.update({"is_admin": True, "admin_mulai": sekarang, "admin_aktif": sekarang})

        status = self.client.get("/api/admin/status")
        self.assertEqual(status.status_code, 200)
        self.assertNotIn("csrf_token", status.get_json()["data"])
        self.assertEqual(self.client.get("/api/admin/feedback").status_code, 401)

    def test_tanpa_password_di_env_login_ditolak_503(self):
        st = self.client.get("/api/admin/status").get_json()["data"]
        self.assertFalse(st["has_password"])
        r = self.login(self.HASH_BENAR)
        self.assertEqual(r.status_code, 503)
        self.assertIn("belum diatur", r.get_json()["message"])

    def test_tidak_ada_rute_buat_ganti_lupa_password(self):
        self.pasang_password()
        for rute in ("/api/admin/setup", "/api/admin/recovery", "/api/admin/reset"):
            r = self.client.post(rute, json={"password_hash": self.HASH_SALAH,
                                             "recovery_hash": self.HASH_SALAH,
                                             "new_password_hash": self.HASH_SALAH})
            self.assertIn(r.status_code, (404, 405), rute)
        self.assertEqual(self.login(self.HASH_SALAH).status_code, 401)   # password tetap yang di .env
        self.assertEqual(self.login(self.HASH_BENAR).status_code, 200)

    def test_env_hanya_berisi_pbkdf2(self):
        nilai = self.pasang_password()
        self.assertTrue(nilai.startswith(f"pbkdf2_sha256${auth.PBKDF2_ITERASI}$"))
        self.assertNotIn(self.HASH_BENAR, nilai)        # yang disimpan PBKDF2, bukan hash dari browser
        # Password yang sama menghasilkan salt berbeda.
        self.assertNotEqual(nilai, auth.buat_hash_password(self.HASH_BENAR))

    def test_format_env_salah_dianggap_belum_diatur(self):
        for nilai in ("", "asal", self.HASH_BENAR, "pbkdf2_sha256$x$00$" + self.HASH_BENAR,
                      "pbkdf2_sha256$1000$zz$" + self.HASH_BENAR):
            with mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": nilai}):
                self.assertFalse(auth.sudah_ada_password(), nilai)
                self.assertFalse(auth.cek_password(self.HASH_BENAR), nilai)

    def test_password_salah_ke_5_ditunda(self):
        self.pasang_password()
        kode = [self.login(self.HASH_SALAH).status_code for _ in range(5)]
        self.assertEqual(kode, [401, 401, 401, 401, 429])
        # Endpoint admin ditunda dengan status 429.
        r = self.client.get("/api/admin/status")
        self.assertEqual(r.status_code, 429)
        self.assertTrue(1 <= int(r.headers["Retry-After"]) <= 30)
        self.assertEqual(self.login(self.HASH_BENAR).status_code, 429)

    def _isi_lock(self, data):
        auth._tulis_json_atomik(auth.LOCK_PATH, data)

    def test_ip_diblokir_hanya_dibuka_lewat_skrip(self):
        self.pasang_password()
        sekarang = time.time()
        self._isi_lock({"ip": {"10.0.0.9": {"gagal": auth.BATAS_BLOKIR_IP - 1, "terkunci_sampai": 0,
                                             "terakhir": sekarang}}})
        r = self.login(self.HASH_SALAH, ip="10.0.0.9")
        self.assertEqual(r.status_code, 423)
        self.assertTrue(r.get_json()["blocked"])
        # IP yang diblokir tetap ditolak.
        self.assertEqual(self.login(self.HASH_BENAR, ip="10.0.0.9").status_code, 423)
        with mock.patch.object(auth.time, "time", return_value=sekarang + 3 * 24 * 3600):
            self.assertTrue(auth.status_kunci("10.0.0.9")["diblokir"])
        # IP lain tetap dapat login.
        self.assertEqual(self.login(self.HASH_BENAR, ip="10.0.0.1").status_code, 200)
        # Skrip server dapat membuka blokir.
        auth.reset_kunci_login()
        self.assertEqual(self.login(self.HASH_BENAR, ip="10.0.0.9").status_code, 200)

    def test_kunci_global_hanya_sementara(self):
        self.pasang_password()
        sekarang = time.time()
        # Penundaan global berlaku sementara.
        self._isi_lock({"global": {"gagal": 149, "terkunci_sampai": 0, "terakhir": sekarang}})
        r = self.login(self.HASH_SALAH, ip="10.1.1.1")
        self.assertEqual(r.status_code, 429)
        self.assertFalse(r.get_json()["blocked"])
        self.assertEqual(r.get_json()["lock_scope"], "global")
        self.assertEqual(self.login(self.HASH_BENAR, ip="10.0.0.1").status_code, 429)
        st = auth.status_kunci("10.0.0.1")
        self.assertTrue(3500 <= st["sisa_detik"] <= 3600)
        self.assertFalse(st["diblokir"])
        # Login terbuka kembali setelah penundaan.
        with mock.patch.object(auth.time, "time", return_value=sekarang + 3601):
            self.assertEqual(self.login(self.HASH_BENAR, ip="10.0.0.1").status_code, 200)

    def test_tahap_tunda_global(self):
        self.assertIsNone(auth._tunda_global(49))
        self.assertEqual(auth._tunda_global(50), 5 * 60)
        self.assertEqual(auth._tunda_global(100), 60 * 60)
        self.assertEqual(auth._tunda_global(250), 60 * 60)
        self.assertIsNone(auth._tunda_global(151))

    def test_file_lock_format_lama_tetap_terbaca(self):
        self._isi_lock({"global": {"gagal": 1, "terkunci_sampai": 0, "terakhir": time.time()},
                        "ip": {}, "cadangan_ip": {"127.0.0.1": [1.0]}, "cadangan_global": [1.0]})
        data = auth._baca_lock()
        self.assertEqual(set(data), {"global", "ip"})
        self.assertEqual(data["global"]["gagal"], 1)

    def _muat_skrip(self):
        import importlib.util
        path = os.path.join(ROOT, "backend", "atur_password_admin.py")
        spec = importlib.util.spec_from_file_location("atur_password_admin", path)
        skrip = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(skrip)
        return skrip

    def test_skrip_server_mengatur_password_di_env(self):
        skrip = self._muat_skrip()
        env = os.path.join(self.tmp, ".env")
        with open(env, "w", encoding="utf-8") as f:
            f.write("# komentar\nADMIN_RECOVERY_HASH=lama\nCOOKIE_SECURE=1\nADMIN_PASSWORD_HASH=lama\n")
        self._isi_lock({"ip": {"10.0.0.9": {"gagal": 99, "terkunci_sampai": 0, "terakhir": time.time()}}})
        file_lama = os.path.join(self.tmp, "admin_password.json")
        open(file_lama, "w").close()

        jawaban = iter(["password-admin-uji", "password-admin-uji"])
        with mock.patch.object(skrip, "ENV_PATH", env), \
                mock.patch.object(skrip, "FILE_LAMA", (file_lama,)), \
                mock.patch.object(skrip.getpass, "getpass", lambda *_: next(jawaban)), \
                mock.patch.object(skrip, "reset_kunci_login", auth.reset_kunci_login), \
                mock.patch("builtins.print"):
            self.assertEqual(skrip.main(["skrip"]), 0)

        with open(env, encoding="utf-8") as f:
            isi = dict(b.split("=", 1) for b in f.read().splitlines() if "=" in b and not b.startswith("#"))
        self.assertNotIn("ADMIN_RECOVERY_HASH", isi)          # sisa fitur lama dihapus
        self.assertEqual(isi["COOKIE_SECURE"], "1")            # baris lain tidak tersentuh
        self.assertEqual(len(isi["SECRET_KEY"]), 64)           # SECRET_KEY ditambahkan
        self.assertFalse(os.path.exists(file_lama))
        self.assertFalse(os.path.exists(auth.LOCK_PATH))       # blokir ikut dibuka
        with mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": isi["ADMIN_PASSWORD_HASH"]}):
            self.assertTrue(auth.cek_password(self.HASH_BENAR))
            self.assertFalse(auth.cek_password(self.HASH_SALAH))

    def test_skrip_menolak_password_pendek_atau_beda(self):
        skrip = self._muat_skrip()
        env = os.path.join(self.tmp, ".env")
        for jawaban in (["pendek", "pendek"], ["password-satu", "password-dua"]):
            it = iter(jawaban)
            with mock.patch.object(skrip, "ENV_PATH", env), \
                    mock.patch.object(skrip.getpass, "getpass", lambda *_: next(it)), \
                    mock.patch.object(skrip, "reset_kunci_login", auth.reset_kunci_login), \
                mock.patch("builtins.print"):
                self.assertEqual(skrip.main(["skrip"]), 1)
        self.assertFalse(os.path.exists(env))

    def test_skrip_buka_kunci_saja(self):
        skrip = self._muat_skrip()
        self._isi_lock({"ip": {"10.0.0.9": {"gagal": 99, "terkunci_sampai": 0, "terakhir": time.time()}}})
        with mock.patch.object(skrip, "reset_kunci_login", auth.reset_kunci_login), \
                mock.patch("builtins.print"):
            self.assertEqual(skrip.main(["skrip", "--buka-kunci"]), 0)
        self.assertFalse(os.path.exists(auth.LOCK_PATH))


class TesAdminSkor(_DasarServer):
    HASH_BENAR = hashlib.sha256(b"password-admin-uji").hexdigest()

    def masuk_admin(self):
        nilai = auth.buat_hash_password(self.HASH_BENAR)
        p = mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": nilai})
        p.start()
        self.addCleanup(p.stop)
        login = self.client.post(
            "/api/admin/login", json={"password_hash": self.HASH_BENAR}
        )
        self.assertEqual(login.status_code, 200)
        return login.get_json()["data"]["csrf_token"]

    def tambah_skor(self, kode, nama, skor, waktu, kategori, aturan=None, jebakan=None):
        with self.app.app_context():
            skor_repo.simpan_skor(
                nama,
                skor,
                waktu,
                kategori,
                kode_peserta=kode,
                aturan_terlewat=aturan,
                jebakan_dibuka=jebakan,
            )

    def test_ringkasan_kosong(self):
        self.assertEqual(self.client.get("/api/admin/summary").status_code, 401)
        self.masuk_admin()
        data = self.client.get("/api/admin/summary").get_json()["data"]
        self.assertEqual(data, {
            "total": 0,
            "rata_rata_skor": None,
            "median_skor": None,
            "rata_rata_detik": None,
            "detik_tercepat": None,
            "sebaran_risiko": {},
            "aturan_terlewat": [],
            "jebakan_dibuka": [],
            "cek_reputasi_30_hari": 0,
        })

    def test_ringkasan_data_median_waktu_null_dan_jebakan(self):
        self.masuk_admin()
        self.tambah_skor("peserta-001", "R****T", 60, "01:00", "SEDANG", "sumber", ["ek1_f4"])
        self.tambah_skor("peserta-002", "K****N", 70, "rusak", "SEDANG", "jenis", [])
        with sqlite3.connect(self.db) as conn:
            conn.execute(
                "INSERT INTO scores (kode_peserta, nama_anonim, skor, waktu, kategori_risiko) "
                "VALUES ('peserta-003', 'A****M', 80, '00:45', 'RENDAH')"
            )

        data = self.client.get("/api/admin/summary").get_json()["data"]
        self.assertEqual(data["total"], 3)
        self.assertEqual(data["rata_rata_skor"], 70)
        self.assertEqual(data["median_skor"], 70)
        self.assertEqual(data["rata_rata_detik"], 52.5)
        self.assertEqual(data["detik_tercepat"], 45)
        self.assertEqual(data["sebaran_risiko"], {"RENDAH": 1, "SEDANG": 2, "TINGGI": 0})
        self.assertEqual(data["aturan_terlewat"], [
            {"aturan": "sumber", "jumlah": 1},
            {"aturan": "jenis", "jumlah": 1},
        ])
        self.assertEqual(data["jebakan_dibuka"][0]["id"], "ek1_f4")
        self.assertEqual(data["jebakan_dibuka"][0]["judul_kasus"], "Lima lampiran sebelum rapat")
        self.assertEqual(data["jebakan_dibuka"][0]["jumlah"], 1)
        self.assertEqual(data["jebakan_dibuka"][0]["persen"], 50)

        self.tambah_skor(
            "peserta-004", "D****I", 90, "00:30", "RENDAH", "checksum", ["id_yang_sudah_dihapus"]
        )
        data = self.client.get("/api/admin/summary").get_json()["data"]
        self.assertEqual(data["total"], 4)
        self.assertEqual(data["rata_rata_skor"], 75)
        self.assertEqual(data["median_skor"], 75)
        self.assertEqual(data["rata_rata_detik"], 45)
        self.assertEqual(data["detik_tercepat"], 30)
        self.assertEqual(
            {baris["id"]: baris["persen"] for baris in data["jebakan_dibuka"]},
            {"ek1_f4": 33.3, "id_yang_sudah_dihapus": 33.3},
        )
        file_lama = next(row for row in data["jebakan_dibuka"] if row["id"] == "id_yang_sudah_dihapus")
        self.assertEqual(file_lama["nama_file"], file_lama["id"])
        self.assertEqual(file_lama["judul_kasus"], file_lama["id"])

    def test_admin_scores_urut_limit_delete_csrf_dan_leaderboard_publik(self):
        self.tambah_skor("peserta-001", "R****T", 80, "01:20", "SEDANG")
        self.tambah_skor("peserta-002", "K****N", 90, "00:30", "RENDAH")
        self.tambah_skor("peserta-003", "A****M", 90, "00:15", "RENDAH")
        public = self.client.get("/api/leaderboard").get_json()
        self.assertEqual([row["name"] for row in public], [
            "peserta-003", "peserta-002", "peserta-001",
        ])
        self.assertTrue(all("id" not in row for row in public))
        self.assertEqual(self.client.get("/api/admin/scores").status_code, 401)

        with sqlite3.connect(self.db) as conn:
            id_skor = conn.execute(
                "SELECT id FROM scores WHERE kode_peserta = 'peserta-003'"
            ).fetchone()[0]
        self.assertEqual(
            self.client.delete(f"/api/admin/scores/{id_skor}").status_code,
            401,
        )

        token = self.masuk_admin()
        daftar = self.client.get("/api/admin/scores").get_json()["data"]
        self.assertEqual(len(daftar), 3)
        self.assertEqual(
            set(daftar[0]),
            {"id", "participant_code", "masked_name", "score", "time", "risk", "created_at"},
        )
        self.assertEqual(daftar[0]["participant_code"], "peserta-003")
        self.assertEqual(daftar[0]["masked_name"], "A****M")
        self.assertEqual(len(self.client.get("/api/admin/scores?limit=1").get_json()["data"]), 1)
        self.assertEqual(len(self.client.get("/api/admin/scores?limit=9999").get_json()["data"]), 3)

        self.assertEqual(self.client.delete(f"/api/admin/scores/{id_skor}").status_code, 403)
        header = {"X-CSRF-Token": token}
        self.assertEqual(
            self.client.delete("/api/admin/scores/999999", headers=header).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(f"/api/admin/scores/{id_skor}", headers=header).status_code,
            200,
        )
        self.assertEqual(len(self.client.get("/api/leaderboard").get_json()), 2)
        self.assertEqual(self.client.get("/api/admin/summary").get_json()["data"]["total"], 2)
        self.assertTrue(all("id" not in row for row in self.client.get("/api/leaderboard").get_json()))

    def test_log_hapus_skor_mencatat_nomor_peserta_atau_null(self):
        token = self.masuk_admin()
        self.tambah_skor("peserta-003", "B****I", 55, "01:00", "SEDANG")
        self.tambah_skor(None, "A****M", 60, "01:00", "SEDANG")
        with sqlite3.connect(self.db) as conn:
            ids = [row[0] for row in conn.execute("SELECT id FROM scores ORDER BY id")]

        header = {"X-CSRF-Token": token}
        for id_skor in ids:
            respons = self.client.delete(
                f"/api/admin/scores/{id_skor}", headers=header
            )
            self.assertEqual(respons.status_code, 200)

        with sqlite3.connect(self.db) as conn:
            peserta_log = conn.execute(
                "SELECT peserta FROM log_kejadian "
                "WHERE jenis = 'aksi' AND ringkas = 'Skor dihapus' ORDER BY id"
            ).fetchall()
        self.assertEqual(peserta_log, [("peserta-003",), (None,)])


class TesMetadataSkor(_DasarServer):
    def test_metadata_jebakan_disimpan_di_luar_respons_sesi(self):
        mulai = self.client.post("/api/session/start", json={}).get_json()["data"]
        sid = mulai["session_id"]
        state = service._sesi[sid]
        jebakan = next(file_id for file_id, info in state["file"].items() if info["isMalware"])
        scenario_id = state["file"][jebakan]["scenario_id"]

        for scenario in mulai["scenarios"]:
            if scenario["id"] == scenario_id:
                opened = self.client.post(
                    f"/api/session/{sid}/decide",
                    json={"file_id": jebakan, "action": "open"},
                )
                self.assertEqual(opened.status_code, 200)
            else:
                self.putuskan_semua_file(sid, [scenario])

        selesai = self.client.post(f"/api/session/{sid}/finish", json={})
        self.assertEqual(selesai.status_code, 200)
        hasil_selesai = selesai.get_json()["data"]
        hasil_akhir = self.client.get(f"/api/session/{sid}/result").get_json()["data"]
        self.assertNotIn("aturan_terlewat", hasil_selesai)
        self.assertNotIn("jebakan_dibuka", hasil_selesai)
        self.assertNotIn("aturan_terlewat", hasil_akhir)
        self.assertNotIn("jebakan_dibuka", hasil_akhir)
        self.assertEqual(service._hasil[sid]["aturan_terlewat"], hasil_selesai["weakest_rule"])
        self.assertEqual(service._hasil[sid]["jebakan_dibuka"], [jebakan])
        self.assertNotIn("aturan_terlewat", service._hasil[sid]["hasil"])
        self.assertNotIn("jebakan_dibuka", service._hasil[sid]["hasil"])

        nama_asli = "Nama Rahasia"
        tersimpan = self.client.post(
            f"/api/session/{sid}/save", json={"username": nama_asli}
        )
        self.assertEqual(tersimpan.status_code, 201)
        respons_simpan = tersimpan.get_json()["data"]
        self.assertNotIn("aturan_terlewat", respons_simpan)
        self.assertNotIn("jebakan_dibuka", respons_simpan)
        self.assertNotIn(nama_asli, json.dumps(respons_simpan))
        with sqlite3.connect(self.db) as conn:
            row = conn.execute(
                "SELECT aturan_terlewat, jebakan_dibuka, nama_anonim FROM scores"
            ).fetchone()
        self.assertEqual(row[0], hasil_selesai["weakest_rule"])
        self.assertEqual(json.loads(row[1]), [jebakan])
        self.assertNotEqual(row[2], nama_asli)

    def test_skor_baru_tanpa_jebakan_menyimpan_array_kosong(self):
        mulai = self.client.post("/api/session/start", json={}).get_json()["data"]
        sid = mulai["session_id"]
        self.putuskan_semua_file(sid, mulai["scenarios"])
        selesai = self.client.post(f"/api/session/{sid}/finish", json={}).get_json()["data"]
        self.assertNotIn("jebakan_dibuka", selesai)
        self.assertEqual(
            self.client.post(f"/api/session/{sid}/save", json={"username": "Rohit"}).status_code,
            201,
        )
        with sqlite3.connect(self.db) as conn:
            value = conn.execute("SELECT jebakan_dibuka FROM scores").fetchone()[0]
        self.assertEqual(json.loads(value), [])


class TesMigrasiKolomSkor(_DasarServer):
    def test_migrasi_tabel_lama_menambah_kolom_tanpa_menghapus_data(self):
        db_lama = os.path.join(self.tmp, "skor-lama.db")
        with sqlite3.connect(db_lama) as conn:
            conn.execute(
                "CREATE TABLE scores ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, kode_peserta TEXT, "
                "nama_anonim TEXT NOT NULL, skor INTEGER NOT NULL, waktu TEXT NOT NULL, "
                "kategori_risiko TEXT NOT NULL, created_at TEXT NOT NULL)"
            )
            conn.execute(
                "INSERT INTO scores "
                "(kode_peserta, nama_anonim, skor, waktu, kategori_risiko, created_at) "
                "VALUES ('peserta-001', 'R****T', 80, '01:00', 'RENDAH', '2026-12-01 10:00:00')"
            )

        create_app({"TESTING": True, "DB_PATH": db_lama})
        with sqlite3.connect(db_lama) as conn:
            kolom = {row[1] for row in conn.execute("PRAGMA table_info(scores)")}
            row = conn.execute(
                "SELECT kode_peserta, nama_anonim, skor, aturan_terlewat, jebakan_dibuka FROM scores"
            ).fetchone()
        self.assertIn("aturan_terlewat", kolom)
        self.assertIn("jebakan_dibuka", kolom)
        self.assertEqual(row, ("peserta-001", "R****T", 80, None, None))


class TesAdminPath(_DasarServer):
    ADMIN_PATH = "maintainer_hidden-01"

    def test_admin_path_kosong_menonaktifkan_halaman(self):
        self._buat_app({"ADMIN_PATH": "", "SERVE_STATIC": False})
        for path in ("/admin/", f"/{self.ADMIN_PATH}/"):
            self.assertEqual(self.client.get(path).status_code, 404)

    def test_admin_path_valid_menyajikan_hanya_tiga_file_dan_header(self):
        self._buat_app({"ADMIN_PATH": self.ADMIN_PATH, "SERVE_STATIC": False})
        prefix = f"/{self.ADMIN_PATH}"
        halaman = self.client.get(prefix + "/")
        self.assertEqual(halaman.status_code, 200)
        self.assertEqual(halaman.headers["Cache-Control"], "no-store")
        self.assertEqual(halaman.headers["X-Robots-Tag"], "noindex, nofollow")
        self.assertEqual(halaman.headers["Referrer-Policy"], "no-referrer")
        halaman.close()

        for nama_file in ("admin.js", "admin.css"):
            aset = self.client.get(f"{prefix}/{nama_file}")
            self.assertEqual(aset.status_code, 200, nama_file)
            self.assertEqual(aset.headers["Cache-Control"], "no-store")
            self.assertEqual(aset.headers["X-Robots-Tag"], "noindex, nofollow")
            self.assertEqual(aset.headers["Referrer-Policy"], "no-referrer")
            aset.close()

        tanpa_garis_miring = self.client.get(prefix, follow_redirects=False)
        self.assertEqual(tanpa_garis_miring.status_code, 308)
        self.assertEqual(tanpa_garis_miring.headers["Location"], prefix + "/")
        for path in (
            f"{prefix}/index.html",
            f"{prefix}/lainnya.txt",
            f"{prefix}/../admin.js",
            f"{prefix}/%2e%2e/admin.js",
            "/path-admin-lain/",
        ):
            self.assertEqual(self.client.get(path).status_code, 404, path)

    def test_admin_path_tidak_valid_dinonaktifkan_tanpa_mencatat_nilainya(self):
        for nilai_tidak_valid in ("too-short", "maintainer hidden!", "x" * 65):
            with self.subTest(nilai=nilai_tidak_valid):
                with self.assertLogs(self.app.logger.name, level="WARNING") as log:
                    self._buat_app({"ADMIN_PATH": nilai_tidak_valid, "SERVE_STATIC": False})
                pesan = "\n".join(log.output)
                self.assertIn("ADMIN_PATH tidak valid", pesan)
                self.assertNotIn(nilai_tidak_valid, pesan)
                self.assertEqual(self.client.get(f"/{nilai_tidak_valid}/").status_code, 404)

    def test_admin_path_salah_tetap_404(self):
        self._buat_app({"ADMIN_PATH": self.ADMIN_PATH})
        self.assertEqual(self.client.get("/admin/").status_code, 404)
        self.assertEqual(self.client.get("/path-admin-lain/").status_code, 404)


# Endpoint inspeksi Linux.
class TesUtilitasLinuxAPI(_DasarServer):
    def setUp(self):
        super().setUp()
        self.nama = sorted(os.listdir(DUMMY_DIR))[0]   # file dummy asli (dibaca saja)

    def test_nama_berbahaya_atau_tidak_ada_ditolak_400(self):
        for nama in ("../.env", "..\\.env", "a/b.pdf", "", "tidak_ada.pdf"):
            with self.subTest(nama=nama):
                self.assertEqual(self.client.get("/api/hash", query_string={"file": nama}).status_code, 400)
                self.assertEqual(self.client.get("/api/inspect", query_string={"file": nama}).status_code, 400)

    def test_hash_sama_dengan_isi_file(self):
        r = self.client.get("/api/hash", query_string={"file": self.nama})
        self.assertEqual(r.status_code, 200)
        with open(os.path.join(DUMMY_DIR, self.nama), "rb") as f:
            self.assertEqual(r.get_json()["data"]["sha256"], hashlib.sha256(f.read()).hexdigest())

    def test_inspect_mengembalikan_permission(self):
        data = self.client.get("/api/inspect", query_string={"file": self.nama}).get_json()["data"]
        self.assertEqual(set(data), {"file", "mime_linux", "permission_linux", "bisa_dieksekusi",
                                     "ukuran_bytes", "engine"})

    def test_perintah_linux_gagal_503_tanpa_detail(self):
        with mock.patch.object(linux_utils, "_is_linux", return_value=True), \
             mock.patch.object(linux_utils.shutil, "which", return_value=None):
            r = self.client.get("/api/inspect", query_string={"file": self.nama})
        self.assertEqual(r.status_code, 503)
        self.assertNotIn("/", r.get_json()["message"])   # path server tidak bocor


# Skor dan sanitasi.
class TesLogika(unittest.TestCase):
    def test_nilai_dan_kategori(self):
        kasus = {(0, 0, 0): (100, "RENDAH"), (1, 0, 0): (80, "SEDANG"), (1, 1, 1): (70, "SEDANG"),
                 (2, 0, 3): (45, "TINGGI"), (7, 0, 0): (0, "TINGGI"), (0, 4, 0): (80, "SEDANG"),
                 (3, 2, 1): (25, "TINGGI"), (3, 4, 3): (5, "TINGGI")}
        for args, harapan in kasus.items():
            with self.subTest(args=args):
                self.assertEqual(nilai(*args), harapan)

    def test_batas_kategori_risiko(self):
        for skor, harapan in ((100, "RENDAH"), (81, "RENDAH"), (80, "SEDANG"), (51, "SEDANG"),
                              (50, "TINGGI"), (0, "TINGGI")):
            with self.subTest(skor=skor):
                self.assertEqual(kategori_risiko(skor), harapan)

    def test_sensor_nama(self):
        kasus = {"Rohit": "R****T", "": "A****M", None: "A****M", "A": "A****", "  budi  ": "B****I",
                 "<b>x</b>": "B****B", "=cmd|calc": "C****C", "-Budi": "B****I",
                 "Muhammad Fardan Super Panjang": "M****E"}
        for nama, harapan in kasus.items():
            with self.subTest(nama=nama):
                self.assertEqual(sensor_nama(nama), harapan)

    def test_sensor_nama_idempoten(self):
        for nama in ("Rohit", "A", "", "Yazid", "R****T", "A****"):
            sekali = sensor_nama(nama)
            self.assertEqual(sensor_nama(sekali), sekali)

    def test_sanitasi_csv(self):
        kasus = {"=1+1": "'=1+1", "+1+1": "'+1+1", "-1+1": "'-1+1", "@SUM(1+1)": "'@SUM(1+1)", "|cmd": "'|cmd",
                 " =1+1": "' =1+1", "\t=1+1": "' =1+1", "\n=1+1": "' =1+1", "\x01=1+1": "'=1+1",
                 "\x00=1+1": "'=1+1", "\u200b=1+1": "'=1+1", "＝1+1": "'＝1+1",
                 "<script>": "<script>", "biasa": "biasa", "1+1": "1+1", "Halo = ok": "Halo = ok",
                 "a\n=1": "a =1", "": "", None: "", 0: "0"}
        for teks, harapan in kasus.items():
            with self.subTest(teks=teks):
                self.assertEqual(sanitasi_teks_csv(teks), harapan)
        self.assertEqual(len(sanitasi_teks_csv("x" * 400)), 300)

    def test_csv_injection_lewat_csv_writer(self):
        # Pemicu formula dibungkus tanda kutip, koma, dan pemisah baris agar mencoba keluar dari sel.
        pemicu = ["=1+1", "+1", "-1", "@SUM(1)", "|cmd", "\t=1", "\r=1", "\n=1", " \t\r\n=1", "\x00=1",
                  "\x0b\x0c=1", "\u200b=1", "\ufeff=1", "\u202e=1", "＝1", "＋1", "－1", "＠1"]
        payload = []
        for p in pemicu:
            payload += [p, f'"{p}"', f"x,{p}", f'x"\n{p}', f"'{p}", f"{p},x", f'{p}"\r\n{p}']

        def dibaca_formula(sel):
            # Meniru Excel/LibreOffice: abaikan spasi, kontrol, dan format; lebar penuh dinormalkan.
            t = unicodedata.normalize("NFKC", sel)
            t = "".join(c for c in t if not (c.isspace() or unicodedata.category(c) in ("Cc", "Cf")))
            return t[:1] in ("=", "+", "-", "@", "|")

        baris = [export.baris_feedback("P01", "R****T", 1, "2026-12-01 14:30:05", p) for p in payload]
        hasil = list(csv.reader(io.StringIO(export.tulis_csv("feedback", baris))))
        self.assertEqual(len(hasil), 1 + len(payload))         # tidak ada baris atau kolom liar
        for p, sel in zip(payload, hasil[1:]):
            with self.subTest(payload=p):
                self.assertEqual(len(sel), 6)
                self.assertEqual(sel[-1], sanitasi_teks_csv(p, max_len=1000))
                self.assertFalse(dibaca_formula(sel[-1]))


class TesAturanRisiko(unittest.TestCase):
    JEBAKAN = {"cu1_f1", "ek1_f4", "ek1_f5", "bt1_f1"}

    @classmethod
    def setUpClass(cls):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            bank = json.load(f)
        cls.file = {fl["id"]: fl for daftar in bank.values() for s in daftar for fl in s["files"]}

    def status(self, hasil):
        return {a["nama"]: a["status"] for a in hasil["aturan"]}

    def test_skor_tiap_file_di_skenario(self):
        for fid, fl in self.file.items():
            with self.subTest(file=fid):
                hasil = nilai_risiko_file(fl)
                if fid in self.JEBAKAN:
                    harapan = (7, "TINGGI")
                elif fid == "ek1_f1":
                    harapan = (1, "RENDAH")
                else:
                    harapan = (0, "RENDAH")
                self.assertEqual((hasil["skor"], hasil["kategori"]), harapan)

    def test_hasil_tinggi_sama_dengan_label_ismalware(self):
        self.assertEqual(len(self.file), 9)
        for fid, fl in self.file.items():
            with self.subTest(file=fid):
                self.assertEqual(nilai_risiko_file(fl)["kategori"] == "TINGGI", fl["isMalware"])

    def test_isi_aturan_urut_dan_lengkap(self):
        hasil = nilai_risiko_file(self.file["bt1_f1"])
        self.assertEqual([a["nama"] for a in hasil["aturan"]], ["sumber", "jenis", "checksum", "konteks"])
        self.assertEqual([a["bobot"] for a in hasil["aturan"]], [2, 4, 4, 1])
        self.assertEqual(self.status(hasil), {"sumber": "cocok", "jenis": "tidak",
                                              "checksum": "cocok", "konteks": "cocok"})
        for a in hasil["aturan"]:
            self.assertTrue(a["alasan"])

    def test_batas_kategori_risiko_file(self):
        for skor, harapan in ((0, "RENDAH"), (1, "RENDAH"), (2, "SEDANG"), (3, "SEDANG"),
                              (4, "TINGGI"), (11, "TINGGI")):
            with self.subTest(skor=skor):
                self.assertEqual(kategori_risiko_file(skor), harapan)

    def test_fakta_kosong_tidak_error(self):
        for fl in ({}, None, {"fakta": {}}, {"fakta": None, "realExt": ".pdf"}):
            with self.subTest(file=fl):
                hasil = nilai_risiko_file(fl)
                self.assertEqual((hasil["skor"], hasil["kategori"]), (0, "RENDAH"))
                self.assertEqual(self.status(hasil), {"sumber": "belum_bisa_dibuktikan",
                                                      "jenis": "belum_bisa_dibuktikan",
                                                      "checksum": "belum_bisa_dibuktikan",
                                                      "konteks": "tidak"})

    def test_tanpa_kode_resmi_checksum_dilewati(self):
        fl = dict(self.file["cu1_f1"], expectedHash=None)
        hasil = nilai_risiko_file(fl)
        self.assertEqual(self.status(hasil)["checksum"], "belum_bisa_dibuktikan")
        self.assertEqual(hasil["skor"], 7)
        fl["expectedHash"] = fl["hash"].upper()   # huruf besar tetap dianggap kode yang sama
        self.assertEqual(self.status(nilai_risiko_file(fl))["checksum"], "tidak")

    def test_konteks_lebih_dari_satu_tetap_bobot_1(self):
        fakta = {"sumber": "a.example", "sumberResmi": "a.example", "jenisDiaku": "Dokumen",
                 "konteks": ["diminta cepat", "jatuh tempo hari ini", "jangan bilang siapa-siapa"]}
        hasil = nilai_risiko_file({"fakta": fakta, "realExt": ".pdf"})
        self.assertEqual((hasil["skor"], hasil["kategori"]), (1, "RENDAH"))
        fakta["konteks"] = ["", "   "]
        self.assertEqual(nilai_risiko_file({"fakta": fakta, "realExt": ".pdf"})["skor"], 0)

    def test_sumber_beda_huruf_atau_spasi_dianggap_sama(self):
        fakta = {"sumber": "  Dewi@SinarJaya.EXAMPLE ", "sumberResmi": "dewi@sinarjaya.example",
                 "jenisDiaku": " dokumen ", "konteks": []}
        hasil = nilai_risiko_file({"fakta": fakta, "realExt": ".PDF"})
        self.assertEqual(self.status(hasil)["sumber"], "tidak")
        self.assertEqual(self.status(hasil)["jenis"], "tidak")
        self.assertEqual(hasil["skor"], 0)

    def test_alamat_mirip_tetap_dianggap_beda(self):
        hasil = nilai_risiko_file(self.file["ek1_f4"])
        self.assertEqual(self.status(hasil)["sumber"], "cocok")


class TesCapWaktu(unittest.TestCase):
    def test_pisah_cap_waktu(self):
        self.assertEqual(waktu.pisah_cap_waktu("2026-12-01 14:30:05"), ("14:30:05", "01-12-2026"))
        for rusak in ("", None, "01:12", "2026-12-01"):
            self.assertEqual(waktu.pisah_cap_waktu(rusak), ("", ""))

    def test_zona_wib_walau_jam_server_utc(self):
        harapan = datetime.now(timezone.utc) + timedelta(hours=7)
        with mock.patch.dict(os.environ, {"ZONA_WAKTU_JAM": "7"}):
            hasil = datetime.strptime(waktu.cap_waktu(), waktu.FORMAT_SIMPAN)
        self.assertLess(abs((hasil - harapan.replace(tzinfo=None)).total_seconds()), 5)


# Data skenario server.
class TesDataSinkron(unittest.TestCase):
    def setUp(self):
        with open(SKENARIO_JSON, encoding="utf-8") as f:
            self.bank = json.load(f)

    def test_kunci_jawaban_tidak_ada_di_frontend(self):
        # Data rahasia tidak boleh dikirim ke browser.
        rahasia = set()
        for daftar in self.bank.values():
            for s in daftar:
                rahasia.update(s[k] for k in ("hintText", "goodEnding", "badEnding", "lessonBody") if s.get(k))
                rahasia.update(f["payloadStatus"] for f in s["files"] if f.get("payloadStatus"))
                setelah = (s.get("workspace") or {}).get("setelahKeputusan") or {}
                rahasia.update(
                    teks for isi in setelah.values()
                    for teks in (isi if isinstance(isi, list) else [isi])
                    if isinstance(teks, str)
                )
        folder = [os.path.join(ROOT, "tampilan", "js"), os.path.join(ROOT, "page")]
        for path in [os.path.join(d, n) for d in folder for n in os.listdir(d) if n.endswith((".js", ".html"))]:
            with open(path, encoding="utf-8") as f:
                isi = f.read()
            with self.subTest(file=os.path.relpath(path, ROOT)):
                self.assertNotIn("SCENARIO_BANK =", isi)
                self.assertNotRegex(isi, r"isMalware\s*:")
                # Kata umum dapat muncul di halaman panduan.
                bocor = [t[:40] for t in rahasia if len(t) >= 20 and t in isi]
                self.assertEqual(bocor, [], "Teks kunci jawaban ditemukan di frontend")

    def test_halaman_hasil_hanya_memakai_tanda_dari_server(self):
        # Tanda yang dihitung di browser hanya untuk kartu penutup sementara, bukan halaman hasil
        with open(os.path.join(ROOT, "tampilan", "js", "result.js"), encoding="utf-8") as f:
            isi = f.read()
        with open(os.path.join(ROOT, "page", "result.html"), encoding="utf-8") as f:
            halaman = f.read()
        self.assertIn("/result`", isi)
        self.assertEqual(sorted(set(re.findall(r"localStorage\.getItem\('([^']+)'\)", isi))),
                         ["filemate_agent_masked", "filemate_agent_raw", "filemate_session_id"])
        for kata in ("k.cek", "TAMPILAN_UI", "sessionStorage"):
            self.assertNotIn(kata, isi)
        for skrip in ("workspace_", "game.js", "tampilan_config"):
            self.assertNotIn(skrip, halaman)

    @unittest.skipUnless(shutil.which("node"), "Butuh Node.js untuk membaca team_data.js")
    def test_team_data_js_hanya_profil_tim(self):
        skrip = ("const fs=require('fs');"
                 "const s=fs.readFileSync(process.argv[1],'utf8');"
                 "process.stdout.write(JSON.stringify(new Function(s+'\\n;return [typeof SATGAS_TEAM, "
                 "typeof SCENARIO_BANK];')()));")
        hasil = subprocess.run(["node", "-e", skrip, TEAM_DATA_JS], capture_output=True,
                               text=True, encoding="utf-8", timeout=30, check=True)
        self.assertEqual(json.loads(hasil.stdout), ["object", "undefined"])

    def test_workspace_email_lengkap(self):
        s = next(x for x in self.bank["FATIGUE"] if x["id"] == "email_kantor_01")
        w = s["workspace"]
        self.assertEqual(w["jenis"], "email")
        lampiran = [e["file"] for e in w["email"] if e.get("file")]
        # tiap file skenario jadi lampiran tepat satu email, supaya semuanya bisa diputuskan
        self.assertEqual(sorted(lampiran), sorted(f["id"] for f in s["files"]))
        self.assertEqual(len({e["id"] for e in w["email"]}), len(w["email"]))
        for e in w["email"]:
            with self.subTest(email=e["id"]):
                self.assertTrue({"id", "nama", "alamat", "subjek", "jam", "isi"} <= set(e))
                self.assertTrue(e["alamat"].endswith(".example"))
                if e.get("datangSetelah"):
                    self.assertLess(e["datangSetelah"], len(lampiran))
                if e.get("file"):   # tiap lampiran bisa dibuktikan dengan bertanya langsung
                    self.assertTrue(all(e["tanya"].get(x) for x in ("ke", "lewat", "pesan", "jawab")))
        for d in w.get("desakan", []):
            self.assertTrue(d["teks"] and d["dari"] and 0 < d["setelah"] < len(lampiran))
        # alamat yang ditampilkan sama dengan fakta yang dinilai server
        sumber = {f["id"]: f["fakta"]["sumber"] for f in s["files"]}
        for e in w["email"]:
            if e.get("file"):
                self.assertEqual(e["alamat"], sumber[e["file"]])
        self.assertTrue(w["kasusNyata"]["url"].startswith("https://"))

    def test_workspace_browser_lengkap(self):
        s = next(x for x in self.bank["HASH"] if x["id"] == "browser_tutorial_01")
        w = s["workspace"]
        self.assertEqual(w["jenis"], "browser")
        files = {f["id"]: f for f in s["files"]}
        # tiap file skenario ada tepat sekali di bilah unduhan
        self.assertEqual(sorted(u["file"] for u in w["unduhan"]), sorted(files))
        for u in w["unduhan"]:
            f = files[u["file"]]
            with self.subTest(file=f["id"]):
                self.assertTrue(u["dari"].endswith(".example"))
                self.assertEqual(u["dari"], f["fakta"]["sumber"])
                # kode di situs resmi = kode yang dinilai server
                versi = next(v for v in w["situs"]["versi"] if v["file"] == f["shownName"])
                self.assertEqual(versi["kode"], f["expectedHash"])
        self.assertEqual(w["situs"]["alamat"].split("/")[0], s["files"][0]["fakta"]["sumberResmi"])
        link = w["video"]["link"]
        self.assertEqual(link["teks"].split("/")[0], files[link["file"]]["fakta"]["sumber"])
        self.assertTrue(w["video"]["alamat"].split("/")[0].endswith(".example"))
        for d in w.get("desakan", []):
            self.assertTrue(d["teks"] and d["dari"] and 0 < d["setelah"] < len(files))
        self.assertTrue(w["kasusNyata"]["url"].startswith("https://"))

    def test_skenario_hash_punya_kode_resmi(self):
        # Verifikasi hash memakai file dummy asli.
        for s in self.bank["HASH"]:
            for f in s["files"]:
                with self.subTest(file=f["realName"]):
                    self.assertRegex(f["hash"], r"^[0-9a-f]{64}$")
                    self.assertRegex(f["expectedHash"] or "", r"^[0-9a-f]{64}$")
                    self.assertEqual(f["hash"] == f["expectedHash"], not f["isMalware"])

    def test_semua_file_skenario_ada_di_dummy_files(self):
        nama = [f["realName"] for daftar in self.bank.values() for s in daftar for f in s["files"]]
        hilang = [n for n in nama if not os.path.isfile(os.path.join(DUMMY_DIR, n))]
        self.assertEqual(hilang, [], "Jalankan: python data/buat_dummy.py")

    def test_id_unik(self):
        id_skenario = [s["id"] for daftar in self.bank.values() for s in daftar]
        id_file = [f["id"] for daftar in self.bank.values() for s in daftar for f in s["files"]]
        self.assertEqual(len(id_skenario), len(set(id_skenario)))
        self.assertEqual(len(id_file), len(set(id_file)))

    def test_isi_dummy_sesuai_buat_dummy(self):
        spec = importlib.util.spec_from_file_location("buat_dummy", os.path.join(ROOT, "data", "buat_dummy.py"))
        modul = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(modul)
        for daftar in self.bank.values():
            for s in daftar:
                for f in s["files"]:
                    with self.subTest(file=f["realName"]):
                        with open(os.path.join(DUMMY_DIR, f["realName"]), "rb") as isi:
                            self.assertEqual(isi.read(), modul.generate_safe_dummy_bytes(f))


class TesLogKejadian(_DasarServer):
    HASH_ADMIN = hashlib.sha256(b"password-admin-log-uji").hexdigest()

    def setUp(self):
        super().setUp()
        p = mock.patch.object(log_kejadian, "_pembersihan_terakhir", None)
        p.start()
        self.addCleanup(p.stop)

    def masuk_admin(self):
        hash_server = auth.buat_hash_password(self.HASH_ADMIN)
        p = mock.patch.dict(os.environ, {"ADMIN_PASSWORD_HASH": hash_server})
        p.start()
        self.addCleanup(p.stop)
        with mock.patch.object(auth, "cek_password", return_value=True):
            respons = self.client.post(
                "/api/admin/login",
                json={"password_hash": self.HASH_ADMIN},
            )
        self.assertEqual(respons.status_code, 200)
        return {"X-CSRF-Token": respons.get_json()["data"]["csrf_token"]}

    def baca_log(self, sql="SELECT id, created_at, jenis, level, ringkas, peserta FROM log_kejadian"):
        with sqlite3.connect(self.db) as conn:
            return conn.execute(sql).fetchall()

    def test_sesi_keputusan_dan_cek_mencatat_level(self):
        mulai = self.client.post(
            "/api/session/start", json={"username": "NamaAsliPemainUntukUji"}
        ).get_json()["data"]
        sid = mulai["session_id"]
        state = service._sesi[sid]
        aman = next(fid for fid, info in state["file"].items() if not info["isMalware"])
        jebakan = next(fid for fid, info in state["file"].items() if info["isMalware"])
        info_jebakan = state["file"][jebakan]
        judul = state["skenario"][info_jebakan["scenario_id"]]["title"]

        self.assertEqual(
            self.client.post(
                f"/api/session/{sid}/decide",
                json={"file_id": aman, "action": "open"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/session/{sid}/decide",
                json={"file_id": jebakan, "action": "open"},
            ).status_code,
            200,
        )
        hasil = self.client.post(f"/api/session/{sid}/finish", json={}).get_json()["data"]
        sid_batal = self.client.post("/api/session/start", json={}).get_json()["data"]["session_id"]
        self.assertEqual(
            self.client.post(f"/api/session/{sid_batal}/cancel", json={}).status_code,
            200,
        )

        lookup = [
            {"status": "not_found"},
            {"status": "ok", "counts": {"malicious": 5}},
            {"status": "ok", "counts": {"malicious": 0}},
            {"status": "unavailable"},
        ]
        with mock.patch(
            "backend.app.virustotal.service.lookup_hash", side_effect=lookup
        ):
            for nomor in range(4):
                respons = self.client.post(
                        "/api/cek/reputasi-file",
                        json={"sha256": f"{nomor + 1:x}" * 64},
                        environ_base={"REMOTE_ADDR": f"198.51.100.{nomor + 1}"},
                )
                self.assertIn(respons.status_code, (200, 503))

        with sqlite3.connect(self.db) as conn:
            sesi = conn.execute(
                "SELECT level, ringkas, peserta FROM log_kejadian "
                "WHERE jenis = 'sesi' ORDER BY id"
            ).fetchall()
            keputusan = conn.execute(
                "SELECT level, ringkas, peserta FROM log_kejadian "
                "WHERE jenis = 'keputusan' ORDER BY id"
            ).fetchall()
            cek = conn.execute(
                "SELECT level, ringkas FROM log_kejadian "
                "WHERE jenis = 'cek' ORDER BY id"
            ).fetchall()

        self.assertEqual([row[0] for row in sesi], ["info", "info", "info", "info"])
        self.assertIn("Simulasi dimulai", sesi[0][1])
        self.assertIn(
            f"skor {hasil['score']}, kategori {hasil['risk_category']}, "
            f"{hasil['undecided_files']} file belum diputuskan",
            sesi[1][1],
        )
        self.assertEqual(sesi[1][2], mulai["participant_code"])
        self.assertIn("Simulasi dibatalkan", sesi[3][1])
        self.assertEqual([row[0] for row in keputusan], ["info", "peringatan"])
        self.assertIn(judul, keputusan[1][1])
        self.assertIn(info_jebakan["realName"], keputusan[1][1])
        self.assertIn("dibuka", keputusan[1][1])
        self.assertEqual([row[1] for row in cek], [
            "tidak ditemukan",
            "terdeteksi",
            "belum terdeteksi",
            "layanan tidak tersedia",
        ])
        self.assertEqual([row[0] for row in cek], [
            "info", "peringatan", "info", "peringatan",
        ])

    def test_log_admin_filter_pencarian_literal_halaman_dan_auth(self):
        self.assertEqual(self.client.get("/api/admin/logs").status_code, 401)
        self.masuk_admin()
        with self.app.app_context():
            for nomor in range(8):
                log_kejadian.catat(
                        "aksi", "info", f"baris-{nomor}",
                        "peserta-003" if nomor == 0 else None,
                )
            log_kejadian.catat("aksi", "info", "nilai%literal")
            log_kejadian.catat("aksi", "info", "nilai_literal")

        pertama = self.client.get("/api/admin/logs?jenis=aksi").get_json()["data"]
        self.assertEqual(pertama["total"], 10)
        self.assertEqual(pertama["halaman"], 1)
        self.assertEqual(pertama["jumlah_halaman"], 2)
        self.assertEqual(len(pertama["items"]), 8)
        self.assertEqual(pertama["items"][0]["ringkas"], "nilai_literal")

        kedua = self.client.get(
            "/api/admin/logs?jenis=aksi&halaman=2&per_halaman=8"
        ).get_json()["data"]
        self.assertEqual(kedua["halaman"], 2)
        self.assertEqual(len(kedua["items"]), 2)
        self.assertEqual(kedua["items"][-1]["ringkas"], "baris-0")
        self.assertEqual(
            self.client.get(
                "/api/admin/logs", query_string={"jenis": "aksi", "cari": "%"}
            ).get_json()["data"]["items"][0]["ringkas"],
            "nilai%literal",
        )
        self.assertEqual(
            self.client.get(
                "/api/admin/logs", query_string={"jenis": "aksi", "cari": "_"}
            ).get_json()["data"]["items"][0]["ringkas"],
            "nilai_literal",
        )
        self.assertEqual(
            self.client.get(
                "/api/admin/logs",
                query_string={"jenis": "aksi", "cari": "003"},
            ).get_json()["data"]["items"][0]["peserta"],
            "peserta-003",
        )
        self.assertEqual(
            len(self.client.get(
                "/api/admin/logs?jenis=aksi&per_halaman=999"
            ).get_json()["data"]["items"]),
            10,
        )
        self.assertEqual(self.client.get("/api/admin/logs?jenis=lain").status_code, 400)
        self.assertEqual(
            self.client.get(
                "/api/admin/logs", query_string={"cari": "x" * 101}
            ).status_code,
            400,
        )

    def test_log_per_halaman_dibatasi_100(self):
        self.masuk_admin()
        with self.app.app_context():
            for nomor in range(101):
                log_kejadian.catat("aksi", "info", f"batas-{nomor}")
        data = self.client.get(
            "/api/admin/logs?jenis=aksi&per_halaman=500"
        ).get_json()["data"]
        self.assertEqual(data["total"], 101)
        self.assertEqual(len(data["items"]), 100)
        self.assertEqual(data["jumlah_halaman"], 2)

    def test_log_tidak_menyimpan_data_terlarang_dan_ip_disamarkan(self):
        nama = "NamaAsliRahasiaSungguh"
        hash_file = "a" * 64
        ip_lengkap = "103.28.99.41"
        admin_path = "AdminPathRahasia123"
        self.app.config["ADMIN_PATH"] = admin_path
        self.app.config["PROPAGATE_EXCEPTIONS"] = False

        def gagal_api(sid):
            raise RuntimeError("uji error")

        def gagal_halaman():
            raise RuntimeError("uji halaman")

        self.app.add_url_rule(
            "/api/session/<sid>/failure",
            endpoint="uji_log_error_session",
            view_func=gagal_api,
            methods=["POST"],
        )
        self.app.add_url_rule(
            f"/{admin_path}/failure",
            endpoint="uji_log_error_admin_path",
            view_func=gagal_halaman,
            methods=["GET"],
        )

        mulai = self.client.post("/api/session/start", json={"username": nama})
        sid = mulai.get_json()["data"]["session_id"]
        with mock.patch(
            "backend.app.virustotal.service.lookup_hash",
            return_value={"status": "not_found"},
        ):
            self.client.post(
                "/api/cek/reputasi-file",
                json={"sha256": hash_file},
                environ_base={"REMOTE_ADDR": ip_lengkap},
            )

        env_patch = mock.patch.dict(
            os.environ,
            {"ADMIN_PASSWORD_HASH": auth.buat_hash_password(self.HASH_ADMIN)},
        )
        env_patch.start()
        self.addCleanup(env_patch.stop)
        with mock.patch.object(auth, "cek_password", return_value=False):
            self.client.post(
                "/api/admin/login",
                json={"password_hash": self.HASH_ADMIN},
                environ_base={"REMOTE_ADDR": ip_lengkap},
            )

        self.client.post(f"/api/session/{sid}/failure")
        self.client.get(f"/{admin_path}/failure")

        teks_log = "\n".join(
            str(nilai)
            for row in self.baca_log()
            for nilai in row
            if nilai is not None
        )
        for rahasia in (nama, sid, hash_file, ip_lengkap, admin_path, self.HASH_ADMIN):
            self.assertNotIn(rahasia, teks_log)
        self.assertIn("103.28.x.x", teks_log)
        self.assertIn("POST /api/session/<sid>/failure", teks_log)
        self.assertIn("GET halaman", teks_log)
        self.assertEqual(
            log_kejadian.samarkan_ip("2001:db8:abcd::1"),
            "2001:db8:x:x:x:x:x:x",
        )

    def test_gagal_catat_tidak_menggagalkan_sesi_keputusan_atau_simpan_skor(self):
        with mock.patch.object(
            log_kejadian, "catat", side_effect=sqlite3.OperationalError("locked")
        ), mock.patch.object(self.app.logger, "warning"):
            mulai = self.client.post(
                "/api/session/start", json={"username": "NamaAsli"}
            )
            self.assertEqual(mulai.status_code, 201)
            data = mulai.get_json()["data"]
            self.putuskan_semua_file(data["session_id"], data["scenarios"])
            selesai = self.client.post(
                f"/api/session/{data['session_id']}/finish", json={}
            )
            self.assertEqual(selesai.status_code, 200)
            simpan = self.client.post(
                f"/api/session/{data['session_id']}/save",
                json={"username": "NamaAsli"},
            )
            self.assertEqual(simpan.status_code, 201)

        with sqlite3.connect(self.db) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM scores").fetchone()[0], 1)

    def test_retensi_log_31_hari_dan_batas_20000_baris(self):
        sekarang = datetime.strptime(waktu.cap_waktu(), waktu.FORMAT_SIMPAN)
        lama = (sekarang - timedelta(days=31)).strftime(waktu.FORMAT_SIMPAN)
        baru = (sekarang - timedelta(days=29)).strftime(waktu.FORMAT_SIMPAN)
        with sqlite3.connect(self.db) as conn:
            conn.executemany(
                "INSERT INTO log_kejadian (created_at, jenis, level, ringkas) "
                "VALUES (?, 'aksi', 'info', ?)",
                [(lama, "31 hari"), (baru, "29 hari")],
            )
        with self.app.app_context():
            log_kejadian.catat("aksi", "info", "pemicu bersih-bersih")
        with sqlite3.connect(self.db) as conn:
            ringkas = [row[0] for row in conn.execute(
                "SELECT ringkas FROM log_kejadian ORDER BY id"
            )]
        self.assertNotIn("31 hari", ringkas)
        self.assertIn("29 hari", ringkas)

        with sqlite3.connect(self.db) as conn:
            conn.execute("DELETE FROM log_kejadian")
            cap = (sekarang - timedelta(days=1)).strftime(waktu.FORMAT_SIMPAN)
            conn.executemany(
                "INSERT INTO log_kejadian (created_at, jenis, level, ringkas) "
                "VALUES (?, 'aksi', 'info', ?)",
                [(cap, f"baris-{nomor:05d}") for nomor in range(20_001)],
            )
        with self.app.app_context():
            log_kejadian.catat("aksi", "info", "baris-terbaru")
        with sqlite3.connect(self.db) as conn:
            jumlah = conn.execute("SELECT COUNT(*) FROM log_kejadian").fetchone()[0]
            tertua = conn.execute(
                "SELECT ringkas FROM log_kejadian ORDER BY created_at, id LIMIT 1"
            ).fetchone()[0]
        self.assertEqual(jumlah, 20_000)
        self.assertEqual(tertua, "baris-00002")

    def test_login_salah_ditunda_dan_diblokir_dicatat_sebagai_peringatan(self):
        env_patch = mock.patch.dict(
            os.environ,
            {"ADMIN_PASSWORD_HASH": auth.buat_hash_password(self.HASH_ADMIN)},
        )
        env_patch.start()
        self.addCleanup(env_patch.stop)
        with mock.patch.object(auth, "cek_password", return_value=False):
            salah = self.client.post(
                "/api/admin/login",
                json={"password_hash": self.HASH_ADMIN},
                environ_base={"REMOTE_ADDR": "192.0.2.10"},
            )
            self.assertEqual(salah.status_code, 401)
            for _ in range(5):
                tunda = self.client.post(
                        "/api/admin/login",
                        json={"password_hash": self.HASH_ADMIN},
                        environ_base={"REMOTE_ADDR": "198.51.100.10"},
                )
            self.assertEqual(tunda.status_code, 429)

        status_diblokir = {
            "gagal": 35, "sisa_detik": 0, "diblokir": True, "lingkup": "ip",
        }
        with mock.patch.object(auth, "status_kunci", return_value=status_diblokir):
            diblokir = self.client.post(
                "/api/admin/login",
                json={"password_hash": self.HASH_ADMIN},
                environ_base={"REMOTE_ADDR": "203.0.113.10"},
            )
        self.assertEqual(diblokir.status_code, 423)

        with sqlite3.connect(self.db) as conn:
            rows = conn.execute(
                "SELECT level, ringkas FROM log_kejadian WHERE jenis = 'login'"
            ).fetchall()
        self.assertTrue(all(row[0] == "peringatan" for row in rows))
        pesan = [row[1] for row in rows]
        self.assertTrue(any("Password salah (percobaan ke-1)" in row for row in pesan))
        self.assertTrue(any("Login ditunda (percobaan ke-5)" in row for row in pesan))
        self.assertTrue(any("Login diblokir" in row for row in pesan))
        self.assertIn("192.0.x.x", "\n".join(pesan))

    def test_aksi_admin_hanya_dicatat_setelah_berhasil(self):
        csrf = self.masuk_admin()
        with self.app.app_context():
            skor_repo.simpan_skor(
                "A****M", 55, "01:00", "SEDANG", kode_peserta="peserta-001"
            )
        with sqlite3.connect(self.db) as conn:
            id_skor = conn.execute("SELECT id FROM scores").fetchone()[0]

        self.assertEqual(
            self.client.delete("/api/admin/scores/999999", headers=csrf).status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/admin/export/tidak-ada").status_code, 404)
        self.assertEqual(
            self.client.post("/api/admin/clear/tidak-ada", headers=csrf).status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/admin/export/scores").status_code, 200)
        self.assertEqual(self.client.get("/api/admin/export/logs").status_code, 200)
        self.assertEqual(
            self.client.delete(f"/api/admin/scores/{id_skor}", headers=csrf).status_code,
            200,
        )
        self.assertEqual(
            self.client.post("/api/admin/clear/feedback", headers=csrf).status_code,
            200,
        )
        self.assertEqual(
            self.client.post("/api/admin/clear/scores", headers=csrf).status_code,
            200,
        )
        with sqlite3.connect(self.db) as conn:
            rows = conn.execute(
                "SELECT level, ringkas FROM log_kejadian WHERE jenis = 'aksi'"
            ).fetchall()
            login = conn.execute(
                "SELECT level, ringkas FROM log_kejadian WHERE jenis = 'login'"
            ).fetchall()
        self.assertEqual(len(rows), 5)
        self.assertTrue(all(row[0] == "info" for row in rows))
        self.assertTrue(any("Skor dihapus" in row[1] for row in rows))
        self.assertTrue(any("CSV logs diunduh" in row[1] for row in rows))
        self.assertEqual(login[0][0], "info")
        self.assertIn("Login admin berhasil", login[0][1])

    def test_csv_log_mengamankan_awalan_formula(self):
        self.masuk_admin()
        with self.app.app_context():
            log_kejadian.catat("aksi", "info", "=SUM(1,1)")
        respons = self.client.get("/api/admin/export/logs")
        self.assertEqual(respons.status_code, 200)
        self.assertTrue(respons.data.startswith(b"\xef\xbb\xbf"))
        with io.StringIO(respons.data.decode("utf-8-sig"), newline="") as isi:
            baris = list(csv.DictReader(isi))
        self.assertIn("'=SUM(1,1)", [row["ringkas"] for row in baris])

    def test_summary_menghitung_cek_30_hari(self):
        self.masuk_admin()
        sekarang = datetime.strptime(waktu.cap_waktu(), waktu.FORMAT_SIMPAN)
        waktu_lama = (sekarang - timedelta(days=31)).strftime(waktu.FORMAT_SIMPAN)
        waktu_baru = (sekarang - timedelta(days=29)).strftime(waktu.FORMAT_SIMPAN)
        with sqlite3.connect(self.db) as conn:
            conn.executemany(
                "INSERT INTO log_kejadian (created_at, jenis, level, ringkas) "
                "VALUES (?, ?, 'info', 'uji')",
                [
                    (waktu_lama, "cek"),
                    (waktu_baru, "cek"),
                    (waktu_baru, "aksi"),
                ],
            )
        data = self.client.get("/api/admin/summary").get_json()["data"]
        self.assertEqual(data["cek_reputasi_30_hari"], 1)

    def test_error_500_tetap_json_dan_dicatat_satu_kali(self):
        self.app.config["PROPAGATE_EXCEPTIONS"] = False

        def gagal(sid):
            raise RuntimeError("uji 500")

        self.app.add_url_rule(
            "/api/session/<sid>/test-error",
            endpoint="uji_log_error_500",
            view_func=gagal,
            methods=["POST"],
        )
        respons = self.client.post("/api/session/session-uji/test-error")
        self.assertEqual(respons.status_code, 500)
        self.assertEqual(respons.mimetype, "application/json")
        with sqlite3.connect(self.db) as conn:
            rows = conn.execute(
                "SELECT ringkas FROM log_kejadian WHERE jenis = 'error'"
            ).fetchall()
        self.assertEqual(rows, [("POST /api/session/<sid>/test-error",)])

    def test_database_lama_tetap_utuh_dan_mendapat_tabel_log(self):
        db_lama = os.path.join(self.tmp, "db-lama.db")
        with sqlite3.connect(db_lama) as conn:
            conn.execute(
                "CREATE TABLE scores (id INTEGER PRIMARY KEY AUTOINCREMENT, "
                "nama_anonim TEXT NOT NULL, skor INTEGER NOT NULL, waktu TEXT NOT NULL, "
                "kategori_risiko TEXT NOT NULL, created_at TEXT NOT NULL)"
            )
            conn.execute(
                "INSERT INTO scores (nama_anonim, skor, waktu, kategori_risiko, created_at) "
                "VALUES ('R****T', 80, '01:00', 'RENDAH', '2026-12-01 10:00:00')"
            )
        create_app({"TESTING": True, "DB_PATH": db_lama})
        with sqlite3.connect(db_lama) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM scores").fetchone()[0], 1)
            self.assertIsNotNone(conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'log_kejadian'"
            ).fetchone())
            self.assertIsNotNone(conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index' "
                "AND name = 'idx_log_kejadian_created_at'"
            ).fetchone())


if __name__ == "__main__":
    unittest.main(verbosity=2)