import ipaddress
import re
import unicodedata
from urllib.parse import unquote, urlsplit

SKOR_AWAL = 100
PENALTI_MALWARE = 20
PENALTI_SALAH_HAPUS = 5
PENALTI_PETUNJUK = 5

BOBOT_ATURAN = {"sumber": 2, "jenis": 4, "checksum": 4, "konteks": 1}
BOBOT_LINK = {"mirip_merek": 4, "ciri_teknis": 2, "desakan": 1}
PEMENDEK_LINK = [
    "bit.ly", "s.id", "tinyurl.com", "t.co", "goo.gl",
    "cutt.ly", "shorturl.at", "rb.gy", "is.gd", "ow.ly",
]
URUTAN_ATURAN = ("sumber", "jenis", "checksum", "konteks")
BATAS_RISIKO_SEDANG = 2
BATAS_RISIKO_TINGGI = 4
EKSTENSI_APLIKASI = frozenset({
    ".apk", ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".vbs", ".ps1", ".sh", ".jar"
})

COCOK = "cocok"
TIDAK_COCOK = "tidak"
BELUM_TERBUKTI = "belum_bisa_dibuktikan"


def _normalisasi_host_ipv4(host):
    """Normalisasi host numerik seperti parser URL browser."""
    bagian = host.split(".")
    terakhir = bagian[-1].lower()
    angka_terakhir_hex = terakhir.startswith("0x") and all(
        karakter in "0123456789abcdef" for karakter in terakhir[2:]
    )
    angka_terakhir_desimal = bagian[-1].isascii() and bagian[-1].isdigit()
    if not (angka_terakhir_hex or angka_terakhir_desimal):
        return host
    if len(bagian) > 4:
        return None

    angka = []
    for komponen in bagian:
        komponen_lower = komponen.lower()
        if komponen_lower.startswith("0x"):
            digit, basis = komponen_lower[2:], 16
            valid = all(karakter in "0123456789abcdef" for karakter in digit)
        elif len(komponen) > 1 and komponen.startswith("0"):
            digit, basis = komponen[1:], 8
            valid = all(karakter in "01234567" for karakter in digit)
        else:
            digit, basis = komponen, 10
            valid = komponen.isascii() and komponen.isdigit()
        if not valid:
            return None
        try:
            angka.append(int(digit, basis) if digit else 0)
        except ValueError:
            return None

    if any(nilai > 255 for nilai in angka[:-1]):
        return None
    if angka[-1] >= 1 << (8 * (5 - len(angka))):
        return None

    alamat = sum(nilai << (24 - 8 * indeks) for indeks, nilai in enumerate(angka[:-1]))
    alamat += angka[-1]
    return ".".join(str((alamat >> geser) & 255) for geser in (24, 16, 8, 0))


def periksa_jawaban(soal, pilihan):
    """Bandingkan pilihan pengguna dengan kunci jawaban soal."""
    if soal["bahaya"] and pilihan == "aman":
        status = "malware_dibuka"
    elif not soal["bahaya"] and pilihan == "bahaya":
        status = "salah_hapus"
    else:
        status = "tepat"

    return {
        "jenis": soal["jenis"],
        "file": soal["nama_asli"],
        "pilihan": pilihan,
        "status": status,
    }


def hitung_skor(daftar_hasil, jumlah_petunjuk=0):
    """Hitung skor akhir, termasuk penalti petunjuk, dengan batas minimum 0."""
    skor = SKOR_AWAL
    for hasil in daftar_hasil:
        if hasil["status"] == "malware_dibuka":
            skor -= PENALTI_MALWARE
        elif hasil["status"] == "salah_hapus":
            skor -= PENALTI_SALAH_HAPUS
    try:
        jumlah_petunjuk = max(0, int(jumlah_petunjuk))
    except (TypeError, ValueError):
        jumlah_petunjuk = 0
    skor -= jumlah_petunjuk * PENALTI_PETUNJUK
    return max(0, skor)


def kategori_risiko(skor):
    """Mengubah skor menjadi kategori risiko."""
    if skor > 80:
        return "RENDAH"
    elif skor > 50:
        return "SEDANG"
    else:
        return "TINGGI"


def kategori_risiko_file(skor_risiko):
    if skor_risiko >= BATAS_RISIKO_TINGGI:
        return "TINGGI"
    if skor_risiko >= BATAS_RISIKO_SEDANG:
        return "SEDANG"
    return "RENDAH"


def rapikan_link(teks):
    """Validasi URL lalu sisakan host dan path tanpa kredensial atau query."""
    if not isinstance(teks, str) or not teks or any(kar.isspace() for kar in teks):
        return None

    pemisah = re.search(r"[?#]", teks)
    if pemisah:
        teks = teks[:pemisah.start()].replace("\\", "/") + teks[pemisah.start():]
    else:
        teks = teks.replace("\\", "/")

    skema = re.match(r"^([a-z][a-z0-9+.-]*)://", teks, re.IGNORECASE)
    if skema and skema.group(1).lower() not in ("http", "https"):
        return None

    try:
        url = urlsplit(teks if skema else "https://" + teks)
        nama_host = url.hostname
        url.port
    except ValueError:
        return None
    if url.scheme.lower() not in ("http", "https") or not nama_host:
        return None

    try:
        nama_host = unquote(nama_host, errors="strict")
    except UnicodeError:
        return None

    if ":" in nama_host:
        try:
            ipaddress.IPv6Address(nama_host)
        except ValueError:
            return None
        if "%" in nama_host:
            return None
        host = f"[{nama_host.lower()}]"
    else:
        if any(
            karakter.isspace()
            or unicodedata.category(karakter) == "Cc"
            or karakter in "#%/:<>?@[\\]^|"
            for karakter in nama_host
        ):
            return None
        try:
            host = nama_host.encode("idna").decode("ascii").lower()
        except UnicodeError:
            return None

    if host.endswith("."):
        host = host[:-1]
    if not host.startswith("["):
        host = _normalisasi_host_ipv4(host)
        if host is None:
            return None
    if "." not in host and not host.startswith("["):
        return None

    path = "" if url.path in ("", "/") else url.path
    return {
        "host": host,
        "path": path,
        "tampil": host + path,
        "https": url.scheme.lower() == "https",
        "ada_at": bool(url.username or url.password),
        "dibuang": bool(url.query or url.fragment),
    }


def jarak_edit(a, b):
    """Hitung jumlah perubahan minimum untuk mengubah satu teks menjadi teks lain."""
    jarak = [[i] + [0] * len(b) for i in range(len(a) + 1)]
    for j in range(len(b) + 1):
        jarak[0][j] = j
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            jarak[i][j] = min(
                jarak[i - 1][j] + 1,
                jarak[i][j - 1] + 1,
                jarak[i - 1][j - 1] + (a[i - 1] != b[j - 1]),
            )
    return jarak[len(a)][len(b)]


def domain_utama(host):
    """Ambil domain utama menggunakan daftar akhiran yang dipakai versi web."""
    label = host.split(".")
    akhiran_tingkat_dua = ("co", "ac", "go", "or", "web", "my", "sch", "net", "com")
    jumlah_label = (
        3
        if len(label) >= 3
        and label[-2] in akhiran_tingkat_dua
        and len(label[-1]) == 2
        else 2
    )
    return ".".join(label[-jumlah_label:])


def cek_mirip_merek(host, daftar_merek):
    """Cari domain yang memakai atau menyerupai nama merek dalam daftar."""
    utama = domain_utama(host)
    merek_resmi = next((merek for merek in daftar_merek if utama == merek), None)
    if merek_resmi:
        return {"resmi": merek_resmi}

    for merek in daftar_merek:
        nama_merek = merek.split(".")[0]
        nama_host = utama.split(".")[0]
        if jarak_edit(nama_host, nama_merek) <= 2:
            return {
                "mirip": merek,
                "alasan": f'Beda tipis dengan {merek} ("{nama_host}" vs "{nama_merek}").',
            }
        if nama_merek in nama_host:
            return {
                "mirip": merek,
                "alasan": (
                    f"Memakai nama {nama_merek} dengan tambahan kata, "
                    f"padahal domain resminya {merek}."
                ),
            }
        if nama_merek in host.split(".")[:-2]:
            return {
                "mirip": merek,
                "alasan": f"Nama {nama_merek} cuma ada di depan alamat. Domain aslinya {utama}.",
            }
    return None


def ciri_teknis_link(link):
    """Kembalikan semua tanda teknis yang terdeteksi pada URL yang sudah dirapikan."""
    host = link["host"]
    ciri = []
    if re.fullmatch(r"\d{1,3}(?:\.\d{1,3}){3}", host) or host.startswith("["):
        ciri.append("alamatnya berupa angka IP")
    if link["ada_at"]:
        ciri.append("ada tanda @ yang bisa menyamarkan tujuan")
    if host in PEMENDEK_LINK:
        ciri.append("memakai pemendek link, jadi tujuannya nggak kelihatan")
    if len(host.split(".")) >= 5:
        ciri.append("subdomainnya berlapis-lapis")
    if not link["https"]:
        ciri.append("bukan HTTPS")
    if any(label.startswith("xn--") for label in host.split(".")):
        ciri.append("memakai huruf non-Latin yang bisa menyerupai huruf biasa (punycode)")
    return ciri


def nilai_risiko_link(link, daftar_merek, ada_desakan):
    """Nilai tiga tanda tahap pertama di web dengan bobot yang sama."""
    if isinstance(link, str):
        link = rapikan_link(link)
    if link is None:
        raise ValueError("link harus berupa URL valid atau hasil rapikan_link().")

    mirip = None if daftar_merek is None else cek_mirip_merek(link["host"], daftar_merek)
    ciri = ciri_teknis_link(link)
    if isinstance(ada_desakan, bool):
        desakan = ada_desakan
    elif isinstance(ada_desakan, str):
        desakan = bool(ada_desakan and ada_desakan != "Nggak ada")
    elif ada_desakan is None:
        desakan = False
    else:
        desakan = any(
            str(tanda or "").strip() and tanda != "Nggak ada"
            for tanda in ada_desakan
        )

    aturan = [
        {
            "nama": "Mirip merek",
            "bobot": BOBOT_LINK["mirip_merek"],
            "status": (
                BELUM_TERBUKTI if daftar_merek is None
                else COCOK if mirip and mirip.get("mirip")
                else TIDAK_COCOK
            ),
            "alasan": (
                "Daftar merek tidak tersedia, jadi kemiripan belum bisa dibuktikan."
                if daftar_merek is None
                else mirip["alasan"] if mirip and mirip.get("mirip")
                else f"Ini domain resmi {mirip['resmi']}."
                if mirip and mirip.get("resmi")
                else "Nggak mirip merek di daftar FileMate."
            ),
        },
        {
            "nama": "Ciri teknis",
            "bobot": BOBOT_LINK["ciri_teknis"],
            "status": COCOK if ciri else TIDAK_COCOK,
            "alasan": (
                "; ".join(ciri) + "."
                if ciri
                else "Bukan alamat IP, tanpa tanda @, bukan pemendek link. HTTPS bukan tanda aman."
            ),
        },
        {
            "nama": "Desakan",
            "bobot": BOBOT_LINK["desakan"],
            "status": COCOK if desakan else TIDAK_COCOK,
            "alasan": "Ada desakan dari pengirim." if desakan else "Nggak ada yang bikin kamu buru-buru.",
        },
    ]
    skor = sum(aturan_link["bobot"] for aturan_link in aturan if aturan_link["status"] == COCOK)
    return {
        "skor": skor,
        "skor_maks": sum(BOBOT_LINK.values()),
        "kategori": kategori_risiko_file(skor),
        "aturan": aturan,
    }


def _rapikan(teks):
    return " ".join(str(teks or "").split()).casefold()


def _jenis_asli(file):
    ext = _rapikan(file.get("realExt"))
    if not ext:
        return ""
    return "Aplikasi" if ext in EKSTENSI_APLIKASI else "Dokumen"


def _cek_sumber(fakta):
    sumber, resmi = fakta.get("sumber"), fakta.get("sumberResmi")
    if not _rapikan(sumber) or not _rapikan(resmi):
        return BELUM_TERBUKTI, "Sumber file atau sumber resminya tidak diketahui."
    if _rapikan(sumber) != _rapikan(resmi):
        return COCOK, f"Dikirim dari {sumber}, bukan dari {resmi}."
    return TIDAK_COCOK, f"Dikirim dari sumber resmi: {resmi}."


def _cek_jenis(fakta, file):
    diaku, asli = fakta.get("jenisDiaku"), _jenis_asli(file)
    if not _rapikan(diaku) or not asli:
        return BELUM_TERBUKTI, "Jenis yang diaku atau jenis aslinya tidak diketahui."
    if _rapikan(diaku) != _rapikan(asli):
        return COCOK, f"Mengaku {diaku}, padahal aslinya {asli}."
    return TIDAK_COCOK, f"Jenisnya sesuai pengakuan: {asli}."


def _cek_checksum(file):
    resmi, hash_file = _rapikan(file.get("expectedHash")), _rapikan(file.get("hash"))
    if not resmi or not hash_file:
        return BELUM_TERBUKTI, "Tidak ada kode resmi untuk dibandingkan."
    if resmi != hash_file:
        return COCOK, "Kode file berbeda dengan kode resmi."
    return TIDAK_COCOK, "Kode file sama dengan kode resmi."


def _cek_konteks(fakta):
    konteks = fakta.get("konteks") or []
    if isinstance(konteks, str):
        konteks = [konteks]
    tanda = [str(t).strip() for t in konteks if str(t or "").strip()]
    if tanda:
        return COCOK, "Ada desakan: " + "; ".join(tanda) + "."
    return TIDAK_COCOK, "Tidak ada desakan atau permintaan berbahaya."


def nilai_risiko_file(file):
    """Nilai risiko file dengan bobot yang sama seperti kalkulator web."""
    file = file or {}
    fakta = file.get("fakta") or {}
    hasil = {
        "sumber": _cek_sumber(fakta),
        "jenis": _cek_jenis(fakta, file),
        "checksum": _cek_checksum(file),
        "konteks": _cek_konteks(fakta),
    }
    aturan = [
        {
            "nama": nama,
            "bobot": BOBOT_ATURAN[nama],
            "status": hasil[nama][0],
            "alasan": hasil[nama][1],
        }
        for nama in URUTAN_ATURAN
    ]
    skor_risiko = sum(a["bobot"] for a in aturan if a["status"] == COCOK)
    return {
        "skor": skor_risiko,
        "kategori": kategori_risiko_file(skor_risiko),
        "aturan": aturan,
    }


def aturan_terlewat(file, dicek):
    """Ambil aturan berisiko yang belum diperiksa, kecuali aturan konteks."""
    dicek = set(dicek)
    return [
        aturan["nama"]
        for aturan in nilai_risiko_file(file)["aturan"]
        if aturan["status"] == COCOK
        and aturan["nama"] != "konteks"
        and aturan["nama"] not in dicek
    ]


def aturan_terlemah(terlewat):
    """Pilih aturan yang paling sering terlewat; seri diputuskan berdasarkan bobot."""
    if not terlewat:
        return None
    return max(URUTAN_ATURAN, key=lambda nama: (terlewat.count(nama), BOBOT_ATURAN[nama]))


def cari_kelemahan(daftar_hasil):
    """Ambil jenis kesalahan terbanyak; jika seri, pilih yang muncul lebih dulu."""
    jumlah_salah = {}
    for hasil in daftar_hasil:
        if hasil["status"] != "tepat":
            jenis = hasil["jenis"]
            jumlah_salah[jenis] = jumlah_salah.get(jenis, 0) + 1

    kelemahan = "-"
    for jenis in jumlah_salah:
        if kelemahan == "-" or jumlah_salah[jenis] > jumlah_salah[kelemahan]:
            kelemahan = jenis
    return kelemahan


def _uji(nama_kasus, soal_list, pilihan_list, skor_harapan, kategori_harapan, kelemahan_harapan):
    daftar_hasil = [periksa_jawaban(s, p) for s, p in zip(soal_list, pilihan_list)]
    skor = hitung_skor(daftar_hasil)
    kategori = kategori_risiko(skor)
    kelemahan = cari_kelemahan(daftar_hasil)
    lulus = (skor, kategori, kelemahan) == (skor_harapan, kategori_harapan, kelemahan_harapan)
    print(f"[{'LULUS' if lulus else 'GAGAL'}] {nama_kasus}")
    print(f"        skor={skor} kategori={kategori} kelemahan={kelemahan}")
    return lulus


if __name__ == "__main__":
    soal_contoh = [
        {"jenis": "SPOOFING", "nama_asli": "Undangan.pdf.exe", "bahaya": True},
        {"jenis": "HASH", "nama_asli": "Installer_Game.exe", "bahaya": True},
        {"jenis": "FATIGUE", "nama_asli": "Tiket_Wisata.pdf", "bahaya": False},
    ]

    print("== Contoh 1 simulasi ==")
    pilihan_contoh = ["aman", "bahaya", "bahaya"]
    daftar_hasil = [periksa_jawaban(s, p) for s, p in zip(soal_contoh, pilihan_contoh)]
    for h in daftar_hasil:
        print(" ", h)
    skor = hitung_skor(daftar_hasil)
    print("  Skor     :", skor)
    print("  Kategori :", kategori_risiko(skor))
    print("  Kelemahan:", cari_kelemahan(daftar_hasil))

    print("\n== Kasus uji ==")
    soal_fatigue = [{"jenis": "FATIGUE", "nama_asli": f"File_{i}.exe", "bahaya": True} for i in range(8)]
    hasil_uji = [
        _uji("Semua jawaban tepat", soal_contoh, ["bahaya", "bahaya", "aman"], 100, "RENDAH", "-"),
        _uji("Contoh campuran (seri -> yang pertama)", soal_contoh, ["aman", "bahaya", "bahaya"], 75, "SEDANG", "SPOOFING"),
        _uji("Semua salah", soal_contoh, ["aman", "aman", "bahaya"], 55, "SEDANG", "SPOOFING"),
        _uji("8 malware dibuka -> skor tidak minus", soal_fatigue, ["aman"] * 8, 0, "TINGGI", "FATIGUE"),
    ]
    print("\n== Batas kategori ==")
    for s, harapan in [(100, "RENDAH"), (81, "RENDAH"), (80, "SEDANG"), (51, "SEDANG"), (50, "TINGGI"), (0, "TINGGI")]:
        ok = kategori_risiko(s) == harapan
        hasil_uji.append(ok)
        print(f"[{'LULUS' if ok else 'GAGAL'}] skor {s:>3} -> {kategori_risiko(s)}")

    print(f"\n{sum(hasil_uji)}/{len(hasil_uji)} uji lulus")