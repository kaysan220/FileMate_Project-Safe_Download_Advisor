import os
import sys
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRINT_LOGIC_DIR = os.path.join(ROOT, "sprint_logic")
for path in (ROOT, SPRINT_LOGIC_DIR):
    if path not in sys.path:
        sys.path.insert(0, path)

import algoritma  # noqa: E402
import Logika_Python  # noqa: E402

STATUS_KASUS = ("selesai", "jebakan_dibuka", "langganan")


def tangkap(fungsi, *args, **kwargs):
    buf = StringIO()
    with redirect_stdout(buf):
        fungsi(*args, **kwargs)
    return buf.getvalue()


def muat_skenario():
    path = os.path.join(ROOT, "data", "skenario.json")
    with redirect_stdout(StringIO()):
        return Logika_Python.validasi_soal(Logika_Python.baca_skenario(path))


class TestTutupKasus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.skenario = {s["type"]: s for s in muat_skenario()}

    def test_tiga_kasus_ada(self):
        self.assertEqual(set(self.skenario), set(Logika_Python.KATEGORI))

    def test_tiga_status_di_tiga_kasus(self):
        for jenis, sken in self.skenario.items():
            for status in STATUS_KASUS:
                with self.subTest(jenis=jenis, status=status):
                    keluaran = tangkap(Logika_Python.tutup_kasus, sken, status)
                    if status == "jebakan_dibuka":
                        self.assertIn(sken["badEnding"], keluaran)
                        self.assertNotIn(sken["goodEnding"], keluaran)
                    else:
                        self.assertIn(sken["goodEnding"], keluaran)
                        self.assertNotIn(sken["badEnding"], keluaran)
                    for kunci in ("lessonTitle", "lessonBody", "realLifeTip"):
                        self.assertIn(sken[kunci], keluaran)

    def test_teks_langganan_hanya_saat_langganan(self):
        sken = self.skenario["HASH"]
        teks = sken["workspace"]["langganan"]
        self.assertIn(teks, tangkap(Logika_Python.tutup_kasus, sken, "langganan"))
        self.assertNotIn(teks, tangkap(Logika_Python.tutup_kasus, sken, "selesai"))

    def test_risiko_file_tertinggi_dan_alasan_cocok(self):
        for jenis, sken in self.skenario.items():
            with self.subTest(jenis=jenis):
                nilai = [algoritma.nilai_risiko_file(f) for f in sken["files"]]
                tertinggi = max(range(len(nilai)), key=lambda i: nilai[i]["skor"])
                keluaran = tangkap(Logika_Python.tutup_kasus, sken, "selesai")
                self.assertIn(sken["files"][tertinggi]["realName"], keluaran)
                self.assertIn(f"{nilai[tertinggi]['skor']} dari", keluaran)
                self.assertIn(nilai[tertinggi]["kategori"], keluaran)
                for aturan in nilai[tertinggi]["aturan"]:
                    if aturan["status"] == algoritma.COCOK:
                        self.assertIn(aturan["alasan"], keluaran)
                    else:
                        self.assertNotIn(aturan["alasan"], keluaran)

    def test_skenario_minimal_tanpa_pelajaran_tidak_error(self):
        sken = {"type": "HASH", "goodEnding": "Baik.", "badEnding": "Buruk.", "files": []}
        for status in STATUS_KASUS:
            with self.subTest(status=status):
                tangkap(Logika_Python.tutup_kasus, sken, status)


class TestFeedbackAkhir(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.skenario = {s["type"]: s for s in muat_skenario()}

    def test_ringkasan_none(self):
        keluaran = tangkap(Logika_Python.feedback_akhir, "P01", 100, "RENDAH", "-", [], None)
        self.assertIn("RINGKASAN SIMULASI — P01", keluaran)
        self.assertIn("Skor: 100", keluaran)
        self.assertIn("Kategori risiko: RENDAH", keluaran)
        self.assertIn("Petunjuk digunakan: 0", keluaran)
        self.assertIn("Aturan terlemah: -", keluaran)

    def test_aturan_terlemah_none(self):
        hasil = [{"jenis": "FATIGUE", "file": "a.pdf", "pilihan": "aman", "status": "tepat"}]
        ringkasan = {"petunjuk": 0, "aturan_terlemah": None, "kasus": []}
        keluaran = tangkap(Logika_Python.feedback_akhir, "P01", 100, "RENDAH", "-", hasil, ringkasan)
        self.assertIn("Aturan terlemah: -", keluaran)
        self.assertIn("Semua keputusanmu tepat", keluaran)

    def test_ringkasan_lengkap(self):
        fatigue, spoofing, hash_ = (self.skenario[k] for k in Logika_Python.KATEGORI)
        jebakan = next(f for f in spoofing["files"] if f["isMalware"])
        hasil = [
            {"jenis": "FATIGUE", "file": f["realName"], "pilihan": "bahaya" if f["isMalware"] else "aman",
             "status": "tepat"}
            for f in fatigue["files"]
        ] + [{"jenis": "SPOOFING", "file": jebakan["realName"], "pilihan": "aman", "status": "malware_dibuka"}]
        ringkasan = {
            "petunjuk": 2,
            "aturan_terlemah": "checksum",
            "kasus": [
                {"sken": fatigue, "status": "selesai",
                 "keputusan": {f["id"]: "aman" for f in fatigue["files"]}, "diperiksa": {}},
                {"sken": spoofing, "status": "jebakan_dibuka",
                 "keputusan": {jebakan["id"]: "aman"}, "diperiksa": {}},
                {"sken": hash_, "status": "langganan", "keputusan": {}, "diperiksa": {}},
            ],
        }
        keluaran = tangkap(
            Logika_Python.feedback_akhir, "P01", 75, "SEDANG", "SPOOFING", hasil, ringkasan
        )
        self.assertIn("Petunjuk digunakan: 2", keluaran)
        self.assertIn("mencocokkan kode file", keluaran)
        self.assertIn("Kategori risiko: SEDANG", keluaran)
        self.assertIn("risiko file", keluaran)
        self.assertIn("1. FATIGUE: Selesai", keluaran)
        self.assertIn("2. SPOOFING: Berakhir karena jebakan terbuka, 1 file tidak diputuskan", keluaran)
        self.assertIn("3. HASH: Selesai lewat langganan", keluaran)
        self.assertIn("jebakan dibuka", keluaran)
        self.assertNotIn("malware_dibuka", keluaran)

    def test_tidak_menulis_semua_tepat_kalau_ada_yang_tidak_diputuskan(self):
        spoofing = self.skenario["SPOOFING"]
        aman = next(f for f in spoofing["files"] if not f["isMalware"])
        hasil = [{"jenis": "SPOOFING", "file": aman["realName"], "pilihan": "aman", "status": "tepat"}]
        ringkasan = {
            "petunjuk": 0,
            "aturan_terlemah": None,
            "kasus": [{"sken": spoofing, "status": "selesai", "keputusan": {aman["id"]: "aman"}}],
        }
        keluaran = tangkap(Logika_Python.feedback_akhir, "P01", 100, "RENDAH", "-", hasil, ringkasan)
        self.assertNotIn("Semua keputusanmu tepat", keluaran)
        self.assertNotIn("berhasil diidentifikasi", keluaran)
        self.assertIn("1 file yang tidak kamu putuskan", keluaran)

    def test_hash_selesai_sisa_file_tidak_dipakai(self):
        hash_ = self.skenario["HASH"]
        aman = next(f for f in hash_["files"] if not f["isMalware"])
        hasil = [{"jenis": "HASH", "file": aman["realName"], "pilihan": "aman", "status": "tepat"}]
        ringkasan = {
            "petunjuk": 0,
            "aturan_terlemah": None,
            "kasus": [{"sken": hash_, "status": "selesai", "keputusan": {aman["id"]: "aman"}}],
        }
        keluaran = tangkap(Logika_Python.feedback_akhir, "P01", 100, "RENDAH", "-", hasil, ringkasan)
        self.assertIn("1. HASH: Selesai, 1 file tidak dipakai", keluaran)
        self.assertNotIn("tidak diputuskan", keluaran)
        self.assertNotIn("tidak kamu putuskan", keluaran)
        self.assertIn("Semua keputusanmu tepat", keluaran)

    def test_hash_jebakan_dibuka_sisa_tetap_tidak_diputuskan(self):
        hash_ = self.skenario["HASH"]
        jebakan = next(f for f in hash_["files"] if f["isMalware"])
        hasil = [{"jenis": "HASH", "file": jebakan["realName"], "pilihan": "aman", "status": "malware_dibuka"}]
        ringkasan = {
            "petunjuk": 0,
            "aturan_terlemah": None,
            "kasus": [{"sken": hash_, "status": "jebakan_dibuka", "keputusan": {jebakan["id"]: "aman"}}],
        }
        keluaran = tangkap(Logika_Python.feedback_akhir, "P01", 80, "SEDANG", "HASH", hasil, ringkasan)
        self.assertIn("1. HASH: Berakhir karena jebakan terbuka, 1 file tidak diputuskan", keluaran)
        self.assertNotIn("tidak dipakai", keluaran)


class TestPanduanDanPilihan(unittest.TestCase):
    def test_pilihan_menu_memanggil_fungsi_yang_benar(self):
        tujuan = {
            "1": "cek_file",
            "2": "cek_link",
            "3": "mulai_simulasi",
            "4": "tampilkan_panduan",
        }
        for angka, nama_benar in tujuan.items():
            dipanggil = []
            tiruan = {nama: (lambda nama=nama: dipanggil.append(nama)) for nama in tujuan.values()}
            with self.subTest(menu=angka), patch.multiple(Logika_Python, **tiruan), \
                    patch("builtins.input", side_effect=[angka, "0"]):
                tangkap(Logika_Python.main)
                self.assertEqual(dipanggil, [nama_benar])

    def test_urutan_menu_dan_panduan(self):
        with patch("builtins.input", side_effect=["0"]):
            menu = tangkap(Logika_Python.pilih_menu)
        self.assertIn(
            "1: Cek File\n2: Cek Link\n3: Mulai Simulasi\n4: Tampilkan Panduan\n0: Keluar\n", menu
        )
        panduan = tangkap(Logika_Python.tampilkan_panduan)
        judul = [baris for baris in panduan.splitlines() if baris.startswith("Menu ")]
        self.assertEqual(judul, ["Menu 1: Cek File", "Menu 2: Cek Link", "Menu 3: Mulai Simulasi"])

    def test_panduan_memakai_angka_dari_konstanta(self):
        angka_palsu = {"PENALTI_MALWARE": 37, "PENALTI_SALAH_HAPUS": 13, "PENALTI_PETUNJUK": 11}
        with patch.multiple(Logika_Python, **angka_palsu):
            keluaran = tangkap(Logika_Python.tampilkan_panduan)
        for nilai in angka_palsu.values():
            self.assertIn(f"-{nilai}", keluaran)
        self.assertIn(f"-{algoritma.PENALTI_MALWARE}", tangkap(Logika_Python.tampilkan_panduan))

    def test_panduan_urutan_kasus_dan_lokasi_log(self):
        keluaran = tangkap(Logika_Python.tampilkan_panduan)
        posisi = [keluaran.index(k) for k in Logika_Python.KATEGORI]
        self.assertEqual(posisi, sorted(posisi))
        self.assertIn("sprint_logic/log/", keluaran)

    def test_minta_pilihan_mengembalikan_huruf_besar(self):
        soal = {"id": "1.1", "situasi": "File: a.pdf", "opsi": Logika_Python.OPSI_PILIHAN}
        with patch("builtins.input", side_effect=["", "x", "c"]):
            buf = StringIO()
            with redirect_stdout(buf):
                hasil = Logika_Python.minta_pilihan(soal)
        self.assertEqual(hasil, "C")
        self.assertIn("Belum ada yang diketik", buf.getvalue())
        self.assertIn("Pilihan itu tidak ada", buf.getvalue())


if __name__ == "__main__":
    unittest.main()
