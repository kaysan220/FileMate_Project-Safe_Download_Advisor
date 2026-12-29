import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from sprint_logic import algoritma


class TestSprintLinkSkor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder_uji = os.path.join(ROOT, "data", "uji")
        with open(os.path.join(folder_uji, "cek_link.json"), encoding="utf-8") as file:
            cls.kasus = json.load(file)
        with open(os.path.join(folder_uji, "merek.json"), encoding="utf-8") as file:
            cls.merek = json.load(file)

    def test_semua_kasus_fixture_mencocokkan_skor_cli(self):
        for kasus in self.kasus:
            with self.subTest(kasus=kasus["id"]):
                link = algoritma.rapikan_link(kasus["link"])
                self.assertIsNotNone(link)
                hasil = algoritma.nilai_risiko_link(
                    link,
                    self.merek,
                    kasus["desakan"],
                )
                skor_harapan = kasus["harapan"]["skor"]
                if kasus["reputasi"]["dilaporkan"]:
                    skor_harapan -= 4
                umur = kasus["reputasi"]["umurHari"]
                if umur is not None and umur < 30:
                    skor_harapan -= 2
                self.assertEqual(hasil["skor"], skor_harapan)
                self.assertEqual(
                    hasil["kategori"],
                    algoritma.kategori_risiko_file(skor_harapan),
                )
                self.assertEqual(hasil["skor_maks"], 7)

    def test_link_tidak_valid_ditolak(self):
        tidak_valid = (
            "teks biasa",
            "https://contoh.example/a b",
            "ftp://contoh.example",
            "https://contoh.example:abc",
            "https://contoh.example:65536",
            "https://[2001:db8::1",
            "https://[bukan-ipv6]/",
        )
        for teks in tidak_valid:
            with self.subTest(teks=teks):
                self.assertIsNone(algoritma.rapikan_link(teks))

    def test_rapikan_link_hilangkan_kredensial_query_dan_fragment(self):
        link = algoritma.rapikan_link(
            "https://nama:sandi@contoh.example/akun?token=rahasia#bagian"
        )
        self.assertEqual(
            link,
            {
                "host": "contoh.example",
                "path": "/akun",
                "tampil": "contoh.example/akun",
                "https": True,
                "ada_at": True,
                "dibuang": True,
            },
        )

    def test_host_ipv4_browser_dinormalisasi_dan_mendapat_skor_teknis(self):
        for teks in ("127.1", "0x7f.0.0.1", "0177.0.0.1", "2130706433"):
            with self.subTest(teks=teks):
                link = algoritma.rapikan_link(teks)
                self.assertEqual(link["host"], "127.0.0.1")
                self.assertEqual(
                    algoritma.nilai_risiko_link(link, self.merek, False)["skor"],
                    2,
                )

    def test_host_invalid_ditolak(self):
        tidak_valid = (
            "999.1.1.1",
            "1.2.3.4.5",
            "<b>.com",
            "mitraniaga.example%2f.jahat.example",
            "mitraniaga%FF.example",
            "mitra%20niaga.example",
        )
        for teks in tidak_valid:
            with self.subTest(teks=teks):
                self.assertIsNone(algoritma.rapikan_link(teks))

    def test_backslash_host_browser_dan_kredensial_mendapat_skor_sesuai(self):
        link_backslash = algoritma.rapikan_link(r"mitraniaga.example\@jahat.example")
        self.assertEqual(link_backslash["host"], "mitraniaga.example")
        self.assertEqual(
            algoritma.nilai_risiko_link(link_backslash, self.merek, False)["skor"],
            0,
        )

        link_kredensial = algoritma.rapikan_link(
            "https://mitraniaga.example@situs-lain.example/masuk"
        )
        self.assertEqual(link_kredensial["host"], "situs-lain.example")
        self.assertEqual(
            algoritma.nilai_risiko_link(link_kredensial, self.merek, False)["skor"],
            2,
        )

    def test_tanpa_daftar_merek_menandai_kemiripan_belum_terbukti(self):
        hasil = algoritma.nilai_risiko_link(
            algoritma.rapikan_link("https://mitranlaga.example/bayar"),
            None,
            False,
        )
        aturan_merek = hasil["aturan"][0]
        self.assertEqual(aturan_merek["status"], algoritma.BELUM_TERBUKTI)
        self.assertEqual(hasil["skor"], 0)
        self.assertEqual(hasil["kategori"], "RENDAH")

    def test_banyak_ciri_teknis_hanya_dihitung_satu_kali(self):
        hasil = algoritma.nilai_risiko_link(
            algoritma.rapikan_link("http://bit.ly/contoh"),
            [],
            False,
        )
        aturan_teknis = hasil["aturan"][1]
        self.assertEqual(aturan_teknis["status"], algoritma.COCOK)
        self.assertGreater(len(algoritma.ciri_teknis_link(
            algoritma.rapikan_link("http://bit.ly/contoh")
        )), 1)
        self.assertEqual(hasil["skor"], algoritma.BOBOT_LINK["ciri_teknis"])


if __name__ == "__main__":
    unittest.main()
