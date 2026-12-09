"""Store 파일 보관 폴더 (Settings.store_dir).

    uploads/<업로드 ID>.part   조각으로 받는 중이거나 등록을 기다리는 파일
    uploads/<업로드 ID>.png    분석에서 뽑은 아이콘 (등록을 기다리는 동안)
    files/<저장 키>            버전의 설치 파일. 이름은 무작위 키라서 올린 사람이 정한 이름이 경로에 들어가지 않는다
    icons/<앱 코드>.png        앱 아이콘 (Pillow 로 다시 그린 PNG 만)

운영에서는 nginx 가 files/ 를 internal location 으로 내준다 (X-Accel-Redirect). 바깥에서 직접 열 수 없다.
nginx 일꾼(www-data)은 이 서비스와 계정이 달라서, nginx 가 읽는 폴더·파일은 권한을 따로 맞춘다 (let_nginx_read).
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
import stat
import unicodedata
from pathlib import Path

log = logging.getLogger("johnnystudio.store")

UPLOAD_ID = re.compile(r"^[0-9a-f]{32}$")
STORAGE_KEY = re.compile(r"^[0-9a-f]{40}$")

# 받는 형식 (Windows 는 JohnnyStore 와 같다). 플랫폼마다 다르다 (analyze.PLATFORM_EXTENSIONS, ADR-0020).
# 분석기(analyze.py)가 확장자와 실제 내용이 맞는지 다시 본다
ALLOWED_EXTENSIONS = (".exe", ".msi", ".msix", ".zip", ".7z")


class StoreDirs:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.uploads = root / "uploads"
        self.files = root / "files"
        self.icons = root / "icons"

    def ensure(self) -> None:
        for d in (self.uploads, self.files, self.icons):
            d.mkdir(parents=True, exist_ok=True, mode=0o750)

    def upload_part(self, upload_id: str) -> Path:
        if not UPLOAD_ID.match(upload_id):
            raise ValueError("업로드 ID 형식")
        return self.uploads / f"{upload_id}.part"

    def upload_icon(self, upload_id: str) -> Path:
        if not UPLOAD_ID.match(upload_id):
            raise ValueError("업로드 ID 형식")
        return self.uploads / f"{upload_id}.png"

    def release_file(self, storage_key: str) -> Path:
        if not STORAGE_KEY.match(storage_key):
            raise ValueError("저장 키 형식")
        return self.files / storage_key

    def app_icon(self, code: str) -> Path:
        if not re.fullmatch(r"[0-9A-Za-z]{4,12}", code):
            raise ValueError("앱 코드 형식")
        return self.icons / f"{code}.png"


def new_upload_id() -> str:
    return secrets.token_hex(16)


def new_storage_key() -> str:
    return secrets.token_hex(20)


# nginx 가 직접 읽어 보내는 폴더·파일의 권한 (Store 의 files/, Story 의 videos/).
# '그 밖의 계정'에게 폴더는 지나가기(x)만, 파일은 읽기(r)만 준다: 폴더 목록을 볼 수 없고 이름이 무작위 키라서 이름을 모르면 찾지 못한다.
# 다른 폴더(uploads·icons·thumbs …)는 API 만 읽으므로 0750·0640 그대로다
SERVED_DIR_MODE = 0o751
SERVED_FILE_MODE = 0o644


def let_nginx_read(path: Path) -> None:
    """nginx 가 이 파일을 열 수 있게 폴더와 파일의 권한을 맞춘다. 이미 맞으면 아무것도 하지 않는다.

    업로드 조각(0640)을 옮겨 온 파일, 사본에서 되살린 파일도 내보내기 직전에 여기서 바로잡힌다.
    (2026-12-05: 폴더 0750·파일 0640 이라 운영의 내려받기가 모두 403 이었다)
    """
    for p, mode in ((path.parent, SERVED_DIR_MODE), (path, SERVED_FILE_MODE)):
        try:
            if stat.S_IMODE(p.stat().st_mode) != mode:
                p.chmod(mode)
        except OSError as err:
            log.error("권한을 맞추지 못했다 (nginx 가 읽지 못하면 내려받기가 403 이다): %s (%s)", p.name, err.strerror)


def remove(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError as err:
        log.warning("파일을 지우지 못했다: %s (%s)", path.name, err.strerror)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def safe_file_name(raw: str, extensions: tuple[str, ...] = ALLOWED_EXTENSIONS) -> str | None:
    """내려받을 때 보여 줄 파일 이름. 경로·제어 문자를 빼고, 허용 확장자(extensions, 소문자)가 아니면 None.

    저장 경로에는 쓰지 않는다 (저장은 무작위 키). 그래도 Content-Disposition 에 들어가므로 깨끗하게 만든다.
    """
    name = unicodedata.normalize("NFC", raw).replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(c for c in name if unicodedata.category(c)[0] != "C")  # 제어·서식 문자 (RTL 덮어쓰기 포함)
    name = re.sub(r'[<>:"|?*;]', "_", name).strip(" .")
    if not name or len(name) > 200:
        return None
    if not name.lower().endswith(extensions):
        return None
    stem = name.rsplit(".", 1)[0]
    if not stem.strip(" ._-"):
        return None
    return name


def write_chunk(path: Path, data: bytes, offset: int) -> int:
    """offset 이 지금 크기와 같을 때만 이어 쓴다. 쓴 뒤 크기를 돌려준다."""
    have = path.stat().st_size if path.exists() else 0
    if have != offset:
        raise ValueError(f"offset {offset} != {have}")
    flags = os.O_WRONLY | os.O_CREAT | os.O_APPEND
    fd = os.open(path, flags, 0o640)
    try:
        _write_all(fd, data)
    finally:
        os.close(fd)
    return have + len(data)


def _write_all(fd: int, data: bytes) -> None:
    view = memoryview(data)
    while view:
        n = os.write(fd, view)
        view = view[n:]
