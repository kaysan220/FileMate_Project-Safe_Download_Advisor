import copy
import json
import os
import random
import sys
import tempfile
import unittest
from contextlib import ExitStack, redirect_stdout
from io import StringIO
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRINT_LOGIC_DIR = os.path.join(ROOT, "sprint_logic")
for path in (ROOT, SPRINT_LOGIC_DIR):
    if path not in sys.path:
        sys.path.insert(0, path)

from algoritma import (  # noqa: E402
    aturan_terlemah,
    aturan_terlewat,
    hitung_skor,
    kategori_risiko,
    nilai_risiko_file,
)
import Logika_Python  # noqa: E402
from backend.app import create_app  # noqa: E402
from backend.app.scoring.calculator import (  # noqa: E402
    nilai as nilai_web,
    nilai_risiko_file as nilai_risiko_file_web,
)
from backend.app.simulation import service as web_service  # noqa: E402


def buat_file_aman():
    return {
        "realExt": ".pdf",
        "hash": "abc123",
        "expectedHash": "abc123",
        "fakta": {
            "sumber": "https://resmi.example",
            "sumberResmi": "https://resmi.example",
            "jenisDiaku": "Dokumen",
            "konteks": [],
        },
    }


class TestSprintSkor(unittest.TestCase):
    def test_skor_memperhitungkan_penalti_petunjuk_dan_batas_minimum(self):
        hasil = [
            {"status": "malware_dibuka"},
            {"status": "salah_hapus"},
        ]
        self.assertEqual(hitung_skor(hasil), 75)
        self.assertEqual(hitung_skor(hasil, 2), 65)
        self.assertEqual(hitung_skor(hasil, -1), 75)
        self.assertEqual(hitung_skor([{"status": "malware_dibuka"}] * 5, 2), 0)

    def test_nilai_risiko_mengembalikan_bobot_status_alasan_dan_kategori_web(self):
        file = {
            "realExt": ".exe",
            "hash": "hash-file",
            "expectedHash": "hash-resmi",
            "fakta": {
                "sumber": "https://asing.example",
                "sumberResmi": "https://resmi.example",
                "jenisDiaku": "Dokumen",
                "konteks": ["buru-buru", "klik sekarang"],
            },
        }

        self.assertEqual(
            nilai_risiko_file(file),
            {
                "skor": 11,
                "kategori": "TINGGI",
                "aturan": [
                    {
                        "nama": "sumber",
                        "bobot": 2,
                        "status": "cocok",
                        "alasan": "Dikirim dari https://asing.example, bukan dari https://resmi.example.",
                    },
                    {
                        "nama": "jenis",
                        "bobot": 4,
                        "status": "cocok",
                        "alasan": "Mengaku Dokumen, padahal aslinya Aplikasi.",
                    },
                    {
                        "nama": "checksum",
                        "bobot": 4,
                        "status": "cocok",
                        "alasan": "Kode file berbeda dengan kode resmi.",
                    },
                    {
                        "nama": "konteks",
                        "bobot": 1,
                        "status": "cocok",
                        "alasan": "Ada desakan: buru-buru; klik sekarang.",
                    },
                ],
            },
        )

    def test_nilai_risiko_menormalkan_data_dan_menandai_yang_belum_terbukti(self):
        file = buat_file_aman()
        file["realExt"] = ".PDF"
        file["fakta"]["sumber"] = "  HTTPS://RESMI.example  "
        file["fakta"]["sumberResmi"] = "https://resmi.EXAMPLE"
        file["hash"] = "ABC123"

        self.assertEqual(
            nilai_risiko_file(file),
            {
                "skor": 0,
                "kategori": "RENDAH",
                "aturan": [
                    {
                        "nama": "sumber",
                        "bobot": 2,
                        "status": "tidak",
                        "alasan": "Dikirim dari sumber resmi: https://resmi.EXAMPLE.",
                    },
                    {
                        "nama": "jenis",
                        "bobot": 4,
                        "status": "tidak",
                        "alasan": "Jenisnya sesuai pengakuan: Dokumen.",
                    },
                    {
                        "nama": "checksum",
                        "bobot": 4,
                        "status": "tidak",
                        "alasan": "Kode file sama dengan kode resmi.",
                    },
                    {
                        "nama": "konteks",
                        "bobot": 1,
                        "status": "tidak",
                        "alasan": "Tidak ada desakan atau permintaan berbahaya.",
                    },
                ],
            },
        )

        file["fakta"] = {"konteks": []}
        file.pop("hash")
        file.pop("expectedHash")
        self.assertEqual(
            [aturan["status"] for aturan in nilai_risiko_file(file)["aturan"]],
            ["belum_bisa_dibuktikan"] * 3 + ["tidak"],
        )

    def test_batas_kategori_risiko_file(self):
        file = buat_file_aman()
        file["fakta"]["konteks"] = ["desakan"]
        self.assertEqual(nilai_risiko_file(file)["kategori"], "RENDAH")

        file["fakta"]["konteks"] = []
        file["fakta"]["sumber"] = "https://asing.example"
        hasil = nilai_risiko_file(file)
        self.assertEqual((hasil["skor"], hasil["kategori"]), (2, "SEDANG"))

        file["fakta"]["sumber"] = "https://resmi.example"
        file["fakta"]["jenisDiaku"] = "Aplikasi"
        hasil = nilai_risiko_file(file)
        self.assertEqual((hasil["skor"], hasil["kategori"]), (4, "TINGGI"))

    def test_aturan_terlewat_mengecualikan_konteks_dan_aturan_yang_dicek(self):
        file = {
            "realExt": ".exe",
            "hash": "berbeda",
            "expectedHash": "resmi",
            "fakta": {
                "sumber": "asing",
                "sumberResmi": "resmi",
                "jenisDiaku": "Dokumen",
                "konteks": ["segera"],
            },
        }
        self.assertEqual(aturan_terlewat(file, {"sumber"}), ["jenis", "checksum"])

    def test_aturan_terlemah_meniru_urutan_tie_break_service(self):
        self.assertIsNone(aturan_terlemah([]))
        self.assertEqual(
            aturan_terlemah(["sumber", "sumber", "jenis", "jenis", "checksum"]),
            "jenis",
        )
        self.assertEqual(aturan_terlemah(["checksum", "jenis"]), "jenis")


def buat_file_simulasi(file_id, malware=False, sumber="https://resmi.example"):
    return {
        "id": file_id,
        "shownName": f"{file_id}.pdf",
        "realName": f"{file_id}.pdf",
        "realExt": ".pdf",
        "isMalware": malware,
        "hash": "hash-sama",
        "expectedHash": "hash-sama",
        "fakta": {
            "sumber": sumber,
            "sumberResmi": "https://resmi.example",
            "jenisDiaku": "Dokumen",
            "konteks": [],
        },
    }


def buat_skenario_simulasi(jenis, files, scenario_id=None):
    return {
        "id": scenario_id or f"kasus-{jenis.lower()}",
        "type": jenis,
        "title": "Kasus Uji",
        "story": "Cerita uji.",
        "hintText": "Periksa pengirim dan file.",
        "goodEnding": "Kasus ditutup dengan aman.",
        "badEnding": "Jebakan terbuka.",
        "files": files,
    }


class TestSprintSimulasi(unittest.TestCase):
    def jalankan_simulasi(self, sken, pilihan, bukti=None):
        skenario_list = sken if isinstance(sken, list) else [sken]
        pilihan = list(pilihan)
        opsi_ditampilkan = []
        output = StringIO()

        def pilih(soal):
            opsi_ditampilkan.append(dict(soal["opsi"]))
            return pilihan.pop(0)

        with ExitStack() as stack:
            stack.enter_context(patch.object(
                Logika_Python, "baca_skenario", return_value=skenario_list
            ))
            stack.enter_context(patch.object(
                Logika_Python, "validasi_soal", return_value=skenario_list
            ))
            stack.enter_context(patch.object(Logika_Python, "minta_nama", return_value="Pengguna Uji"))
            stack.enter_context(patch.object(Logika_Python, "buat_kode_peserta", return_value="P001"))
            stack.enter_context(patch.object(
                Logika_Python, "pilih_3_skenario", return_value=skenario_list
            ))
            stack.enter_context(patch.object(Logika_Python, "minta_pilihan", side_effect=pilih))
            stack.enter_context(patch.object(
                Logika_Python,
                "tampilkan_bukti",
                return_value=bukti if bukti is not None else {"jenis", "checksum"},
            ))
            aturan_mock = stack.enter_context(patch.object(
                Logika_Python,
                "aturan_terlewat",
                wraps=Logika_Python.aturan_terlewat,
            ))
            skor_mock = stack.enter_context(patch.object(
                Logika_Python,
                "hitung_skor",
                wraps=Logika_Python.hitung_skor,
            ))
            tutup_mock = stack.enter_context(patch.object(
                Logika_Python,
                "tutup_kasus",
                wraps=Logika_Python.tutup_kasus,
            ))
            log_mock = stack.enter_context(patch.object(Logika_Python, "catat_log_pilihan"))
            stack.enter_context(patch.object(Logika_Python, "feedback_step"))
            feedback_mock = stack.enter_context(patch.object(Logika_Python, "feedback_akhir"))
            stack.enter_context(patch.object(Logika_Python, "catat_log_hasil"))
            stack.enter_context(redirect_stdout(output))
            Logika_Python.mulai_simulasi()

        return (
            opsi_ditampilkan,
            aturan_mock,
            skor_mock,
            tutup_mock,
            log_mock,
            feedback_mock,
            output.getvalue(),
        )

    def test_tampilkan_bukti_menandai_aturan_jenis_dan_checksum(self):
        output = StringIO()
        with patch("builtins.input", side_effect=["2", "3", "0"]), redirect_stdout(output):
            dicek = Logika_Python.tampilkan_bukti(buat_file_simulasi("bukti"))
        self.assertEqual(dicek, {"jenis", "checksum"})

    def test_feedback_akhir_menampilkan_petunjuk_dan_aturan_terlemah(self):
        output = StringIO()
        with redirect_stdout(output):
            Logika_Python.feedback_akhir(
                "P***r",
                90,
                "RENDAH",
                "-",
                [],
                {"petunjuk": 2, "aturan_terlemah": "checksum", "kasus": []},
            )
        self.assertIn("Petunjuk digunakan: 2", output.getvalue())
        self.assertIn("Aturan terlemah: checksum", output.getvalue())

    def test_hash_file_aman_dibuka_mengakhiri_kasus_dan_mengabaikan_file_sisa(self):
        pertama = buat_file_simulasi("aman", sumber="https://asing.example")
        kedua = buat_file_simulasi("sisa", malware=True, sumber="https://asing.example")
        sken = buat_skenario_simulasi("HASH", [pertama, kedua])

        opsi, aturan, skor, tutup, log, feedback, output = self.jalankan_simulasi(sken, ["A"])

        self.assertEqual(len(opsi), 1)
        self.assertIn("P", opsi[0])
        self.assertIn("L", opsi[0])
        self.assertIn("aman.pdf", output)
        self.assertEqual(aturan.call_count, 1)
        self.assertIs(aturan.call_args[0][0], pertama)
        self.assertEqual(tutup.call_args[0], (sken, "selesai"))
        self.assertEqual(log.call_count, 1)
        self.assertEqual(skor.call_args[0][1], 0)
        ringkasan = feedback.call_args[0][5]
        self.assertEqual(ringkasan["petunjuk"], 0)
        self.assertEqual(ringkasan["aturan_terlemah"], "sumber")
        self.assertEqual(len(ringkasan["kasus"]), 1)
        self.assertEqual(ringkasan["kasus"][0]["status"], "selesai")
        self.assertEqual(ringkasan["kasus"][0]["keputusan"], {"aman": "aman"})
        self.assertEqual(ringkasan["kasus"][0]["diperiksa"], {"aman": set()})

    def test_petunjuk_hanya_dikenakan_sekali_per_kasus(self):
        sken = buat_skenario_simulasi("FATIGUE", [buat_file_simulasi("aman")])

        opsi, _, skor, _, _, feedback, output = self.jalankan_simulasi(
            sken, ["P", "P", "P", "A"]
        )

        self.assertEqual(len(opsi), 4)
        self.assertTrue(all("P" in pilihan for pilihan in opsi))
        self.assertTrue(all("L" not in pilihan for pilihan in opsi))
        self.assertEqual(output.count("Petunjuk: Periksa pengirim dan file."), 3)
        self.assertEqual(skor.call_args[0][1], 1)
        self.assertEqual(feedback.call_args[0][5]["petunjuk"], 1)
        self.assertEqual(feedback.call_args[0][1:3], (95, "RENDAH"))

    def test_langganan_tidak_menghitung_aturan_file_yang_tidak_diputuskan(self):
        file = buat_file_simulasi("hash", sumber="https://asing.example")
        sken = buat_skenario_simulasi("HASH", [file])

        _, aturan, skor, tutup, log, feedback, _ = self.jalankan_simulasi(
            sken,
            ["C", "L"],
            bukti={"jenis", "checksum"},
        )

        self.assertEqual(aturan.call_count, 0)
        self.assertEqual(skor.call_args[0][1], 0)
        self.assertEqual(tutup.call_args[0], (sken, "langganan"))
        self.assertEqual(log.call_count, 0)
        self.assertEqual(feedback.call_args[0][5]["kasus"][0]["diperiksa"], {
            "hash": {"jenis", "checksum"},
        })
        self.assertIsNone(feedback.call_args[0][5]["aturan_terlemah"])
        self.assertEqual(feedback.call_args[0][1:3], (100, "RENDAH"))

        _, aturan_tanpa_periksa, _, tutup_tanpa_periksa, _, _, _ = self.jalankan_simulasi(
            sken,
            ["L"],
        )
        self.assertEqual(aturan_tanpa_periksa.call_count, 0)
        self.assertEqual(tutup_tanpa_periksa.call_args[0], (sken, "langganan"))

    def test_malware_dibuka_mengakhiri_kasus_dan_tidak_memproses_file_sisa(self):
        sken = buat_skenario_simulasi(
            "SPOOFING",
            [
                buat_file_simulasi("jebakan", malware=True),
                buat_file_simulasi("sisa"),
            ],
        )

        opsi, aturan, skor, tutup, log, feedback, output = self.jalankan_simulasi(sken, ["A"])

        self.assertEqual(len(opsi), 1)
        self.assertEqual(aturan.call_count, 1)
        self.assertEqual(skor.call_args[0][1], 0)
        self.assertEqual(tutup.call_args[0], (sken, "jebakan_dibuka"))
        self.assertEqual(log.call_count, 1)
        self.assertIn("Jebakan terbuka.", output)
        self.assertEqual(feedback.call_args[0][5]["kasus"][0]["keputusan"], {
            "jebakan": "aman",
        })

    def test_hash_malware_pertama_menghasilkan_skor_40(self):
        skenario = [
            buat_skenario_simulasi("FATIGUE", [buat_file_simulasi("f1", malware=True)]),
            buat_skenario_simulasi("SPOOFING", [buat_file_simulasi("s1", malware=True)]),
            buat_skenario_simulasi("HASH", [
                buat_file_simulasi("h1", malware=True),
                buat_file_simulasi("h2"),
            ]),
        ]

        _, _, _, _, _, feedback, _ = self.jalankan_simulasi(skenario, ["A", "A", "A"])

        self.assertEqual(feedback.call_args[0][1:3], (40, "TINGGI"))
        self.assertEqual(feedback.call_args[0][5]["kasus"][-1]["status"], "jebakan_dibuka")

    def test_hash_file_aman_pertama_menghasilkan_skor_60(self):
        skenario = [
            buat_skenario_simulasi("FATIGUE", [buat_file_simulasi("f1", malware=True)]),
            buat_skenario_simulasi("SPOOFING", [buat_file_simulasi("s1", malware=True)]),
            buat_skenario_simulasi("HASH", [
                buat_file_simulasi("h1"),
                buat_file_simulasi("h2", malware=True),
            ]),
        ]

        _, _, _, _, _, feedback, _ = self.jalankan_simulasi(skenario, ["A", "A", "A"])

        self.assertEqual(feedback.call_args[0][1:3], (60, "SEDANG"))
        self.assertEqual(feedback.call_args[0][5]["kasus"][-1]["keputusan"], {
            "h1": "aman",
        })

    def test_semua_malware_dihapus_dan_file_aman_dibuka_tetap_skor_100(self):
        skenario = [
            buat_skenario_simulasi("FATIGUE", [
                buat_file_simulasi("f1", malware=True),
                buat_file_simulasi("f2"),
            ]),
            buat_skenario_simulasi("SPOOFING", [
                buat_file_simulasi("s1", malware=True),
                buat_file_simulasi("s2"),
            ]),
            buat_skenario_simulasi("HASH", [
                buat_file_simulasi("h1", malware=True),
                buat_file_simulasi("h2"),
            ]),
        ]

        _, _, _, _, _, feedback, _ = self.jalankan_simulasi(
            skenario,
            ["B", "A", "B", "A", "B", "A"],
        )

        self.assertEqual(feedback.call_args[0][1:3], (100, "RENDAH"))


class TestKesetaraanWeb(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.app = create_app({
            "TESTING": True,
            "SERVE_STATIC": False,
            "DB_PATH": os.path.join(self.tmp.name, "simulasi.db"),
            "SKENARIO_PATH": os.path.join(ROOT, "data", "skenario.json"),
        })
        web_service._sesi.clear()
        web_service._hasil.clear()
        self.addCleanup(web_service._sesi.clear)
        self.addCleanup(web_service._hasil.clear)

    def test_semua_fixture_risiko_sama_dengan_kalkulator_web(self):
        path = os.path.join(ROOT, "data", "uji", "risiko_file.json")
        with open(path, encoding="utf-8") as file:
            cases = json.load(file)

        for case in cases:
            with self.subTest(case=case["id"]):
                self.assertEqual(
                    nilai_risiko_file(case["masukan"]),
                    nilai_risiko_file_web(case["masukan"]),
                )

    def test_skor_dan_kategori_sama_dengan_nilai_web_di_seluruh_rentang(self):
        for malware in range(7):
            for salah_hapus in range(6):
                for petunjuk in range(4):
                    with self.subTest(
                        malware=malware,
                        salah_hapus=salah_hapus,
                        petunjuk=petunjuk,
                    ):
                        hasil = (
                            [{"status": "malware_dibuka"}] * malware
                            + [{"status": "salah_hapus"}] * salah_hapus
                        )
                        skor_web, kategori_web = nilai_web(malware, salah_hapus, petunjuk)
                        skor_cli = hitung_skor(hasil, petunjuk)
                        self.assertEqual(skor_cli, skor_web)
                        self.assertEqual(kategori_risiko(skor_cli), kategori_web)

    def test_aturan_terlemah_sama_dengan_service_web_termaksud_tie_dan_kosong(self):
        daftar_kasus = [
            [],
            ["sumber"],
            ["jenis", "checksum"],
            ["sumber", "sumber", "jenis", "jenis", "checksum"],
            ["checksum", "jenis", "sumber", "checksum", "jenis", "sumber"],
        ]
        rng = random.Random(731)
        aturan = ("sumber", "jenis", "checksum", "konteks")
        for _ in range(100):
            daftar_kasus.append([
                rng.choice(aturan)
                for _ in range(rng.randint(0, 20))
            ])

        for terlewat in daftar_kasus:
            with self.subTest(terlewat=terlewat):
                self.assertEqual(
                    aturan_terlemah(terlewat),
                    web_service._aturan_terlemah(terlewat),
                )

    def _jalankan_cli(self, skenario, pilihan):
        hasil_feedback = []
        output = StringIO()
        with ExitStack() as stack:
            stack.enter_context(patch.object(
                Logika_Python,
                "baca_skenario",
                return_value=skenario,
            ))
            stack.enter_context(patch.object(
                Logika_Python,
                "validasi_soal",
                return_value=skenario,
            ))
            stack.enter_context(patch.object(
                Logika_Python,
                "pilih_3_skenario",
                return_value=copy.deepcopy(skenario),
            ))
            stack.enter_context(patch.object(
                Logika_Python,
                "minta_nama",
                return_value="Pengguna Uji",
            ))
            stack.enter_context(patch.object(
                Logika_Python,
                "buat_kode_peserta",
                return_value="P001",
            ))
            pilihan_mock = stack.enter_context(patch.object(
                Logika_Python,
                "minta_pilihan",
                side_effect=list(pilihan),
            ))
            stack.enter_context(patch.object(
                Logika_Python,
                "tampilkan_bukti",
                return_value={"jenis", "checksum"},
            ))
            stack.enter_context(patch.object(Logika_Python, "catat_log_pilihan"))
            stack.enter_context(patch.object(Logika_Python, "catat_log_hasil"))
            stack.enter_context(patch.object(Logika_Python, "feedback_step"))
            stack.enter_context(patch.object(
                Logika_Python,
                "feedback_akhir",
                side_effect=lambda *args: hasil_feedback.append(args),
            ))
            stack.enter_context(redirect_stdout(output))
            Logika_Python.mulai_simulasi()

        self.assertEqual(pilihan_mock.call_count, len(pilihan))
        return hasil_feedback[0]

    def _langkah_acak_web(self, sid, skenario, rng):
        pilihan_cli = []
        alat_web = {
            "sumber": "sumber",
            "jenis": "properti",
            "checksum": "hash",
        }

        for sken in skenario:
            for _ in range(rng.randint(0, 3)):
                pilihan_cli.append("P")
                web_service.minta_hint(sid, sken["id"])

            for file in sken["files"]:
                dicek = {"jenis", "checksum"} if rng.random() < 0.35 else set()
                if dicek:
                    pilihan_cli.append("C")
                    for aturan, alat in alat_web.items():
                        if aturan in dicek:
                            web_service.periksa(sid, file["id"], alat)

                if sken["type"] == "HASH" and rng.random() < 0.12:
                    pilihan_cli.append("L")
                    web_service.berlangganan(sid, sken["id"])
                    break

                pilihan = rng.choice(("A", "B"))
                pilihan_cli.append(pilihan)
                aksi = "open" if pilihan == "A" else "delete"
                hasil = web_service.putuskan(sid, file["id"], aksi)
                if hasil["outcome"] == "malware_opened":
                    break
                if sken["type"] == "HASH" and pilihan == "A" and not file["isMalware"]:
                    break

        return pilihan_cli

    def test_200_permainan_acak_cli_sama_dengan_service_web(self):
        state_random = random.getstate()
        random.seed(20261228)
        try:
            with self.app.app_context():
                for nomor in range(200):
                    mulai = web_service.mulai_sesi()
                    sid = mulai["session_id"]
                    sesi = web_service._sesi[sid]
                    skenario = [
                        copy.deepcopy(sesi["skenario"][scenario_id])
                        for scenario_id in sesi["urutan"]
                    ]
                    rng = random.Random(20261228 + nomor)
                    pilihan = self._langkah_acak_web(sid, skenario, rng)
                    hasil_web = web_service.selesaikan(sid)
                    hasil_cli = self._jalankan_cli(skenario, pilihan)
                    ringkasan_cli = hasil_cli[5]

                    with self.subTest(game=nomor):
                        self.assertEqual(hasil_cli[1], hasil_web["score"])
                        self.assertEqual(hasil_cli[2], hasil_web["risk_category"])
                        self.assertEqual(
                            ringkasan_cli["aturan_terlemah"],
                            hasil_web["weakest_rule"],
                        )

                    web_service._hasil.pop(sid, None)
        finally:
            random.setstate(state_random)


if __name__ == "__main__":
    unittest.main()
