import io
import hashlib
import logging
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.simulation import linux_utils  # noqa: E402
from backend.app.simulation import service  # noqa: E402


class TesEndpointUtilitasSimulasi(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.dummy_dir = os.path.join(self.temp.name, "dummy_files")
        os.mkdir(self.dummy_dir)
        self.filename = "sample.txt"
        self.payload = b"FileMate simulation utility regression fixture\n"
        with open(os.path.join(self.dummy_dir, self.filename), "wb") as file:
            file.write(self.payload)

        patcher = mock.patch.object(linux_utils, "DUMMY_DIR", self.dummy_dir)
        patcher.start()
        self.addCleanup(patcher.stop)

        self.app = create_app({
            "TESTING": True,
            "DB_PATH": os.path.join(self.temp.name, "test.db"),
            "SERVE_STATIC": False,
        })
        self.client = self.app.test_client()

    def test_error_start_mencatat_traceback_tanpa_data_sensitif(self):
        player_name = "PLAYER_NAME_SENTINEL"
        cookie = "COOKIE_VALUE_SENTINEL"
        password = "PASSWORD_VALUE_SENTINEL"
        api_key = "API_KEY_VALUE_SENTINEL"
        self.app.config["VIRUSTOTAL_API_KEY"] = api_key
        self.app.config["PROPAGATE_EXCEPTIONS"] = False

        log_output = io.StringIO()
        handler = logging.StreamHandler(log_output)
        handler.setFormatter(logging.Formatter("%(message)s"))
        self.app.logger.addHandler(handler)
        self.addCleanup(self.app.logger.removeHandler, handler)
        self.client.set_cookie("session", cookie)

        with mock.patch.object(
            service,
            "mulai_sesi",
            side_effect=RuntimeError(
                f"{player_name} {cookie} {password} {api_key}"
            ),
        ):
            response = self.client.post(
                "/api/session/start",
                json={
                    "username": player_name,
                    "password": password,
                    "api_key": api_key,
                },
            )

        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.get_json()["message"], "Terjadi kesalahan di server.")
        logs = log_output.getvalue()
        self.assertIn("Traceback (most recent call last):", logs)
        self.assertIn("RuntimeError", logs)
        self.assertIn("in mulai", logs)
        for rahasia in (player_name, cookie, password, api_key):
            self.assertNotIn(rahasia, logs)

    def test_tiga_puluh_sesi_start_finish_berurutan(self):
        session_ids = set()

        for _ in range(30):
            started = self.client.post(
                "/api/session/start",
                json={"username": "stress-test"},
            )
            self.assertEqual(started.status_code, 201)
            data = started.get_json()["data"]
            session_ids.add(data["session_id"])

            finished = self.client.post(
                f"/api/session/{data['session_id']}/finish",
                json={},
            )
            self.assertEqual(finished.status_code, 200)
            self.assertEqual(
                finished.get_json()["data"]["participant_code"],
                data["participant_code"],
            )

        self.assertEqual(len(session_ids), 30)

    def test_hash_and_inspect_endpoints_still_process_confined_fixture(self):
        with mock.patch.object(linux_utils, "_is_linux", return_value=False):
            hash_response = self.client.get(
                "/api/hash",
                query_string={"file": self.filename},
            )
            inspect_response = self.client.get(
                "/api/inspect",
                query_string={"file": self.filename},
            )

        self.assertEqual(hash_response.status_code, 200)
        self.assertEqual(
            hash_response.get_json()["data"]["sha256"],
            hashlib.sha256(self.payload).hexdigest(),
        )
        self.assertEqual(inspect_response.status_code, 200)
        inspected = inspect_response.get_json()["data"]
        self.assertEqual(inspected["file"], self.filename)
        self.assertIsNone(inspected["mime_linux"])
        self.assertEqual(inspected["ukuran_bytes"], len(self.payload))
        self.assertIn("permission_linux", inspected)

    def test_hash_and_inspect_endpoints_reject_paths_outside_fixture(self):
        for endpoint in ("/api/hash", "/api/inspect"):
            with self.subTest(endpoint=endpoint):
                response = self.client.get(
                    endpoint,
                    query_string={"file": "..\\outside.txt"},
                )
                self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
