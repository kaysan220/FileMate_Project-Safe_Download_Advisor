import io
import os
import stat
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

ROOT_PROYEK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER_SPRINT = os.path.join(ROOT_PROYEK, "sprint_logic")
if FOLDER_SPRINT not in sys.path:
    sys.path.insert(0, FOLDER_SPRINT)

import Logika_Python


class TestSprintBukti(unittest.TestCase):
    def setUp(self):
        self.path_skenario = os.path.join(ROOT_PROYEK, "data", "skenario.json")
        self.daftar_skenario = Logika_Python.baca_skenario(self.path_skenario)
        self.semua_file = [
            f_info
            for sken in self.daftar_skenario
            for f_info in sken.get("files", [])
        ]

    def test_a_hash_9_file_dummy_sesuai_skenario(self):
        self.assertEqual(len(self.semua_file), 9)
        for f_info in self.semua_file:
            path_dummy = f_info.get("dummyPath")
            self.assertTrue(os.path.isfile(path_dummy), f"File dummy hilang: {path_dummy}")
            hash_aktual = Logika_Python.hitung_sha256(path_dummy)
            self.assertEqual(
                hash_aktual,
                f_info.get("hash"),
                f"Hash tidak cocok untuk {f_info.get('realName')}",
            )

    def test_b_baca_bukti_sistem_file_tidak_ada(self):
        path_hilang = os.path.join(tempfile.gettempdir(), "file_tidak_ada_filemate_xyz.bin")
        self.assertIsNone(Logika_Python.baca_bukti_sistem(path_hilang))

    def test_c_fallback_python_saat_perintah_linux_gagal(self):
        with tempfile.NamedTemporaryFile(delete=False) as tmp:
            tmp.write(b"isi file uji fallback")
            path_tmp = tmp.name
        try:
            hash_harapan = Logika_Python.hitung_sha256(path_tmp)
            with patch.object(Logika_Python.sys, "platform", "linux"):
                with patch.object(
                    Logika_Python.subprocess,
                    "run",
                    side_effect=FileNotFoundError("perintah tidak ada"),
                ):
                    hasil = Logika_Python.baca_bukti_sistem(path_tmp)
            self.assertIsNotNone(hasil)
            self.assertEqual(hasil["sha256"], hash_harapan)
            self.assertEqual(hasil["mesin"], "Python")
            self.assertIsNone(hasil["mime"])
        finally:
            if os.path.exists(path_tmp):
                os.remove(path_tmp)

    def test_d_submenu_tampilkan_bukti_mengembalikan_set(self):
        file_contoh = self.semua_file[0]

        with patch("builtins.input", side_effect=["1", "3", "0"]), redirect_stdout(io.StringIO()):
            hasil = Logika_Python.tampilkan_bukti(file_contoh)
        self.assertEqual(hasil, {"sumber", "checksum"})

        with patch("builtins.input", side_effect=["0"]), redirect_stdout(io.StringIO()):
            hasil_kosong = Logika_Python.tampilkan_bukti(file_contoh)
        self.assertEqual(hasil_kosong, set())

    def test_e_teks_tampilkan_bukti_tidak_memuat_payload_status(self):
        for f_info in self.semua_file:
            payload = f_info.get("payloadStatus", "")
            buf = io.StringIO()
            with patch("builtins.input", side_effect=["1", "2", "3", "0"]), redirect_stdout(buf):
                Logika_Python.tampilkan_bukti(f_info)
            keluaran = buf.getvalue()
            if payload:
                self.assertNotIn(
                    payload,
                    keluaran,
                    f"payloadStatus bocor pada file {f_info.get('realName')}",
                )

    def test_f_deteksi_ekstensi_ganda_cek_file(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            kasus = [
                ("tagihan.pdf.exe", b"MZdata", True),
                ("laporan.final.pdf", b"%PDF-1.7", False),
                ("arsip.tar.gz", b"\x1f\x8bdata", False),
            ]
            for nama, isi, harus_ekstensi_ganda in kasus:
                path_uji = os.path.join(tmp_dir, nama)
                with open(path_uji, "wb") as f:
                    f.write(isi)
                buf = io.StringIO()
                with patch("builtins.input", side_effect=[path_uji]), redirect_stdout(buf):
                    Logika_Python.cek_file()
                keluaran = buf.getvalue()
                if harus_ekstensi_ganda:
                    self.assertIn("Ekstensi ganda:", keluaran, f"{nama} seharusnya ditandai")
                else:
                    self.assertNotIn("Ekstensi ganda:", keluaran, f"{nama} seharusnya tidak ditandai")

    @unittest.skipUnless(os.name == "posix", "Tes izin 600 hanya dijalankan di Linux/POSIX")
    def test_g_izin_file_log_600(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            folder_log = os.path.join(tmp_dir, "log_uji")
            path_pilihan = os.path.join(folder_log, "log_pilihan.csv")
            path_hasil = os.path.join(folder_log, "hasil.csv")

            soal_uji = {"id": "1.1"}
            hasil_uji = {"jenis": "HASH", "file": "contoh.exe", "status": "tepat"}

            Logika_Python.catat_log_pilihan("P001", "A***i", 1, soal_uji, "B", hasil_uji, path_pilihan)
            Logika_Python.catat_log_hasil("P001", "A***i", 100, "RENDAH", "-", path_hasil)

            izin_folder = stat.S_IMODE(os.stat(folder_log).st_mode)
            izin_pilihan = stat.S_IMODE(os.stat(path_pilihan).st_mode)
            izin_hasil = stat.S_IMODE(os.stat(path_hasil).st_mode)

            self.assertEqual(izin_folder, 0o700)
            self.assertEqual(izin_pilihan, 0o600)
            self.assertEqual(izin_hasil, 0o600)


if __name__ == "__main__":
    unittest.main()