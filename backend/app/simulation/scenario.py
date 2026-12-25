# Bank skenario simulasi.
import copy
import json
import random

from flask import current_app


KATEGORI = ("FATIGUE", "SPOOFING", "HASH")
# Data rahasia tidak ikut dikirim saat sesi dimulai.
FIELD_RAHASIA_FILE = ("isMalware", "payloadStatus", "fakta")
FIELD_RAHASIA_SKENARIO = ("hintText", "goodEnding", "badEnding", "lessonTitle", "lessonBody", "realLifeTip")
FIELD_RAHASIA_WORKSPACE = ("filePenipu", "fileAsli", "kasusNyata", "setelahKeputusan")
FIELD_BUKTI_FILE = ("realName", "realExt", "fakeExt", "mime", "jenis", "magicBytes", "perm", "hash", "expectedHash")

def muat_bank():
    with open(current_app.config["SKENARIO_PATH"], "r", encoding="utf-8") as f:
        return json.load(f)


def muat_teks_umum():
    with open(current_app.config["TEKS_UMUM_PATH"], "r", encoding="utf-8") as f:
        return json.load(f)


def pilih_skenario():
    """1 skenario acak per kategori (deep copy), urutannya mengikuti KATEGORI."""
    bank = muat_bank()
    terpilih = [copy.deepcopy(random.choice(bank[k])) for k in KATEGORI if bank.get(k)]
    for sken in terpilih:
        random.shuffle(sken["files"])
        workspace = sken.get("workspace") or {}

        email = workspace.get("email")
        if email:
            lama, bebas, datang_kemudian = [], [], []
            for surat in email:
                if surat.get("dibaca"):
                    lama.append(surat)
                elif surat.get("datangSetelah"):
                    datang_kemudian.append(surat)
                else:
                    bebas.append(surat)

            jam = [surat["jam"] for surat in bebas]
            random.shuffle(bebas)
            for surat, waktu in zip(bebas, jam):
                surat["jam"] = waktu
            workspace["email"] = lama + bebas + datang_kemudian

        kontak = workspace.get("kontak")
        if kontak:
            pengirim, lainnya = [], []
            for orang in kontak:
                pilihan = orang.get("pilihan") or []
                tujuan = pengirim if any(p.get("kirimAsli") for p in pilihan) else lainnya
                tujuan.append(orang)
            random.shuffle(lainnya)
            workspace["kontak"] = pengirim + lainnya
    return terpilih


def bukti_file(file):
    """Fakta tentang 1 file, tanpa vonis aman atau berbahaya."""
    return {
        "real_name": file.get("realName", ""),
        "file_type": file.get("jenis", ""),
        "size": file.get("size", ""),
        "mime": file.get("mime", ""),
        "magic_bytes": file.get("magicBytes", ""),
        "permission": file.get("perm", ""),
        "sha256": file.get("hash", ""),
    }


def jawaban_orang(sken, id_orang, pilihan=None):
    """Balasan orang yang ditanya di workspace email atau chat; None kalau tidak ada."""
    w = sken.get("workspace") or {}
    for surat in w.get("email", []):
        if surat["id"] == id_orang and surat.get("tanya"):
            return {"question": surat["tanya"]["pesan"], "replies": [surat["tanya"]["jawab"]],
                    "checked_file": surat["file"], "sent_file": None}
    for kontak in w.get("kontak", []):
        if kontak["id"] == id_orang and type(pilihan) is int and 0 <= pilihan < len(kontak["pilihan"]):
            p = kontak["pilihan"][pilihan]
            return {"question": p["teks"], "replies": p["balas"],
                    "checked_file": w["filePenipu"] if p.get("tanya") else None,
                    "sent_file": w["fileAsli"] if p.get("kirimAsli") else None}
    return None


def teks_setelah_keputusan(sken, file_id):
    """Teks yang baru boleh dikirim setelah file terkait diputuskan."""
    w = sken.get("workspace") or {}
    if file_id != w.get("filePenipu"):
        return None
    return w.get("setelahKeputusan")


def _workspace_publik(w):
    publik = {k: v for k, v in w.items() if k not in FIELD_RAHASIA_WORKSPACE}
    if "kontak" in w:
        publik["kontak"] = [{**x, "pilihan": [{"teks": p["teks"]} for p in x["pilihan"]]} for x in w["kontak"]]
    if "email" in w:
        publik["email"] = [
            {**s, "tanya": {k: s["tanya"][k] for k in ("ke", "lewat")}} if s.get("tanya") else s
            for s in w["email"]
        ]
    if "unduhan" in w:
        publik["unduhan"] = [{"file": u["file"]} for u in w["unduhan"]]
    return publik


def versi_publik(sken):
    """Menghapus kunci jawaban agar tidak bisa dicontek lewat DevTools."""
    publik = {k: v for k, v in sken.items() if k not in FIELD_RAHASIA_SKENARIO}
    disembunyikan = FIELD_RAHASIA_FILE + (FIELD_BUKTI_FILE if sken.get("workspace") else ())
    publik["files"] = [
        {k: v for k, v in f.items() if k not in disembunyikan}
        for f in sken.get("files", [])
    ]
    if sken.get("workspace"):
        publik["workspace"] = _workspace_publik(sken["workspace"])
    return publik

def ringkasan_bank():
    kategori = {}
    total = {"skenario": 0, "file": 0, "malware": 0}
    try:
        bank = muat_bank()
    except (OSError, ValueError):
        bank = {}
    for nama_kat, daftar in bank.items():
        jml_file = sum(len(s.get("files", [])) for s in daftar)
        jml_malware = sum(1 for s in daftar for fl in s.get("files", []) if fl.get("isMalware"))
        kategori[nama_kat] = {"skenario": len(daftar), "file": jml_file, "malware": jml_malware}
        total["skenario"] += len(daftar)
        total["file"] += jml_file
        total["malware"] += jml_malware
    return kategori, total
