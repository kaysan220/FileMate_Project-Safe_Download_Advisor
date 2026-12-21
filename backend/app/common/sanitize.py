# Sanitasi input, nama, dan nilai CSV.
import re
import unicodedata

_KARAKTER_BERBAHAYA = re.compile(r'[<>"\'&=+\-@]')
_AWALAN_FORMULA = ("=", "+", "-", "@", "|")
# Inisial feedback sudah disensor oleh server.
_POLA_SUDAH_DISENSOR = re.compile(r"[^*]\*{4}[^*]?")


def sensor_nama(nama_input):
    """
    Membersihkan nama dari karakter berbahaya lalu menyensornya menjadi
    huruf awal & akhir saja (contoh: Rohit -> R****T).
    Edge-case: input kosong -> A****M (Anonim).
    Idempoten: inisial yang sudah tersensor (R****T, A****) dikembalikan apa adanya.
    """
    bersih = _KARAKTER_BERBAHAYA.sub("", str(nama_input or "")).strip()[:20]
    if not bersih:
        bersih = "Anonim"
    if _POLA_SUDAH_DISENSOR.fullmatch(bersih):
        return bersih.upper()
    if len(bersih) > 1:
        return f"{bersih[0].upper()}****{bersih[-1].upper()}"
    return f"{bersih.upper()}****"


def bersihkan_masukan(teks, max_len=300):
    """
    Masukan feedback disimpan apa adanya (isi tidak diubah), hanya dipotong ke max_len.
    Pengamanan CSV dilakukan saat ekspor oleh sanitasi_teks_csv().
    """
    return str(teks or "")[:max_len]


def sanitasi_teks_csv(teks, max_len=300):
    """
    Dipakai saat ekspor CSV (CSV Injection). Membuang karakter kontrol dan format
    (zero-width, bidi), mengubah tab/CR/LF menjadi spasi, memotong panjang, lalu menambahkan
    tanda kutip di depan jika karakter pertama setelah spasi adalah pemicu formula (= + - @ |).
    """
    if teks is None:
        teks = ""
    hasil = []
    for ch in str(teks):
        if ch in "\t\r\n":
            hasil.append(" ")
        elif unicodedata.category(ch) not in ("Cc", "Cf"):
            hasil.append(ch)
    bersih = "".join(hasil)[:max_len]

    # NFKC membuat karakter lebar penuh (contoh '＝') terbaca sebagai '='.
    if unicodedata.normalize("NFKC", bersih).lstrip()[:1] in _AWALAN_FORMULA:
        bersih = "'" + bersih
    return bersih


def ke_int(nilai, default=0, minimum=None, maksimum=None):
    """Konversi aman ke int dengan batas bawah/atas opsional."""
    try:
        hasil = int(nilai)
    except (TypeError, ValueError):
        hasil = default
    if minimum is not None:
        hasil = max(minimum, hasil)
    if maksimum is not None:
        hasil = min(maksimum, hasil)
    return hasil
