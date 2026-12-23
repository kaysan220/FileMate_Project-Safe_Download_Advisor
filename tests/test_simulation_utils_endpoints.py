import hashlib
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.simulation import linux_utils  # noqa: E402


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
