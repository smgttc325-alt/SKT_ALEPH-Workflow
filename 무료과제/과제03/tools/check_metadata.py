"""공개 이미지의 메타데이터(특히 GPS 위치 정보)와 파일 구조를 검사한다 (T03-C26, C28).

파이썬 표준 라이브러리만 쓴다 (Pillow 없이 동작).

    py tools/check_metadata.py                 # samples/ 와 evidence/ 전체
    py tools/check_metadata.py evidence/final  # 원하는 폴더나 파일만
    py tools/check_metadata.py --self-test     # 검사기가 GPS를 실제로 찾는지 확인
    (--out 결과.md 를 붙이면 같은 표를 UTF-8 파일로도 쓴다)

검사하는 것
- 실제 형식: 확장자가 아니라 파일 앞부분 시그니처로 판단한다.
- 메타데이터 칸
  - PNG: eXIf(EXIF), tEXt · zTXt · iTXt(글자 정보, XMP 포함), tIME(수정 시각)
  - JPEG: APP1 Exif, APP1 XMP, APP13(IPTC), COM(주석)
  - GIF: 주석 확장, 응용 확장(XMP 등) / WebP: EXIF, XMP 청크 / SVG: <metadata> 요소
- GPS: EXIF 안의 GPSInfo IFD(태그 0x8825)를 찾아 GPS 항목 수를 센다.
  XMP나 글자 정보에 GPS 좌표 문자열(GPSLatitude 등)이 있는지도 본다.
- 구조: PNG는 청크 CRC와 IEND, 압축된 화소 데이터를 끝까지 풀어 크기가 맞는지,
  JPEG는 SOI부터 SOS까지의 구간과 끝의 EOI를 확인한다 (기본 이미지 뷰어가 열 수 있는지의 근거).

GPS가 한 건이라도 나오면 종료 코드 1을 돌려준다.
"""

import re
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TARGETS = ["samples", "evidence"]
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"}
GPS_TEXT = re.compile(rb"GPS(Latitude|Longitude|Altitude|Position|Coordinates)", re.I)
PNG_SIG = b"\x89PNG\r\n\x1a\n"


class Report:
    def __init__(self, path):
        self.path = path
        self.kind = "?"
        self.size = ""
        self.blocks = []      # 찾은 메타데이터 칸 이름
        self.exif = False
        self.gps = 0          # GPS 항목 수
        self.problems = []    # 구조 문제
        self.checked = True   # 구조 검사를 했는지

    @property
    def structure(self):
        if self.problems:
            return "문제: " + "; ".join(self.problems)
        return "정상" if self.checked else "검사 안 함"


# EXIF (TIFF) ------------------------------------------------------------------

def read_ifd(tiff, offset, endian):
    """IFD 하나의 항목을 {태그: (타입, 개수, 값 4바이트)}로 돌려준다."""
    if offset + 2 > len(tiff):
        raise ValueError("IFD 위치가 파일 밖")
    (count,) = struct.unpack(endian + "H", tiff[offset:offset + 2])
    entries = {}
    for i in range(count):
        at = offset + 2 + i * 12
        if at + 12 > len(tiff):
            raise ValueError("IFD 항목이 잘림")
        tag, typ, n = struct.unpack(endian + "HHI", tiff[at:at + 8])
        entries[tag] = (typ, n, tiff[at + 8:at + 12])
    return entries


def exif_gps_count(tiff):
    """TIFF 머리로 시작하는 EXIF 데이터에서 GPS 항목 수를 센다."""
    if tiff[:2] == b"II":
        endian = "<"
    elif tiff[:2] == b"MM":
        endian = ">"
    else:
        raise ValueError("TIFF 바이트 순서 표시가 없음")
    (ifd0,) = struct.unpack(endian + "I", tiff[4:8])
    entries = read_ifd(tiff, ifd0, endian)
    if 0x8825 not in entries:
        return 0
    (gps_offset,) = struct.unpack(endian + "I", entries[0x8825][2])
    return max(1, len(read_ifd(tiff, gps_offset, endian)))


def add_exif(report, tiff, label):
    report.exif = True
    report.blocks.append(label)
    try:
        report.gps += exif_gps_count(tiff)
    except (ValueError, struct.error) as err:
        report.problems.append(f"EXIF 읽기 실패({err})")


def add_text(report, label, text):
    report.blocks.append(label)
    if GPS_TEXT.search(text):
        report.gps += 1


# 형식별 검사 ------------------------------------------------------------------

def check_png(data, r):
    r.kind = "PNG"
    pos, idat, ihdr, ended = 8, bytearray(), None, False
    while pos + 8 <= len(data):
        length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        crc = data[pos + 8 + length:pos + 12 + length]
        name = ctype.decode("latin-1")
        if len(body) < length or len(crc) < 4:
            r.problems.append(f"{name} 청크가 중간에 끊김")
            break
        if zlib.crc32(ctype + body) & 0xFFFFFFFF != struct.unpack(">I", crc)[0]:
            r.problems.append(f"{name} CRC 불일치")
        if ctype == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body[:13])
        elif ctype == b"IDAT":
            idat += body
        elif ctype == b"eXIf":
            add_exif(r, body, "eXIf")
        elif ctype in (b"iTXt", b"tEXt"):
            keyword = body.split(b"\0", 1)[0].decode("latin-1")
            add_text(r, f"{name}({keyword})", body)
        elif ctype == b"zTXt":
            keyword, _, rest = body.partition(b"\0")
            try:
                text = zlib.decompress(rest[1:])
            except zlib.error:
                text = b""
            add_text(r, f"zTXt({keyword.decode('latin-1')})", text)
        elif ctype == b"tIME":
            r.blocks.append("tIME")
        elif ctype == b"IEND":
            ended = True
            break
        pos += 12 + length

    if ihdr is None:
        r.problems.append("IHDR 없음")
        return
    width, height, depth, color, _, _, interlace = ihdr
    r.size = f"{width}×{height}"
    if not ended:
        r.problems.append("IEND 없음(파일이 잘림)")
    try:
        raw = zlib.decompress(bytes(idat))
    except zlib.error as err:
        r.problems.append(f"화소 데이터 압축 풀기 실패({err})")
        return
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(color)
    if channels and not interlace:
        expected = height * (1 + (width * channels * depth + 7) // 8)
        if len(raw) != expected:
            r.problems.append(f"화소 데이터 크기 {len(raw)} ≠ {expected}")


def check_jpeg(data, r):
    r.kind = "JPEG"
    pos = 2
    while pos + 4 <= len(data):
        if data[pos] != 0xFF:
            r.problems.append(f"{pos}바이트에서 표식이 어긋남")
            return
        marker = data[pos + 1]
        if marker == 0xFF:  # 채움 바이트
            pos += 1
            continue
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:
            pos += 2
            continue
        (seglen,) = struct.unpack(">H", data[pos + 2:pos + 4])
        seg = data[pos + 4:pos + 2 + seglen]
        if len(seg) < seglen - 2:
            r.problems.append("구간이 중간에 끊김")
            return
        if marker in (0xC0, 0xC1, 0xC2) and len(seg) >= 5:
            h, w = struct.unpack(">HH", seg[1:5])
            r.size = f"{w}×{h}"
        elif marker == 0xE0 and seg.startswith(b"JFIF\0"):
            r.blocks.append("APP0 JFIF(해상도 단위만)")
        elif marker == 0xE1 and seg.startswith(b"Exif\0\0"):
            add_exif(r, seg[6:], "APP1 Exif")
        elif marker == 0xE1 and seg.startswith(b"http://ns.adobe.com/xap/1.0/\0"):
            add_text(r, "APP1 XMP", seg)
        elif marker == 0xED:
            r.blocks.append("APP13(IPTC)")
        elif marker == 0xFE:
            add_text(r, "COM(주석)", seg)
        elif 0xE2 <= marker <= 0xEF:
            r.blocks.append(f"APP{marker - 0xE0}")
        if marker == 0xDA:  # 화소 데이터 시작: 끝의 EOI만 확인
            if not data.rstrip(b"\0").endswith(b"\xff\xd9"):
                r.problems.append("끝 표식(EOI) 없음")
            if not r.size:
                r.problems.append("크기 정보(SOF) 없음")
            return
        pos += 2 + seglen
    r.problems.append("화소 데이터(SOS)까지 가지 못함")


def check_gif(data, r):
    r.kind = "GIF"
    w, h, flags = struct.unpack("<HHB", data[6:11])
    r.size = f"{w}×{h}"
    pos = 13 + (3 * 2 ** ((flags & 7) + 1) if flags & 0x80 else 0)
    while pos < len(data):
        block = data[pos]
        if block == 0x3B:  # 끝
            return
        if block == 0x21:  # 확장
            label = data[pos + 1]
            pos += 2
            payload = bytearray()
            while pos < len(data) and data[pos]:
                payload += data[pos + 1:pos + 1 + data[pos]]
                pos += 1 + data[pos]
            pos += 1
            if label == 0xFE:
                add_text(r, "주석 확장", bytes(payload))
            elif label == 0xFF:
                add_text(r, f"응용 확장({bytes(payload[:11]).decode('latin-1')})", bytes(payload))
        elif block == 0x2C:  # 이미지
            lflags = data[pos + 9]
            pos += 10 + (3 * 2 ** ((lflags & 7) + 1) if lflags & 0x80 else 0) + 1
            while pos < len(data) and data[pos]:
                pos += 1 + data[pos]
            pos += 1
        else:
            r.problems.append(f"알 수 없는 블록 0x{block:02x}")
            return
    r.problems.append("끝 표식 없음")


def check_webp(data, r):
    r.kind = "WebP"
    pos = 12
    while pos + 8 <= len(data):
        ctype, length = data[pos:pos + 4], struct.unpack("<I", data[pos + 4:pos + 8])[0]
        body = data[pos + 8:pos + 8 + length]
        if ctype == b"VP8X" and len(body) >= 10:
            r.size = f"{1 + int.from_bytes(body[4:7], 'little')}×{1 + int.from_bytes(body[7:10], 'little')}"
        elif ctype == b"VP8L" and len(body) >= 5:
            bits = int.from_bytes(body[1:5], "little")
            r.size = r.size or f"{(bits & 0x3FFF) + 1}×{((bits >> 14) & 0x3FFF) + 1}"
        elif ctype == b"VP8 " and len(body) >= 10:
            w, h = struct.unpack("<HH", body[6:10])
            r.size = r.size or f"{w & 0x3FFF}×{h & 0x3FFF}"
        elif ctype == b"EXIF":
            add_exif(r, body[6:] if body.startswith(b"Exif\0\0") else body, "EXIF")
        elif ctype == b"XMP ":
            add_text(r, "XMP", body)
        pos += 8 + length + (length & 1)


def check_bmp(data, r):
    r.kind = "BMP"
    w, h = struct.unpack("<ii", data[18:26])
    r.size = f"{w}×{abs(h)}"
    r.checked = False  # BMP에는 EXIF·GPS를 담는 칸이 없다


def check_svg(data, r):
    r.kind = "SVG(글자)"
    r.checked = False
    if re.search(rb"<metadata", data, re.I):
        add_text(r, "<metadata>", data)
    elif GPS_TEXT.search(data):
        r.gps += 1


def check_file(path):
    return check_bytes(path.read_bytes(), Report(path))


def check_bytes(data, r):
    if not data:
        r.kind, r.checked = "빈 파일", False
        return r
    if data.startswith(PNG_SIG):
        check = check_png
    elif data.startswith(b"\xff\xd8\xff"):
        check = check_jpeg
    elif data[:6] in (b"GIF87a", b"GIF89a"):
        check = check_gif
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        check = check_webp
    elif data[:2] == b"BM":
        check = check_bmp
    elif b"<svg" in data[:1024]:
        check = check_svg
    else:
        r.kind, r.checked = "이미지 아님", False
        if b"Exif\0\0" in data or GPS_TEXT.search(data):
            r.gps += 1
        return r
    try:
        check(data, r)
    except (struct.error, IndexError, ValueError) as err:
        r.problems.append(f"읽는 중 멈춤({err})")
    return r


def self_test():
    """검사기가 GPS를 실제로 찾아내는지, 메모리에서 만든 파일로 확인한다 (파일은 남기지 않음).

    결과가 0건이라는 것이 "검사기가 못 본 것"이 아님을 보이기 위한 양성 대조군이다.
    """
    def tiff(with_gps):
        # IFD0: 항목 1개(GPSInfo 또는 Orientation) → GPS IFD: 항목 2개(GPSVersionID, GPSLatitudeRef)
        head = b"II*\0" + struct.pack("<I", 8)
        if with_gps:
            ifd0 = struct.pack("<H", 1) + struct.pack("<HHII", 0x8825, 4, 1, 26) + struct.pack("<I", 0)
            gps = (struct.pack("<H", 2) + struct.pack("<HHI", 0x0000, 1, 4) + bytes([2, 3, 0, 0])
                   + struct.pack("<HHI", 0x0001, 2, 2) + b"N\0\0\0" + struct.pack("<I", 0))
            return head + ifd0 + gps
        return head + struct.pack("<H", 1) + struct.pack("<HHIHH", 0x0112, 3, 1, 1, 0) + struct.pack("<I", 0)

    def png_with(chunk_type, body):
        base = (ROOT / "samples" / "transparent-circles.png").read_bytes()
        at = 8 + 8 + 13 + 4  # 시그니처 + IHDR 청크 바로 뒤
        chunk = struct.pack(">I", len(body)) + chunk_type + body + struct.pack(">I", zlib.crc32(chunk_type + body) & 0xFFFFFFFF)
        return base[:at] + chunk + base[at:]

    def jpeg_with(payload):
        base = (ROOT / "samples" / "landscape-sunset.jpg").read_bytes()
        return base[:2] + b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload + base[2:]

    xmp = b'<x:xmpmeta><rdf:Description exif:GPSLatitude="37,33.0N"/></x:xmpmeta>'
    cases = [
        ("JPEG + EXIF GPS", jpeg_with(b"Exif\0\0" + tiff(True)), True, 2),
        ("JPEG + EXIF(GPS 없음)", jpeg_with(b"Exif\0\0" + tiff(False)), True, 0),
        ("JPEG + XMP GPS", jpeg_with(b"http://ns.adobe.com/xap/1.0/\0" + xmp), False, 1),
        ("PNG + eXIf GPS", png_with(b"eXIf", tiff(True)), True, 2),
        ("PNG + iTXt XMP GPS", png_with(b"iTXt", b"XML:com.adobe.xmp\0\0\0\0\0" + xmp), False, 1),
        ("PNG(원본 그대로)", (ROOT / "samples" / "transparent-circles.png").read_bytes(), False, 0),
    ]
    lines = ["| 대조 파일 (메모리에서 만듦) | 기대 EXIF | 기대 GPS | 결과 EXIF | 결과 GPS | 구조 | 판정 |",
             "|---|---|---|---|---|---|---|"]
    failed = 0
    for name, data, want_exif, want_gps in cases:
        r = check_bytes(data, Report(Path(name)))
        ok = r.exif == want_exif and r.gps == want_gps and not r.problems
        failed += not ok
        lines.append(f"| {name} | {'있음' if want_exif else '없음'} | {want_gps} | "
                     f"{'있음' if r.exif else '없음'} | {r.gps} | {r.structure} | {'PASS' if ok else 'FAIL'} |")
    lines += ["", f"자체 검사 {len(cases)}건 중 {len(cases) - failed}건 PASS"]
    return lines, failed


def collect(targets):
    files = []
    for target in targets:
        p = (ROOT / target) if not Path(target).is_absolute() else Path(target)
        if p.is_file():
            files.append(p)
        elif p.is_dir():
            files += [f for f in sorted(p.rglob("*")) if f.is_file() and f.suffix.lower() in IMAGE_EXT]
        else:
            print(f"찾을 수 없음: {target}", file=sys.stderr)
    return files


def show(path):
    try:
        return path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return path.as_posix()


def main(argv):
    out = None
    if "--out" in argv:  # 결과 표를 UTF-8 파일로도 남긴다
        at = argv.index("--out")
        out = Path(argv[at + 1])
        argv = argv[:at] + argv[at + 2:]
    if "--self-test" in argv:
        lines, failed = self_test()
        text = "\n".join(lines) + "\n"
        print(text, end="")
        if out:
            (out if out.is_absolute() else Path.cwd() / out).write_bytes(text.encode("utf-8"))
        return 1 if failed else 0
    files = collect(argv or DEFAULT_TARGETS)
    reports = [check_file(f) for f in files]
    lines = ["| 파일 | 실제 형식 | 크기(px) | 메타데이터 칸 | EXIF | GPS | 구조 |",
             "|---|---|---|---|---|---|---|"]
    for r in reports:
        blocks = ", ".join(r.blocks) or "없음"
        lines.append(f"| `{show(r.path)}` | {r.kind} | {r.size or '-'} | {blocks} | "
                     f"{'있음' if r.exif else '없음'} | {r.gps} | {r.structure} |")
    gps_total = sum(r.gps for r in reports)
    exif_files = sum(1 for r in reports if r.exif)
    lines += ["", f"검사한 파일 {len(reports)}개 · EXIF가 있는 파일 {exif_files}개 · GPS 위치 정보 {gps_total}건"]
    text = "\n".join(lines) + "\n"
    print(text, end="")
    if out:
        (out if out.is_absolute() else Path.cwd() / out).write_bytes(text.encode("utf-8"))
    return 1 if gps_total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
