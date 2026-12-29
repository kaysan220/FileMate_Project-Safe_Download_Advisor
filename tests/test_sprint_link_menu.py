import builtins
import io
import os
import shutil
import socket
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRINT_LOGIC_DIR = os.path.join(ROOT, "sprint_logic")
if SPRINT_LOGIC_DIR not in sys.path:
    sys.path.insert(0, SPRINT_LOGIC_DIR)

import Logika_Python  # noqa: E402

LINK_TIRUAN = "https://mitranlaga.example/bayar"


class TestMenuCekLink(unittest.TestCase):
    def jalankan(self, *jawaban, fungsi=None):
        buf = io.StringIO()
        with patch("builtins.input", side_effect=list(jawaban)) as masukan, redirect_stdout(buf):
            (fungsi or Logika_Python.cek_link)()
        self.assertEqual(masukan.call_count, len(jawaban))
        return buf.getvalue()

    def test_menu_4_membuka_cek_link_dan_menu_lain_ditolak(self):
        keluaran = self.jalankan("5", "4", "", "0", fungsi=Logika_Python.main)
        self.assertIn("4: Cek Link", keluaran)
        self.assertIn("Masukkan angka 0-4", keluaran)
        self.assertIn("--- CEK LINK ---", keluaran)

    def test_enter_kosong_kembali_tanpa_hasil(self):
        for kosong in ("", "   "):
            with self.subTest(jawaban=kosong):
                self.assertNotIn("HASIL CEK LINK", self.jalankan(kosong))

    def test_link_tidak_valid_diminta_ulang(self):
        salah = ("halo", "ftp://mitraniaga.example", "ada spasi.example", "https://")
        keluaran = self.jalankan(*salah, LINK_TIRUAN, "t")
        self.assertEqual(keluaran.count("Link tidak valid"), len(salah))
        self.assertEqual(keluaran.count("HASIL CEK LINK"), 1)

    def test_jawaban_desakan_selain_y_t_diminta_ulang(self):
        keluaran = self.jalankan(LINK_TIRUAN, "", "ya", "1", "Y")
        self.assertEqual(keluaran.count("Jawab dengan y atau t"), 3)
        self.assertIn("5 dari 7", keluaran)

    def test_hasil_memuat_skor_kategori_alasan_dan_batasan(self):
        kasus = (
            ("https://mitraniaga.example/tagihan", "t", "0 dari 7", "RENDAH"),
            ("http://toko-baru.example", "y", "3 dari 7", "SEDANG"),
            ("http://mitranlaga.example", "y", "7 dari 7", "TINGGI"),
        )
        for link, desakan, skor, kategori in kasus:
            with self.subTest(link=link):
                keluaran = self.jalankan(link, desakan)
                hasil = Logika_Python.nilai_risiko_link(
                    link, Logika_Python.baca_merek(), desakan == "y"
                )
                self.assertIn(skor, keluaran)
                self.assertRegex(keluaran, rf"Kategori +: {kategori}")
                for aturan in hasil["aturan"]:
                    self.assertIn(aturan["alasan"], keluaran)
                self.assertIn("Langkah aman", keluaran)
                self.assertIn("hanya dicek di versi web", keluaran)
                self.assertIn("bukan jaminan aman", keluaran)

    def test_query_dan_karakter_kontrol_tidak_ditampilkan(self):
        keluaran = self.jalankan("https://tokobuku.example/a\x1b[31m?token=rahasia", "t")
        self.assertNotIn("rahasia", keluaran)
        self.assertNotIn("\x1b", keluaran)

    def test_merek_hilang_atau_rusak_tetap_jalan_dengan_peringatan(self):
        isi_rusak = {
            "hilang": None,
            "terpotong": b'["mitraniaga.example"',
            "byte_rusak": b"\xff\xfe\xfd",
            "bukan_list": b'{"a": 1}',
            "list_kosong": b"[]",
            "isi_bukan_teks": b'["mitraniaga.example", 5]',
        }
        for nama, isi in isi_rusak.items():
            with self.subTest(kasus=nama), tempfile.TemporaryDirectory() as root:
                os.makedirs(os.path.join(root, "data", "uji"))
                if isi is not None:
                    with open(os.path.join(root, "data", "uji", "merek.json"), "wb") as f:
                        f.write(isi)
                with patch.object(Logika_Python, "ROOT_PROYEK", root):
                    with redirect_stdout(io.StringIO()):
                        self.assertIsNone(Logika_Python.baca_merek())
                    keluaran = self.jalankan(LINK_TIRUAN, "t")
                self.assertIn("Peringatan: daftar merek", keluaran)
                self.assertIn("belum bisa dibuktikan", keluaran)
                self.assertIn("0 dari 7", keluaran)

    def test_link_tidak_masuk_log_dan_tidak_memakai_internet(self):
        dibuka = []
        open_asli = builtins.open

        def catat_open(path, mode="r", *args, **kwargs):
            dibuka.append((os.path.basename(str(path)), mode))
            return open_asli(path, mode, *args, **kwargs)

        with tempfile.TemporaryDirectory() as tmp:
            sprint = os.path.join(tmp, "sprint_logic")
            uji = os.path.join(tmp, "data", "uji")
            os.makedirs(sprint)
            os.makedirs(uji)
            shutil.copy(os.path.join(ROOT, "data", "uji", "merek.json"), uji)
            with patch.object(Logika_Python, "ROOT_PROYEK", tmp), \
                    patch.object(Logika_Python, "FOLDER_LOG", os.path.join(sprint, "log")), \
                    patch.object(Logika_Python, "tulis_log") as tulis, \
                    patch.object(socket, "socket", side_effect=AssertionError("akses internet")), \
                    patch("builtins.open", side_effect=catat_open):
                self.jalankan(LINK_TIRUAN, "y")
            self.assertEqual(os.listdir(sprint), [])
        tulis.assert_not_called()
        self.assertEqual(dibuka, [("merek.json", "r")])

    def test_panduan_menyebut_cek_link(self):
        keluaran = self.jalankan(fungsi=Logika_Python.tampilkan_panduan)
        self.assertIn("Menu 4: Cek Link", keluaran)
        self.assertIn("tidak dicatat", keluaran)


if __name__ == "__main__":
    unittest.main()
