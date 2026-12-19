# Waktu penyimpanan dan ekspor menggunakan zona waktu WIB.
import os
from datetime import datetime, timedelta, timezone

FORMAT_SIMPAN = "%Y-%m-%d %H:%M:%S"
FORMAT_JAM = "%H:%M:%S"
FORMAT_TANGGAL = "%d-%m-%Y"


def _zona():
    try:
        jam = int(os.environ.get("ZONA_WAKTU_JAM", "7"))
    except ValueError:
        jam = 7
    jam = max(-12, min(14, jam))
    return timezone(timedelta(hours=jam))


def cap_waktu():
    """Waktu sekarang (WIB) dalam format simpan: YYYY-MM-DD HH:MM:SS."""
    return datetime.now(_zona()).strftime(FORMAT_SIMPAN)


def cap_waktu_nama_file():
    """Waktu sekarang (WIB) untuk nama file: YYYY-MM-DD_HH-MM-SS."""
    return datetime.now(_zona()).strftime("%Y-%m-%d_%H-%M-%S")


def pisah_cap_waktu(teks):
    """'2026-12-01 14:30:05' -> ('14:30:05', '01-12-2026'). Data lama/rusak -> ('', '')."""
    try:
        dt = datetime.strptime(str(teks or "").strip(), FORMAT_SIMPAN)
    except ValueError:
        return "", ""
    return dt.strftime(FORMAT_JAM), dt.strftime(FORMAT_TANGGAL)
