"""설치 파일 분석기 테스트. 출처: johnnystore 6dc01fe (보관본) backend/tests/test_pe_extractor.py (분석기와 함께 옮겼다)"""

from __future__ import annotations

import io
import struct
import zipfile
from pathlib import Path

import pytest
from PIL import Image

from app.store import analyze as px
from tests import packages
from tests.conftest import make_pe

NOTEPAD = Path(r"C:\Windows\System32\notepad.exe")


def _write(tmp_path, name: str, data: bytes) -> Path:
    p = tmp_path / name
    p.write_bytes(data)
    return p


@pytest.mark.parametrize(
    ("machine", "expected"), [(0x8664, "x64"), (0x014C, "x86"), (0xAA64, "arm64")]
)
def test_architecture_from_pe_machine_field(tmp_path, machine, expected):
    path = _write(tmp_path, "tool.exe", make_pe(machine))
    info = px.inspect_binary(path, "tool.exe")
    assert info.file_type == "exe"
    assert info.machine == machine
    assert info.architecture == expected


def test_installer_stub_uses_filename_architecture(tmp_path):
    path = _write(tmp_path, "a.exe", make_pe(0x014C))
    info = px.inspect_binary(path, "WLT_0.3.1_x64-setup.exe")
    assert info.architecture == "x64"
    assert info.machine == 0x014C
    assert any("32비트" in w for w in info.warnings)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("CPU / Memory / GPU monitor for Windows x64 (tray)", "x64"),
        ("Native ARM64 build", "arm64"),
        ("A 32-bit x86 helper", ""),
        ("Box64x editor", ""),
    ],
)
def test_arch_hint_only_trusts_explicit_64bit_markers(text, expected):
    assert px._arch_hint(text) == expected


@pytest.mark.parametrize(
    ("filename", "data"),
    [
        ("fake.exe", b"this is not an executable at all" * 4),
        ("dos-only.exe", b"MZ" + b"\x00" * 200),  # MZ 는 있지만 PE 시그니처 없음
        ("renamed.msi", make_pe()),  # 확장자와 내용 불일치
        ("renamed.zip", make_pe()),
        ("archive.7z", b"PK\x03\x04" + b"\x00" * 64),
    ],
)
def test_magic_number_mismatch_is_rejected(tmp_path, filename, data):
    path = _write(tmp_path, filename, data)
    with pytest.raises(px.BinaryValidationError):
        px.inspect_binary(path, filename)


@pytest.mark.parametrize("filename", ["script.bat", "tool.exe.txt", "payload.scr", "noext"])
def test_extension_whitelist(filename):
    with pytest.raises(px.BinaryValidationError):
        px.file_type_from_name(filename)


@pytest.mark.parametrize(
    ("filename", "expected"),
    [
        ("My-App_1.2.3_x64-setup.exe", ("My App", "1.2.3", "x64")),
        ("CMG Monitor Setup 1.0.0.exe", ("CMG Monitor", "1.0.0", "unknown")),
        ("tool-v2.10-arm64.zip", ("tool", "2.10", "arm64")),
        ("plain.exe", ("plain", "", "unknown")),
    ],
)
def test_guess_from_filename(filename, expected):
    assert px.guess_from_filename(filename) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1, 2, 3, 0", "1.2.3"),
        ("10.0.26100.9818 (WinBuild.160101.0800)", "10.0.26100.9818"),
        ("1.2.3+abcdef", "1.2.3"),
        ("v2.0", "2.0"),
        ("", ""),
        ("release build", ""),
    ],
)
def test_normalize_version(raw, expected):
    assert px.normalize_version(raw) == expected


def test_zip_picks_main_exe_and_falls_back_without_one(tmp_path):
    with_exe = tmp_path / "bundle.zip"
    with zipfile.ZipFile(with_exe, "w") as zf:
        zf.writestr("App/readme.txt", "hello")
        zf.writestr("App/uninstall.exe", make_pe(0x014C) + b"\x00" * 4096)
        zf.writestr("App/App.exe", make_pe(0xAA64))
    info = px.inspect_binary(with_exe, "bundle.zip")
    assert info.file_type == "zip"
    assert info.inner_path == "App/App.exe"
    assert info.architecture == "arm64"

    without = tmp_path / "docs-1.4.zip"
    with zipfile.ZipFile(without, "w") as zf:
        zf.writestr("readme.txt", "hello")
    info = px.inspect_binary(without, "docs-1.4.zip")
    assert info.inner_path == ""
    assert info.from_filename and info.product_name == "docs"
    assert info.suggested_version("docs-1.4.zip") == "1.4"


def test_ico_to_png_picks_largest_frame():
    src = Image.new("RGBA", (64, 64), (255, 0, 0, 255))
    buf = io.BytesIO()
    src.save(buf, format="ICO", sizes=[(16, 16), (32, 32), (64, 64)])
    png = px.ico_to_png(buf.getvalue())
    with Image.open(io.BytesIO(png)) as out:
        assert out.format == "PNG"
        assert out.size == (px.ICON_SIZE, px.ICON_SIZE)
        assert out.getpixel((128, 128))[:3] == (255, 0, 0)


@pytest.mark.skipif(not NOTEPAD.exists(), reason="실제 Windows 바이너리가 있을 때만")
def test_real_windows_binary_metadata_and_icon():
    info = px.inspect_binary(NOTEPAD, "notepad.exe")
    assert info.architecture == "x64"
    assert info.company_name == "Microsoft Corporation"
    assert info.file_description
    assert info.suggested_version("notepad.exe")[0].isdigit()
    assert info.icon_png and info.icon_png[:8] == b"\x89PNG\r\n\x1a\n"
    assert not info.from_filename


def test_isolated_run_reports_architecture_and_rejects_mismatch(tmp_path):
    exe = _write(tmp_path, "upload.part", make_pe(0x8664))
    result = px.run_isolated(exe, "My-Tool_2.1.0_x64-setup.exe", tmp_path / "icon.png")
    assert result["architecture"] == "x64"
    assert result["suggested"] == {"name": "My Tool", "version": "2.1.0", "summary": ""}
    assert not (tmp_path / "icon.png").exists()  # 아이콘 없는 PE

    fake = _write(tmp_path, "fake.part", b"<html><script>alert(1)</script></html>" * 4)
    assert "error" in px.run_isolated(fake, "fake.exe", tmp_path / "x.png")


# ── 플랫폼별 형식 (ADR-0020): Android·macOS·Linux ──


def _icon_size(data: bytes | None) -> tuple[int, int]:
    assert data and data[:8] == b"\x89PNG\r\n\x1a\n"
    with Image.open(io.BytesIO(data)) as im:
        return im.size


@pytest.mark.parametrize(
    ("platform", "accepted", "rejected"),
    [
        ("windows", ["a.exe", "a.MSI", "a.zip"], ["a.apk", "a.dmg", "a.deb"]),
        ("android", ["a.apk", "A.APK"], ["a.exe", "a.aab", "a.zip"]),
        ("macos", ["a.dmg", "a.pkg", "a.zip"], ["a.exe", "a.apk", "a.app"]),
        ("linux", ["a.AppImage", "a.deb", "a.rpm", "a-1.0.tar.gz", "a.tar.xz"], ["a.exe", "a.gz", "a.zip", "a.snap"]),
    ],
)
def test_each_platform_accepts_only_its_own_formats(platform, accepted, rejected):
    for name in accepted:
        assert px.file_type_from_name(name, platform)
    for name in rejected:
        with pytest.raises(px.BinaryValidationError):
            px.file_type_from_name(name, platform)
    assert px.file_type_from_name("a.tar.gz", "linux") == "tar.gz"  # 두 겹 확장자


def test_apk_manifest_resources_icon_architecture_and_signature(tmp_path):
    path = _write(tmp_path, "notes.part", packages.make_apk())
    info = px.inspect_binary(path, "notes-release.apk", "android")
    assert info.file_type == "apk"
    assert info.product_name == "메모 앱"  # resources.arsc 의 한국어 이름을 먼저
    assert info.bundle_id == "com.example.notes"
    assert (info.product_version, info.file_version) == ("2.1.0", "21")
    assert info.min_os == "Android 8.0 이상"
    assert info.architecture == "arm64"
    assert info.is_signed and info.signed_known
    assert _icon_size(info.icon_png) == (px.ICON_SIZE, px.ICON_SIZE)
    assert info.suggested_version("notes-release.apk") == "2.1.0"


def test_apk_adaptive_icon_is_composited_and_cropped(tmp_path):
    path = _write(tmp_path, "notes.part", packages.make_apk(adaptive=True))
    info = px.inspect_binary(path, "notes.apk", "android")
    assert _icon_size(info.icon_png) == (px.ICON_SIZE, px.ICON_SIZE)
    with Image.open(io.BytesIO(info.icon_png)) as im:
        assert im.getpixel((128, 128)) == (255, 255, 255, 255)  # 앞 그림(흰색)이 가운데를 덮는다


@pytest.mark.parametrize(
    ("abis", "expected"),
    [((), "neutral"), (("armeabi-v7a",), "arm"), (("arm64-v8a", "x86_64"), "universal"), (("x86_64",), "x64")],
)
def test_apk_architecture_from_native_libraries(tmp_path, abis, expected):
    info = px.inspect_binary(_write(tmp_path, "a.part", packages.make_apk(abis=abis)), "a.apk", "android")
    assert info.architecture == expected


def test_unsigned_apk_and_zip_without_manifest(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "a.part", packages.make_apk(signed=False)), "a.apk", "android")
    assert not info.is_signed and any("서명" in w for w in info.warnings)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("readme.txt", "not an app")
    with pytest.raises(px.BinaryValidationError, match="AndroidManifest"):
        px.inspect_binary(_write(tmp_path, "b.part", buf.getvalue()), "b.apk", "android")


def test_broken_apk_falls_back_to_file_name(tmp_path):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("AndroidManifest.xml", b"<manifest/>")  # 텍스트 XML: 빌드하지 않은 매니페스트
    info = px.inspect_binary(_write(tmp_path, "b.part", buf.getvalue()), "Pocket-Notes_1.4.0_arm64.apk", "android")
    assert info.suggested_name("Pocket-Notes_1.4.0_arm64.apk") == "Pocket Notes"
    assert info.suggested_version("Pocket-Notes_1.4.0_arm64.apk") == "1.4.0"
    assert info.architecture == "arm64"
    assert not info.signed_known  # 분석하지 못했으니 서명 여부를 모른다


def test_mac_zip_reads_app_bundle_not_helper(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "m.part", packages.make_mac_zip()), "Notes-3.4.0.zip", "macos")
    assert info.file_type == "zip"
    assert info.product_name == "Notes for Mac"
    assert info.product_version == "3.4.0" and info.bundle_id == "com.example.notes"
    assert info.min_os == "macOS 12.0 이상"
    assert info.architecture == "universal"
    assert info.inner_path == "Notes.app"
    assert info.legal_copyright == "© 2026 Example"
    assert info.is_signed
    assert _icon_size(info.icon_png) == (px.ICON_SIZE, px.ICON_SIZE)

    unsigned = px.inspect_binary(_write(tmp_path, "u.part", packages.make_mac_zip(signed=False)), "Notes.zip", "macos")
    assert not unsigned.is_signed


def test_same_zip_is_read_as_windows_or_macos_by_platform(tmp_path):
    path = _write(tmp_path, "m.part", packages.make_mac_zip())
    windows = px.inspect_binary(path, "Notes.zip", "windows")
    assert windows.inner_path == "" and any(".exe" in w for w in windows.warnings)


@pytest.mark.parametrize(("head", "expected"), [(packages.macho_fat(0x0100000C), "arm64"), (b"\xcf\xfa\xed\xfe" + struct.pack("<I", 0x01000007), "x64"), (b"\xca\xfe\xba\xbe\x00\x00\x00\x34", "unknown")])
def test_macho_architecture(head, expected):
    assert px.macho_arch(head + b"\0" * 64) == expected


def test_pkg_distribution(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "p.part", packages.make_pkg()), "Notes.pkg", "macos")
    assert info.file_type == "pkg"
    assert info.product_name == "Notes Installer"
    assert (info.product_version, info.bundle_id) == ("3.4.1", "com.example.notes")
    assert info.architecture == "universal"
    assert info.min_os == "macOS 11.0 이상"
    assert info.is_signed
    assert not px.inspect_binary(_write(tmp_path, "q.part", packages.make_pkg(signed=False)), "Notes.pkg", "macos").is_signed


def test_dmg_needs_udif_trailer(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "d.part", packages.make_dmg()), "Notes-3.4.0-universal.dmg", "macos")
    assert (info.file_type, info.architecture, info.signed_known) == ("dmg", "universal", False)
    assert info.suggested_name("Notes-3.4.0-universal.dmg") == "Notes"
    with pytest.raises(px.BinaryValidationError, match="디스크 이미지"):
        px.inspect_binary(_write(tmp_path, "e.part", b"\0" * 4096), "fake.dmg", "macos")


@pytest.mark.parametrize("compression", ["gz", "xz", "zst"])
def test_deb_control(tmp_path, compression):
    info = px.inspect_binary(_write(tmp_path, "x.part", packages.make_deb(compression)), "notes-app_3.4.0_amd64.deb", "linux")
    assert info.file_type == "deb"
    assert info.bundle_id == info.product_name == "notes-app"
    assert info.product_version == "3.4.0-rc1-1"  # 에포크(1:)를 떼고 ~ 를 - 로
    assert info.architecture == "x64"
    assert info.file_description == "Quick notes for the desktop"
    assert info.company_name == "Example Dev"  # 이메일은 뺀다
    assert not info.is_signed and info.signed_known


def test_rpm_header(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "r.part", packages.make_rpm()), "notes-app-3.4.0-1.fc41.aarch64.rpm", "linux")
    assert (info.file_type, info.product_name, info.product_version) == ("rpm", "notes-app", "3.4.0-1.fc41")
    assert (info.architecture, info.company_name) == ("arm64", "Example Inc.")
    assert info.file_description == "Quick notes for the desktop"
    assert info.is_signed
    assert not px.inspect_binary(_write(tmp_path, "s.part", packages.make_rpm(signed=False)), "a.rpm", "linux").is_signed


def test_appimage_and_tarball(tmp_path):
    info = px.inspect_binary(_write(tmp_path, "a.part", packages.make_appimage(0xB7)), "Notes-3.4.0-aarch64.AppImage", "linux")
    assert (info.file_type, info.architecture, info.signed_known) == ("appimage", "arm64", False)
    assert info.suggested_name("Notes-3.4.0-aarch64.AppImage") == "Notes"
    plain_elf = px.inspect_binary(_write(tmp_path, "b.part", packages.make_appimage(marker=b"")), "tool.AppImage", "linux")
    assert any("AppImage" in w for w in plain_elf.warnings)

    tar = px.inspect_binary(_write(tmp_path, "t.part", packages.make_targz()), "notes-3.4.0-linux-x86_64.tar.gz", "linux")
    assert (tar.file_type, tar.architecture, tar.product_name) == ("tar.gz", "x64", "notes")
    with pytest.raises(px.BinaryValidationError):
        px.inspect_binary(_write(tmp_path, "z.part", packages.make_targz()), "notes.tar.xz", "linux")


def test_isolated_run_passes_platform(tmp_path):
    apk = _write(tmp_path, "upload.part", packages.make_apk())
    icon = tmp_path / "icon.png"
    result = px.run_isolated(apk, "notes.apk", icon, "android")
    assert result["file_type"] == "apk" and result["bundle_id"] == "com.example.notes"
    assert result["suggested"]["name"] == "메모 앱"
    assert icon.is_file()
    assert "error" in px.run_isolated(apk, "notes.apk", tmp_path / "x.png")  # Windows 로는 .apk 를 받지 않는다
