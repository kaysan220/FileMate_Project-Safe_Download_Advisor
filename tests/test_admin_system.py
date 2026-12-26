import json
import os
import socket
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.admin import routes as admin_routes  # noqa: E402
from backend.app.common import kiriman  # noqa: E402
from backend.app.virustotal import service as virustotal_service  # noqa: E402


class _ClamdStatusServer:
    def __init__(self, *jawaban):
        self.jawaban = list(jawaban)
        self.perintah = []
        self.kesalahan = []
        self.server = socket.socket()
        self.server.bind(("127.0.0.1", 0))
        self.server.listen(len(self.jawaban))
        self.port = self.server.getsockname()[1]
        self.thread = threading.Thread(target=self._layani, daemon=True)
        self.thread.start()

    @staticmethod
    def _baca_perintah(koneksi):
        data = bytearray()
        while not data.endswith(b"\0"):
            bagian = koneksi.recv(1)
            if not bagian:
                break
            data.extend(bagian)
        return bytes(data)

    def _layani(self):
        try:
            for jawaban in self.jawaban:
                koneksi, _ = self.server.accept()
                with koneksi:
                    self.perintah.append(self._baca_perintah(koneksi))
                    koneksi.sendall(jawaban)
        except OSError as error:
            self.kesalahan.append(error)

    def tutup(self):
        self.server.close()
        self.thread.join(timeout=3)


class TesAdminSystem(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db_path = os.path.join(self.temp.name, "system-test.db")
        kiriman.reset_batas_kiriman()
        virustotal_service.reset_global_rate_limit()
        admin_routes.reset_clamav_status_cache()
        self.addCleanup(kiriman.reset_batas_kiriman)
        self.addCleanup(virustotal_service.reset_global_rate_limit)
        self.addCleanup(admin_routes.reset_clamav_status_cache)
        self.app = create_app({
            "TESTING": True,
            "DB_PATH": self.db_path,
            "SERVE_STATIC": False,
            "CLAMAV_HOST": "",
            "CLAMAV_PORT": 3310,
            "VIRUSTOTAL_API_KEY": "system-test-api-key",
            "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI": 100,
            "VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT": 500,
        })
        self.client = self.app.test_client()

    def _login_admin(self):
        now = int(time.time())
        with self.client.session_transaction() as sesi:
            sesi.update({
                "is_admin": True,
                "admin_mulai": now,
                "admin_aktif": now,
                "csrf_token": "test-csrf-token",
            })

    def _clamav_server(self, *jawaban):
        server = _ClamdStatusServer(*jawaban)
        self.addCleanup(server.tutup)
        self.app.config["CLAMAV_HOST"] = "127.0.0.1"
        self.app.config["CLAMAV_PORT"] = server.port
        return server

    def _system_data(self):
        self._login_admin()
        response = self.client.get("/api/admin/system")
        self.assertEqual(response.status_code, 200)
        return response.get_json()["data"]

    @staticmethod
    def _by_id(bagian, id_bagian):
        return next(item for item in bagian if item["id"] == id_bagian)

    def test_system_requires_admin_login(self):
        response = self.client.get("/api/admin/system")

        self.assertEqual(response.status_code, 401)

    def test_clamav_uses_two_commands_and_caches_live_result(self):
        versi = "ClamAV 1.0.0/123/" + datetime.now().strftime("%a %b %d %H:%M:%S %Y")
        server = self._clamav_server(b"PONG\0", versi.encode("ascii") + b"\0")
        self._login_admin()

        with mock.patch.object(virustotal_service, "_urlopen_no_redirect") as vt_request:
            response = self.client.get("/api/admin/system")
            second_response = self.client.get("/api/admin/system")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(second_response.status_code, 200)
        status = self._by_id(response.get_json()["data"], "clamav")
        self.assertEqual(status["status"], "aman")
        self.assertIn("Database terakhir diperbarui", status["keterangan"])
        self.assertEqual(server.perintah, [b"zPING\0", b"zVERSION\0"])
        self.assertFalse(server.kesalahan)
        vt_request.assert_not_called()

    def test_clamav_down_is_reported_as_dead(self):
        server = self._clamav_server(b"NOT PONG\0")

        status = self._by_id(self._system_data(), "clamav")

        self.assertEqual(status["status"], "mati")
        self.assertEqual(server.perintah, [b"zPING\0"])

    def test_unconfigured_clamav_is_warning_without_connecting(self):
        with mock.patch.object(admin_routes.socket, "create_connection") as connect:
            status = self._by_id(self._system_data(), "clamav")

        self.assertEqual(status["status"], "waspada")
        self.assertEqual(status["nilai"], "Belum diatur")
        connect.assert_not_called()

    def test_old_clamav_database_is_warning(self):
        tanggal_lama = datetime.now() - timedelta(days=4)
        versi = "ClamAV 1.0.0/123/" + tanggal_lama.strftime("%a %b %d %H:%M:%S %Y")
        self._clamav_server(b"PONG\0", versi.encode("ascii") + b"\0")

        status = self._by_id(self._system_data(), "clamav")

        self.assertEqual(status["status"], "waspada")
        self.assertIn(tanggal_lama.date().isoformat(), status["keterangan"])

    def test_virustotal_usage_uses_counter_without_network_lookup(self):
        self.app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI"] = 5
        with self.app.app_context():
            for _ in range(4):
                virustotal_service._reserve_global_lookup()
        self._login_admin()

        with mock.patch.object(virustotal_service, "_urlopen_no_redirect") as vt_request:
            response = self.client.get("/api/admin/system")

        self.assertEqual(response.status_code, 200)
        status = self._by_id(response.get_json()["data"], "virustotal")
        self.assertEqual(status["status"], "waspada")
        self.assertEqual(status["nilai"], "4 / 5 lookup")
        vt_request.assert_not_called()

    def test_missing_virustotal_key_is_warning(self):
        self.app.config["VIRUSTOTAL_API_KEY"] = ""

        status = self._by_id(self._system_data(), "virustotal")

        self.assertEqual(status["status"], "waspada")
        self.assertEqual(status["nilai"], "Belum diatur")

    def test_one_system_check_failure_does_not_hide_other_sections(self):
        self._login_admin()

        with mock.patch.object(admin_routes, "_cek_disk", side_effect=OSError("private path")):
            response = self.client.get("/api/admin/system")

        self.assertEqual(response.status_code, 200)
        bagian = response.get_json()["data"]
        disk = self._by_id(bagian, "disk")
        self.assertEqual(disk["status"], "mati")
        self.assertIn("Pemeriksaan bagian ini gagal.", disk["keterangan"])
        self.assertIn("database", [item["id"] for item in bagian])
        self.assertNotIn("private path", response.get_data(as_text=True))

    def test_disk_warns_at_85_percent_and_reports_free_gb(self):
        usage = type("DiskUsage", (), {
            "total": 100 * 1024 ** 3,
            "used": 85 * 1024 ** 3,
            "free": 15 * 1024 ** 3,
        })()
        self._login_admin()

        with mock.patch.object(admin_routes.shutil, "disk_usage", return_value=usage):
            status = self._by_id(
                self.client.get("/api/admin/system").get_json()["data"],
                "disk",
            )

        self.assertEqual(status["status"], "waspada")
        self.assertEqual(status["nilai"], "85.0% terpakai")
        self.assertEqual(status["keterangan"], "Sisa 15.00 GB.")

    def test_database_reports_size_counts_and_no_server_paths_or_secrets(self):
        with sqlite3.connect(self.db_path) as koneksi:
            koneksi.execute(
                "INSERT INTO scores (nama_anonim, skor, waktu, kategori_risiko) "
                "VALUES (?, ?, ?, ?)",
                ("A****M", 80, "01:20", "RENDAH"),
            )
            koneksi.execute(
                "INSERT INTO feedback (inisial_anonim, skor, pesan) VALUES (?, ?, ?)",
                ("A***M", 5, "masukan tes"),
            )
            koneksi.execute(
                "INSERT INTO log_kejadian (created_at, jenis, level, ringkas) "
                "VALUES (?, ?, ?, ?)",
                ("2026-12-26 10:00:00", "aksi", "info", "aksi tes"),
            )
        server = self._clamav_server(b"PONG\0", b"ClamAV 1.0.0/123\0")
        self._login_admin()

        response = self.client.get("/api/admin/system")
        bagian = response.get_json()["data"]
        database = self._by_id(bagian, "database")
        isi_respons = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertTrue(database["nilai"].endswith(" MB"))
        self.assertIn("1 skor · 1 masukan · 1 log", database["keterangan"])
        self.assertNotIn(self.db_path, isi_respons)
        self.assertNotIn("127.0.0.1", isi_respons)
        self.assertNotIn(str(server.port), isi_respons)
        self.assertNotIn("system-test-api-key", isi_respons)

    def _system_with_feed_timestamps(self, timestamps=None, raw=None):
        data_dir = os.path.join(self.temp.name, "feed-data")
        feed_dir = os.path.join(data_dir, "feed")
        os.makedirs(feed_dir, exist_ok=True)
        path = os.path.join(feed_dir, "terakhir.json")
        if raw is not None:
            with open(path, "w", encoding="utf-8") as file:
                file.write(raw)
        elif timestamps is not None:
            with open(path, "w", encoding="utf-8") as file:
                json.dump(timestamps, file)

        self._login_admin()
        with mock.patch.object(admin_routes, "DATA_DIR", data_dir):
            response = self.client.get("/api/admin/system")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(data_dir, response.get_data(as_text=True))
        return self._by_id(response.get_json()["data"], "daftar_phishing")

    def test_phishing_feed_status_is_safe_when_both_updates_are_new(self):
        now = datetime.now().astimezone().isoformat()

        status = self._system_with_feed_timestamps({
            "urlhaus": now,
            "openphish": now,
        })

        self.assertEqual(status["status"], "aman")
        self.assertIn("URLhaus:", status["nilai"])
        self.assertIn("OpenPhish:", status["nilai"])

    def test_phishing_feed_status_warns_when_updates_are_old(self):
        old = (datetime.now() - timedelta(hours=25)).astimezone().isoformat()

        status = self._system_with_feed_timestamps({
            "urlhaus": old,
            "openphish": old,
        })

        self.assertEqual(status["status"], "waspada")

    def test_phishing_feed_status_warns_when_only_one_source_has_an_update(self):
        now = datetime.now().astimezone().isoformat()

        status = self._system_with_feed_timestamps({"urlhaus": now})

        self.assertEqual(status["status"], "waspada")
        self.assertIn("OpenPhish: Tidak tersedia", status["nilai"])

    def test_phishing_feed_status_is_dead_when_no_updates_exist(self):
        status = self._system_with_feed_timestamps()

        self.assertEqual(status["status"], "mati")

    def test_corrupt_phishing_feed_timestamp_file_does_not_break_system_status(self):
        status = self._system_with_feed_timestamps(raw="{")

        self.assertEqual(status["status"], "mati")


if __name__ == "__main__":
    unittest.main()
