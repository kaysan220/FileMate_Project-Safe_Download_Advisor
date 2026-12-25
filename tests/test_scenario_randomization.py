import copy
import json
import os
import random
import sys
import unittest
from unittest import mock

from flask import Flask

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from backend.app.simulation import scenario, service  # noqa: E402


def _file(file_id):
    return {
        "id": file_id,
        "shownName": f"{file_id}.pdf",
        "realName": f"{file_id}.pdf",
        "size": 10,
        "isMalware": True,
        "payloadStatus": "RAHASIA_PAYLOAD",
        "fakta": {"sumber": "RAHASIA_SUMBER"},
    }


def _skenario(scenario_id, scenario_type, workspace=None):
    return {
        "id": scenario_id,
        "type": scenario_type,
        "title": scenario_id,
        "files": [_file(f"{scenario_id}-file-{i}") for i in range(1, 4)],
        **({"workspace": workspace} if workspace is not None else {}),
    }


def _bank_fixture():
    email = [
        {"id": "e0", "dibaca": True, "jam": "14 Okt", "isi": "email lama"},
        {
            "id": "e1",
            "dibaca": False,
            "jam": "08.12",
            "isi": "isi e1",
        },
        {
            "id": "e2",
            "dibaca": False,
            "jam": "08.20",
            "isi": "isi e2",
            "tanya": {
                "ke": "manajer",
                "lewat": "email",
                "pesan": "RAHASIA_PERTANYAAN",
                "jawab": "RAHASIA_JAWABAN_EMAIL",
            },
        },
        {
            "id": "e3",
            "dibaca": False,
            "jam": "08.31",
            "isi": "isi e3",
        },
        {
            "id": "e4",
            "dibaca": False,
            "jam": "08.40",
            "isi": "isi e4",
        },
        {
            "id": "e5",
            "dibaca": False,
            "jam": "09.05",
            "datangSetelah": 3,
            "isi": "email tertunda",
        },
    ]
    kontak = [
        {
            "id": "rina",
            "pesan": [{"dari": "rina", "teks": "pesan Rina"}],
            "pilihan": [{
                "teks": "tanya Rina",
                "balas": ["jawaban Rina"],
                "kirimAsli": True,
            }],
        },
        {
            "id": "keluarga",
            "pesan": [{"dari": "keluarga", "teks": "pesan keluarga"}],
            "pilihan": [{"teks": "tanya keluarga", "balas": ["jawaban keluarga"]}],
        },
        {
            "id": "ibu",
            "pesan": [{"dari": "ibu", "teks": "pesan Ibu"}],
            "pilihan": [{"teks": "tanya Ibu", "balas": ["jawaban Ibu"]}],
        },
        {
            "id": "nomor_baru",
            "pesan": [
                {"dari": "nomor_baru", "teks": "pesan nomor baru"},
                {
                    "dari": "nomor_baru",
                    "teks": "file terlampir",
                    "file": "RAHASIA_FILE_CHAT",
                },
            ],
            "pilihan": [{
                "teks": "kirim file",
                "balas": ["RAHASIA_JAWABAN_CHAT"],
            }],
        },
    ]
    kantor = _skenario("Kantor", "FATIGUE", {
        "jenis": "email",
        "email": email,
    })
    halte = _skenario("Halte", "SPOOFING", {
        "jenis": "chat",
        "kontak": kontak,
        "filePenipu": "Halte-file-1",
        "fileAsli": "Halte-file-2",
        "kasusNyata": {"teks": "RAHASIA_KASUS"},
        "setelahKeputusan": {
            "pesan": "Bu Dewi mendesak setelah satu file diputuskan."
        },
    })
    kamar = _skenario("Kamar", "HASH")
    return {"HASH": [kamar], "SPOOFING": [halte], "FATIGUE": [kantor]}


class TesPengacakanSkenario(unittest.TestCase):
    def setUp(self):
        self.bank = _bank_fixture()
        self.bank_asli = copy.deepcopy(self.bank)

    def pilih(self):
        with mock.patch.object(scenario, "muat_bank", return_value=self.bank):
            return scenario.pilih_skenario()

    def test_urutan_identitas_jam_dan_konten_tetap(self):
        terpilih = self.pilih()
        self.assertEqual(
            [s["type"] for s in terpilih],
            ["FATIGUE", "SPOOFING", "HASH"],
        )
        self.assertEqual([s["title"] for s in terpilih], ["Kantor", "Halte", "Kamar"])

        kantor = next(s for s in terpilih if s["id"] == "Kantor")
        email_asli = self.bank["FATIGUE"][0]["workspace"]["email"]
        email = kantor["workspace"]["email"]
        self.assertEqual(len(email), len(email_asli))
        self.assertCountEqual([e["id"] for e in email], [e["id"] for e in email_asli])
        self.assertEqual(email[0]["id"], "e0")
        self.assertEqual(email[-1]["id"], "e5")
        self.assertEqual(email[0]["jam"], "14 Okt")
        self.assertEqual(email[-1]["jam"], "09.05")
        self.assertEqual([e["jam"] for e in email[1:5]], [
            "08.12", "08.20", "08.31", "08.40",
        ])
        for surat in email:
            asli = next(e for e in email_asli if e["id"] == surat["id"])
            self.assertEqual(
                {k: v for k, v in surat.items() if k != "jam"},
                {k: v for k, v in asli.items() if k != "jam"},
            )
            if surat["id"] in ("e0", "e5"):
                self.assertEqual(surat["jam"], asli["jam"])

        halte = next(s for s in terpilih if s["id"] == "Halte")
        kontak_asli = self.bank["SPOOFING"][0]["workspace"]["kontak"]
        kontak = halte["workspace"]["kontak"]
        self.assertEqual(len(kontak), len(kontak_asli))
        self.assertCountEqual([c["id"] for c in kontak], [c["id"] for c in kontak_asli])
        self.assertEqual(kontak[0]["id"], "nomor_baru")
        self.assertEqual(
            {c["id"]: c for c in kontak},
            {c["id"]: c for c in kontak_asli},
        )

        for scenario_id, kategori in (
            ("Kantor", "FATIGUE"),
            ("Halte", "SPOOFING"),
            ("Kamar", "HASH"),
        ):
            sebelum = self.bank[kategori][0]["files"]
            sesudah = next(s for s in terpilih if s["id"] == scenario_id)["files"]
            self.assertEqual(len(sesudah), len(sebelum))
            self.assertCountEqual([f["id"] for f in sesudah], [f["id"] for f in sebelum])
        self.assertEqual(self.bank, self.bank_asli)

    def test_urutan_email_bebas_bervariasi_dengan_seed_tetap(self):
        state = random.getstate()
        random.seed(314159)
        try:
            urutan = set()
            with mock.patch.object(scenario, "muat_bank", return_value=self.bank):
                for _ in range(50):
                    kantor = next(
                        s for s in scenario.pilih_skenario() if s["id"] == "Kantor"
                    )
                    urutan.add(tuple(
                        e["id"] for e in kantor["workspace"]["email"][1:5]
                    ))
        finally:
            random.setstate(state)
        self.assertGreater(len(urutan), 1)

    def test_bank_asli_50_sesi_mempertahankan_urutan_dan_konten(self):
        path_bank = os.path.join(ROOT, "data", "skenario.json")
        with open(path_bank, encoding="utf-8") as file:
            bank_asli = json.load(file)
        skenario_asli = {
            sken["id"]: sken
            for daftar in bank_asli.values()
            for sken in daftar
        }
        chat_asli = skenario_asli["chat_undangan_01"]["workspace"]["kontak"]
        email_asli = skenario_asli["email_kantor_01"]["workspace"]
        pesan_dewi_asli = next(
            pesan for pesan in email_asli["desakan"]
            if pesan.get("dari") == "Bu Dewi"
        )
        self.assertEqual(pesan_dewi_asli["setelah"], 1)

        app = Flask(__name__)
        app.config["SKENARIO_PATH"] = path_bank
        state = random.getstate()
        random.seed(20261225)
        urutan_kontak_lain = set()
        try:
            with app.app_context():
                for _ in range(50):
                    terpilih = scenario.pilih_skenario()
                    chat = next(s for s in terpilih if s["id"] == "chat_undangan_01")
                    kontak = chat["workspace"]["kontak"]
                    self.assertEqual(len(kontak), 4)
                    self.assertEqual(kontak[0]["id"], "nomor_baru")
                    urutan_kontak_lain.add(tuple(c["id"] for c in kontak[1:]))
                    self.assertEqual(
                        {c["id"]: c["pesan"] for c in kontak},
                        {c["id"]: c["pesan"] for c in chat_asli},
                    )

                    kantor = next(
                        s for s in terpilih if s["id"] == "email_kantor_01"
                    )["workspace"]
                    email = kantor["email"]
                    self.assertEqual(email[0]["id"], "e0")
                    self.assertEqual(email[-1]["id"], "e5")
                    self.assertEqual(
                        [surat["jam"] for surat in email[1:5]],
                        ["08.12", "08.20", "08.31", "08.40"],
                    )
                    pesan_dewi = next(
                        pesan for pesan in kantor["desakan"]
                        if pesan.get("dari") == "Bu Dewi"
                    )
                    self.assertEqual(pesan_dewi["setelah"], 1)
                    self.assertEqual(kantor["desakan"], email_asli["desakan"])
        finally:
            random.setstate(state)

        self.assertGreater(len(urutan_kontak_lain), 1)
        with open(path_bank, encoding="utf-8") as file:
            self.assertEqual(json.load(file), bank_asli)

    def test_sesi_menyembunyikan_jawaban_dan_mengirim_pesan_setelah_keputusan(self):
        app = Flask(__name__)
        app.config.update(SESSION_TTL_DETIK=3600, MAKS_SESI_AKTIF=10)
        service._sesi.clear()
        service._hasil.clear()
        self.addCleanup(service._sesi.clear)
        self.addCleanup(service._hasil.clear)

        with (
            app.app_context(),
            mock.patch.object(scenario, "muat_bank", return_value=self.bank),
            mock.patch.object(service.skor_repo, "nomor_tersimpan", return_value=set()),
            mock.patch.object(service.skor_repo, "nomor_kosong_terkecil", return_value=1),
            mock.patch.object(service.skor_repo, "format_kode_peserta", return_value="peserta-001"),
        ):
            mulai = service.mulai_sesi()
            publik = json.dumps(mulai, ensure_ascii=False)
            for rahasia in (
                "isMalware",
                "payloadStatus",
                "fakta",
                "filePenipu",
                "fileAsli",
                "kasusNyata",
                "setelahKeputusan",
                "kirimAsli",
                "balas",
                "RAHASIA_PAYLOAD",
                "RAHASIA_SUMBER",
                "RAHASIA_PERTANYAAN",
                "RAHASIA_JAWABAN_EMAIL",
                "RAHASIA_JAWABAN_CHAT",
                "RAHASIA_KASUS",
            ):
                self.assertNotIn(rahasia, publik)

            hasil = service.putuskan(
                mulai["session_id"], "Halte-file-1", "delete"
            )
            self.assertFalse(hasil["scenario_done"])
            self.assertEqual(
                hasil["after_decision"],
                {"pesan": "Bu Dewi mendesak setelah satu file diputuskan."},
            )

    def test_tanpa_email_atau_kontak_tidak_error(self):
        sken = _skenario("kosong", "FATIGUE", {})
        with mock.patch.object(
            scenario, "muat_bank", return_value={"FATIGUE": [sken]}
        ):
            terpilih = scenario.pilih_skenario()
        self.assertEqual([s["id"] for s in terpilih], ["kosong"])
        self.assertEqual(terpilih[0]["workspace"], {})


if __name__ == "__main__":
    unittest.main()
