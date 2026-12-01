# =====================================================================
# EKSPOR DATA -> CSV (untuk diunduh maintainer / bahan laporan)
# Format kolom DIPAKAI BERSAMA kedua server: backend/ (SQLite, file ini) dan
# app.py (CSV, lewat core/admin_data.py), sehingga hasil unduhannya sama.
#
#   scores   : nama_anonim, skor, durasi_main, kategori_risiko, jam_simpan, tanggal_simpan
#   feedback : kode_responden, inisial_anonim, skor, jam_input, tanggal_input, saran_dan_masukan
#
# jam_* = jam:menit:detik, tanggal_* = tanggal-bulan-tahun (WIB, common/waktu.py).
# Nama file memuat waktu ekspor, mis. hasil_2026-12-01_14-30-05.csv.
# Setiap sel teks disanitasi ulang agar aman dibuka di Excel (CSV Injection).
# =====================================================================
import csv
import io
import os

from ..common.sanitize import sanitasi_teks_csv
from ..common.waktu import cap_waktu_nama_file, pisah_cap_waktu
from ..feedback import repository as feedback_repo
from ..leaderboard import repository as skor_repo

JENIS_EKSPOR = ("scores", "feedback")
KOLOM_EKSPOR = {
    "scores": ["nama_anonim", "skor", "durasi_main", "kategori_risiko", "jam_simpan", "tanggal_simpan"],
    "feedback": ["kode_responden", "inisial_anonim", "skor", "jam_input", "tanggal_input", "saran_dan_masukan"],
}
NAMA_DASAR = {"scores": "hasil", "feedback": "feedback_user"}


def _sel(v):
    return v if isinstance(v, (int, float)) else sanitasi_teks_csv(v, max_len=1000)


def _angka(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return _sel(v)


def nama_file_ekspor(jenis):
    return f"{NAMA_DASAR[jenis]}_{cap_waktu_nama_file()}.csv"


def baris_skor(nama, skor, durasi, kategori, cap):
    jam, tanggal = pisah_cap_waktu(cap)
    return [_sel(nama), _angka(skor), _sel(durasi), _sel(kategori), jam, tanggal]


def baris_feedback(kode, inisial, skor, cap, pesan):
    jam, tanggal = pisah_cap_waktu(cap)
    return [_sel(kode), _sel(inisial), _angka(skor), jam, tanggal, _sel(pesan)]


def tulis_csv(jenis, daftar_baris):
    """Header + baris -> teks CSV."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(KOLOM_EKSPOR[jenis])
    w.writerows(daftar_baris)
    return buf.getvalue()


def buat_csv(jenis):
    """Mengembalikan (nama_file, isi_csv_str)."""
    if jenis == "scores":
        baris = [baris_skor(r["nama_anonim"], r["skor"], r["waktu"], r["kategori_risiko"], r["created_at"])
                 for r in skor_repo.semua_skor()]
    elif jenis == "feedback":
        baris = []
        for r in reversed(feedback_repo.semua_feedback()):
            d = feedback_repo.ke_dict(r)
            baris.append(baris_feedback(d["kode_responden"], d["inisial_anonim"], d["skor"], d["waktu_input"], d["pesan"]))
    else:
        raise ValueError("Jenis ekspor tidak dikenal.")
    return nama_file_ekspor(jenis), tulis_csv(jenis, baris)


def simpan_ke_folder(jenis, export_dir):
    """Menulis CSV ekspor ke folder (mis. data/exports/)."""
    nama, isi = buat_csv(jenis)
    os.makedirs(export_dir, exist_ok=True)
    path = os.path.join(export_dir, nama)
    with open(path, "w", newline="", encoding="utf-8") as f:
        f.write(isi)
    return path
