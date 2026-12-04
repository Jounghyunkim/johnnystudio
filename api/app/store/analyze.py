"""앱 배포 파일의 메타데이터와 아이콘을 뽑는다 (Store, ADR-0012 · 플랫폼별: ADR-0020).

출처: johnnystore 6dc01fe (보관본) backend/app/pe_extractor.py (Windows 부분). 분석 로직은 그대로 두고, 맨 아래 실행 방식만 바꿨다.
Android·macOS·Linux 분석은 2026-11-30 에 더했다 (ADR-0020). 새 의존성 없이 표준 라이브러리와 Pillow 만 쓴다.

Windows API 없이 순수 Python(`pefile`, `icoextract`, `Pillow`, `olefile`)만 쓴다.

지원 형식과 추출 내용 (플랫폼마다 받는 확장자가 다르다: PLATFORM_EXTENSIONS)
  Windows
    .exe   PE 헤더 Machine → 아키텍처, VS_VERSIONINFO → 이름/버전/개발자/소개,
           RT_GROUP_ICON → 256px PNG 아이콘, Authenticode 서명 포함 여부
    .msi   OLE SummaryInformation → 제품명/제조사/플랫폼
    .msix  AppxManifest.xml → 이름/버전/게시자/아키텍처/로고
    .zip   내부의 대표 .exe 를 찾아 위 PE 분석을 적용
    .7z    시그니처 검증 + 파일명 기반 추정
  Android
    .apk   바이너리 AndroidManifest.xml → 패키지 이름/버전/최소 Android, resources.arsc → 앱 이름·아이콘,
           lib/<ABI>/ → 아키텍처, 서명(v1 META-INF·v2+ 서명 블록) 포함 여부
  macOS
    .zip   안의 .app 번들: Info.plist → 이름/버전/번들 ID/최소 macOS, .icns 아이콘, Mach-O → 아키텍처, _CodeSignature
    .pkg   xar 목차 → Distribution·PackageInfo 의 이름/버전/아키텍처/최소 macOS, 서명 포함 여부
    .dmg   UDIF 끝 표시(koly) 검증 + 파일명 기반 추정 (디스크 이미지 안은 열지 않는다)
  Linux
    .deb   ar → control.tar.* 의 control → 패키지/버전/아키텍처/관리자/소개
    .rpm   헤더 → 이름/버전/릴리스/아키텍처/소개/공급자, 서명 포함 여부
    .AppImage  ELF 헤더 → 아키텍처, AppImage 표시(AI) 확인 + 파일명 기반 추정
    .tar.gz .tar.xz  시그니처 검증 + 파일명 기반 추정

회원이 올린 파일을 읽으므로 API 프로세스 안에서 돌리지 않는다. router 가 별도 프로세스로 부르고(run_isolated),
시간·메모리 한도를 건다. 파서가 멈추거나 죽어도 API 는 그대로다.

    python -m app.store.analyze <파일> <원래 파일 이름> [--icon 아이콘.png] [--platform windows|android|macos|linux]   → 표준 출력에 JSON
    python -m app.store.analyze --icon-from <그림> <저장할 PNG>              회원이 올린 아이콘을 256px PNG 로
    python -m app.store.analyze --screenshot-from <그림> <저장할 WebP>       Showroom 화면 그림을 1600px 이하 WebP 로
"""
from __future__ import annotations

import io
import logging
import os
import plistlib
import re
import struct
import tarfile
import tempfile
import zipfile
import zlib
from dataclasses import asdict, dataclass, field
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree

import olefile
import pefile
from icoextract import IconExtractor
from PIL import Image

log = logging.getLogger(__name__)

# 플랫폼별 허용 확장자 화이트리스트 → 내부 파일 타입 (ADR-0020). 키 순서 = 화면에 보이는 순서
PLATFORM_EXTENSIONS: dict[str, dict[str, str]] = {
    "windows": {".exe": "exe", ".msi": "msi", ".msix": "msix", ".zip": "zip", ".7z": "7z"},
    "android": {".apk": "apk"},
    "macos": {".dmg": "dmg", ".pkg": "pkg", ".zip": "zip"},
    "linux": {".appimage": "appimage", ".deb": "deb", ".rpm": "rpm", ".tar.gz": "tar.gz", ".tar.xz": "tar.xz"},
}
DEFAULT_PLATFORM = "windows"
# 예전 이름 (Windows). JohnnyStore 에서 옮긴 테스트가 쓴다
ALLOWED_EXTENSIONS: dict[str, str] = PLATFORM_EXTENSIONS["windows"]

# 파일 타입별로 기대하는 컨테이너 시그니처 (dmg 는 파일 끝의 koly 로 따로 본다)
_EXPECTED_MAGIC = {
    "exe": "pe", "msi": "ole", "msix": "zip", "zip": "zip", "7z": "7z",
    "apk": "zip", "pkg": "xar", "deb": "ar", "rpm": "rpm", "appimage": "elf", "tar.gz": "gzip", "tar.xz": "xz",
}  # fmt: skip
_MAGIC_LABEL = {
    "pe": "Windows 실행 파일(PE)", "ole": "MSI 설치 패키지", "zip": "ZIP 압축", "7z": "7-Zip 압축",
    "xar": "macOS 설치 패키지(xar)", "ar": "Debian 패키지(ar)", "rpm": "RPM 패키지", "elf": "Linux 실행 파일(ELF)",
    "gzip": "gzip 압축", "xz": "xz 압축",
}  # fmt: skip

_OLE_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")
_ZIP_MAGIC = b"PK\x03\x04"
_7Z_MAGIC = bytes.fromhex("377ABCAF271C")
_XAR_MAGIC = b"xar!"
_AR_MAGIC = b"!<arch>\n"
_RPM_MAGIC = bytes.fromhex("EDABEEDB")
_ELF_MAGIC = b"\x7fELF"
_GZIP_MAGIC = b"\x1f\x8b"
_XZ_MAGIC = bytes.fromhex("FD377A585A00")

# IMAGE_FILE_HEADER.Machine
MACHINE_TYPES: dict[int, str] = {
    0x8664: "x64",  # IMAGE_FILE_MACHINE_AMD64
    0x014C: "x86",  # IMAGE_FILE_MACHINE_I386
    0xAA64: "arm64",  # IMAGE_FILE_MACHINE_ARM64
    0x01C4: "arm",  # IMAGE_FILE_MACHINE_ARMNT
    0x0200: "ia64",  # IMAGE_FILE_MACHINE_IA64
}

ICON_SIZE = 256
_ZIP_INNER_EXE_LIMIT = 512 * 1024 * 1024  # zip 안의 exe 를 풀어 분석할 때의 최대 크기
_ZIP_AUX_EXE = re.compile(r"unins|uninstall|update|crash|helper|vc_?redist|dotnet|ffmpeg|elevate|setup-?helper", re.I)

_IMAGE_FILE_DLL = 0x2000
_DIR_SECURITY = 4
_DIR_COM_DESCRIPTOR = 14
_COMIMAGE_FLAGS_32BITREQUIRED = 0x2


class BinaryValidationError(ValueError):
    """확장자/시그니처 검증 실패. 메시지는 사용자에게 그대로 보여줄 수 있다."""


@dataclass
class BinaryInfo:
    file_type: str  # exe | msi | msix | zip | 7z | apk | dmg | pkg | deb | rpm | appimage | tar.gz | tar.xz
    architecture: str = "unknown"  # x64 | x86 | arm64 | arm | anycpu | neutral | universal | unknown
    machine: int | None = None  # PE Machine 원본 값
    product_name: str = ""
    file_description: str = ""
    company_name: str = ""
    file_version: str = ""
    product_version: str = ""
    original_filename: str = ""
    legal_copyright: str = ""
    is_signed: bool = False  # Authenticode 서명 블록 포함 여부 (서명의 유효성 검증은 아님)
    is_dotnet: bool = False
    is_installer: bool = False  # NSIS 설치 프로그램 스텁 (스텁의 아키텍처 ≠ 설치되는 앱의 아키텍처)
    subsystem: str = ""  # gui | console
    inner_path: str = ""  # zip 인 경우 분석에 사용한 내부 exe(또는 .app) 경로
    from_filename: bool = False  # 파일 내부에 메타데이터가 없어 파일명으로 이름을 추정했는지
    bundle_id: str = ""  # 패키지 이름 (Android applicationId, macOS 번들 ID, deb·rpm 패키지 이름)
    min_os: str = ""  # 최소 환경 (예: "Android 8.0 이상", "macOS 12.0 이상")
    signed_known: bool = True  # 서명 여부를 확인할 수 있는 형식인가 (dmg·AppImage·tar 는 확인하지 않는다)
    icon_png: bytes | None = field(default=None, repr=False)
    warnings: list[str] = field(default_factory=list)

    # ---- 등록 폼 기본값 -------------------------------------------------
    def suggested_name(self, filename: str = "") -> str:
        return self.product_name or self.file_description or guess_from_filename(filename)[0]

    def suggested_version(self, filename: str = "") -> str:
        return (
            normalize_version(self.product_version)
            or normalize_version(self.file_version)
            or guess_from_filename(filename)[1]
        )

    def suggested_summary(self, filename: str = "") -> str:
        desc = self.file_description
        return desc if desc and desc.casefold() != self.suggested_name(filename).casefold() else ""

    def to_dict(self) -> dict:
        data = asdict(self)
        data.pop("icon_png")
        data["has_icon"] = self.icon_png is not None
        return data


# ---------------------------------------------------------------------------
# 1) 확장자 화이트리스트 + Magic Number 교차 검증
# ---------------------------------------------------------------------------
def extension_of(filename: str, platform: str = DEFAULT_PLATFORM) -> str | None:
    """그 플랫폼이 받는 확장자 중 파일 이름이 끝나는 것 (.tar.gz 처럼 두 겹도). 없으면 None"""
    lower = filename.lower()
    return next((ext for ext in sorted(PLATFORM_EXTENSIONS.get(platform, {}), key=len, reverse=True) if lower.endswith(ext)), None)


def file_type_from_name(filename: str, platform: str = DEFAULT_PLATFORM) -> str:
    ext = extension_of(filename, platform)
    if ext is None:
        allowed = ", ".join(PLATFORM_EXTENSIONS.get(platform, ALLOWED_EXTENSIONS))
        raise BinaryValidationError(f"허용되지 않는 파일 형식입니다. 등록 가능한 형식: {allowed}")
    return PLATFORM_EXTENSIONS[platform][ext]


def sniff_magic(path: str | os.PathLike) -> str | None:
    """파일 앞부분의 시그니처로 실제 컨테이너 형식을 판별한다: pe | ole | zip | 7z | xar | ar | rpm | elf | gzip | xz | None."""
    with open(path, "rb") as fh:
        head = fh.read(64)
        if head[:2] == b"MZ":
            # DOS 헤더의 e_lfanew(0x3C) 가 가리키는 곳에 'PE\0\0' 가 있어야 진짜 PE 다.
            if len(head) < 64:
                return None
            (e_lfanew,) = struct.unpack_from("<I", head, 0x3C)
            fh.seek(e_lfanew)
            return "pe" if fh.read(4) == b"PE\x00\x00" else None
    if head[:8] == _OLE_MAGIC:
        return "ole"
    if head[:4] == _ZIP_MAGIC:
        return "zip"
    if head[:6] == _7Z_MAGIC:
        return "7z"
    if head[:4] == _XAR_MAGIC:
        return "xar"
    if head[:8] == _AR_MAGIC:
        return "ar"
    if head[:4] == _RPM_MAGIC:
        return "rpm"
    if head[:4] == _ELF_MAGIC:
        return "elf"
    if head[:2] == _GZIP_MAGIC:
        return "gzip"
    if head[:6] == _XZ_MAGIC:
        return "xz"
    return None


def has_udif_trailer(path: str | os.PathLike) -> bool:
    """macOS 디스크 이미지(UDIF .dmg)는 끝 512바이트가 'koly' 로 시작한다"""
    with open(path, "rb") as fh:
        fh.seek(0, os.SEEK_END)
        if fh.tell() < 1024:
            return False
        fh.seek(-512, os.SEEK_END)
        return fh.read(4) == b"koly"


def validate_binary(path: str | os.PathLike, filename: str, platform: str = DEFAULT_PLATFORM) -> str:
    """확장자와 실제 파일 시그니처가 일치하는지 검증하고 파일 타입을 돌려준다."""
    file_type = file_type_from_name(filename, platform)
    ext = extension_of(filename, platform)
    if file_type == "dmg":
        if not has_udif_trailer(path):
            raise BinaryValidationError("올바른 macOS 디스크 이미지(.dmg)가 아닙니다. 디스크 유틸리티나 hdiutil 로 만든 압축 이미지를 올려 주세요.")
        return file_type
    expected = _EXPECTED_MAGIC[file_type]
    actual = sniff_magic(path)
    if actual != expected:
        found = _MAGIC_LABEL.get(actual or "", "알 수 없는 형식")
        raise BinaryValidationError(f"확장자({ext})와 실제 파일 내용이 일치하지 않습니다. (감지된 형식: {found})")
    if expected == "zip" and not zipfile.is_zipfile(path):
        raise BinaryValidationError("손상되었거나 올바르지 않은 압축 파일입니다.")
    # 압축 목록을 읽는 검사(APK 의 AndroidManifest.xml 등)는 자식 프로세스의 분석기가 한다 (API 프로세스는 앞·끝 바이트만)
    return file_type


# ---------------------------------------------------------------------------
# 2) 파일명 기반 추정 (메타데이터가 없을 때의 폴백)
# ---------------------------------------------------------------------------
_VERSION_IN_NAME = re.compile(r"(?<![\d.])v?(\d+(?:\.\d+){1,3})(?![\d.])", re.I)
# 앞의 두 개(arm64·x64)는 _arch_hint 가 쓴다. 순서를 바꾸지 않는다
_ARCH_IN_NAME = [
    (re.compile(r"(?<![a-z0-9])(arm64|aarch64)(?![a-z0-9])", re.I), "arm64"),
    (re.compile(r"(?<![a-z0-9])(x64|amd64|x86[_-]64|win64|64[-_]?bit)(?![a-z0-9])", re.I), "x64"),
    (re.compile(r"(?<![a-z0-9])(x86|ia32|win32|i[3-6]86|32[-_]?bit)(?![a-z0-9])", re.I), "x86"),
    (re.compile(r"(?<![a-z0-9])(armhf|armel|armv7l?|armv7a|armeabi(?:-v7a)?)(?![a-z0-9])", re.I), "arm"),
    (re.compile(r"(?<![a-z0-9])(universal|universal2)(?![a-z0-9])", re.I), "universal"),
]
_NOISE_IN_NAME = re.compile(
    r"(?<![a-z0-9])(setup|installer|install|portable|windows|win|release|linux|macos|mac|osx|darwin|android|apk|appimage)(?![a-z0-9])", re.I
)


def guess_from_filename(filename: str) -> tuple[str, str, str]:
    """`My-App_1.2.3_x64-setup.exe` → ("My App", "1.2.3", "x64"). `app-1.0-linux.tar.gz` 의 .tar 도 뗀다."""
    stem = Path(filename).stem
    if stem.lower().endswith(".tar"):
        stem = stem[:-4]
    version = ""
    m = _VERSION_IN_NAME.search(stem)
    if m:
        version = m.group(1)
        stem = stem[: m.start()] + " " + stem[m.end() :]
    arch = "unknown"
    for pattern, label in _ARCH_IN_NAME:
        if pattern.search(stem):
            arch = label
            stem = pattern.sub(" ", stem)
            break
    stem = re.sub(r"[_\-.]+", " ", stem)  # 구분자를 공백으로 바꾼 뒤 잡음 단어 제거
    stem = _NOISE_IN_NAME.sub(" ", stem)
    name = re.sub(r"\s+", " ", stem).strip(" ()[]")
    return name, version, arch


def _arch_hint(text: str) -> str:
    """자유 텍스트에서 64비트 대상임을 명시한 표현을 찾는다: "x64" | "arm64" | ""."""
    for pattern, label in _ARCH_IN_NAME[:2]:
        if pattern.search(text):
            return label
    return ""


def normalize_version(raw: str) -> str:
    """`1, 2, 3, 0` / `10.0.1 (build 5)` / `1.2.3+abc` 같은 표기를 `1.2.3` 형태로 정리."""
    raw = (raw or "").strip()
    if not raw:
        return ""
    raw = re.sub(r"\s*,\s*", ".", raw)  # 옛 리소스 컴파일러의 "1, 2, 3, 4" 표기
    token = raw.split()[0].split("+")[0].strip(".,;")
    if not re.match(r"^v?\d", token):
        return ""
    token = token.lstrip("vV")
    parts = token.split(".")
    if len(parts) == 4 and parts[3] == "0":
        token = ".".join(parts[:3])
    return token[:40]


# ---------------------------------------------------------------------------
# 3) PE (.exe) 분석
# ---------------------------------------------------------------------------
def _decode(value) -> str:
    if isinstance(value, bytes):
        value = value.decode("utf-8", "replace")
    return str(value or "").replace("\x00", "").strip()


def _version_strings(pe: pefile.PE) -> dict[str, str]:
    """VS_VERSIONINFO 의 StringFileInfo 테이블에서 한국어 → 영어 → 첫 번째 순으로 고른다."""
    tables: list[tuple[str, dict[str, str]]] = []
    for file_info in getattr(pe, "FileInfo", None) or []:
        entries = file_info if isinstance(file_info, list) else [file_info]
        for entry in entries:
            if _decode(getattr(entry, "Key", b"")) != "StringFileInfo":
                continue
            for table in getattr(entry, "StringTable", None) or []:
                lang = _decode(getattr(table, "LangID", b""))[:4].lower()
                strings = {_decode(k): _decode(v) for k, v in table.entries.items()}
                tables.append((lang, strings))
    if not tables:
        return {}
    for preferred in ("0412", "0409"):
        for lang, strings in tables:
            if lang == preferred and strings.get("ProductName"):
                return strings
    return max(tables, key=lambda t: len(t[1]))[1]


def _fixed_version(pe: pefile.PE) -> tuple[str, str]:
    fixed = getattr(pe, "VS_FIXEDFILEINFO", None)
    if not fixed:
        return "", ""
    info = fixed[0] if isinstance(fixed, list) else fixed

    def fmt(ms: int, ls: int) -> str:
        return f"{ms >> 16}.{ms & 0xFFFF}.{ls >> 16}.{ls & 0xFFFF}"

    file_v = fmt(info.FileVersionMS, info.FileVersionLS)
    prod_v = fmt(info.ProductVersionMS, info.ProductVersionLS)
    return ("" if file_v == "0.0.0.0" else file_v, "" if prod_v == "0.0.0.0" else prod_v)


def _pe_architecture(pe: pefile.PE, is_dotnet: bool) -> str:
    machine = pe.FILE_HEADER.Machine
    arch = MACHINE_TYPES.get(machine, "unknown")
    if is_dotnet and machine == 0x014C:
        # .NET AnyCPU 어셈블리는 Machine 이 I386 이지만 x64 Windows 에서 64비트로 실행된다.
        try:
            rva = pe.OPTIONAL_HEADER.DATA_DIRECTORY[_DIR_COM_DESCRIPTOR].VirtualAddress
            (flags,) = struct.unpack_from("<I", pe.get_data(rva, 20), 16)
            if not flags & _COMIMAGE_FLAGS_32BITREQUIRED:
                arch = "anycpu"
        except Exception:  # noqa: BLE001 - 손상된 CLR 헤더는 무시
            pass
    return arch


def extract_pe_info(path: str | os.PathLike) -> BinaryInfo:
    """PE 헤더와 버전 리소스를 읽는다. 아이콘은 extract_icon_png() 가 따로 담당한다."""
    info = BinaryInfo(file_type="exe")
    # fast_load 로 헤더만 읽고, 필요한 리소스 디렉터리만 선택적으로 파싱한다 (대용량 설치 파일 대비).
    pe = pefile.PE(str(path), fast_load=True)
    try:
        info.machine = pe.FILE_HEADER.Machine
        dirs = pe.OPTIONAL_HEADER.DATA_DIRECTORY
        info.is_signed = len(dirs) > _DIR_SECURITY and dirs[_DIR_SECURITY].Size > 0
        info.is_dotnet = len(dirs) > _DIR_COM_DESCRIPTOR and dirs[_DIR_COM_DESCRIPTOR].Size > 0
        info.architecture = _pe_architecture(pe, info.is_dotnet)
        info.subsystem = {2: "gui", 3: "console"}.get(pe.OPTIONAL_HEADER.Subsystem, "")
        info.is_installer = any(s.Name.rstrip(b"\x00") == b".ndata" for s in pe.sections)  # NSIS 고유 섹션
        if pe.FILE_HEADER.Characteristics & _IMAGE_FILE_DLL:
            info.warnings.append("실행 파일이 아니라 DLL 로 표시된 파일입니다.")

        try:
            pe.parse_data_directories(
                directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_RESOURCE"]]
            )
        except Exception as exc:  # noqa: BLE001 - 리소스가 깨져도 헤더 정보는 살린다
            log.info("리소스 디렉터리 파싱 실패: %s", exc)

        strings = _version_strings(pe)
        fixed_file_v, fixed_prod_v = _fixed_version(pe)
        info.product_name = strings.get("ProductName", "")
        info.file_description = strings.get("FileDescription", "")
        info.company_name = strings.get("CompanyName", "")
        info.file_version = strings.get("FileVersion", "") or fixed_file_v
        info.product_version = strings.get("ProductVersion", "") or fixed_prod_v
        info.original_filename = strings.get("OriginalFilename", "")
        info.legal_copyright = strings.get("LegalCopyright", "")
    finally:
        pe.close()

    if info.architecture == "unknown":
        info.warnings.append(f"알 수 없는 CPU 아키텍처입니다 (Machine=0x{info.machine:04x}).")
    elif info.architecture in ("arm64", "arm"):
        info.warnings.append("ARM용 프로그램입니다. 일반 x64 PC에서는 실행되지 않을 수 있습니다.")
    return info


def ico_to_png(ico_bytes: bytes, size: int = ICON_SIZE) -> bytes:
    """.ico 안에서 가장 크고 색 깊이가 높은 이미지를 골라 size×size RGBA PNG 로 변환."""
    with Image.open(io.BytesIO(ico_bytes)) as im:  # Pillow 는 ICO 의 최대 해상도 프레임을 기본 선택
        im = im.convert("RGBA")
        if im.size != (size, size):
            im = im.resize((size, size), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, format="PNG", optimize=True)
        return out.getvalue()


def extract_icon_png(path: str | os.PathLike, size: int = ICON_SIZE) -> bytes | None:
    """.exe 에 임베딩된 대표 아이콘(첫 번째 RT_GROUP_ICON)을 PNG 로 추출한다. 없으면 None."""
    extractor = None
    try:
        extractor = IconExtractor(filename=str(path))
        ico = extractor.get_icon(num=0)  # 탐색기가 보여주는 것과 같은 첫 번째 아이콘 그룹
        return ico_to_png(ico.getvalue(), size)
    except Exception as exc:  # noqa: BLE001 - 아이콘이 없거나 손상된 경우는 정상 흐름
        log.info("아이콘 추출 실패 (%s): %s", Path(path).name, exc)
        return None
    finally:
        pe = getattr(extractor, "_pe", None)
        if pe is not None:
            pe.close()  # mmap 핸들을 닫아야 이후 파일 이동/삭제가 가능하다


def inspect_exe(path: str | os.PathLike) -> BinaryInfo:
    info = extract_pe_info(path)
    info.icon_png = extract_icon_png(path)
    return info


# ---------------------------------------------------------------------------
# 4) MSI / MSIX / ZIP / 7z
# ---------------------------------------------------------------------------
_MSI_PLATFORM = {"x64": "x64", "amd64": "x64", "intel64": "ia64", "intel": "x86", "arm64": "arm64", "arm": "arm"}


def inspect_msi(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="msi")
    with olefile.OleFileIO(str(path)) as ole:
        meta = ole.get_metadata()
        codepage = meta.codepage if isinstance(meta.codepage, int) and meta.codepage > 0 else 1252

        def text(value) -> str:
            if isinstance(value, bytes):
                for enc in ("utf-8" if codepage == 65001 else f"cp{codepage}", "utf-8", "cp1252"):
                    try:
                        return value.decode(enc).replace("\x00", "").strip()
                    except (UnicodeDecodeError, LookupError):
                        continue
                return value.decode("utf-8", "replace").strip()
            return str(value or "").strip()

        info.product_name = text(meta.subject)  # MSI 관례: Subject = 제품명
        info.company_name = text(meta.author)  # Author = 제조사
        info.file_description = text(meta.comments)
        platform = text(meta.template).split(";")[0].split(",")[0].strip().lower()  # 예: "x64;1033"
        info.architecture = _MSI_PLATFORM.get(platform, "x86" if platform == "" else "unknown")
    return info


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def inspect_msix(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="msix")
    with zipfile.ZipFile(path) as zf:
        try:
            manifest = zf.read("AppxManifest.xml")
        except KeyError:
            raise BinaryValidationError("유효한 MSIX 패키지가 아닙니다 (AppxManifest.xml 없음).") from None
        if len(manifest) > 2 * 1024 * 1024 or b"<!DOCTYPE" in manifest or b"<!ENTITY" in manifest:
            raise BinaryValidationError("MSIX 매니페스트를 읽을 수 없습니다.")
        root = ElementTree.fromstring(manifest)
        logo = ""
        for el in root.iter():
            tag = _local(el.tag)
            if tag == "Identity":
                info.product_version = el.get("Version", "")
                info.architecture = {"x64": "x64", "x86": "x86", "arm64": "arm64", "arm": "arm", "neutral": "neutral"}.get(
                    el.get("ProcessorArchitecture", "neutral").lower(), "unknown"
                )
                if not info.product_name:
                    info.product_name = el.get("Name", "")
            elif tag == "DisplayName" and el.text and not el.text.startswith("ms-resource:"):
                info.product_name = el.text.strip()
            elif tag == "PublisherDisplayName" and el.text and not el.text.startswith("ms-resource:"):
                info.company_name = el.text.strip()
            elif tag == "Description" and el.text and not el.text.startswith("ms-resource:"):
                info.file_description = el.text.strip()
            elif tag == "Logo" and el.text:
                logo = el.text.strip().replace("\\", "/")
        info.is_signed = "AppxSignature.p7x" in zf.namelist()
        info.icon_png = _msix_logo(zf, logo)
    return info


def _msix_logo(zf: zipfile.ZipFile, logo: str) -> bytes | None:
    """매니페스트의 Logo 경로(예: Assets/StoreLogo.png)에 대응하는 가장 큰 scale 변형을 찾는다."""
    if not logo:
        return None
    stem, ext = os.path.splitext(logo.lower())
    candidates = [
        zi
        for zi in zf.infolist()
        if zi.filename.lower().startswith(stem) and zi.filename.lower().endswith(ext) and zi.file_size < 5 * 1024 * 1024
    ]
    if not candidates:
        return None
    best = max(candidates, key=lambda zi: zi.file_size)
    try:
        with Image.open(io.BytesIO(zf.read(best))) as im:
            im = im.convert("RGBA")
            im.thumbnail((ICON_SIZE, ICON_SIZE), Image.LANCZOS)
            canvas = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
            canvas.paste(im, ((ICON_SIZE - im.width) // 2, (ICON_SIZE - im.height) // 2))
            out = io.BytesIO()
            canvas.save(out, format="PNG", optimize=True)
            return out.getvalue()
    except Exception as exc:  # noqa: BLE001
        log.info("MSIX 로고 변환 실패: %s", exc)
        return None


def _pick_main_exe(zf: zipfile.ZipFile) -> zipfile.ZipInfo | None:
    """zip 안에서 대표 실행 파일을 고른다: 보조 실행 파일 제외 → 얕은 경로 → 큰 파일 순."""
    exes = [
        zi
        for zi in zf.infolist()
        if not zi.is_dir()
        and zi.filename.lower().endswith(".exe")
        and not zi.flag_bits & 0x1  # 암호화된 항목 제외
        and 0 < zi.file_size <= _ZIP_INNER_EXE_LIMIT
    ]
    if not exes:
        return None

    def rank(zi: zipfile.ZipInfo):
        p = PurePosixPath(zi.filename.replace("\\", "/"))
        return (bool(_ZIP_AUX_EXE.search(p.name)), len(p.parts), -zi.file_size)

    return min(exes, key=rank)


def inspect_zip(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="zip")
    with zipfile.ZipFile(path) as zf:
        member = _pick_main_exe(zf)
        if member is None:
            info.warnings.append("압축 파일 안에서 실행 파일(.exe)을 찾지 못해 파일명으로 정보를 추정했습니다.")
            return info
        # zip 헤더의 크기 정보는 조작될 수 있으므로(zip bomb) 실제로 쓴 바이트 수로 한 번 더 제한한다.
        tmp = tempfile.NamedTemporaryFile(prefix="jszip_", suffix=".exe", delete=False)
        try:
            written = 0
            with tmp, zf.open(member) as src:
                while chunk := src.read(1024 * 1024):
                    written += len(chunk)
                    if written > _ZIP_INNER_EXE_LIMIT:
                        raise BinaryValidationError("압축 파일 내부의 실행 파일이 너무 큽니다.")
                    tmp.write(chunk)
            if sniff_magic(tmp.name) == "pe":
                inner = inspect_exe(tmp.name)
                inner.file_type = "zip"
                inner.inner_path = member.filename
                return inner
            info.warnings.append("압축 파일 안의 .exe 가 올바른 Windows 실행 파일이 아닙니다.")
        except BinaryValidationError:
            raise
        except Exception as exc:  # noqa: BLE001 - 내부 exe 분석 실패는 치명적이지 않다
            log.info("zip 내부 exe 분석 실패: %s", exc)
            info.warnings.append("압축 파일 안의 실행 파일을 분석하지 못했습니다.")
        finally:
            try:
                os.unlink(tmp.name)
            except OSError:
                pass
    return info


# ---------------------------------------------------------------------------
# 5) 공통 도우미 (Android·macOS·Linux)
# ---------------------------------------------------------------------------
_MEMBER_LIMIT = 64 * 1024 * 1024  # 압축 안의 정보 파일 하나(resources.arsc 등)를 풀 때의 최대 크기
_SMALL_LIMIT = 4 * 1024 * 1024  # 매니페스트·Info.plist·패키지 정보
_IMAGE_LIMIT = 8 * 1024 * 1024  # 아이콘 그림


def _read_member(zf: zipfile.ZipFile, name: str, limit: int) -> bytes:
    """압축 안 파일을 limit 바이트까지만 푼다. 헤더의 크기는 조작될 수 있어서(zip bomb) 실제로 푼 양으로 센다.
    넘으면 ValueError (분석만 건너뛰고 등록은 막지 않는다)"""
    with zf.open(name) as src:
        data = src.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"압축 안의 파일이 너무 크다: {name}")
    return data


def _inflate(data: bytes, limit: int) -> bytes:
    """zlib 압축을 limit 바이트까지만 푼다"""
    d = zlib.decompressobj()
    out = d.decompress(data, limit + 1)
    if len(out) > limit or d.unconsumed_tail:
        raise ValueError("압축을 푼 크기가 너무 크다")
    return out


def _xml(data: bytes) -> ElementTree.Element:
    """설치 파일 안의 작은 XML. 엔티티 선언은 받지 않는다 (msix 와 같은 규칙)"""
    if len(data) > _SMALL_LIMIT or b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise ValueError("읽을 수 없는 XML")
    return ElementTree.fromstring(data)


def _icon_png(im: Image.Image) -> bytes:
    """그림을 256×256 투명 배경 PNG 로 (비율 유지, 가운데)"""
    from PIL import ImageOps

    fitted = ImageOps.contain(im.convert("RGBA"), (ICON_SIZE, ICON_SIZE), Image.LANCZOS)
    canvas = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    canvas.paste(fitted, ((ICON_SIZE - fitted.width) // 2, (ICON_SIZE - fitted.height) // 2))
    out = io.BytesIO()
    canvas.save(out, format="PNG", optimize=True)
    return out.getvalue()


def _icon_from_bytes(data: bytes) -> bytes | None:
    """PNG·WebP·ICNS 그림 → 256px PNG. 읽지 못하면 None"""
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in ("PNG", "WEBP", "ICNS", "JPEG"):
                return None
            return _icon_png(im)
    except Exception as exc:  # noqa: BLE001 - 아이콘이 깨져도 나머지 정보는 살린다
        log.info("아이콘 변환 실패: %s", exc)
        return None


def _clean_version(raw: str) -> str:
    """패키지 버전을 Store 의 버전 모양(영문·숫자·. + _ -)으로: 1:2.3~rc1-1 → 2.3-rc1-1"""
    v = re.sub(r"^\d+:", "", raw.strip()).replace("~", "-")
    return re.sub(r"[^0-9A-Za-z.+_-]", "", v)[:40]


# ---------------------------------------------------------------------------
# 6) Android (.apk): 바이너리 XML(AXML)·resources.arsc 를 직접 읽는다
# ---------------------------------------------------------------------------
# android.R.attr 의 리소스 ID (난독화한 APK 는 속성 이름이 비어 있어 ID 로 찾는다)
_ANDROID_ATTRS = {
    0x01010001: "label",
    0x01010002: "icon",
    0x01010003: "name",
    0x01010199: "drawable",
    0x0101020C: "minSdkVersion",
    0x0101021B: "versionCode",
    0x0101021C: "versionName",
    0x01010270: "targetSdkVersion",
}
_ANDROID_VERSIONS = {
    16: "4.1", 17: "4.2", 18: "4.3", 19: "4.4", 21: "5.0", 22: "5.1", 23: "6.0", 24: "7.0", 25: "7.1", 26: "8.0", 27: "8.1",
    28: "9", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13", 34: "14", 35: "15", 36: "16",
}  # fmt: skip
_ANDROID_ABIS = {"arm64-v8a": "arm64", "armeabi-v7a": "arm", "armeabi": "arm", "x86_64": "x64", "x86": "x86"}


class _Ref(int):
    """리소스 참조 (@0x7f…). resources.arsc 에서 값을 찾는다"""


class _Color(int):
    """ARGB 색 값 (적응형 아이콘의 배경)"""


class _StringPool:
    """ResStringPool. 문자열은 필요한 것만 그때 읽는다 (큰 앱의 resources.arsc 에는 수만 개가 있다)"""

    def __init__(self, data: bytes, start: int) -> None:
        _kind, header, size = struct.unpack_from("<HHI", data, start)
        count, _styles, flags, strings_start, _styles_start = struct.unpack_from("<IIIII", data, start + 8)
        if count > 2_000_000:
            raise ValueError("문자열이 너무 많다")
        self.data, self.count, self.utf8 = data, count, bool(flags & 0x100)
        self.offsets = start + header
        self.base = start + strings_start
        self.end = min(start + size, len(data))

    def get(self, i: int) -> str:
        if not 0 <= i < self.count:
            return ""
        (off,) = struct.unpack_from("<I", self.data, self.offsets + 4 * i)
        p = self.base + off
        if self.utf8:  # UTF-16 길이(1~2바이트), UTF-8 길이(1~2바이트), 내용
            for _ in range(2):
                n = self.data[p]
                p += 1
                if n & 0x80:
                    n = ((n & 0x7F) << 8) | self.data[p]
                    p += 1
            return self.data[p : min(p + n, self.end)].decode("utf-8", "replace")
        (n,) = struct.unpack_from("<H", self.data, p)
        p += 2
        if n & 0x8000:
            (low,) = struct.unpack_from("<H", self.data, p)
            n, p = ((n & 0x7FFF) << 16) | low, p + 2
        return self.data[p : min(p + 2 * n, self.end)].decode("utf-16-le", "replace")


def _res_value(pool: _StringPool, vtype: int, value: int, raw: int = 0xFFFFFFFF) -> object:
    if vtype == 0x03:  # TYPE_STRING
        return pool.get(value)
    if vtype == 0x01:  # TYPE_REFERENCE
        return _Ref(value)
    if vtype in (0x10, 0x11):  # TYPE_INT_DEC·HEX
        return value
    if vtype == 0x12:  # TYPE_INT_BOOLEAN
        return value != 0
    if 0x1C <= vtype <= 0x1F:  # TYPE_INT_COLOR_*
        return _Color(value)
    return pool.get(raw) if raw != 0xFFFFFFFF else None


def parse_axml(data: bytes) -> list[tuple[str, dict[str, object]]]:
    """바이너리 XML 의 시작 요소들: [(요소 이름, {속성 이름: 값})]. 값은 str | int | bool | _Ref | _Color"""
    kind, header, size = struct.unpack_from("<HHI", data, 0)
    if kind != 0x0003:
        raise ValueError("바이너리 XML 이 아니다")
    pool: _StringPool | None = None
    res_ids: tuple[int, ...] = ()
    out: list[tuple[str, dict[str, object]]] = []
    pos, end = header, min(size, len(data))
    while pos + 8 <= end and len(out) < 20000:
        kind, chunk_header, chunk_size = struct.unpack_from("<HHI", data, pos)
        if chunk_size < 8:
            break
        if kind == 0x0001:  # 문자열 표
            pool = _StringPool(data, pos)
        elif kind == 0x0180:  # 속성 이름 → android.R.attr ID
            n = (chunk_size - chunk_header) // 4
            res_ids = struct.unpack_from(f"<{n}I", data, pos + chunk_header)
        elif kind == 0x0102 and pool is not None:  # 시작 요소
            ext = pos + chunk_header
            _ns, name, attr_start, attr_size, attr_count = struct.unpack_from("<IIHHH", data, ext)
            attrs: dict[str, object] = {}
            for i in range(min(attr_count, 256)):
                at = ext + attr_start + i * attr_size
                _ans, attr_name, raw, _vsize, _res0, vtype, value = struct.unpack_from("<IIIHBBI", data, at)
                known = _ANDROID_ATTRS.get(res_ids[attr_name]) if attr_name < len(res_ids) else None
                attrs[known or pool.get(attr_name)] = _res_value(pool, vtype, value, raw)
            out.append((pool.get(name), attrs))
        pos += chunk_size
    return out


def _arsc_entry_offset(data: bytes, offsets: int, flags: int, count: int, entry: int) -> int | None:
    if flags & 0x01:  # FLAG_SPARSE: (항목 번호 u16, 위치/4 u16) 가 번호 순서로
        for i in range(count):
            idx, off = struct.unpack_from("<HH", data, offsets + 4 * i)
            if idx == entry:
                return off * 4
            if idx > entry:
                return None
        return None
    if entry >= count:
        return None
    if flags & 0x02:  # FLAG_OFFSET16: 위치/4 u16, 0xFFFF = 없음
        (off,) = struct.unpack_from("<H", data, offsets + 2 * entry)
        return None if off == 0xFFFF else off * 4
    (off,) = struct.unpack_from("<I", data, offsets + 4 * entry)
    return None if off == 0xFFFFFFFF else off


def _arsc_value(data: bytes, at: int, pool: _StringPool) -> object:
    size, flags = struct.unpack_from("<HH", data, at)
    if flags & 0x0008:  # FLAG_COMPACT: 키 u16, 플래그 u16(윗 바이트가 값 종류), 값 u32
        (value,) = struct.unpack_from("<I", data, at + 4)
        return _res_value(pool, flags >> 8, value)
    if flags & 0x0001:  # 묶음 값(스타일 등)은 쓰지 않는다
        return None
    _vsize, _res0, vtype, value = struct.unpack_from("<HBBI", data, at + size)
    return _res_value(pool, vtype, value)


def arsc_values(data: bytes, res_id: int) -> list[tuple[bytes, int, object]]:
    """resources.arsc 에서 리소스 하나의 값을 설정마다: [(언어 2바이트, 화면 밀도, 값)]"""
    kind, header, size = struct.unpack_from("<HHI", data, 0)
    if kind != 0x0002:
        raise ValueError("resources.arsc 가 아니다")
    package_id, type_id, entry = res_id >> 24, (res_id >> 16) & 0xFF, res_id & 0xFFFF
    pool: _StringPool | None = None
    out: list[tuple[bytes, int, object]] = []
    pos, end = header, min(size, len(data))
    while pos + 8 <= end:
        kind, chunk_header, chunk_size = struct.unpack_from("<HHI", data, pos)
        if chunk_size < 8:
            break
        if kind == 0x0001 and pool is None:  # 값 문자열 표 (전역)
            pool = _StringPool(data, pos)
        elif kind == 0x0200 and pool is not None and struct.unpack_from("<I", data, pos + 8)[0] == package_id:
            sub, sub_end = pos + chunk_header, min(pos + chunk_size, end)
            while sub + 8 <= sub_end:
                skind, sheader, ssize = struct.unpack_from("<HHI", data, sub)
                if ssize < 8:
                    break
                if skind == 0x0201:  # ResTable_type: 한 설정(언어·밀도…)의 값들
                    tid, flags, _res, count, entries_start = struct.unpack_from("<BBHII", data, sub + 8)
                    if tid == type_id:
                        config = sub + 20  # ResTable_config: 크기 u32, mcc·mnc, 언어 2·나라 2, 방향·터치·밀도 u16 …
                        offset = _arsc_entry_offset(data, sub + sheader, flags, count, entry)
                        if offset is not None:
                            value = _arsc_value(data, sub + entries_start + offset, pool)
                            if value is not None:
                                out.append((data[config + 8 : config + 10], struct.unpack_from("<H", data, config + 14)[0], value))
                sub += ssize
        pos += chunk_size
    return out


def _resolve_text(arsc: bytes, value: object, depth: int = 0) -> str:
    """글자 값. 참조면 resources.arsc 에서 한국어 → 기본 → 영어 → 아무 언어 순으로 찾는다"""
    if isinstance(value, str):
        return value.strip()
    if not isinstance(value, _Ref) or not arsc or depth > 2:
        return ""
    values = arsc_values(arsc, value)
    for want in (b"ko", b"\x00\x00", b"en", None):
        for lang, _density, v in values:
            if want is None or lang == want:
                text = _resolve_text(arsc, v, depth + 1)
                if text:
                    return text
    return ""


def _density_rank(density: int) -> int:
    # 0xFFFE(anydpi)·0xFFFF(nodpi) 는 비트맵 고를 때 맨 뒤로
    return density if density < 0xFFFE else 0


def _apk_layer(zf: zipfile.ZipFile, arsc: bytes, ref: _Ref) -> Image.Image | _Color | None:
    """적응형 아이콘의 한 겹: 가장 큰 밀도의 그림, 또는 색. 벡터(XML)만 있으면 None"""
    for _lang, _density, v in sorted(arsc_values(arsc, ref), key=lambda e: _density_rank(e[1]), reverse=True):
        if isinstance(v, _Color):
            return v
        if isinstance(v, str) and v.lower().endswith((".png", ".webp")):
            with Image.open(io.BytesIO(_read_member(zf, v, _IMAGE_LIMIT))) as im:
                return im.convert("RGBA")
    return None


def _apk_icon(zf: zipfile.ZipFile, arsc: bytes, ref: _Ref) -> bytes | None:
    """앱 아이콘(@mipmap/ic_launcher) → 256px PNG.
    그림 파일(png·webp)이 있으면 가장 큰 밀도의 것을 쓴다. 적응형 아이콘(XML)만 있으면 앞 그림을 뒤 그림(또는 색) 위에 얹고,
    런처가 보여 주는 가운데(108dp 중 72dp)만 자른다. 앞 그림이 벡터(XML)면 None (회원이 아이콘을 직접 올린다)"""
    paths = [(d, v) for _lang, d, v in arsc_values(arsc, ref) if isinstance(v, str)]
    bitmaps = [(d, p) for d, p in paths if p.lower().endswith((".png", ".webp"))]
    if bitmaps:
        _density, path = max(bitmaps, key=lambda x: _density_rank(x[0]))
        return _icon_from_bytes(_read_member(zf, path, _IMAGE_LIMIT))
    xml = next((p for _d, p in paths if p.lower().endswith(".xml")), None)
    if xml is None:
        return None
    layers = {name: attrs.get("drawable") for name, attrs in parse_axml(_read_member(zf, xml, _SMALL_LIMIT)) if name in ("background", "foreground")}
    front = _apk_layer(zf, arsc, layers["foreground"]) if isinstance(layers.get("foreground"), _Ref) else None
    if not isinstance(front, Image.Image):
        return None
    side = front.width
    back = _apk_layer(zf, arsc, layers["background"]) if isinstance(layers.get("background"), _Ref) else None
    if isinstance(back, _Color):
        canvas = Image.new("RGBA", (side, side), ((back >> 16) & 255, (back >> 8) & 255, back & 255, (back >> 24) & 255))
    elif isinstance(back, Image.Image):
        canvas = back.resize((side, side), Image.LANCZOS)
    else:
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(front.resize((side, side), Image.LANCZOS))
    inset = side // 6
    return _icon_png(canvas.crop((inset, inset, side - inset, side - inset)))


def _apk_arch(names: list[str]) -> str:
    """lib/<ABI>/*.so 로 CPU 를 안다. 네이티브 라이브러리가 없으면 CPU 무관, 여럿이면 유니버설"""
    abis = {n.split("/")[1] for n in names if n.startswith("lib/") and n.count("/") >= 2 and n.endswith(".so")}
    if not abis:
        return "neutral"
    archs = {_ANDROID_ABIS[a] for a in abis if a in _ANDROID_ABIS}
    if len(archs) == 1:
        return archs.pop()
    return "universal" if archs else "unknown"


def _apk_signed(path: str | os.PathLike, names: list[str]) -> bool:
    """v1(META-INF/*.RSA·DSA·EC) 또는 v2+ 서명 블록(중앙 디렉터리 바로 앞의 'APK Sig Block 42')이 있는가. 유효한지는 보지 않는다"""
    if any(re.fullmatch(r"META-INF/[^/]+\.(RSA|DSA|EC)", n, re.I) for n in names):
        return True
    with open(path, "rb") as fh:
        fh.seek(0, os.SEEK_END)
        size = fh.tell()
        tail = min(size, 22 + 65535)  # 끝 레코드(EOCD) 22바이트 + 주석 64KB 안
        fh.seek(size - tail)
        buf = fh.read(tail)
        at = buf.rfind(b"PK\x05\x06")
        if at < 0 or at + 22 > len(buf):
            return False
        (directory,) = struct.unpack_from("<I", buf, at + 16)
        if directory < 32 or directory > size:
            return False
        fh.seek(directory - 16)
        return fh.read(16) == b"APK Sig Block 42"


def inspect_apk(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="apk")
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        if "AndroidManifest.xml" not in names:
            raise BinaryValidationError("Android 앱(APK)이 아닙니다 (AndroidManifest.xml 없음).")
        manifest = parse_axml(_read_member(zf, "AndroidManifest.xml", _SMALL_LIMIT))
        arsc = _read_member(zf, "resources.arsc", _MEMBER_LIMIT) if "resources.arsc" in names else b""
        label: object = None
        icon: object = None
        for name, attrs in manifest:
            if name == "manifest":
                info.bundle_id = str(attrs.get("package") or "")[:200]
                code = attrs.get("versionCode")
                info.file_version = str(code) if type(code) is int else ""
                info.product_version = _resolve_text(arsc, attrs.get("versionName"))[:60]
            elif name == "uses-sdk" and type(attrs.get("minSdkVersion")) is int:
                level = int(attrs["minSdkVersion"])  # type: ignore[call-overload]
                info.min_os = f"Android {_ANDROID_VERSIONS[level]} 이상" if level in _ANDROID_VERSIONS else f"Android API {level} 이상"
            elif name == "application":
                label, icon = attrs.get("label"), attrs.get("icon")
        info.product_name = _resolve_text(arsc, label)[:200]
        info.architecture = _apk_arch(names)
        info.is_signed = _apk_signed(path, names)
        if isinstance(icon, _Ref) and arsc:
            try:
                info.icon_png = _apk_icon(zf, arsc, icon)
            except Exception as exc:  # noqa: BLE001 - 아이콘이 없어도 나머지 정보는 살린다
                log.info("APK 아이콘 추출 실패: %s", exc)
    if not info.product_version:
        info.product_version = info.file_version
    if info.architecture in ("x86", "x64"):
        info.warnings.append("x86 전용 APK 입니다. 대부분의 휴대폰(ARM)에서는 설치되지 않습니다.")
    if not info.is_signed:
        info.warnings.append("APK 서명을 찾지 못했습니다. Android 는 서명하지 않은 APK 를 설치하지 않습니다.")
    return info


# ---------------------------------------------------------------------------
# 7) macOS (.zip 안의 .app · .pkg · .dmg)
# ---------------------------------------------------------------------------
_MACHO_CPUS = {0x01000007: "x64", 0x0100000C: "arm64", 0x00000007: "x86", 0x0000000C: "arm"}
_APP_PLIST = re.compile(r"(?:^|/)[^/]+\.app/Contents/Info\.plist$")
_MAC_ARCHES = {"x86_64": "x64", "arm64": "arm64", "i386": "x86"}


def macho_arch(head: bytes) -> str:
    """Mach-O 실행 파일 머리 → 아키텍처. 여러 CPU 를 담은 universal(fat) 바이너리는 universal"""
    if head[:4] in (b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"):
        (count,) = struct.unpack_from(">I", head, 4)
        if not 0 < count <= 16:  # 자바 class 파일도 cafebabe 로 시작한다
            return "unknown"
        step = 20 if head[3] == 0xBE else 32
        cpus = {struct.unpack_from(">I", head, 8 + i * step)[0] for i in range(count) if 12 + i * step <= len(head)}
        archs = {_MACHO_CPUS[c] for c in cpus if c in _MACHO_CPUS}
        return "universal" if len(archs) > 1 else next(iter(archs), "unknown")
    if head[:4] in (b"\xcf\xfa\xed\xfe", b"\xce\xfa\xed\xfe"):  # 64·32비트 (리틀 엔디언)
        return _MACHO_CPUS.get(struct.unpack_from("<I", head, 4)[0], "unknown")
    return "unknown"


def inspect_mac_zip(path: str | os.PathLike) -> BinaryInfo:
    """압축한 .app 번들. macOS 가 덧붙이는 __MACOSX/ 는 보지 않는다. 안에 든 도우미 앱보다 바깥 앱을 고른다"""
    info = BinaryInfo(file_type="zip")
    with zipfile.ZipFile(path) as zf:
        names = [n for n in zf.namelist() if not n.startswith("__MACOSX/")]
        plists = [n for n in names if _APP_PLIST.search(n)]
        if not plists:
            info.signed_known = False
            info.warnings.append("압축 파일 안에서 앱 번들(.app)을 찾지 못해 파일명으로 정보를 추정했습니다.")
            return info
        plist_path = min(plists, key=lambda n: (n.count(".app/"), n.count("/"), n))
        app_dir = plist_path[: -len("Contents/Info.plist")]
        pl = plistlib.loads(_read_member(zf, plist_path, _SMALL_LIMIT))  # 엔티티 선언은 plistlib 이 거부한다
        if not isinstance(pl, dict):
            raise ValueError("Info.plist 모양이 아니다")

        def text(key: str) -> str:
            value = pl.get(key)
            return str(value).strip() if isinstance(value, (str, int, float)) else ""

        info.product_name = (text("CFBundleDisplayName") or text("CFBundleName"))[:200]
        info.product_version = text("CFBundleShortVersionString") or text("CFBundleVersion")
        info.file_version = text("CFBundleVersion")
        info.bundle_id = text("CFBundleIdentifier")[:200]
        info.legal_copyright = text("NSHumanReadableCopyright")[:200]
        if text("LSMinimumSystemVersion"):
            info.min_os = f"macOS {text('LSMinimumSystemVersion')[:20]} 이상"
        info.inner_path = app_dir.rstrip("/")[:200]
        info.is_signed = f"{app_dir}Contents/_CodeSignature/CodeResources" in names
        executable = f"{app_dir}Contents/MacOS/{text('CFBundleExecutable')}"
        if text("CFBundleExecutable") and executable in names:
            with zf.open(executable) as fh:
                info.architecture = macho_arch(fh.read(4096))
        icon = text("CFBundleIconFile")
        icon_path = f"{app_dir}Contents/Resources/{icon if icon.lower().endswith('.icns') else icon + '.icns'}"
        if icon and icon_path in names:
            info.icon_png = _icon_from_bytes(_read_member(zf, icon_path, _IMAGE_LIMIT))
    return info


def _xar_file(fh: io.BufferedReader, heap: int, file_el: ElementTree.Element) -> bytes:
    """xar 목차의 <file> 하나의 내용 (작은 정보 파일만)"""
    data = file_el.find("data")
    if data is None:
        raise ValueError("내용 없는 항목")
    offset, length = int(data.findtext("offset") or "0"), int(data.findtext("length") or "0")
    if not 0 < length <= _SMALL_LIMIT:
        raise ValueError("정보 파일이 너무 크다")
    fh.seek(heap + offset)
    raw = fh.read(length)
    encoding = data.find("encoding")
    style = encoding.get("style", "") if encoding is not None else ""
    if "gzip" in style or "zlib" in style:  # xar 의 application/x-gzip 은 zlib 이다
        return _inflate(raw, _SMALL_LIMIT)
    if not style or "octet-stream" in style:
        return raw
    raise ValueError(f"모르는 압축: {style}")


def inspect_pkg(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="pkg")
    with open(path, "rb") as fh:
        _magic, header, _version, toc_size, toc_raw, _checksum = struct.unpack(">4sHHQQI", fh.read(28))
        if toc_size > _SMALL_LIMIT or toc_raw > _MEMBER_LIMIT:
            raise ValueError("xar 목차가 너무 크다")
        fh.seek(header)
        toc = _xml(_inflate(fh.read(toc_size), _SMALL_LIMIT))
        heap = header + toc_size
        info.is_signed = toc.find("toc/signature") is not None or toc.find("toc/x-signature") is not None
        files = {f.findtext("name"): f for f in toc.iterfind("toc/file")}
        if "Distribution" in files:  # productbuild 로 만든 설치 패키지
            dist = _xml(_xar_file(fh, heap, files["Distribution"]))
            title = (dist.findtext("title") or "").strip()
            if title and not title.startswith("SU_"):  # SU_TITLE 같은 번역 키는 이름이 아니다
                info.product_name = title[:200]
            product = dist.find("product")
            ref = next((r for r in dist.iterfind("pkg-ref") if r.get("version")), None)
            info.product_version = (product.get("version", "") if product is not None else "") or (ref.get("version", "") if ref is not None else "")
            info.bundle_id = ((product.get("id", "") if product is not None else "") or (ref.get("id", "") if ref is not None else ""))[:200]
            options = dist.find("options")
            hosts = {_MAC_ARCHES.get(h.strip()) for h in (options.get("hostArchitectures", "") if options is not None else "").split(",")} - {None}
            if hosts:
                info.architecture = "universal" if len(hosts) > 1 else hosts.pop()  # type: ignore[assignment]
            os_version = dist.find("allowed-os-versions/os-version")
            if os_version is not None and os_version.get("min"):
                info.min_os = f"macOS {os_version.get('min', '')[:20]} 이상"
        elif "PackageInfo" in files:  # pkgbuild 로 만든 구성 요소 패키지
            pkg = _xml(_xar_file(fh, heap, files["PackageInfo"]))
            info.bundle_id = pkg.get("identifier", "")[:200]
            info.product_version = pkg.get("version", "")
        else:
            info.warnings.append("설치 패키지 정보(Distribution)를 찾지 못해 파일명으로 정보를 추정했습니다.")
    return info


# ---------------------------------------------------------------------------
# 8) Linux (.deb · .rpm · .AppImage)
# ---------------------------------------------------------------------------
_DEB_ARCHES = {"amd64": "x64", "arm64": "arm64", "i386": "x86", "armhf": "arm", "armel": "arm", "all": "neutral"}
_RPM_ARCHES = {"x86_64": "x64", "aarch64": "arm64", "i386": "x86", "i586": "x86", "i686": "x86", "armv7hl": "arm", "armv7l": "arm", "noarch": "neutral"}
_RPM_SIGNATURES = {267, 268, 1002, 1005}  # 서명 헤더의 DSA·RSA 헤더 서명, PGP·GPG 서명
_ELF_MACHINES = {0x3E: "x64", 0xB7: "arm64", 0x03: "x86", 0x28: "arm"}


def _control_fields(text: str) -> dict[str, str]:
    """Debian control 파일 ('이름: 값', 이어지는 줄은 공백으로 시작) → {소문자 이름: 값}"""
    fields: dict[str, str] = {}
    key = ""
    for line in text.splitlines():
        if line[:1] in (" ", "\t"):
            if key:
                fields[key] += "\n" + line.strip()
            continue
        name, sep, value = line.partition(":")
        if sep:
            key = name.strip().lower()
            fields[key] = value.strip()
    return fields


def _deb_control(data: bytes) -> dict[str, str] | None:
    """control.tar(.gz·.xz·.zst) 에서 control 파일을 읽는다"""
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as tf:
        for i, member in enumerate(tf):
            if i > 500:
                break
            if member.isfile() and member.name.removeprefix("./") == "control":
                if member.size > _SMALL_LIMIT:
                    raise ValueError("control 파일이 너무 크다")
                src = tf.extractfile(member)
                return _control_fields(src.read(_SMALL_LIMIT).decode("utf-8", "replace")) if src else None
    return None


def inspect_deb(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="deb")
    members: list[str] = []
    control: dict[str, str] | None = None
    with open(path, "rb") as fh:
        fh.seek(len(_AR_MAGIC))
        while len(members) < 16:  # ar 항목: 이름 16, 날짜 12, 소유자 6, 그룹 6, 권한 8, 크기 10, 끝 표시 2
            head = fh.read(60)
            if len(head) < 60 or head[58:60] != b"`\n":
                break
            name = head[:16].decode("ascii", "replace").strip().rstrip("/")
            size = int(head[48:58].decode("ascii", "replace").strip() or "0")
            members.append(name)
            if name.startswith("control.tar") and control is None:
                if size > _MEMBER_LIMIT:
                    raise ValueError("control.tar 가 너무 크다")
                control = _deb_control(fh.read(size))
            else:
                fh.seek(size, os.SEEK_CUR)
            if size % 2:
                fh.seek(1, os.SEEK_CUR)
    info.is_signed = any(m.startswith("_gpg") for m in members)  # debsigs 로 서명한 패키지
    if control is None:
        info.warnings.append("패키지 정보(control)를 찾지 못해 파일명으로 정보를 추정했습니다.")
        return info
    info.bundle_id = control.get("package", "")[:200]
    info.product_name = info.bundle_id
    info.product_version = _clean_version(control.get("version", ""))
    info.architecture = _DEB_ARCHES.get(control.get("architecture", ""), "unknown")
    info.file_description = control.get("description", "").split("\n")[0].strip()[:300]
    info.company_name = re.sub(r"\s*<[^>]*>", "", control.get("maintainer", "")).strip()[:200]  # 이메일은 화면에 넣지 않는다
    return info


def _rpm_header(fh: io.BufferedReader) -> tuple[dict[int, tuple[int, int]], bytes]:
    """RPM 헤더 하나: ({태그: (자료형, 위치)}, 값 저장소)"""
    head = fh.read(16)
    if len(head) < 16 or head[:3] != b"\x8e\xad\xe8":
        raise ValueError("RPM 헤더가 아니다")
    count, size = struct.unpack_from(">II", head, 8)
    if count > 65536 or size > _MEMBER_LIMIT:
        raise ValueError("RPM 헤더가 너무 크다")
    index, store = fh.read(16 * count), fh.read(size)
    entries: dict[int, tuple[int, int]] = {}
    for i in range(count):
        tag, kind, offset, _n = struct.unpack_from(">IIII", index, 16 * i)
        entries.setdefault(tag, (kind, offset))
    return entries, store


def _rpm_text(entries: dict[int, tuple[int, int]], store: bytes, tag: int) -> str:
    kind, offset = entries.get(tag, (0, 0))
    if kind not in (6, 8, 9) or offset >= len(store):  # STRING · STRING_ARRAY · I18NSTRING (첫 값)
        return ""
    end = store.find(b"\0", offset)
    return store[offset : end if end >= 0 else len(store)].decode("utf-8", "replace").strip()


def inspect_rpm(path: str | os.PathLike) -> BinaryInfo:
    info = BinaryInfo(file_type="rpm")
    with open(path, "rb") as fh:
        fh.seek(96)  # lead
        signature, _ = _rpm_header(fh)
        fh.seek((8 - fh.tell() % 8) % 8, os.SEEK_CUR)  # 서명 헤더 뒤는 8바이트 경계
        entries, store = _rpm_header(fh)
    info.is_signed = bool(_RPM_SIGNATURES & signature.keys())
    name, version, release = (_rpm_text(entries, store, t) for t in (1000, 1001, 1002))
    info.bundle_id = info.product_name = name[:200]
    info.product_version = _clean_version(f"{version}-{release}" if version and release else version)
    info.file_description = _rpm_text(entries, store, 1004)[:300]
    info.company_name = _rpm_text(entries, store, 1011)[:200]
    info.architecture = _RPM_ARCHES.get(_rpm_text(entries, store, 1022), "unknown")
    return info


def inspect_appimage(path: str | os.PathLike) -> BinaryInfo:
    """AppImage 는 ELF 실행 파일 뒤에 squashfs 를 붙인 것이다. 안은 열지 않고 ELF 머리만 본다"""
    info = BinaryInfo(file_type="appimage", signed_known=False)
    with open(path, "rb") as fh:
        head = fh.read(64)
    order = "<" if head[5] == 1 else ">"
    info.architecture = _ELF_MACHINES.get(struct.unpack_from(f"{order}H", head, 18)[0], "unknown")
    if head[8:10] != b"AI":
        info.warnings.append("AppImage 표시(AI)가 없는 Linux 실행 파일입니다. AppImage 도구로 만든 파일인지 확인해 주세요.")
    return info


# ---------------------------------------------------------------------------
# 9) 통합 진입점
# ---------------------------------------------------------------------------
def inspect_binary(path: str | os.PathLike, filename: str, platform: str = DEFAULT_PLATFORM) -> BinaryInfo:
    """확장자·시그니처를 검증한 뒤 형식에 맞는 분석기를 실행한다.

    검증 실패는 BinaryValidationError 로 알리고, 그 밖의 분석 오류는 삼켜서
    (경고와 함께) 파일명 기반 추정값으로 폴백한다 — 분석 실패가 등록을 막지 않도록.
    같은 .zip 이라도 Windows 면 안의 .exe, macOS 면 안의 .app 을 본다.
    """
    file_type = validate_binary(path, filename, platform)
    try:
        if file_type == "exe":
            info = inspect_exe(path)
        elif file_type == "msi":
            info = inspect_msi(path)
        elif file_type == "msix":
            info = inspect_msix(path)
        elif file_type == "zip":
            info = inspect_mac_zip(path) if platform == "macos" else inspect_zip(path)
        elif file_type == "apk":
            info = inspect_apk(path)
        elif file_type == "pkg":
            info = inspect_pkg(path)
        elif file_type == "deb":
            info = inspect_deb(path)
        elif file_type == "rpm":
            info = inspect_rpm(path)
        elif file_type == "appimage":
            info = inspect_appimage(path)
        else:  # 7z · dmg · tar.gz · tar.xz: 시그니처만 보고 파일명으로 추정한다
            info = BinaryInfo(file_type=file_type, signed_known=file_type == "7z")
    except BinaryValidationError:
        raise
    except Exception as exc:  # noqa: BLE001
        log.warning("바이너리 분석 실패 (%s): %s", filename, exc)
        info = BinaryInfo(file_type=file_type, signed_known=platform == DEFAULT_PLATFORM)
        info.warnings.append("파일에서 앱 정보를 읽지 못했습니다. 직접 입력해 주세요.")
    info.file_type = file_type

    name_guess, _version_guess, arch_guess = guess_from_filename(filename)
    if info.architecture == "unknown" and arch_guess != "unknown":
        info.architecture = arch_guess
    elif file_type == "exe" and info.architecture == "x86":
        # NSIS/Inno 등 설치 프로그램은 32비트 스텁 안에 64비트 앱을 담는 경우가 많다.
        # 파일명이나 파일 설명이 x64/arm64 를 명시하면 그쪽이 실제 앱의 대상 아키텍처다.
        described = _arch_hint(f"{info.file_description} {info.product_name}")
        if arch_guess in ("x64", "arm64"):
            info.architecture = arch_guess
            info.warnings.append(f"설치 프로그램 자체는 32비트(x86)지만, 파일명에 따라 {arch_guess} 앱으로 표시합니다.")
        elif described:
            info.architecture = described
            info.warnings.append(f"설치 프로그램 자체는 32비트(x86)지만, 파일 설명에 따라 {described} 앱으로 표시합니다.")
        elif info.is_installer:
            info.warnings.append(
                "설치 프로그램은 32비트(x86)로 감지됐지만 설치되는 앱은 64비트일 수 있습니다. "
                "64비트 앱이라면 아래 ‘아키텍처’에서 x64 로 바꿔 주세요."
            )
    if not info.product_name and not info.file_description:
        info.product_name = name_guess
        info.from_filename = True
    return info


# ---------------------------------------------------------------------------
# 10) 별도 프로세스로 실행 (Store)
# ---------------------------------------------------------------------------
def analyze(path: str | os.PathLike, filename: str, icon_out: str | os.PathLike | None = None, platform: str = DEFAULT_PLATFORM) -> dict:
    """inspect_binary 결과를 JSON 으로 보낼 수 있는 dict 로. 검증 실패는 {"error": 문구}"""
    try:
        info = inspect_binary(path, filename, platform)
    except BinaryValidationError as exc:
        return {"error": str(exc)}
    result = info.to_dict()
    result["suggested"] = {
        "name": info.suggested_name(filename)[:80],
        "version": info.suggested_version(filename),
        "summary": info.suggested_summary(filename)[:160],
    }
    if icon_out and info.icon_png:
        Path(icon_out).write_bytes(info.icon_png)
    return result


# 회원이 직접 올리는 아이콘 (JohnnyStore 의 icon_custom). 어떤 형식이든 256px PNG 로 다시 그려서 원본을 내주지 않는다
ICON_FORMATS = {"PNG", "JPEG", "WEBP", "ICO"}
_ICON_MAX_PIXELS = 4096 * 4096


def normalize_icon(src: str | os.PathLike, dst: str | os.PathLike) -> dict:
    """그림을 256×256 투명 배경 PNG 로 (비율 유지, 작으면 키운다). 실패하면 {"error": 문구}"""
    from PIL import ImageOps

    Image.MAX_IMAGE_PIXELS = _ICON_MAX_PIXELS
    try:
        with Image.open(src) as im:
            if im.format not in ICON_FORMATS:
                return {"error": "PNG·JPEG·WebP·ICO 그림만 쓸 수 있습니다."}
            if im.width * im.height > _ICON_MAX_PIXELS:
                return {"error": "그림이 너무 큽니다 (4096×4096 이하)."}
            fitted = ImageOps.contain(im.convert("RGBA"), (ICON_SIZE, ICON_SIZE), Image.LANCZOS)
    except (OSError, ValueError, Image.DecompressionBombError):
        return {"error": "그림 파일을 읽을 수 없습니다."}
    canvas = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    canvas.paste(fitted, ((ICON_SIZE - fitted.width) // 2, (ICON_SIZE - fitted.height) // 2))
    canvas.save(dst, format="PNG", optimize=True)
    return {"ok": True}


# Showroom 의 서비스 화면 그림. 긴 변 1600px 이하 WebP 로 다시 그린다 (원본을 내주지 않는다)
SCREENSHOT_MAX = 1600
_SCREENSHOT_FORMATS = {"PNG", "JPEG", "WEBP"}
_SCREENSHOT_MAX_PIXELS = 8000 * 8000


def normalize_screenshot(src: str | os.PathLike, dst: str | os.PathLike) -> dict:
    """화면 그림을 WebP 로 (비율 유지, 크면 줄인다). 실패하면 {"error": 문구}"""
    Image.MAX_IMAGE_PIXELS = _SCREENSHOT_MAX_PIXELS
    try:
        with Image.open(src) as im:
            if im.format not in _SCREENSHOT_FORMATS:
                return {"error": "PNG·JPEG·WebP 그림만 쓸 수 있습니다."}
            if im.width * im.height > _SCREENSHOT_MAX_PIXELS:
                return {"error": "그림이 너무 큽니다."}
            out = im.convert("RGB")
            out.thumbnail((SCREENSHOT_MAX, SCREENSHOT_MAX), Image.LANCZOS)
    except (OSError, ValueError, Image.DecompressionBombError):
        return {"error": "그림 파일을 읽을 수 없습니다."}
    out.save(dst, format="WEBP", quality=82, method=4)
    return {"ok": True, "width": out.width, "height": out.height}


def _limit_resources(memory_bytes: int, cpu_seconds: int) -> None:  # pragma: no cover - 자식 프로세스에서 돈다
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (memory_bytes, memory_bytes))
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def run_isolated(path: Path, filename: str, icon_out: Path, platform: str = DEFAULT_PLATFORM, timeout: int = 120) -> dict:
    """분석을 자식 프로세스에서 돌린다. 시간이 넘거나 프로세스가 죽으면 분석 없이(경고만) 돌려준다.

    pefile 이 파일을 mmap 하므로 메모리 한도는 파일 크기 + 1.5GB 로 잡는다.
    """
    args = [str(path), filename, "--icon", str(icon_out), "--platform", platform]
    return _run_child(args, path.stat().st_size + 1536 * 1024 * 1024, timeout)


def run_icon_isolated(src: Path, dst: Path, timeout: int = 30) -> dict:
    """회원이 올린 아이콘 그림을 자식 프로세스에서 다시 그린다 (Pillow 가 남의 그림을 이 프로세스에서 풀지 않게)"""
    result = _run_child(["--icon-from", str(src), str(dst)], 1024 * 1024 * 1024, timeout)
    return {"error": "그림을 처리하지 못했습니다."} if result.get("failed") else result


def run_screenshot_isolated(src: Path, dst: Path, timeout: int = 60) -> dict:
    """회원이 올린 서비스 화면 그림을 자식 프로세스에서 WebP 로 다시 그린다"""
    result = _run_child(["--screenshot-from", str(src), str(dst)], 1536 * 1024 * 1024, timeout)
    return {"error": "그림을 처리하지 못했습니다."} if result.get("failed") else result


def _run_child(args: list[str], memory: int, timeout: int) -> dict:
    import json
    import subprocess
    import sys

    api_dir = Path(__file__).resolve().parents[2]
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "PYTHONDONTWRITEBYTECODE": "1", "LANG": "C.UTF-8"}
    try:
        done = subprocess.run(
            [sys.executable, "-E", "-s", "-m", "app.store.analyze", *args],
            cwd=api_dir,
            env=env,
            capture_output=True,
            timeout=timeout,
            check=False,
            preexec_fn=lambda: _limit_resources(memory, timeout),  # noqa: PLW1509 - 자식에서 한도만 건다
        )
    except subprocess.TimeoutExpired:
        log.warning("분석 프로세스 시간 초과 (%ss)", timeout)
        return {"failed": True}
    if done.returncode != 0:
        log.warning("분석 프로세스 실패 (종료 코드 %s): %s", done.returncode, done.stderr.decode("utf-8", "replace")[-500:])
        return {"failed": True}
    try:
        return json.loads(done.stdout)
    except ValueError:
        log.warning("분석 프로세스의 결과를 읽지 못했다")
        return {"failed": True}


def _main() -> None:  # pragma: no cover - CLI (run_isolated 가 부른다)
    import argparse
    import json
    import sys

    if sys.argv[1:2] == ["--icon-from"] and len(sys.argv) == 4:
        json.dump(normalize_icon(sys.argv[2], sys.argv[3]), sys.stdout, ensure_ascii=False)
        return
    if sys.argv[1:2] == ["--screenshot-from"] and len(sys.argv) == 4:
        json.dump(normalize_screenshot(sys.argv[2], sys.argv[3]), sys.stdout, ensure_ascii=False)
        return
    parser = argparse.ArgumentParser(description="앱 배포 파일 메타데이터/아이콘 추출")
    parser.add_argument("file")
    parser.add_argument("filename", help="올린 사람이 준 파일 이름 (확장자 검사·이름 추정에 쓴다)")
    parser.add_argument("--icon", help="추출한 아이콘을 저장할 PNG 경로")
    parser.add_argument("--platform", default=DEFAULT_PLATFORM, choices=list(PLATFORM_EXTENSIONS), help="앱이 도는 곳 (받는 형식이 다르다)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING, stream=sys.stderr)
    Image.MAX_IMAGE_PIXELS = 64 * 1024 * 1024  # 아이콘 하나에 이보다 큰 그림은 없다 (압축 폭탄 방지)
    json.dump(analyze(args.file, args.filename, args.icon, args.platform), sys.stdout, ensure_ascii=False)


if __name__ == "__main__":  # pragma: no cover
    _main()
