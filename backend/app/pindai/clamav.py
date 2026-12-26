"""Klien minimal clamd untuk pemindaian INSTREAM tanpa menyimpan data ke disk."""
import re
import socket
import struct
import time

_UKURAN_POTONGAN = 64 * 1024
_BATAS_JAWABAN = 4096
_POLA_TEMUAN = re.compile(r"stream: ([A-Za-z0-9._-]{1,100}) FOUND")


class ClamAVError(Exception):
    """ClamAV tidak memberi hasil pemindaian yang dapat dipercaya."""


def _atur_timeout(koneksi, tenggat):
    sisa = tenggat - time.monotonic()
    if sisa <= 0:
        raise socket.timeout("Waktu tunggu ClamAV habis.")
    koneksi.settimeout(sisa)


def _baca_jawaban(koneksi, tenggat):
    jawaban = bytearray()
    while True:
        _atur_timeout(koneksi, tenggat)
        potongan = koneksi.recv(min(1024, _BATAS_JAWABAN + 1 - len(jawaban)))
        if not potongan:
            break
        jawaban.extend(potongan)
        akhir = jawaban.find(b"\0")
        if akhir >= 0:
            if akhir > _BATAS_JAWABAN:
                raise ClamAVError("Jawaban ClamAV terlalu besar.")
            return bytes(jawaban[:akhir])
        if len(jawaban) > _BATAS_JAWABAN:
            raise ClamAVError("Jawaban ClamAV terlalu besar.")

    if not jawaban:
        raise ClamAVError("ClamAV mengirim jawaban kosong.")
    return bytes(jawaban)


def _urai_jawaban(jawaban):
    try:
        teks = jawaban.decode("ascii")
    except UnicodeDecodeError as error:
        raise ClamAVError("Jawaban ClamAV tidak valid.") from error

    if teks == "stream: OK":
        return None
    temuan = _POLA_TEMUAN.fullmatch(teks)
    if temuan:
        return temuan.group(1)
    raise ClamAVError("ClamAV tidak memberikan hasil pemindaian yang valid.")


def pindai_data(data, host, port, timeout_detik):
    """Kirim bytes melalui zINSTREAM; kembalikan nama deteksi atau None bila bersih."""
    tenggat = time.monotonic() + timeout_detik
    try:
        koneksi = socket.create_connection((host, port), timeout=timeout_detik)
        koneksi.settimeout(timeout_detik)
    except OSError as error:
        raise ClamAVError("ClamAV tidak dapat dihubungi.") from error

    with koneksi:
        kesalahan_kirim = None
        try:
            _atur_timeout(koneksi, tenggat)
            koneksi.sendall(b"zINSTREAM\0")
            for awal in range(0, len(data), _UKURAN_POTONGAN):
                potongan = data[awal:awal + _UKURAN_POTONGAN]
                _atur_timeout(koneksi, tenggat)
                koneksi.sendall(struct.pack("!I", len(potongan)) + potongan)
            _atur_timeout(koneksi, tenggat)
            koneksi.sendall(b"\0\0\0\0")
        except OSError as error:
            kesalahan_kirim = error

        try:
            jawaban = _baca_jawaban(koneksi, tenggat)
            temuan = _urai_jawaban(jawaban)
        except (ClamAVError, OSError) as error:
            penyebab = kesalahan_kirim or error
            raise ClamAVError("ClamAV tidak memberi hasil pemindaian.") from penyebab

        if kesalahan_kirim is not None and temuan is None:
            raise ClamAVError("Pengiriman ke ClamAV terputus sebelum hasil bersih.")
        return temuan
