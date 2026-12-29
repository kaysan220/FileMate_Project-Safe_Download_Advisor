import json
import os
import random
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRINT_LOGIC_DIR = os.path.join(ROOT_DIR, "sprint_logic")
if SPRINT_LOGIC_DIR not in sys.path:
    sys.path.insert(0, SPRINT_LOGIC_DIR)

import Logika_Python  # noqa: E402


class TestSprintData(unittest.TestCase):
    def setUp(self):
        self.path_skenario_asli = os.path.join(ROOT_DIR, "data", "skenario.json")
        with open(self.path_skenario_asli, "r", encoding="utf-8") as f:
            self.data_asli = json.load(f)

    def test_skenario_asli_urutan_dan_jumlah_file(self):
        valid = Logika_Python.validasi_soal(Logika_Python.baca_skenario(self.path_skenario_asli))
        daftar = Logika_Python.pilih_3_skenario(valid)
        self.assertEqual([s["type"] for s in daftar], ["FATIGUE", "SPOOFING", "HASH"])
        self.assertEqual([len(s["files"]) for s in daftar], [5, 2, 2])

    def test_kasus_tidak_valid_dilewati_tanpa_crash(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            data_uji = json.loads(json.dumps(self.data_asli))

            # Kasus 1: files null pada FATIGUE
            kasus_files_null = json.loads(json.dumps(data_uji["FATIGUE"][0]))
            kasus_files_null["id"] = "fatigue_files_null"
            kasus_files_null["files"] = None

            # Kasus 2: fakta null pada SPOOFING
            kasus_fakta_null = json.loads(json.dumps(data_uji["SPOOFING"][0]))
            kasus_fakta_null["id"] = "spoofing_fakta_null"
            kasus_fakta_null["files"][0]["fakta"] = None

            # Kasus 3: hintText kosong pada HASH
            kasus_hint_kosong = json.loads(json.dumps(data_uji["HASH"][0]))
            kasus_hint_kosong["id"] = "hash_hint_kosong"
            kasus_hint_kosong["hintText"] = ""

            # Kasus 4: id file kembar pada FATIGUE
            kasus_id_kembar = json.loads(json.dumps(data_uji["FATIGUE"][0]))
            kasus_id_kembar["id"] = "fatigue_id_kembar"
            kasus_id_kembar["files"][1]["id"] = kasus_id_kembar["files"][0]["id"]

            data_uji["FATIGUE"].extend([kasus_files_null, kasus_id_kembar])
            data_uji["SPOOFING"].append(kasus_fakta_null)
            data_uji["HASH"].append(kasus_hint_kosong)

            path_tmp = os.path.join(tmp_dir, "skenario_uji.json")
            with open(path_tmp, "w", encoding="utf-8") as f:
                json.dump(data_uji, f, ensure_ascii=False)

            hasil = Logika_Python.validasi_soal(Logika_Python.baca_skenario(path_tmp))
            ids_valid = [s["id"] for s in hasil]

            self.assertIn("email_kantor_01", ids_valid)
            self.assertIn("chat_undangan_01", ids_valid)
            self.assertIn("browser_tutorial_01", ids_valid)
            self.assertNotIn("fatigue_files_null", ids_valid)
            self.assertNotIn("spoofing_fakta_null", ids_valid)
            self.assertNotIn("hash_hint_kosong", ids_valid)
            self.assertNotIn("fatigue_id_kembar", ids_valid)

    def test_file_json_byte_rusak_menghasilkan_list_kosong(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            path_rusak = os.path.join(tmp_dir, "rusak.json")
            with open(path_rusak, "wb") as f:
                f.write(b"\xff\xfe\xfd\x00\x80")

            hasil = Logika_Python.baca_skenario(path_rusak)
            self.assertEqual(hasil, [])

    def test_skenario_rusak_tidak_menimbulkan_traceback(self):
        def ubah_file(kunci, nilai):
            data = json.loads(json.dumps(self.data_asli))
            for daftar in data.values():
                daftar[0]["files"][0][kunci] = nilai
            return json.dumps(data)

        isi_rusak = {
            "kosong": "",
            "terpotong": '{"HASH": [{"id": ',
            "bukan_object": "[1, 2, 3]",
            "bersarang_dalam": "[" * 200000,
            "isi_kategori_salah": '{"HASH": null, "FATIGUE": [null, 1], "SPOOFING": {}}',
            "nama_file_angka": ubah_file("realName", 123),
        }
        for nama, isi in isi_rusak.items():
            with self.subTest(kasus=nama), tempfile.TemporaryDirectory() as root:
                os.makedirs(os.path.join(root, "data"))
                with open(os.path.join(root, "data", "skenario.json"), "w", encoding="utf-8") as f:
                    f.write(isi)
                buf = StringIO()
                with patch.object(Logika_Python, "ROOT_PROYEK", root), redirect_stdout(buf):
                    Logika_Python.mulai_simulasi()
                self.assertIn("Skenario belum tersedia", buf.getvalue())

    def test_shown_name_null_memakai_nama_asli(self):
        sken = json.loads(json.dumps(self.data_asli["HASH"][0]))
        sken["type"] = "HASH"
        sken["files"][0]["shownName"] = None
        soal = Logika_Python.jadikan_soal(sken, sken["files"][0], "1.1")
        self.assertIn(sken["files"][0]["realName"], soal["situasi"])

    def test_pengacakan_tidak_mengubah_data_asli(self):
        daftar = Logika_Python.validasi_soal(Logika_Python.baca_skenario(self.path_skenario_asli))
        urutan_awal = {
            s["type"]: [f["id"] for f in s["files"]]
            for s in daftar
        }

        random.seed(42)
        terpilih = Logika_Python.pilih_3_skenario(daftar)

        urutan_sesudah = {
            s["type"]: [f["id"] for f in s["files"]]
            for s in daftar
        }
        self.assertEqual(urutan_awal, urutan_sesudah)

        for sken in terpilih:
            ids_asli = sorted(urutan_awal[sken["type"]])
            ids_terpilih = sorted(f["id"] for f in sken["files"])
            self.assertEqual(ids_asli, ids_terpilih)

    def test_jadikan_soal_memuat_file_id_dan_file(self):
        daftar = Logika_Python.validasi_soal(Logika_Python.baca_skenario(self.path_skenario_asli))
        sken = daftar[0]
        file_info = sken["files"][0]

        soal = Logika_Python.jadikan_soal(sken, file_info, "1.1")
        self.assertEqual(soal["file_id"], file_info["id"])
        self.assertIs(soal["file"], file_info)
        self.assertEqual(soal["id"], "1.1")
        self.assertEqual(soal["jenis"], sken["type"])
        self.assertEqual(soal["nama_asli"], file_info["realName"])
        self.assertEqual(soal["bahaya"], file_info["isMalware"])


if __name__ == "__main__":
    unittest.main()
