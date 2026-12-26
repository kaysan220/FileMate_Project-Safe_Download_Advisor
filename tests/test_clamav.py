import os
import socket
import sqlite3
import struct
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app import create_app  # noqa: E402
from backend.app.common import kiriman  # noqa: E402
from backend.app.log_kejadian import catat_aman, jumlah_cek_30_hari  # noqa: E402
from backend.app.pindai import clamav  # noqa: E402
from backend.app.pindai import routes as pindai_routes  # noqa: E402


class _ClamdTiruan:
    def __init__(self, jawaban, jeda=0, tutup_saat_kirim=False):
        self.jawaban = list(jawaban)
        self.jeda = jeda
        self.tutup_saat_kirim = tutup_saat_kirim
        self.diterima = []
        self.kesalahan = []
        self.server = socket.socket()
        self.server.bind(("127.0.0.1", 0))
        self.server.listen(len(self.jawaban))
        self.port = self.server.getsockname()[1]
        self.thread = threading.Thread(target=self._layani, daemon=True)
        self.thread.start()

    @staticmethod
    def _baca_tepat(koneksi, jumlah):
        data = bytearray()
        while len(data) < jumlah:
            bagian = koneksi.recv(jumlah - len(data))
            if not bagian:
                return None
            data.extend(bagian)
        return bytes(data)

    @staticmethod
    def _baca_perintah(koneksi):
        data = bytearray()
        while not data.endswith(b"\0"):
            bagian = koneksi.recv(1)
            if not bagian:
                return bytes(data)
            data.extend(bagian)
        return bytes(data)

    def _ambil_stream(self, koneksi):
        self.assert_command = self._baca_perintah(koneksi)
        if self.assert_command != b"zINSTREAM\0":
            raise AssertionError("Perintah INSTREAM tidak cocok.")
        data = bytearray()
        while True:
            ukuran = self._baca_tepat(koneksi, 4)
            if ukuran is None:
                raise AssertionError("Header ukuran terputus.")
            panjang = struct.unpack("!I", ukuran)[0]
            if panjang == 0:
                break
            potongan = self._baca_tepat(koneksi, panjang)
            if potongan is None:
                raise AssertionError("Potongan data terputus.")
            data.extend(potongan)
        self.diterima.append(bytes(data))

    def _layani_koneksi(self, koneksi, indeks):
        with koneksi:
            if self.tutup_saat_kirim:
                perintah = self._baca_perintah(koneksi)
                if perintah != b"zINSTREAM\0":
                    raise AssertionError("Perintah INSTREAM tidak cocok.")
                jawaban = self.jawaban[indeks]
                if jawaban:
                    koneksi.sendall(jawaban)
                    koneksi.shutdown(socket.SHUT_WR)
                return

            self._ambil_stream(koneksi)
            if self.jeda:
                time.sleep(self.jeda)
            jawaban = self.jawaban[indeks]
            if jawaban:
                koneksi.sendall(jawaban)

    def _layani(self):
        try:
            for indeks in range(len(self.jawaban)):
                koneksi, _ = self.server.accept()
                try:
                    self._layani_koneksi(koneksi, indeks)
                except Exception as error:
                    self.kesalahan.append(error)
        except OSError as error:
            self.kesalahan.append(error)

    def tutup(self):
        self.server.close()
        self.thread.join(timeout=3)


def _multipart(*bagian):
    batas = b"----FileMateClamAVTestBoundary"
    body = bytearray()
    for isi, nama in bagian:
        body.extend(b"--" + batas + b"\r\n")
        body.extend(
            b'Content-Disposition: form-data; name="bagian"; filename="'
            + nama.encode("ascii")
            + b'"\r\n'
        )
        body.extend(b"Content-Type: application/octet-stream\r\n\r\n")
        body.extend(isi)
        body.extend(b"\r\n")
    body.extend(b"--" + batas + b"--\r\n")
    return bytes(body), "multipart/form-data; boundary=" + batas.decode("ascii")


class TesClamAVClient(unittest.TestCase):
    def _server(self, *jawaban, **opsi):
        server = _ClamdTiruan(jawaban, **opsi)
        self.addCleanup(server.tutup)
        return server

    def test_stream_mengirim_bytes_sama_persis_dalam_zinstream(self):
        isi = bytes((nomor * 37) % 256 for nomor in range(5 * 1024 * 1024))
        server = self._server(b"stream: OK\0")

        hasil = clamav.pindai_data(isi, "127.0.0.1", server.port, 2)

        self.assertIsNone(hasil)
        self.assertEqual(server.diterima, [isi])

    def test_stream_mendeteksi_signature_dengan_nama_valid(self):
        server = self._server(b"stream: Example.Alert-1 FOUND\0")

        hasil = clamav.pindai_data(b"sample", "127.0.0.1", server.port, 1)

        self.assertEqual(hasil, "Example.Alert-1")

    def test_stream_membersihkan_nama_tanpa_menolak_temuan(self):
        kasus = (
            (b"stream: {HEX}Uji.Nama(1) FOUND\0", "HEXUji.Nama1"),
            (b"stream: bad/name FOUND\0", "badname"),
            (b"stream: !@#$% FOUND\0", "Tanpa nama"),
            (b"stream: " + b"A" * 120 + b" FOUND\0", "A" * 100),
        )
        for jawaban, nama in kasus:
            with self.subTest(nama=nama):
                server = self._server(jawaban)
                hasil = clamav.pindai_data(b"sample", "127.0.0.1", server.port, 1)
                self.assertEqual(hasil, nama)

    def test_error_jawaban_kosong_timeout_dan_format_tidak_valid_gagal_tertutup(self):
        kasus = [
            (b"stream: ERROR\0", 1, False),
            (b"", 1, False),
            (b"unknown response\0", 1, False),
            (b"stream: " + b"bad/name\0", 1, False),
            (b"stream: OK\0", 0.03, True),
        ]
        for jawaban, timeout, timeout_server in kasus:
            with self.subTest(jawaban=jawaban[:24], timeout=timeout):
                opsi = {"jeda": 0.15} if timeout_server else {}
                server = self._server(jawaban, **opsi)
                with self.assertRaises(clamav.ClamAVError):
                    clamav.pindai_data(b"sample", "127.0.0.1", server.port, timeout)

    def test_koneksi_ditolak_dinyatakan_tidak_tersedia(self):
        probe = socket.socket()
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
        probe.close()

        with self.assertRaises(clamav.ClamAVError):
            clamav.pindai_data(b"sample", "127.0.0.1", port, 1)

    def test_jawaban_dibaca_bila_clamd_menutup_koneksi_di_tengah_pengiriman(self):
        server = self._server(
            None,
            tutup_saat_kirim=True,
        )

        with self.assertRaises(clamav.ClamAVError):
            clamav.pindai_data(b"x" * (5 * 1024 * 1024), "127.0.0.1", server.port, 2)

    def test_jawaban_deteksi_dibaca_setelah_pengiriman_terputus(self):
        class KoneksiPutus:
            def __init__(self):
                self.perintah_dikirim = False
                self.jawaban_dibaca = False

            def __enter__(self):
                return self

            def __exit__(self, *_):
                return False

            def settimeout(self, _timeout):
                return None

            def sendall(self, data):
                if data == b"zINSTREAM\0":
                    self.perintah_dikirim = True
                    return
                raise BrokenPipeError("connection closed")

            def recv(self, _ukuran):
                self.jawaban_dibaca = True
                if self.perintah_dikirim:
                    self.perintah_dikirim = False
                    return b"stream: Example.Alert FOUND\0"
                return b""

        koneksi = KoneksiPutus()
        with mock.patch.object(clamav.socket, "create_connection", return_value=koneksi):
            hasil = clamav.pindai_data(b"sample", "clamav.local", 3310, 1)

        self.assertEqual(hasil, "Example.Alert")
        self.assertTrue(koneksi.jawaban_dibaca)


class TesEndpointPindai(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        kiriman.reset_batas_kiriman()
        self.addCleanup(kiriman.reset_batas_kiriman)
        self.app = create_app({
            "TESTING": True,
            "DB_PATH": os.path.join(self.temp.name, "test.db"),
            "SERVE_STATIC": False,
            "CLAMAV_HOST": "127.0.0.1",
            "CLAMAV_PORT": 3310,
            "CLAMAV_TIMEOUT_DETIK": 1,
        })
        self.client = self.app.test_client()

    def _server(self, *jawaban, **opsi):
        server = _ClamdTiruan(jawaban, **opsi)
        self.addCleanup(server.tutup)
        self.app.config["CLAMAV_PORT"] = server.port
        return server

    def _pindai(self, *bagian):
        body, content_type = _multipart(*bagian)
        return self.client.post(
            "/api/cek/pindai",
            data=body,
            content_type=content_type,
        )

    def test_host_kosong_ditolak_sebelum_form_dibaca(self):
        self.app.config["CLAMAV_HOST"] = ""
        with mock.patch.object(self.app.request_class, "_load_form_data") as baca_form:
            response = self._pindai((b"sample", "original-name.bin"))

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["message"], "Layanan pindai belum tersedia.")
        baca_form.assert_not_called()

    def test_tanpa_bagian_bagian_kosong_dan_format_salah_ditolak(self):
        kosong = self.client.post("/api/cek/pindai", data={})
        kosong_isi = self._pindai((b"", "empty.bin"))
        salah_format = self.client.post(
            "/api/cek/pindai",
            json={"bagian": "sample"},
        )

        self.assertEqual(kosong.status_code, 400)
        self.assertEqual(kosong_isi.status_code, 400)
        self.assertEqual(salah_format.status_code, 400)

    def test_maksimal_50_bagian_dan_menolak_lebih_banyak(self):
        bagian = [(b"x", f"original-{indeks}.bin") for indeks in range(50)]
        with mock.patch.object(clamav, "pindai_data", return_value=None) as pindai:
            response = self._pindai(*bagian)
            terlalu_banyak = self._pindai(*bagian, (b"x", "extra.bin"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(pindai.call_count, 50)
        self.assertEqual(terlalu_banyak.status_code, 400)

    def test_tepat_20_mib_diterima_dan_lebih_satu_byte_ditolak(self):
        isi = b"x" * (20 * 1024 * 1024)
        server = self._server(b"stream: OK\0")

        diterima = self._pindai((isi, "original.bin"))
        ditolak = self._pindai((isi + b"x", "original.bin"))

        self.assertEqual(diterima.status_code, 200)
        self.assertEqual(server.diterima, [isi])
        self.assertEqual(ditolak.status_code, 413)

    def test_unggahan_5_mib_tidak_memakai_stream_file_sementara(self):
        isi = (b"memory-only" * (5 * 1024 * 1024 // len(b"memory-only") + 1))[:5 * 1024 * 1024]
        server = self._server(b"stream: OK\0")

        with mock.patch.object(
            self.app.request_class,
            "_get_file_stream",
            side_effect=AssertionError("temporary upload stream was used"),
        ):
            response = self._pindai((isi, "private-original-name.bin"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(server.diterima, [isi])

    def test_rute_lain_tetap_menggunakan_batas_global_16_kib(self):
        response = self.client.post(
            "/api/session/start",
            json={"padding": "x" * (17 * 1024)},
        )

        self.assertEqual(response.status_code, 413)

    def test_satu_bagian_terdeteksi_dan_bagian_lain_gagal_tetap_melaporkan_temuan(self):
        server = self._server(b"stream: Example.Alert FOUND\0", None)

        response = self._pindai(
            (b"first-part", "private-one.bin"),
            (b"second-part", "private-two.bin"),
        )

        self.assertEqual(len(server.diterima), 2)
        self.assertEqual(response.status_code, 200)
        hasil = response.get_json()["data"]
        self.assertTrue(hasil["terdeteksi"])
        self.assertTrue(hasil["dihapus"])
        self.assertEqual(hasil["hasil"], [{
            "nama": "ClamAV",
            "hasil": "Terdeteksi: Example.Alert. Sebagian bagian lain tidak dapat dipindai.",
            "status": "bahaya",
        }])

    def test_semua_kegagalan_dan_error_clamav_menghasilkan_503(self):
        for jawaban in (None, b"stream: ERROR\0"):
            with self.subTest(jawaban=jawaban):
                server = self._server(jawaban)
                response = self._pindai((b"sample", "original.bin"))
                self.assertEqual(response.status_code, 503)
                self.assertEqual(
                    response.get_json()["message"],
                    "Layanan pindai belum tersedia.",
                )

    def test_satu_bagian_bersih_dan_satu_gagal_tetap_menghasilkan_503(self):
        self._server(b"stream: OK\0", None)

        response = self._pindai(
            (b"first-part", "original-one.bin"),
            (b"second-part", "original-two.bin"),
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.get_json()["message"],
            "Layanan pindai belum tersedia.",
        )

    def test_timeout_total_membuat_bagian_kedua_dihitung_gagal(self):
        with mock.patch.object(
            pindai_routes,
            "monotonic",
            side_effect=(10.0, 10.1, 11.01),
        ):
            with mock.patch.object(clamav, "pindai_data", return_value=None) as pindai:
                response = self._pindai(
                    (b"first-part", "original-one.bin"),
                    (b"second-part", "original-two.bin"),
                )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(pindai.call_count, 1)
        self.assertAlmostEqual(pindai.call_args.args[3], 0.9)

    def test_pembatas_per_ip_mengembalikan_429_pada_request_ke_enam(self):
        probe = socket.socket()
        probe.bind(("127.0.0.1", 0))
        self.app.config["CLAMAV_PORT"] = probe.getsockname()[1]
        probe.close()

        hasil = [
            self._pindai((b"sample", "original.bin")).status_code
            for _ in range(6)
        ]

        self.assertEqual(hasil, [503, 503, 503, 503, 503, 429])

    def test_slot_penuh_mengembalikan_503_dengan_pesan_pemindai_sibuk(self):
        self.assertTrue(pindai_routes._slot_pindai.acquire(blocking=False))
        self.assertTrue(pindai_routes._slot_pindai.acquire(blocking=False))
        self.addCleanup(pindai_routes._slot_pindai.release)
        self.addCleanup(pindai_routes._slot_pindai.release)

        response = self._pindai((b"sample", "original.bin"))

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["message"], "Pemindai sedang sibuk")

    def test_log_tidak_memuat_data_file_dan_pindai_tidak_menaikkan_hitungan_reputasi(self):
        nama = "private-original-name-7f6d.bin"
        isi = b"private-content-4a2c"
        hash_tidak_dikirim = "a" * 64
        server = self._server(b"stream: OK\0")
        with self.app.app_context():
            catat_aman("cek", "info", "Cek reputasi: laporan tersedia")
            hitungan_sebelum = jumlah_cek_30_hari()

        response = self._pindai((isi, nama))

        with self.app.app_context():
            hitungan_sesudah = jumlah_cek_30_hari()
        with sqlite3.connect(self.app.config["DB_PATH"]) as conn:
            ringkas = [row[0] for row in conn.execute(
                "SELECT ringkas FROM log_kejadian ORDER BY id"
            )]
        log = "\n".join(ringkas)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(server.diterima, [isi])
        self.assertEqual(hitungan_sebelum, 1)
        self.assertEqual(hitungan_sesudah, 1)
        self.assertIn("Pindai file: tidak terdeteksi", log)
        self.assertNotIn(nama, log)
        self.assertNotIn(isi.decode("ascii"), log)
        self.assertNotIn(hash_tidak_dikirim, log)
        self.assertNotIn(str(len(isi)), log)


if __name__ == "__main__":
    unittest.main()
