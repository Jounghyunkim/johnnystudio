"""테스트용 설치 파일 만들기 (Android·macOS·Linux, ADR-0020). 실제 도구(aapt2·productbuild·dpkg-deb·rpmbuild) 없이 형식만 맞춘다.

make_pe(Windows) 는 conftest.py 에 있다.
"""

from __future__ import annotations

import gzip
import io
import plistlib
import struct
import tarfile
import zipfile
import zlib

from PIL import Image

# ── Android: 바이너리 XML(AXML)·resources.arsc ──

ANDROID_ATTRS = {
    "label": 0x01010001,
    "icon": 0x01010002,
    "drawable": 0x01010199,
    "minSdkVersion": 0x0101020C,
    "versionCode": 0x0101021B,
    "versionName": 0x0101021C,
}
STRING, REFERENCE, INT, COLOR = 0x03, 0x01, 0x10, 0x1C


def string_pool(strings: list[str]) -> bytes:
    """UTF-16 문자열 표"""
    offsets, data = [], b""
    for s in strings:
        offsets.append(len(data))
        data += struct.pack("<H", len(s)) + s.encode("utf-16-le") + b"\0\0"
    data += b"\0" * (-len(data) % 4)
    header = 28
    start = header + 4 * len(strings)
    return struct.pack("<HHIIIIII", 0x0001, header, start + len(data), len(strings), 0, 0, start, 0) + b"".join(struct.pack("<I", o) for o in offsets) + data


def make_axml(elements: list[tuple[str, list[tuple[str, int, int | str]]]]) -> bytes:
    """[(요소 이름, [(속성 이름, 값 종류, 값)])] → AXML. android 속성 이름은 문자열 표 앞쪽에 두고 리소스 ID 표로 잇는다"""
    names = list(ANDROID_ATTRS)
    strings = list(names)

    def idx(s: str) -> int:
        if s not in strings:
            strings.append(s)
        return strings.index(s)

    chunks = b""
    for name, attrs in elements:
        name_i = idx(name)
        body = b""
        for key, vtype, value in attrs:
            key_i = idx(key)
            if vtype == STRING:
                v = idx(str(value))
                body += struct.pack("<IIIHBBI", 0xFFFFFFFF, key_i, v, 8, 0, vtype, v)
            else:
                body += struct.pack("<IIIHBBI", 0xFFFFFFFF, key_i, 0xFFFFFFFF, 8, 0, vtype, int(value))
        ext = struct.pack("<IIHHHHHH", 0xFFFFFFFF, name_i, 20, 20, len(attrs), 0, 0, 0)
        node = struct.pack("<II", 1, 0xFFFFFFFF) + ext + body
        chunks += struct.pack("<HHI", 0x0102, 16, 8 + len(node)) + node
    resmap = struct.pack("<HHI", 0x0180, 8, 8 + 4 * len(names)) + b"".join(struct.pack("<I", ANDROID_ATTRS[n]) for n in names)
    body = string_pool(strings) + resmap + chunks
    return struct.pack("<HHI", 0x0003, 8, 8 + len(body)) + body


def make_arsc(values: list[tuple[int, bytes, int, int, int | str]]) -> bytes:
    """[(리소스 ID, 언어 2바이트, 화면 밀도, 값 종류, 값)] → resources.arsc (패키지 0x7f 하나)"""
    strings: list[str] = []

    def sidx(s: str) -> int:
        if s not in strings:
            strings.append(s)
        return strings.index(s)

    groups: dict[tuple[int, bytes, int], dict[int, tuple[int, int | str]]] = {}
    for res_id, lang, density, vtype, value in values:
        groups.setdefault(((res_id >> 16) & 0xFF, lang, density), {})[res_id & 0xFFFF] = (vtype, value)
    types = b""
    for (tid, lang, density), entries in groups.items():
        count = max(entries) + 1
        config = struct.pack("<I", 64) + b"\0" * 4 + lang.ljust(2, b"\0") + b"\0" * 4 + struct.pack("<H", density) + b"\0" * 48
        offsets, data = [], b""
        for e in range(count):
            if e not in entries:
                offsets.append(0xFFFFFFFF)
                continue
            vtype, v = entries[e]
            offsets.append(len(data))
            data += struct.pack("<HHI", 8, 0, 0) + struct.pack("<HBBI", 8, 0, vtype, sidx(str(v)) if vtype == STRING else int(v))
        header = 20 + 64
        body = struct.pack("<BBHII", tid, 0, 0, count, header + 4 * count) + config + b"".join(struct.pack("<I", o) for o in offsets) + data
        types += struct.pack("<HHI", 0x0201, header, 8 + len(body)) + body
    pkg_head = struct.pack("<I", 0x7F) + b"\0" * 256 + struct.pack("<IIIII", 0, 0, 0, 0, 0)
    pkg = struct.pack("<HHI", 0x0200, 8 + len(pkg_head), 8 + len(pkg_head) + len(types)) + pkg_head + types
    body = struct.pack("<I", 1) + string_pool(strings) + pkg
    return struct.pack("<HHI", 0x0002, 12, 8 + len(body)) + body


def png(size: int = 192, color: tuple[int, int, int, int] = (30, 140, 90, 255)) -> bytes:
    out = io.BytesIO()
    Image.new("RGBA", (size, size), color).save(out, format="PNG")
    return out.getvalue()


LABEL, ICON, FOREGROUND, BACKGROUND = 0x7F010000, 0x7F020000, 0x7F020001, 0x7F030000


def make_apk(*, adaptive: bool = False, signed: bool = True, abis: tuple[str, ...] = ("arm64-v8a",), version_name: str = "2.1.0") -> bytes:
    """메모 앱 APK: 이름(기본 Notes·한국어 메모 앱), 버전 2.1.0(21), 최소 Android 8.0, 아이콘"""
    manifest = make_axml(
        [
            ("manifest", [("package", STRING, "com.example.notes"), ("versionCode", INT, 21), ("versionName", STRING, version_name)]),
            ("uses-sdk", [("minSdkVersion", INT, 26)]),
            ("application", [("label", REFERENCE, LABEL), ("icon", REFERENCE, ICON)]),
        ]
    )
    values: list[tuple[int, bytes, int, int, int | str]] = [(LABEL, b"", 0, STRING, "Notes"), (LABEL, b"ko", 0, STRING, "메모 앱")]
    files = {"AndroidManifest.xml": manifest, "classes.dex": b"dex\n035\0" + b"\0" * 64}
    if adaptive:  # 적응형 아이콘: 앞 그림(png) + 뒤 색
        values += [
            (ICON, b"", 0xFFFE, STRING, "res/mipmap-anydpi-v26/ic_launcher.xml"),
            (FOREGROUND, b"", 640, STRING, "res/mipmap-xxxhdpi-v4/ic_launcher_foreground.png"),
            (BACKGROUND, b"", 0, COLOR, 0xFF3366CC),
        ]
        files["res/mipmap-anydpi-v26/ic_launcher.xml"] = make_axml(
            [("adaptive-icon", []), ("background", [("drawable", REFERENCE, BACKGROUND)]), ("foreground", [("drawable", REFERENCE, FOREGROUND)])]
        )
        files["res/mipmap-xxxhdpi-v4/ic_launcher_foreground.png"] = png(432, (255, 255, 255, 255))
    else:
        values += [(ICON, b"", 480, STRING, "res/mipmap-xxhdpi-v4/ic_launcher.png"), (ICON, b"", 640, STRING, "res/mipmap-xxxhdpi-v4/ic_launcher.png")]
        files["res/mipmap-xxhdpi-v4/ic_launcher.png"] = png(144)
        files["res/mipmap-xxxhdpi-v4/ic_launcher.png"] = png(192)
    files["resources.arsc"] = make_arsc(values)
    for abi in abis:
        files[f"lib/{abi}/libnotes.so"] = b"\x7fELF" + b"\0" * 60
    if signed:
        files["META-INF/CERT.RSA"] = b"0\x82" + b"\0" * 40
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    return out.getvalue()


# ── macOS ──


def macho_fat(*cpus: int) -> bytes:
    """universal(fat) Mach-O 머리 (CPU 마다 fat_arch 20바이트)"""
    return struct.pack(">II", 0xCAFEBABE, len(cpus)) + b"".join(struct.pack(">IIIII", c, 0, 4096 * (i + 1), 16, 12) for i, c in enumerate(cpus)) + b"\0" * 64


def icns(size: int = 512) -> bytes:
    out = io.BytesIO()
    Image.new("RGBA", (size, size), (200, 60, 60, 255)).save(out, format="ICNS")
    return out.getvalue()


def make_mac_zip(*, signed: bool = True) -> bytes:
    """Notes.app (Apple 실리콘·Intel 유니버설, macOS 12.0 이상) + 안에 든 도우미 앱 + __MACOSX 찌꺼기"""
    plist = plistlib.dumps(
        {
            "CFBundleName": "Notes",
            "CFBundleDisplayName": "Notes for Mac",
            "CFBundleShortVersionString": "3.4.0",
            "CFBundleVersion": "340",
            "CFBundleIdentifier": "com.example.notes",
            "CFBundleExecutable": "Notes",
            "CFBundleIconFile": "AppIcon",
            "LSMinimumSystemVersion": "12.0",
            "NSHumanReadableCopyright": "© 2026 Example",
        }
    )
    helper = plistlib.dumps({"CFBundleName": "Helper", "CFBundleShortVersionString": "9.9.9", "CFBundleExecutable": "Helper"}, fmt=plistlib.FMT_BINARY)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("__MACOSX/Notes.app/Contents/._Info.plist", b"junk")
        zf.writestr("Notes.app/Contents/Info.plist", plist)
        zf.writestr("Notes.app/Contents/MacOS/Notes", macho_fat(0x01000007, 0x0100000C))
        zf.writestr("Notes.app/Contents/Resources/AppIcon.icns", icns())
        zf.writestr("Notes.app/Contents/Frameworks/Helper.app/Contents/Info.plist", helper)
        if signed:
            zf.writestr("Notes.app/Contents/_CodeSignature/CodeResources", b"<plist/>")
    return out.getvalue()


def make_pkg(*, signed: bool = True) -> bytes:
    """productbuild 모양의 xar: 목차(zlib) + Distribution(zlib)"""
    distribution = b"""<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>Notes Installer</title>
  <options hostArchitectures="x86_64,arm64" customize="never"/>
  <allowed-os-versions><os-version min="11.0"/></allowed-os-versions>
  <pkg-ref id="com.example.notes.pkg" version="3.4.0">#notes.pkg</pkg-ref>
  <product id="com.example.notes" version="3.4.1"/>
</installer-gui-script>"""
    packed = zlib.compress(distribution)
    signature = "<signature style='RSA'><offset>0</offset><size>256</size></signature>" if signed else ""
    toc = f"""<?xml version="1.0" encoding="UTF-8"?>
<xar><toc><checksum style="sha1"><offset>0</offset><size>20</size></checksum>{signature}
<file id="1"><name>Distribution</name><type>file</type>
<data><offset>20</offset><length>{len(packed)}</length><size>{len(distribution)}</size><encoding style="application/x-gzip"/></data></file>
</toc></xar>""".encode()
    toc_packed = zlib.compress(toc)
    header = struct.pack(">4sHHQQI", b"xar!", 28, 1, len(toc_packed), len(toc), 1)
    return header + toc_packed + b"\0" * 20 + packed


def make_dmg() -> bytes:
    return b"\x78\xda" + b"\0" * 4000 + b"koly" + b"\0" * 508


# ── Linux ──


def _ar(members: list[tuple[str, bytes]]) -> bytes:
    out = b"!<arch>\n"
    for name, data in members:
        out += f"{name:<16}{0:<12}{0:<6}{0:<6}{100644:<8}{len(data):<10}".encode() + b"`\n" + data
        if len(data) % 2:
            out += b"\n"
    return out


def _tar(files: dict[str, bytes], mode: str) -> bytes:
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode=mode) as tf:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return out.getvalue()


def make_deb(compression: str = "xz") -> bytes:
    control = b"""Package: notes-app
Version: 1:3.4.0~rc1-1
Architecture: amd64
Maintainer: Example Dev <dev@example.com>
Description: Quick notes for the desktop
 Longer description line.
"""
    return _ar(
        [
            ("debian-binary", b"2.0\n"),
            (f"control.tar.{compression}", _tar({"./control": control}, f"w:{compression}")),
            ("data.tar.gz", _tar({"./usr/bin/notes": b"#!/bin/sh\n"}, "w:gz")),
        ]
    )


def _rpm_header(tags: list[tuple[int, int, bytes]]) -> bytes:
    index, store = b"", b""
    for tag, kind, value in tags:
        index += struct.pack(">IIII", tag, kind, len(store), 1)
        store += value
    return b"\x8e\xad\xe8\x01" + b"\0" * 4 + struct.pack(">II", len(tags), len(store)) + index + store


def make_rpm(*, signed: bool = True) -> bytes:
    lead = b"\xed\xab\xee\xdb" + b"\0" * 92
    sig = _rpm_header([(1000, 4, struct.pack(">I", 1234))] + ([(268, 7, b"\x89\x02" * 8)] if signed else []))
    sig += b"\0" * (-(len(lead) + len(sig)) % 8)
    header = _rpm_header(
        [(1000, 6, b"notes-app\0"), (1001, 6, b"3.4.0\0"), (1002, 6, b"1.fc41\0"), (1004, 9, b"Quick notes for the desktop\0"), (1011, 6, b"Example Inc.\0"), (1022, 6, b"aarch64\0")]
    )
    return lead + sig + header + b"payload"


def make_appimage(machine: int = 0x3E, marker: bytes = b"AI\x02") -> bytes:
    head = b"\x7fELF" + bytes([2, 1, 1, 0]) + marker.ljust(8, b"\0") + struct.pack("<HH", 2, machine)
    return head + b"\0" * (64 - len(head)) + b"hsqs" + b"\0" * 200


def make_targz() -> bytes:
    return gzip.compress(_tar({"notes/notes": b"#!/bin/sh\n"}, "w"))
