"""Story 영상 공통 로직: 폴더, 응답 모양, YouTube 주소 읽기, 영상 형식 확인·길이 읽기, 정리.

auth.py(회원 탈퇴)가 이 모듈을 가져오므로 여기서는 auth.py 를 가져오지 않는다 (순환 참조 방지).
"""

from __future__ import annotations

import logging
import re
import struct
from datetime import datetime, timedelta
from pathlib import Path
from typing import IO, Any
from urllib.parse import parse_qs, urlsplit

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..config import Settings
from ..store.files import remove
from ..store.service import iso
from .models import FONT_FORMATS, StoryFont, StoryPost, StoryUpload, StoryVideo

log = logging.getLogger("johnnystudio.story")

UPLOAD_TTL = timedelta(hours=24)
USED_UPLOAD_RETENTION = timedelta(days=2)
TITLE_MAX = 100
DESCRIPTION_MAX = 10000  # Store 앱 설명과 같다
DURATION_MAX = 10 * 24 * 3600  # 이보다 긴 값은 잘못 읽은 것으로 본다

# 받는 영상 형식: 확장자 → 담는 형식. MOV·M4V 도 MP4 와 같은 ISO BMFF 라서 브라우저가 video/mp4 로 재생한다
VIDEO_EXTENSIONS: dict[str, str] = {".mp4": "mp4", ".m4v": "mp4", ".mov": "mp4", ".webm": "webm"}
MEDIA_TYPES = {"mp4": "video/mp4", "webm": "video/webm"}

YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"}
_YOUTUBE_PATHS = ("/shorts/", "/embed/", "/live/", "/v/")
_STORAGE_KEY = re.compile(r"^[0-9a-f]{40}$")
_CODE = re.compile(r"^[0-9A-Za-z]{4,12}$")
_UPLOAD_ID = re.compile(r"^[0-9a-f]{32}$")


class StoryDirs:
    """영상 폴더 (Settings.story_dir).

    uploads/<업로드 ID>.part   조각으로 받는 중이거나 영상에 붙기를 기다리는 파일
    videos/<저장 키>.<mp4|webm> 영상 파일. 운영에서는 nginx 가 internal location 으로 내준다 (X-Accel-Redirect)
    thumbs/<영상 코드>.webp     썸네일 (Pillow 로 다시 그린 WebP 만)
    tmp/                       썸네일을 다시 그리는 동안의 원본
    fonts/<저장 키>.<ttf|otf|woff2>  Story 글의 손글씨 글꼴 파일 (ADR-0024, posts.py)
    """

    def __init__(self, root: Path) -> None:
        self.root = root
        self.uploads = root / "uploads"
        self.videos = root / "videos"
        self.thumbs = root / "thumbs"
        self.tmp = root / "tmp"
        self.fonts = root / "fonts"

    def ensure(self) -> None:
        for d in (self.uploads, self.videos, self.thumbs, self.tmp, self.fonts):
            d.mkdir(parents=True, exist_ok=True, mode=0o750)

    def upload_part(self, upload_id: str) -> Path:
        if not _UPLOAD_ID.match(upload_id):
            raise ValueError("업로드 ID 형식")
        return self.uploads / f"{upload_id}.part"

    def video_file(self, storage_key: str, file_format: str) -> Path:
        if not _STORAGE_KEY.match(storage_key) or file_format not in MEDIA_TYPES:
            raise ValueError("저장 키 형식")
        return self.videos / f"{storage_key}.{file_format}"

    def thumbnail(self, code: str) -> Path:
        if not _CODE.match(code):
            raise ValueError("영상 코드 형식")
        return self.thumbs / f"{code}.webp"

    def font_file(self, storage_key: str, file_format: str) -> Path:
        if not _STORAGE_KEY.match(storage_key) or file_format not in FONT_FORMATS:
            raise ValueError("저장 키 형식")
        return self.fonts / f"{storage_key}.{file_format}"


def dirs(settings: Settings) -> StoryDirs:
    return StoryDirs(settings.story_dir)


# ── YouTube ──


def youtube_id(raw: str) -> str | None:
    """YouTube 주소(watch?v=·youtu.be·shorts·embed·live) 또는 영상 ID 11자에서 ID 를 꺼낸다. 아니면 None.

    주소를 열어 보지 않는다 (글자만 읽는다).
    """
    text = raw.strip()
    if YOUTUBE_ID.match(text):
        return text
    if not re.match(r"^https?://", text, re.I):
        text = f"https://{text}"
    try:
        u = urlsplit(text)
        host = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme.lower() not in {"http", "https"}:
        return None
    candidate = ""
    if host == "youtu.be":
        candidate = u.path.strip("/").split("/", 1)[0]
    elif host in _YOUTUBE_HOSTS:
        if u.path in {"/watch", "/watch/"}:
            candidate = (parse_qs(u.query).get("v") or [""])[0]
        else:
            for prefix in _YOUTUBE_PATHS:
                if u.path.startswith(prefix):
                    candidate = u.path[len(prefix) :].strip("/").split("/", 1)[0]
                    break
    return candidate if YOUTUBE_ID.match(candidate) else None


# ── 영상 파일 ──


def format_of_name(file_name: str) -> str | None:
    """확장자로 본 담는 형식 (mp4 | webm). 받지 않는 확장자면 None"""
    lower = file_name.lower()
    return next((fmt for ext, fmt in VIDEO_EXTENSIONS.items() if lower.endswith(ext)), None)


def sniff_video(path: Path) -> str | None:
    """파일 앞부분으로 본 담는 형식. MP4 계열은 4번째 바이트부터 'ftyp', WebM 은 EBML 머리와 DocType 'webm'"""
    with path.open("rb") as f:
        head = f.read(64)
    if len(head) >= 12 and head[4:8] == b"ftyp":
        return "mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3" and b"webm" in head:
        return "webm"
    return None


def _find_box(f: IO[bytes], start: int, end: int, kind: bytes) -> tuple[int, int] | None:
    """start~end 안의 MP4 상자(box) 중 kind 를 찾아 (내용 시작, 상자 끝)을 돌려준다. 상자 머리(8·16바이트)만 읽는다"""
    pos = start
    for _ in range(10000):
        if pos + 8 > end:
            return None
        f.seek(pos)
        header = f.read(16)
        if len(header) < 8:
            return None
        size, box = struct.unpack(">I4s", header[:8])
        head_len = 8
        if size == 1:  # 64비트 크기
            if len(header) < 16:
                return None
            size = struct.unpack(">Q", header[8:16])[0]
            head_len = 16
        elif size == 0:  # 파일 끝까지
            size = end - pos
        if size < head_len or pos + size > end:
            return None
        if box == kind:
            return pos + head_len, pos + size
        pos += size
    return None


def mp4_duration(path: Path) -> int | None:
    """MP4·MOV 의 길이(초): moov 상자 안 mvhd 의 timescale·duration. 읽지 못하면 None"""
    total = path.stat().st_size
    try:
        with path.open("rb") as f:
            moov = _find_box(f, 0, total, b"moov")
            mvhd = moov and _find_box(f, moov[0], moov[1], b"mvhd")
            if not mvhd:
                return None
            f.seek(mvhd[0])
            data = f.read(min(mvhd[1] - mvhd[0], 40))
    except OSError:
        return None
    if len(data) < 20:
        return None
    if data[0] == 1:
        if len(data) < 32:
            return None
        timescale, duration = struct.unpack(">IQ", data[20:32])
    else:
        timescale, duration = struct.unpack(">II", data[12:20])
    if timescale == 0:
        return None
    seconds = round(duration / timescale)
    return seconds if 0 < seconds <= DURATION_MAX else None


# ── 응답 ──


def video_out(v: StoryVideo, admin: bool) -> dict[str, Any]:
    """영상 하나. 비공개 여부·올린 파일 이름은 운영자에게만 보인다"""
    out: dict[str, Any] = {
        "code": v.code,
        "source": v.source,
        "youtube_id": v.youtube_id,
        "format": v.file_format,
        "title": v.title,
        "description": v.description,
        "date": v.video_date.isoformat(),
        "duration": v.duration,
        "has_thumbnail": v.has_thumbnail,
        "created_at": iso(v.created_at),
        "updated_at": iso(v.updated_at),
        "published_at": iso(v.published_at),
    }
    if admin:
        out["published"] = v.published
        out["file"] = {"name": v.file_name, "size": v.size} if v.source == "file" else None
    return out


# ── 정리 ──


def delete_video_files(settings: Settings, v: StoryVideo) -> None:
    d = dirs(settings)
    if v.storage_key and v.file_format:
        remove(d.video_file(v.storage_key, v.file_format))
    remove(d.thumbnail(v.code))


def purge_expired(db: Session, settings: Settings, now: datetime) -> None:
    """기한이 지난 업로드 파일을 지우고, 오래된 기록을 지운다"""
    d = dirs(settings)
    for u in db.scalars(select(StoryUpload).where(StoryUpload.status != "used", StoryUpload.expires_at < now)):
        remove(d.upload_part(u.id))
        u.status = "used"
    db.execute(delete(StoryUpload).where(StoryUpload.status == "used", StoryUpload.created_at < now - USED_UPLOAD_RETENTION))


def purge_user(db: Session, settings: Settings, user_id: str) -> None:
    """회원 탈퇴: 올리던 영상 파일을 지운다. 이미 올린 영상은 사이트의 것이라 남기고 올린 사람 연결만 끊는다.

    커밋은 부르는 쪽(auth.delete_account)이 한다.
    """
    d = dirs(settings)
    for upload_id in db.scalars(select(StoryUpload.id).where(StoryUpload.user_id == user_id)):
        remove(d.upload_part(upload_id))
    db.execute(delete(StoryUpload).where(StoryUpload.user_id == user_id))
    db.execute(update(StoryVideo).where(StoryVideo.created_by == user_id).values(created_by=None))
    # 서체·글도 사이트의 것이라 남긴다 (ADR-0024)
    db.execute(update(StoryFont).where(StoryFont.created_by == user_id).values(created_by=None))
    db.execute(update(StoryPost).where(StoryPost.created_by == user_id).values(created_by=None))
