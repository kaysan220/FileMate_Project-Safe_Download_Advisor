import json
import io
import logging
import os
import sys
import tempfile
import time
import unittest
from email.message import Message
from urllib.error import HTTPError, URLError
from urllib.request import Request
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.common import kiriman  # noqa: E402
from backend.app.virustotal import service  # noqa: E402

HASH = "a" * 64
API_KEY = "test-api-key-not-a-real-secret"


class _FakeResponse:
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
        return self.body[:size]


def _report(sha256=HASH, malicious=2, suspicious=1, harmless=8, undetected=20):
    return json.dumps({
        "data": {
            "id": sha256,
            "type": "file",
            "attributes": {
                "last_analysis_stats": {
                    "malicious": malicious,
                    "suspicious": suspicious,
                    "harmless": harmless,
                    "undetected": undetected,
                }
            },
        }
    }).encode("utf-8")


class TesVirusTotal(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        kiriman.reset_batas_kiriman()
        service.reset_cache()
        service.reset_global_rate_limit()
        self.addCleanup(kiriman.reset_batas_kiriman)
        self.addCleanup(service.reset_cache)
        self.addCleanup(service.reset_global_rate_limit)
        self.app = create_app({
            "TESTING": True,
            "DB_PATH": os.path.join(self.temp.name, "test.db"),
            "SERVE_STATIC": False,
            "VIRUSTOTAL_API_KEY": API_KEY,
            "VIRUSTOTAL_REQUEST_TIMEOUT_DETIK": 5,
            "VIRUSTOTAL_CACHE_TTL_DETIK": 900,
            "VIRUSTOTAL_CACHE_MAKS_ENTRI": 1000,
            "VIRUSTOTAL_LOOKUP_BATAS_PER_IP": 100,
            "VIRUSTOTAL_LOOKUP_JENDELA_DETIK": 60,
            "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT": 100,
            "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI": 1000,
        })
        self.client = self.app.test_client()

    def test_hash_lookup_uses_server_key_and_caches_report(self):
        with mock.patch.object(
            service,
            "_urlopen_no_redirect",
            return_value=_FakeResponse(_report()),
        ) as request:
            response = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH.upper()},
            )
            cached_response = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH},
            )

        self.assertEqual(response.status_code, 200)
        data = response.get_json()["data"]
        self.assertEqual(data["provider"], "virustotal")
        self.assertEqual(data["status"], "available")
        self.assertEqual(data["verdict"], "malicious")
        self.assertEqual(data["counts"]["malicious"], 2)
        self.assertEqual(data["reportUrl"], f"https://www.virustotal.com/gui/file/{HASH}")
        self.assertEqual(cached_response.get_json()["data"], data)
        self.assertEqual(request.call_count, 1)

        outbound_request = request.call_args.args[0]
        outbound_headers = {
            name.lower(): value for name, value in outbound_request.header_items()
        }
        self.assertEqual(outbound_request.get_method(), "GET")
        self.assertEqual(outbound_request.full_url, f"https://www.virustotal.com/api/v3/files/{HASH}")
        self.assertIsNone(outbound_request.data)
        self.assertEqual(outbound_headers["x-apikey"], API_KEY)
        self.assertEqual(request.call_args.kwargs["timeout"], 5)
        self.assertNotIn(API_KEY, response.get_data(as_text=True))

    def test_rejects_malformed_or_extra_request_fields_without_upstream_call(self):
        bad_requests = [
            self.client.post("/api/virustotal/lookup", json={}),
            self.client.post("/api/virustotal/lookup", json={"sha256": 7}),
            self.client.post("/api/virustotal/lookup", json={"sha256": "a" * 63}),
            self.client.post("/api/virustotal/lookup", json={"sha256": "g" * 64}),
            self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH, "file": "not-accepted"},
            ),
            self.client.post(
                "/api/virustotal/lookup",
                data="{",
                content_type="application/json",
            ),
        ]
        self.assertTrue(all(response.status_code == 400 for response in bad_requests))
        with mock.patch.object(service, "_urlopen_no_redirect") as request:
            self.assertEqual(
                self.client.get("/api/virustotal/lookup").status_code,
                405,
            )
        request.assert_not_called()

    def test_returns_unknown_for_not_found_hash(self):
        upstream_error = HTTPError(
            f"https://www.virustotal.com/api/v3/files/{HASH}",
            404,
            "Not Found",
            None,
            io.BytesIO(),
        )
        with mock.patch.object(service, "_urlopen_no_redirect", side_effect=upstream_error):
            response = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]
        self.assertEqual(result["status"], "not_found")
        self.assertEqual(result["verdict"], "unknown")
        self.assertIsNone(result["counts"])
        self.assertIsNone(result["reportUrl"])

    def test_filemate_check_reputation_uses_five_detection_threshold(self):
        for malicious in (0, 4, 5, 61):
            sha256 = f"{malicious:064x}"
            with self.subTest(malicious=malicious):
                with mock.patch.object(
                    service,
                    "_urlopen_no_redirect",
                    return_value=_FakeResponse(
                        _report(sha256=sha256, malicious=malicious, suspicious=0)
                    ),
                ):
                    response = self.client.post(
                        "/api/cek/reputasi-file",
                        json={"sha256": sha256},
                    )

                self.assertEqual(response.status_code, 200)
                result = response.get_json()["data"]
                self.assertEqual(result["terdeteksi"], malicious >= 5)
                self.assertFalse(result["dikenalResmi"])
                self.assertEqual(len(result["sumber"]), 1)
                source = result["sumber"][0]
                self.assertEqual(source["nama"], "VirusTotal")
                self.assertIn(str(malicious), source["hasil"])
                self.assertEqual(
                    source["status"],
                    "bahaya" if malicious >= 5 else "belum",
                )

    def test_filemate_check_not_found_is_unknown_not_safe(self):
        upstream_error = HTTPError(
            f"https://www.virustotal.com/api/v3/files/{HASH}",
            404,
            "Not Found",
            None,
            io.BytesIO(),
        )
        with mock.patch.object(service, "_urlopen_no_redirect", side_effect=upstream_error):
            response = self.client.post(
                "/api/cek/reputasi-file",
                json={"sha256": HASH},
            )

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]
        self.assertFalse(result["terdeteksi"])
        self.assertFalse(result["dikenalResmi"])
        self.assertEqual(result["sumber"][0]["status"], "belum")

    def test_filemate_check_rejects_malformed_hash(self):
        with mock.patch.object(service, "_urlopen_no_redirect") as request:
            response = self.client.post(
                "/api/cek/reputasi-file",
                json={"sha256": "g" * 64},
            )

        self.assertEqual(response.status_code, 400)
        request.assert_not_called()

    def test_filemate_check_maps_unavailable_service_to_503(self):
        with mock.patch.object(
            service,
            "_urlopen_no_redirect",
            side_effect=URLError(TimeoutError()),
        ):
            response = self.client.post(
                "/api/cek/reputasi-file",
                json={"sha256": HASH},
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["status"], "error")

    def test_filemate_check_maps_missing_api_key_to_503_without_upstream_call(self):
        self.app.config["VIRUSTOTAL_API_KEY"] = ""
        with mock.patch.object(service, "_urlopen_no_redirect") as request:
            response = self.client.post(
                "/api/cek/reputasi-file",
                json={"sha256": HASH},
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["status"], "error")
        request.assert_not_called()

    def test_maps_upstream_quota_and_network_failures_without_leaking_details(self):
        headers = Message()
        headers["Retry-After"] = "75"
        rate_limit = HTTPError(
            f"https://www.virustotal.com/api/v3/files/{HASH}",
            429,
            "Too Many Requests",
            headers,
            io.BytesIO(),
        )
        with mock.patch.object(service, "_urlopen_no_redirect", side_effect=rate_limit):
            limited = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})
        limited_data = limited.get_json()["data"]
        self.assertEqual(limited_data["status"], "unavailable")
        self.assertEqual(limited_data["verdict"], "unknown")
        self.assertIsNone(limited_data["counts"])
        self.assertEqual(limited_data["errorCode"], "upstream_rate_limited")
        self.assertEqual(limited_data["retryAfterSeconds"], 75)
        self.assertNotIn(API_KEY, limited.get_data(as_text=True))

        service.reset_cache()
        with mock.patch.object(service, "_urlopen_no_redirect", side_effect=URLError(TimeoutError())):
            unavailable = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})
        self.assertEqual(unavailable.get_json()["data"]["status"], "unavailable")
        self.assertEqual(
            unavailable.get_json()["data"]["errorCode"],
            "upstream_timeout_or_network_error",
        )

    def test_upstream_server_error_does_not_expose_key_in_response_or_logs(self):
        error = HTTPError(
            f"https://www.virustotal.com/api/v3/files/{HASH}",
            500,
            f"upstream failure containing {API_KEY}",
            None,
            io.BytesIO(API_KEY.encode("ascii")),
        )
        log_output = io.StringIO()
        handler = logging.StreamHandler(log_output)
        logger = logging.getLogger()
        logger.addHandler(handler)
        try:
            with mock.patch.object(service, "_urlopen_no_redirect", side_effect=error):
                response = self.client.post(
                    "/api/virustotal/lookup",
                    json={"sha256": HASH},
                )
        finally:
            logger.removeHandler(handler)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["data"]["status"], "unavailable")
        self.assertEqual(response.get_json()["data"]["errorCode"], "upstream_http_error")
        self.assertNotIn(API_KEY, response.get_data(as_text=True))
        self.assertNotIn(API_KEY, log_output.getvalue())

    def test_server_api_key_is_absent_from_frontend_html_and_javascript(self):
        for root, _, filenames in os.walk(os.path.join(ROOT, "page")):
            for filename in filenames:
                if filename.lower().endswith((".html", ".js")):
                    path = os.path.join(root, filename)
                    with open(path, encoding="utf-8") as source:
                        self.assertNotIn(API_KEY, source.read(), path)
        for root, _, filenames in os.walk(os.path.join(ROOT, "tampilan")):
            for filename in filenames:
                if filename.lower().endswith((".html", ".js")):
                    path = os.path.join(root, filename)
                    with open(path, encoding="utf-8") as source:
                        self.assertNotIn(API_KEY, source.read(), path)

    def test_missing_api_key_does_not_make_an_upstream_request(self):
        self.app.config["VIRUSTOTAL_API_KEY"] = ""
        with mock.patch.object(service, "_urlopen_no_redirect") as request:
            response = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})

        self.assertEqual(response.status_code, 200)
        result = response.get_json()["data"]
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["errorCode"], "not_configured")
        self.assertEqual(result["verdict"], "unknown")
        self.assertIsNone(result["counts"])
        request.assert_not_called()

    def test_cache_expires_and_does_not_cache_unavailable_results(self):
        self.app.config["VIRUSTOTAL_CACHE_TTL_DETIK"] = 10
        with self.app.app_context():
            with mock.patch.object(
                service.time,
                "monotonic",
                side_effect=[100.0, 100.0, 100.0, 111.0, 111.0, 111.0],
            ):
                with mock.patch.object(
                    service,
                    "_urlopen_no_redirect",
                    side_effect=[
                        _FakeResponse(_report()),
                        _FakeResponse(_report(malicious=0, suspicious=0)),
                    ],
                ) as request:
                    first = service.lookup_hash(HASH)
                    second = service.lookup_hash(HASH)

        self.assertEqual(first["verdict"], "malicious")
        self.assertEqual(second["verdict"], "no_detections")
        self.assertEqual(request.call_count, 2)

        service.reset_cache()
        with self.app.app_context():
            with mock.patch.object(
                service,
                "_urlopen_no_redirect",
                return_value=_FakeResponse(b"not-json"),
            ) as request:
                service.lookup_hash(HASH)
                service.lookup_hash(HASH)
        self.assertEqual(request.call_count, 2)

    def test_local_rate_limit_applies_even_to_cached_lookups(self):
        self.app.config["VIRUSTOTAL_LOOKUP_BATAS_PER_IP"] = 1
        with mock.patch.object(
            service,
            "_urlopen_no_redirect",
            return_value=_FakeResponse(_report()),
        ) as request:
            first = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})
            second = self.client.post("/api/virustotal/lookup", json={"sha256": HASH})

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(second.get_json()["status"], "error")
        self.assertEqual(request.call_count, 1)

    def test_global_rate_limit_caps_cache_misses_across_ips_but_not_cache_hits(self):
        self.app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT"] = 1
        hash_b = "b" * 64
        with mock.patch.object(
            service,
            "_urlopen_no_redirect",
            return_value=_FakeResponse(_report()),
        ) as request:
            first = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH},
                environ_overrides={"REMOTE_ADDR": "198.51.100.1"},
            )
            distinct_hash = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": hash_b},
                environ_overrides={"REMOTE_ADDR": "198.51.100.2"},
            )
            cached = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH},
                environ_overrides={"REMOTE_ADDR": "198.51.100.2"},
            )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(distinct_hash.status_code, 429)
        self.assertEqual(cached.status_code, 200)
        self.assertEqual(request.call_count, 1)

    def test_global_daily_limit_caps_distinct_provider_lookups(self):
        self.app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI"] = 1
        hash_b = "b" * 64
        with mock.patch.object(
            service,
            "_urlopen_no_redirect",
            return_value=_FakeResponse(_report()),
        ) as request:
            first = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": HASH},
                environ_overrides={"REMOTE_ADDR": "198.51.100.1"},
            )
            second = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": hash_b},
                environ_overrides={"REMOTE_ADDR": "198.51.100.2"},
            )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(request.call_count, 1)

    def test_virustotal_cleanup_preserves_longer_score_window(self):
        score_key = ("skor", "198.51.100.9")
        old_timestamps = [time.monotonic() - 120] * 5
        kiriman._riwayat[score_key] = old_timestamps
        kiriman._jendela_por_kunci[score_key] = 10 * 60

        with mock.patch.object(kiriman, "_MAKS_KUNCI", 0):
            response = self.client.post(
                "/api/virustotal/lookup",
                json={"sha256": "invalid"},
            )

        self.assertEqual(response.status_code, 400)
        with self.app.test_request_context(
            "/",
            environ_overrides={"REMOTE_ADDR": "198.51.100.9"},
        ):
            with self.assertRaises(kiriman.KirimanError):
                kiriman.cek_batas_kiriman("skor", batas=5, jendela=10 * 60)

    def test_upstream_redirects_are_not_followed_with_the_api_key(self):
        handler = service._NoRedirectHandler()
        request = Request(f"https://www.virustotal.com/api/v3/files/{HASH}")

        redirected = handler.redirect_request(
            request,
            None,
            302,
            "Found",
            {},
            "https://attacker.invalid/collect",
        )

        self.assertIsNone(redirected)


if __name__ == "__main__":
    unittest.main()
