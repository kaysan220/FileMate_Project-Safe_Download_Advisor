"""Tes unit offline untuk modul pencarian umur domain berbasis RDAP."""
import io
import json
import logging
import os
import sys
import unittest
from datetime import datetime, timezone
from email.message import Message
from urllib.error import HTTPError, URLError
from urllib.request import Request
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app.cek_link import umur_domain  # noqa: E402

BOOTSTRAP_TIRUAN = {
    "version": "1.0",
    "services": [
        [["com", "net"], ["https://rdap.verisign.com/com/v1/"]],
        [["id"], ["https://rdap.pandi.id/rdap/"]],
        [["org"], ["http://tidak-aman.example/rdap/"]],
    ],
}


class _ResponPalsu:
    def __init__(self, body, status=200, headers=None):
        self.body = body
        self.status = status
        self.headers = headers or Message()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def getcode(self):
        return self.status

    def read(self, size=-1):
        return self.body if size < 0 else self.body[:size]


def _json_bytes(objek):
    return json.dumps(objek).encode("utf-8")


def _dokumen_rdap(tanggal_daftar="2020-01-10T00:00:00Z"):
    return {
        "objectClassName": "domain",
        "events": [
            {"eventAction": "last changed", "eventDate": "2025-01-01T00:00:00Z"},
            {"eventAction": "registration", "eventDate": tanggal_daftar},
        ],
    }


class TesUmurDomain(unittest.TestCase):
    def setUp(self):
        umur_domain.reset_cache()
        self.addCleanup(umur_domain.reset_cache)
        self.waktu_tetap = datetime(2026, 12, 26, 12, 0, 0, tzinfo=timezone.utc)

    def test_domain_normal_mengembalikan_umur_dan_tanggal(self):
        url_dipanggil = []

        def palsu_buka(req, timeout, host_diizinkan):
            url_dipanggil.append((req.full_url, timeout))
            if req.full_url == umur_domain._IANA_BOOTSTRAP_URL:
                return _ResponPalsu(_json_bytes(BOOTSTRAP_TIRUAN))
            if req.full_url == "https://rdap.verisign.com/com/v1/domain/contoh.com":
                return _ResponPalsu(_json_bytes(_dokumen_rdap("2026-12-16T00:00:00Z")))
            raise AssertionError(f"URL tidak diharapkan: {req.full_url}")

        with mock.patch.object(umur_domain, "_buka_url", side_effect=palsu_buka), \
             mock.patch.object(umur_domain, "_sekarang_utc", return_value=self.waktu_tetap):
            hasil = umur_domain.cari_umur_domain("www.contoh.com")

        self.assertEqual(
            hasil,
            {"umurHari": 10, "terdaftar": "2026-12-16", "status": "ok"},
        )
        self.assertEqual(len(url_dipanggil), 2)
        self.assertEqual(url_dipanggil[1][0], "https://rdap.verisign.com/com/v1/domain/contoh.com")
        self.assertEqual(url_dipanggil[1][1], 3)

    def test_subdomain_co_id_mengambil_domain_utama(self):
        url_dipanggil = []

        def palsu_buka(req, timeout, host_diizinkan):
            url_dipanggil.append(req.full_url)
            if req.full_url == umur_domain._IANA_BOOTSTRAP_URL:
                return _ResponPalsu(_json_bytes(BOOTSTRAP_TIRUAN))
            if req.full_url == "https://rdap.pandi.id/rdap/domain/contoh.co.id":
                return _ResponPalsu(_json_bytes(_dokumen_rdap("2024-12-26T00:00:00Z")))
            raise AssertionError(f"URL tidak diharapkan: {req.full_url}")

        with mock.patch.object(umur_domain, "_buka_url", side_effect=palsu_buka), \
             mock.patch.object(umur_domain, "_sekarang_utc", return_value=self.waktu_tetap):
            hasil = umur_domain.cari_umur_domain("login.akun.contoh.co.id")

        self.assertEqual(hasil["status"], "ok")
        self.assertEqual(hasil["terdaftar"], "2024-12-26")
        self.assertEqual(hasil["umurHari"], 730)
        self.assertIn("https://rdap.pandi.id/rdap/domain/contoh.co.id", url_dipanggil)

    def test_ip_localhost_internal_dan_hosting_bersama_ditolak_tanpa_jaringan(self):
        host_ditolak = [
            "127.0.0.1",
            "192.168.1.10",
            "::1",
            "[::1]",
            "localhost",
            "sub.localhost",
            "server.local",
            "db.internal",
            "toko.example",
            "co.id",
            "https://google.com",
            "contoh.com/path",
            "",
            None,
            12345,
            "user.github.io",
            "promo.web.app",
            "berita.blogspot.com",
            "aplikasi.vercel.app",
        ]
        with mock.patch.object(umur_domain, "_buka_url") as m_buka:
            for host in host_ditolak:
                with self.subTest(host=host):
                    hasil = umur_domain.cari_umur_domain(host)
                    self.assertEqual(
                        hasil,
                        {
                            "umurHari": None,
                            "terdaftar": None,
                            "status": "belum_bisa_dibuktikan",
                        },
                    )
        m_buka.assert_not_called()

    def test_domain_example_menghasilkan_none_bukan_nol(self):
        with mock.patch.object(umur_domain, "_buka_url") as m_buka:
            hasil = umur_domain.cari_umur_domain("toko.example")

        self.assertIsNone(hasil["umurHari"])
        self.assertIsNone(hasil["terdaftar"])
        self.assertEqual(hasil["status"], "belum_bisa_dibuktikan")
        m_buka.assert_not_called()

    def test_layanan_mati_atau_timeout_tidak_melempar_error(self):
        with mock.patch.object(
            umur_domain,
            "_buka_url",
            side_effect=URLError(TimeoutError("waktu habis")),
        ):
            hasil = umur_domain.cari_umur_domain("contoh.com")

        self.assertEqual(
            hasil,
            {"umurHari": None, "terdaftar": None, "status": "belum_bisa_dibuktikan"},
        )

    def test_redirect_ke_host_asing_dan_http_ditolak(self):
        host_iana = frozenset({"rdap.verisign.com", "rdap.pandi.id"})
        handler = umur_domain._RedirectIanaHandler(host_iana)
        req = Request("https://rdap.verisign.com/com/v1/domain/contoh.com")

        ke_asing = handler.redirect_request(
            req, None, 302, "Found", {}, "https://penyerang.com/rdap/domain/contoh.com"
        )
        ke_http = handler.redirect_request(
            req, None, 302, "Found", {}, "http://rdap.pandi.id/rdap/domain/contoh.com"
        )
        ke_iana = handler.redirect_request(
            req, None, 302, "Found", {}, "https://rdap.pandi.id/rdap/domain/contoh.com"
        )

        self.assertIsNone(ke_asing)
        self.assertIsNone(ke_http)
        self.assertIsNotNone(ke_iana)

        # Pastikan error redirect (302 tidak diikuti) berakhir belum_bisa_dibuktikan.
        def palsu_redirect_gagal(req_masuk, timeout, host_diizinkan):
            if req_masuk.full_url == umur_domain._IANA_BOOTSTRAP_URL:
                return _ResponPalsu(_json_bytes(BOOTSTRAP_TIRUAN))
            raise HTTPError(req_masuk.full_url, 302, "Found", None, io.BytesIO())

        with mock.patch.object(umur_domain, "_buka_url", side_effect=palsu_redirect_gagal):
            hasil = umur_domain.cari_umur_domain("contoh.com")
        self.assertEqual(hasil["status"], "belum_bisa_dibuktikan")
        self.assertIsNone(hasil["umurHari"])

    def test_tanggal_rusak_dan_masa_depan_ditolak(self):
        for tanggal in ("bukan-tanggal", "", "2099-01-01T00:00:00Z", None):
            umur_domain.reset_cache()
            with self.subTest(tanggal=tanggal):
                def palsu_buka(req, timeout, host_diizinkan, tgl=tanggal):
                    if req.full_url == umur_domain._IANA_BOOTSTRAP_URL:
                        return _ResponPalsu(_json_bytes(BOOTSTRAP_TIRUAN))
                    return _ResponPalsu(_json_bytes(_dokumen_rdap(tgl)))

                with mock.patch.object(umur_domain, "_buka_url", side_effect=palsu_buka), \
                     mock.patch.object(umur_domain, "_sekarang_utc", return_value=self.waktu_tetap):
                    hasil = umur_domain.cari_umur_domain("contoh.com")

                self.assertEqual(hasil["status"], "belum_bisa_dibuktikan")
                self.assertIsNone(hasil["umurHari"])
                self.assertIsNone(hasil["terdaftar"])

    def test_cache_memori_dan_kedaluwarsa_satu_hari(self):
        panggilan_rdap = 0

        def palsu_buka(req, timeout, host_diizinkan):
            nonlocal panggilan_rdap
            if req.full_url == umur_domain._IANA_BOOTSTRAP_URL:
                return _ResponPalsu(_json_bytes(BOOTSTRAP_TIRUAN))
            panggilan_rdap += 1
            return _ResponPalsu(_json_bytes(_dokumen_rdap("2026-12-20T00:00:00Z")))

        waktu_mono = [1000.0]
        with mock.patch.object(umur_domain, "_buka_url", side_effect=palsu_buka), \
             mock.patch.object(umur_domain, "_sekarang_utc", return_value=self.waktu_tetap), \
             mock.patch.object(umur_domain.time, "monotonic", side_effect=lambda: waktu_mono[0]):
            pertama = umur_domain.cari_umur_domain("a.contoh.com")
            kedua = umur_domain.cari_umur_domain("b.contoh.com")
            self.assertEqual(pertama, kedua)
            self.assertEqual(panggilan_rdap, 1)

            # Lewati batas 1 hari -> harus mengambil ulang.
            waktu_mono[0] += umur_domain._CACHE_TTL_DETIK + 1
            ketiga = umur_domain.cari_umur_domain("contoh.com")
            self.assertEqual(ketiga["status"], "ok")
            self.assertEqual(panggilan_rdap, 2)

    def test_host_pengguna_tidak_dicatat_di_log(self):
        host_rahasia = "privat-pengguna.contoh.com"
        penampung_log = io.StringIO()
        handler = logging.StreamHandler(penampung_log)
        logger = logging.getLogger()
        logger.addHandler(handler)
        try:
            with mock.patch.object(
                umur_domain,
                "_buka_url",
                side_effect=URLError("gagal"),
            ):
                umur_domain.cari_umur_domain(host_rahasia)
        finally:
            logger.removeHandler(handler)

        self.assertNotIn(host_rahasia, penampung_log.getvalue())


if __name__ == "__main__":
    unittest.main()
