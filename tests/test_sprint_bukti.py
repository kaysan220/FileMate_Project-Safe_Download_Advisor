import csv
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

    def test_pilihan_jenis_hanya_menampilkan_data_file(self):
        for f_info in self.semua_file:
            buf = io.StringIO()
            with patch("builtins.input", side_effect=["2", "0"]), redirect_stdout(buf), \
                    patch.object(Logika_Python, "baca_bukti_sistem") as baca:
                hasil = Logika_Python.tampilkan_bukti(f_info)
            keluaran = buf.getvalue()
            with self.subTest(file=f_info["id"]):
                self.assertEqual(hasil, {"jenis"})
                baca.assert_not_called()
                for teks in ("Nama asli", "Jenis file", "Magic bytes", "Tipe (MIME)  "):
                    self.assertIn(teks, keluaran)
                for teks in ("dummy", "mime sistem", "izin sistem", "catatan"):
                    self.assertNotIn(teks, keluaran.lower())

    def test_pilihan_kode_file_tanpa_kata_dummy_atau_data_kasus(self):
        file_contoh = self.semua_file[0]
        for f_info in (file_contoh, {**file_contoh, "dummyPath": None}):
            buf = io.StringIO()
            with patch("builtins.input", side_effect=["3", "0"]), redirect_stdout(buf):
                Logika_Python.tampilkan_bukti(f_info)
            keluaran = buf.getvalue()
            with self.subTest(dummy_path=f_info["dummyPath"]):
                self.assertIn(file_contoh["hash"], keluaran)
                self.assertNotIn("dummy", keluaran.lower())
                self.assertNotIn("data kasus", keluaran.lower())

    def test_cek_file_menampilkan_izin_dan_mime_kalau_tersedia(self):
        bukti = {"sha256": "a" * 64, "izin": "-rw-r--r--", "ukuran": 8, "mesin": "Perintah Linux"}
        with tempfile.TemporaryDirectory() as tmp_dir:
            path_uji = os.path.join(tmp_dir, "laporan.pdf")
            with open(path_uji, "wb") as f:
                f.write(b"%PDF-1.7")
            for mime in ("application/pdf", None):
                buf = io.StringIO()
                with patch("builtins.input", side_effect=[path_uji]), redirect_stdout(buf), \
                        patch.object(Logika_Python, "baca_bukti_sistem", return_value={**bukti, "mime": mime}):
                    Logika_Python.cek_file()
                keluaran = buf.getvalue()
                with self.subTest(mime=mime):
                    self.assertRegex(keluaran, r"Izin file +: -rw-r--r--")
                    if mime:
                        self.assertRegex(keluaran, r"Tipe \(MIME\) +: application/pdf")
                    else:
                        self.assertNotIn("MIME", keluaran)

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

            Logika_Python.catat_log_pilihan("P01", 1, soal_uji, "B", hasil_uji, path_pilihan)
            Logika_Python.catat_log_hasil("P01", 100, "RENDAH", "-", path_hasil)

            izin_folder = stat.S_IMODE(os.stat(folder_log).st_mode)
            izin_pilihan = stat.S_IMODE(os.stat(path_pilihan).st_mode)
            izin_hasil = stat.S_IMODE(os.stat(path_hasil).st_mode)

            self.assertEqual(izin_folder, 0o700)
            self.assertEqual(izin_pilihan, 0o600)
            self.assertEqual(izin_hasil, 0o600)



class TestKodeDanLogAnonim(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = os.path.join(tmp.name, "log")
        self.path_hasil = os.path.join(self.folder, "hasil.csv")
        self.path_pilihan = os.path.join(self.folder, "log_pilihan.csv")

    def minta_kode(self, *jawaban):
        buf = io.StringIO()
        with patch("builtins.input", side_effect=list(jawaban)) as masukan, redirect_stdout(buf):
            kode = Logika_Python.buat_kode_peserta(self.path_hasil)
        self.assertEqual(masukan.call_count, len(jawaban))
        return kode, buf.getvalue()

    def catat_hasil(self, kode):
        Logika_Python.catat_log_hasil(kode, 100, "RENDAH", "-", self.path_hasil)

    def catat_pilihan(self, kode):
        hasil = {"jenis": "HASH", "file": "contoh.exe", "status": "tepat"}
        Logika_Python.catat_log_pilihan(kode, 1, {"id": "1.1"}, "bahaya", hasil, self.path_pilihan)

    def baca_csv(self, path):
        with open(path, encoding="utf-8", newline="") as f:
            return list(csv.reader(f))

    def tulis(self, path, isi):
        os.makedirs(self.folder, exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(isi)

    def test_kode_tidak_valid_ditolak(self):
        for salah in ("P00", "P1", "P100", "P001", "Kaysan", "07", "P0A", "P\u0661\u0662"):
            with self.subTest(kode=salah):
                kode, keluaran = self.minta_kode(salah, "P99")
                self.assertEqual(kode, "P99")
                self.assertIn("tidak valid", keluaran)

    def test_kode_huruf_kecil_dijadikan_huruf_besar(self):
        self.assertEqual(self.minta_kode("p07")[0], "P07")

    def test_kode_otomatis_memakai_nomor_terkecil_yang_belum_ada(self):
        self.assertEqual(self.minta_kode("")[0], "P01")
        for kode in ("P01", "P02", "P04"):
            self.catat_hasil(kode)
        self.assertEqual(self.minta_kode("")[0], "P03")
        self.catat_hasil("P03")
        self.assertEqual(self.minta_kode("")[0], "P05")

    def test_kode_habis_menampilkan_pesan_dan_tetap_bisa_diketik(self):
        for nomor in range(1, 100):
            self.catat_hasil(f"P{nomor:02d}")
        kode, keluaran = self.minta_kode("", "P10")
        self.assertIn("sudah terpakai semua", keluaran)
        self.assertEqual(kode, "P10")

    def test_log_tidak_punya_kolom_pseudonim(self):
        self.catat_hasil("P01")
        self.catat_pilihan("P01")
        for path, header in (
            (self.path_hasil, Logika_Python.HEADER_HASIL),
            (self.path_pilihan, Logika_Python.HEADER_PILIHAN),
        ):
            baris = self.baca_csv(path)
            self.assertEqual(baris[0], header)
            self.assertNotIn("pseudonim", baris[0])
            self.assertEqual(len(baris[1]), len(header))
            self.assertEqual(baris[1][1], "P01")

    def test_log_format_lama_dicadangkan_dan_tidak_tercampur(self):
        kasus = (
            (self.path_hasil, "hasil", self.catat_hasil, Logika_Python.HEADER_HASIL,
             "waktu,kode,pseudonim,skor,kategori,kelemahan\r\nw,P091,K***n,70,SEDANG,HASH\r\n"),
            (self.path_pilihan, "log_pilihan", self.catat_pilihan, Logika_Python.HEADER_PILIHAN,
             "waktu,kode,pseudonim,step,id_soal,jenis,nama_file,pilihan,status\r\n"),
        )
        for path, dasar, catat, header, isi_lama in kasus:
            with self.subTest(log=dasar):
                for cadangan in (f"{dasar}_lama.csv", f"{dasar}_lama_2.csv"):
                    self.tulis(path, isi_lama)
                    with redirect_stdout(io.StringIO()):
                        catat("P01")
                        catat("P02")
                    with open(os.path.join(self.folder, cadangan), encoding="utf-8", newline="") as f:
                        self.assertEqual(f.read(), isi_lama)
                    baris = self.baca_csv(path)
                    self.assertEqual(baris[0], header)
                    self.assertEqual([b[1] for b in baris[1:]], ["P01", "P02"])

    def test_gagal_mencadangkan_tidak_mencampur_format(self):
        isi_lama = "waktu,kode,pseudonim,skor,kategori,kelemahan\n"
        self.tulis(self.path_hasil, isi_lama)
        buf = io.StringIO()
        with patch.object(Logika_Python.os, "rename", side_effect=PermissionError("dikunci")), redirect_stdout(buf):
            self.catat_hasil("P01")
        self.assertIn("gagal mencatat log hasil", buf.getvalue())
        with open(self.path_hasil, encoding="utf-8") as f:
            self.assertEqual(f.read(), isi_lama)


if __name__ == "__main__":
    unittest.main()
