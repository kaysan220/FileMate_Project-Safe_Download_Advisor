import os
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.cek_link import routes as cek_link_routes  # noqa: E402
from backend.app.common import kiriman  # noqa: E402
from backend.app.log_kejadian import jumlah_cek_30_hari  # noqa: E402


class TesReputasiLink(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        kiriman.reset_batas_kiriman()
        self.addCleanup(kiriman.reset_batas_kiriman)
        self.db_path = os.path.join(self.temp.name, "link-test.db")
        self.app = create_app({
            "TESTING": True,
            "DB_PATH": self.db_path,
            "SERVE_STATIC": False,
        })
        self.client = self.app.test_client()

    @staticmethod
    def _umur(umur_hari):
        return {
            "umurHari": umur_hari,
            "terdaftar": "2026-12-23" if umur_hari is not None else None,
            "status": "ok" if umur_hari is not None else "belum_bisa_dibuktikan",
        }

    def _post(self, dilaporkan=False, umur_hari=3000, host="contoh.example", path="/masuk"):
        with (
            mock.patch.object(cek_link_routes, "cek_dilaporkan", return_value=dilaporkan),
            mock.patch.object(
                cek_link_routes,
                "cari_umur_domain",
                return_value=self._umur(umur_hari),
            ) as cari_umur,
        ):
            response = self.client.post(
                "/api/cek/reputasi-link",
                json={"host": host, "path": path},
            )
        return response, cari_umur

    def test_listed_unlisted_and_missing_feed_are_distinct(self):
        expected = (
            (True, "bahaya", "Tercatat di daftar phishing."),
            (False, "belum", "Belum tercatat."),
            (None, "belum", "Daftar belum tersedia."),
        )
        for dilaporkan, status, hasil in expected:
            with self.subTest(dilaporkan=dilaporkan):
                response, _ = self._post(dilaporkan=dilaporkan)
                self.assertEqual(response.status_code, 200)
                data = response.get_json()["data"]
                self.assertEqual(data["dilaporkan"], dilaporkan is True)
                self.assertEqual(data["sumber"][0]["status"], status)
                self.assertEqual(data["sumber"][0]["hasil"], hasil)

    def test_domain_age_thresholds_match_link_risk_rule(self):
        for umur_hari, status in (
            (3, "bahaya"),
            (29, "bahaya"),
            (30, "aman"),
            (3000, "aman"),
        ):
            with self.subTest(umur_hari=umur_hari):
                response, _ = self._post(umur_hari=umur_hari)
                self.assertEqual(response.status_code, 200)
                data = response.get_json()["data"]
                self.assertEqual(data["umurHari"], umur_hari)
                self.assertEqual(data["sumber"][1]["status"], status)
                self.assertIn("2026-12-23", data["umurKet"])

    def test_unknown_domain_age_has_a_reason_and_unknown_status(self):
        response, _ = self._post(umur_hari=None)

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertIsNone(data["umurHari"])
        self.assertEqual(data["sumber"][1]["status"], "belum")
        self.assertIn("tidak dapat dipastikan", data["umurKet"])

    def test_both_reputation_sources_unavailable_returns_503(self):
        with (
            mock.patch.object(cek_link_routes, "cek_dilaporkan", return_value=None),
            mock.patch.object(
                cek_link_routes,
                "cari_umur_domain",
                return_value=self._umur(None),
            ),
        ):
            response = self.client.post(
                "/api/cek/reputasi-link",
                json={"host": "contoh.example", "path": "/"},
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.get_json()["message"],
            "Layanan reputasi belum tersedia.",
        )

    def test_invalid_request_shapes_and_fields_return_400(self):
        invalid = (
            {"host": "", "path": "/"},
            {"host": "x" * 254, "path": "/"},
            {"host": "contoh.example/path", "path": "/"},
            {"host": "contoh@example", "path": "/"},
            {"host": "contoh?example", "path": "/"},
            {"host": "contoh#example", "path": "/"},
            {"host": "contoh example", "path": "/"},
            {"host": "contoh\t.example", "path": "/"},
            {"host": "contoh\u0085.example", "path": "/"},
            {"host": "contoh.example", "path": "/a?b"},
            {"host": "contoh.example", "path": "/a#b"},
            {"host": "contoh.example", "path": "/", "extra": True},
            {"host": 4, "path": "/"},
            {"host": "contoh.example", "path": 4},
            ["contoh.example", "/"],
        )
        with (
            mock.patch.object(cek_link_routes, "cek_batas_kiriman"),
            mock.patch.object(cek_link_routes, "cek_dilaporkan") as cek_daftar,
            mock.patch.object(cek_link_routes, "cari_umur_domain") as cari_umur,
        ):
            for body in invalid:
                with self.subTest(body=body):
                    response = self.client.post(
                        "/api/cek/reputasi-link",
                        json=body,
                    )
                    self.assertEqual(response.status_code, 400)
            cek_daftar.assert_not_called()
            cari_umur.assert_not_called()

    def test_rate_limit_is_ten_requests_per_ip_per_minute(self):
        with (
            mock.patch.object(cek_link_routes, "cek_dilaporkan", return_value=False),
            mock.patch.object(
                cek_link_routes,
                "cari_umur_domain",
                return_value=self._umur(3000),
            ),
        ):
            responses = [
                self.client.post(
                    "/api/cek/reputasi-link",
                    json={"host": "contoh.example", "path": "/"},
                )
                for _ in range(11)
            ]

        self.assertTrue(all(response.status_code == 200 for response in responses[:10]))
        self.assertEqual(responses[10].status_code, 429)

    def test_full_age_lookup_slots_return_immediately_with_unknown_age(self):
        self.assertTrue(cek_link_routes._slot_umur_domain.acquire(blocking=False))
        self.assertTrue(cek_link_routes._slot_umur_domain.acquire(blocking=False))
        try:
            with (
                mock.patch.object(cek_link_routes, "cek_dilaporkan", return_value=False),
                mock.patch.object(cek_link_routes, "cari_umur_domain") as cari_umur,
            ):
                response = self.client.post(
                    "/api/cek/reputasi-link",
                    json={"host": "contoh.example", "path": "/"},
                )
            self.assertEqual(response.status_code, 200)
            data = response.get_json()["data"]
            self.assertIsNone(data["umurHari"])
            self.assertEqual(data["umurKet"], "Pencarian umur domain sedang sibuk")
            cari_umur.assert_not_called()
        finally:
            cek_link_routes._slot_umur_domain.release()
            cek_link_routes._slot_umur_domain.release()

    def test_link_logs_never_store_host_or_path_or_increment_file_check_count(self):
        host = "private-host.example"
        path = "/private/path-token"
        with self.app.app_context():
            sebelum = jumlah_cek_30_hari()
        response, _ = self._post(dilaporkan=True, host=host, path=path)
        with self.app.app_context():
            sesudah = jumlah_cek_30_hari()

        with sqlite3.connect(self.db_path) as connection:
            logs = connection.execute(
                "SELECT ringkas FROM log_kejadian WHERE jenis = 'cek'"
            ).fetchall()
        log_text = "\n".join(row[0] for row in logs)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Cek link: tercatat", log_text)
        self.assertNotIn(host, log_text)
        self.assertNotIn(path, log_text)
        self.assertEqual(sesudah, sebelum)


if __name__ == "__main__":
    unittest.main()
