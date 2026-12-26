"""Tes unit offline untuk modul daftar phishing lokal dan skrip pembaruannya."""
import io
import json
import logging
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from urllib.error import HTTPError, URLError
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend import perbarui_daftar_phishing as pembaru  # noqa: E402
from backend.app.cek_link import daftar_phishing  # noqa: E402

AUTH_KEY_PALSU = "kunci-rahasia-urlhaus-contoh-999"

CONTOH_OPENPHISH = (
    "https://phishing-bank.example/login\n"
    "https://github.com/penyerang/alat-palsu/releases/download/v1/setup.exe\n"
    "https://drive.google.com/file/d/12345jahat/view\n"
)

CONTOH_URLHAUS_CSV = (
    "# URLhaus recent CSV\n"
    '# id,dateadded,url,url_status,last_online,threat,tags,urlhaus_link,reporter\n'
    '"101","2026-12-26 01:00:00","http://malware-unduh.example/file.exe","online","","malware_download","","","pelapor"\n'
    '"102","2026-12-26 01:05:00","https://cdn.discordapp.com/attachments/1/2/jahat.zip","online","","malware_download","","","pelapor"\n'
)


class _ResponPalsu:
    def __init__(self, body, status=200):
        self.body = body
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def getcode(self):
        return self.status

    def read(self, size=-1):
        return self.body if size < 0 else self.body[:size]


class TesDaftarPhishing(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.feed_dir = os.path.join(self.temp.name, "feed")
        os.makedirs(self.feed_dir, exist_ok=True)
        daftar_phishing.reset_cache()
        self.addCleanup(daftar_phishing.reset_cache)
        patcher = mock.patch.object(daftar_phishing, "FEED_DIR", self.feed_dir)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _tulis_feed(self, nama_file, isi):
        jalur = os.path.join(self.feed_dir, nama_file)
        with open(jalur, "w", encoding="utf-8") as f:
            f.write(isi)
        return jalur

    def test_daftar_belum_ada_mengembalikan_none(self):
        self.assertIsNone(daftar_phishing.cek_dilaporkan("contoh.com", "/"))

    def test_host_cocok_dan_tidak_cocok(self):
        self._tulis_feed(daftar_phishing.FILE_OPENPHISH, CONTOH_OPENPHISH)
        self._tulis_feed(daftar_phishing.FILE_URLHAUS, CONTOH_URLHAUS_CSV)

        self.assertTrue(daftar_phishing.cek_dilaporkan("PHISHING-BANK.EXAMPLE.", "/halaman-lain"))
        self.assertTrue(daftar_phishing.cek_dilaporkan("malware-unduh.example", "/"))
        self.assertFalse(daftar_phishing.cek_dilaporkan("situs-aman.example", "/"))

    def test_situs_besar_github_wajib_cocok_host_dan_path(self):
        self._tulis_feed(daftar_phishing.FILE_OPENPHISH, CONTOH_OPENPHISH)
        self._tulis_feed(daftar_phishing.FILE_URLHAUS, CONTOH_URLHAUS_CSV)

        # Path berbeda di github.com harus False.
        self.assertFalse(
            daftar_phishing.cek_dilaporkan("github.com", "/pengguna-baik/proyek-resmi")
        )
        # Path sama persis di github.com harus True.
        self.assertTrue(
            daftar_phishing.cek_dilaporkan(
                "GitHub.com", "/penyerang/alat-palsu/releases/download/v1/setup.exe"
            )
        )
        # Situs besar lain (drive.google.com, cdn.discordapp.com).
        self.assertFalse(daftar_phishing.cek_dilaporkan("drive.google.com", "/file/d/aman/view"))
        self.assertTrue(daftar_phishing.cek_dilaporkan("drive.google.com", "/file/d/12345jahat/view"))
        self.assertFalse(
            daftar_phishing.cek_dilaporkan("cdn.discordapp.com", "/attachments/9/9/aman.png")
        )
        self.assertTrue(
            daftar_phishing.cek_dilaporkan("cdn.discordapp.com", "/attachments/1/2/jahat.zip")
        )

    def test_baca_ulang_otomatis_saat_waktu_ubah_file_berganti(self):
        jalur = self._tulis_feed(daftar_phishing.FILE_OPENPHISH, "https://lama.example/a\n")
        self.assertTrue(daftar_phishing.cek_dilaporkan("lama.example", "/"))
        self.assertFalse(daftar_phishing.cek_dilaporkan("baru.example", "/"))

        # Tulis isi baru dan ubah mtime agar pasti berbeda.
        self._tulis_feed(daftar_phishing.FILE_OPENPHISH, "https://baru.example/b\n")
        st = os.stat(jalur)
        os.utime(jalur, ns=(st.st_atime_ns, st.st_mtime_ns + 5_000_000_000))

        self.assertFalse(daftar_phishing.cek_dilaporkan("lama.example", "/"))
        self.assertTrue(daftar_phishing.cek_dilaporkan("baru.example", "/"))

    def test_unduhan_kosong_tidak_menimpa_file_lama(self):
        isi_lama = "https://lama-terjaga.example/login\n"
        jalur = self._tulis_feed(pembaru.FILE_OPENPHISH, isi_lama)

        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, {"URLHAUS_AUTH_KEY": ""}), \
             mock.patch.object(pembaru, "_buka_url", return_value=_ResponPalsu(b"")), \
             redirect_stdout(out), redirect_stderr(err):
            kode = pembaru.perbarui_semua(self.feed_dir)

        self.assertNotEqual(kode, 0)
        with open(jalur, "r", encoding="utf-8") as f:
            self.assertEqual(f.read(), isi_lama)

    def test_satu_sumber_gagal_tidak_membatalkan_sumber_lain_dan_auth_key_tidak_bocor(self):
        def palsu_buka(req, timeout):
            if "urlhaus-api.abuse.ch" in req.full_url:
                raise URLError(f"gagal mengakses {req.full_url} dengan {AUTH_KEY_PALSU}")
            if req.full_url == pembaru.URL_OPENPHISH:
                return _ResponPalsu(CONTOH_OPENPHISH.encode("utf-8"))
            raise AssertionError("URL tidak dikenal")

        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, {"URLHAUS_AUTH_KEY": AUTH_KEY_PALSU}), \
             mock.patch.object(pembaru, "_buka_url", side_effect=palsu_buka), \
             redirect_stdout(out), redirect_stderr(err):
            kode = pembaru.perbarui_semua(self.feed_dir)

        # Ada satu sumber gagal -> kode keluar bukan 0, tetapi OpenPhish tetap tersimpan.
        self.assertNotEqual(kode, 0)
        jalur_op = os.path.join(self.feed_dir, pembaru.FILE_OPENPHISH)
        self.assertTrue(os.path.isfile(jalur_op))
        with open(os.path.join(self.feed_dir, pembaru.FILE_WAKTU), "r", encoding="utf-8") as f:
            waktu = json.load(f)
        self.assertIn("openphish", waktu)
        self.assertNotIn("urlhaus", waktu)

        # Auth-Key tidak boleh muncul di stdout maupun stderr.
        gabungan_output = out.getvalue() + err.getvalue()
        self.assertNotIn(AUTH_KEY_PALSU, gabungan_output)
        self.assertNotIn("urlhaus-api.abuse.ch", gabungan_output)

    def test_auth_key_tidak_bocor_saat_http_error(self):
        def palsu_buka(req, timeout):
            if "urlhaus-api.abuse.ch" in req.full_url:
                raise HTTPError(
                    req.full_url,
                    403,
                    f"Forbidden {AUTH_KEY_PALSU}",
                    None,
                    io.BytesIO(AUTH_KEY_PALSU.encode("ascii")),
                )
            return _ResponPalsu(CONTOH_OPENPHISH.encode("utf-8"))

        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, {"URLHAUS_AUTH_KEY": AUTH_KEY_PALSU}), \
             mock.patch.object(pembaru, "_buka_url", side_effect=palsu_buka), \
             redirect_stdout(out), redirect_stderr(err):
            kode = pembaru.perbarui_semua(self.feed_dir)

        self.assertNotEqual(kode, 0)
        gabungan = out.getvalue() + err.getvalue()
        self.assertNotIn(AUTH_KEY_PALSU, gabungan)

    def test_pembaruan_kedua_sumber_berhasil_dan_simpan_waktu(self):
        def palsu_buka(req, timeout):
            if req.full_url == pembaru.URL_URLHAUS_TEMPLATE.format(AUTH_KEY_PALSU):
                return _ResponPalsu(CONTOH_URLHAUS_CSV.encode("utf-8"))
            if req.full_url == pembaru.URL_OPENPHISH:
                return _ResponPalsu(CONTOH_OPENPHISH.encode("utf-8"))
            raise AssertionError("URL tidak dikenal")

        out, err = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, {"URLHAUS_AUTH_KEY": AUTH_KEY_PALSU}), \
             mock.patch.object(pembaru, "_buka_url", side_effect=palsu_buka), \
             redirect_stdout(out), redirect_stderr(err):
            kode = pembaru.perbarui_semua(self.feed_dir)

        self.assertEqual(kode, 0)
        self.assertNotIn(AUTH_KEY_PALSU, out.getvalue() + err.getvalue())
        with open(os.path.join(self.feed_dir, pembaru.FILE_WAKTU), "r", encoding="utf-8") as f:
            waktu = json.load(f)
        self.assertIn("urlhaus", waktu)
        self.assertIn("openphish", waktu)

        # Pastikan daftar yang baru diunduh langsung bisa dicocokkan.
        self.assertTrue(daftar_phishing.cek_dilaporkan("malware-unduh.example", "/"))
        self.assertTrue(daftar_phishing.cek_dilaporkan("phishing-bank.example", "/"))

    def test_host_dan_path_tidak_dicatat_di_log(self):
        self._tulis_feed(daftar_phishing.FILE_OPENPHISH, CONTOH_OPENPHISH)
        host_rahasia = "privat-cek.example"
        path_rahasia = "/rahasia-pengguna"

        penampung = io.StringIO()
        handler = logging.StreamHandler(penampung)
        logger = logging.getLogger()
        logger.addHandler(handler)
        try:
            daftar_phishing.cek_dilaporkan(host_rahasia, path_rahasia)
        finally:
            logger.removeHandler(handler)

        isi_log = penampung.getvalue()
        self.assertNotIn(host_rahasia, isi_log)
        self.assertNotIn(path_rahasia, isi_log)


if __name__ == "__main__":
    unittest.main()
