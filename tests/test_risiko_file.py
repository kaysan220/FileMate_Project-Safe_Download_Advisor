import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app.scoring.calculator import nilai_risiko_file  # noqa: E402


class TesFixtureRisikoFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = os.path.join(ROOT, "data", "uji", "risiko_file.json")
        with open(path, encoding="utf-8") as file:
            cls.cases = json.load(file)

    def test_skor_kategori_dan_status_semua_aturan(self):
        for row in self.cases:
            with self.subTest(case=row["id"]):
                hasil = nilai_risiko_file(row["masukan"])
                status = {
                    aturan["nama"]: aturan["status"]
                    for aturan in hasil["aturan"]
                }

                self.assertEqual(hasil["skor"], row["harapan"]["skor"])
                self.assertEqual(hasil["kategori"], row["harapan"]["kategori"])
                self.assertEqual(status, row["harapan"]["aturan"])


if __name__ == "__main__":
    unittest.main()
