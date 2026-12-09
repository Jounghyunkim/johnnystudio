"""Story 영상 엔드포인트 (/api/story/, ADR-0021).

누구나 (로그인 없이)
  GET  /meta                                받는 형식·한도 (화면의 안내 문구)
  GET  /count                               공개한 영상 수 (지금 웹은 쓰지 않는다: 홈·Library 는 영상 목록을 센다, ADR-0026)
  GET  /videos                              공개한 영상 목록 (운영자에게는 비공개 영상도, admin: true)
  GET  /videos/{code}                       영상 하나
  GET  /videos/{code}/file                  영상 파일 (구간 요청 Range 를 받는다. 운영은 nginx 가 보낸다: X-Accel-Redirect)
  GET  /videos/{code}/thumbnail             썸네일 WebP

운영자 (JOHNNYSTUDIO_STORE_ADMINS 의 이메일)
  POST /uploads → PUT /uploads/{id}?offset= (8MB 조각) → POST /uploads/{id}/complete (형식 확인·길이 읽기)
  DELETE /uploads/{id}                      올리던 파일 버리기
  POST /youtube                             YouTube 영상의 제목·설명·게시일·길이 읽기 (양식을 미리 채운다. 저장하지 않는다, ADR-0023)
  POST /videos                              영상 넣기 (source: file 이면 upload_id, youtube 면 YouTube 주소)
  PATCH /videos/{code}                      제목·설명·날짜·공개, YouTube 주소 바꾸기, 파일 바꾸기(upload_id), 길이
  DELETE /videos/{code}                     영상 지우기 (파일·썸네일도)
  PUT  /uploads/thumbnails/{code}           썸네일 그림 (5MB 까지 → 긴 변 1600px WebP 로 다시 그린다.
                                            nginx 의 /api/story/uploads 본문 한도 안에 두려고 이 경로에 있다)
  DELETE /videos/{code}/thumbnail           썸네일 지우기 (YouTube 는 YouTube 썸네일로 돌아간다)
"""

from __future__ import annotations

import logging
import re
import threading
from dataclasses import asdict
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..auth import DbDep, SettingsDep, api_error
from ..config import Settings
from ..db import AuthSession, User, utcnow
from ..listing import IMAGE_MAX_BYTES, IMAGE_UPLOAD_MAX_BYTES
from ..store import service as store
from ..store.analyze import run_screenshot_isolated
from ..store.files import UPLOAD_ID, let_nginx_read, new_storage_key, new_upload_id, remove, safe_file_name, write_chunk
from ..store.models import new_code
from ..store.router import CHUNK_BYTES, IMAGE_CACHE, OptionalSessionDep, SessionDep, _admin, _user, read_limited
from . import service, youtube
from .models import StoryUpload, StoryVideo

log = logging.getLogger("johnnystudio.story")
router = APIRouter(prefix="/api/story")

DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LIST_MAX = 500
# 영상 파일을 내줄 때. 저장 키가 무작위라 파일을 바꾸면 주소(키)도 바뀐다 (비공개로 돌린 영상은 그 브라우저에만 남는다)
VIDEO_CACHE = "private, max-age=86400"

_chunk_lock = threading.Lock()


# ── 도우미 ──


def _is_admin(settings: Settings, user: User | None) -> bool:
    return store.is_admin(settings, user)


def _video(db: Session, code: str) -> StoryVideo:
    v = db.scalar(select(StoryVideo).where(StoryVideo.code == code)) if re.fullmatch(r"[0-9A-Za-z]{4,12}", code) else None
    if v is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "영상을 찾을 수 없습니다.")
    return v


def _visible_video(db: Session, settings: Settings, code: str, session: AuthSession | None) -> tuple[StoryVideo, bool]:
    """(영상, 보는 사람이 운영자인가). 비공개 영상은 운영자에게만 있다 (그 밖에는 404, 있는지도 알리지 않는다)"""
    v = _video(db, code)
    admin = _is_admin(settings, _user(db, session))
    if not v.published and not admin:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "영상을 찾을 수 없습니다.")
    return v, admin


def _title(raw: str) -> str:
    text = store.clean_line(raw)
    if not text:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "제목을 입력해 주세요.")
    if len(text) > service.TITLE_MAX:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"제목은 {service.TITLE_MAX}자까지 쓸 수 있습니다.")
    return text


def _description(raw: str) -> str:
    text = store.clean_text(raw)
    if len(text) > service.DESCRIPTION_MAX:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"설명은 {service.DESCRIPTION_MAX:,}자까지 쓸 수 있습니다.")
    return text


def _date(raw: str | None) -> date:
    if not raw:
        return utcnow().date()
    try:
        if not DATE.match(raw):
            raise ValueError
        return date.fromisoformat(raw)
    except ValueError:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "날짜는 2026-12-01 처럼 씁니다.") from None


def _youtube_id(raw: str) -> str:
    yid = service.youtube_id(raw)
    if yid is None:
        raise api_error(
            status.HTTP_400_BAD_REQUEST,
            "invalid_youtube",
            "YouTube 영상 주소를 넣어 주세요 (예: https://www.youtube.com/watch?v=… 또는 https://youtu.be/…).",
        )
    return yid


def _youtube(db: Session, raw: str, except_id: int | None = None) -> str:
    yid = _youtube_id(raw)
    same = db.scalar(select(StoryVideo).where(StoryVideo.youtube_id == yid))
    if same is not None and same.id != except_id:
        raise api_error(status.HTTP_409_CONFLICT, "duplicate", f"이미 넣은 YouTube 영상입니다: {same.title}")
    return yid


def _set_published(v: StoryVideo, published: bool) -> None:
    if published and v.published_at is None:
        v.published_at = utcnow()
    v.published = published


def _ext_text() -> str:
    return " ".join(service.VIDEO_EXTENSIONS)


# ── 입력 모양 ──


class UploadStart(BaseModel):
    file_name: str = Field(max_length=400)
    size: int = Field(ge=1)


class VideoIn(BaseModel):
    source: Literal["file", "youtube"]
    upload_id: str | None = Field(default=None, max_length=64)
    youtube: str | None = Field(default=None, max_length=500)
    title: str = Field(max_length=400)
    description: str = Field(default="", max_length=40000)
    date: str | None = Field(default=None, max_length=20)
    published: bool = False
    # YouTube 영상의 길이: 운영자의 양식이 POST /youtube 로 읽은 값을 함께 보낸다 (파일 영상은 서버가 파일에서 읽는다)
    duration: int | None = Field(default=None, ge=1, le=service.DURATION_MAX)


class YoutubeLookup(BaseModel):
    youtube: str = Field(max_length=500)


class VideoPatch(BaseModel):
    title: str | None = Field(default=None, max_length=400)
    description: str | None = Field(default=None, max_length=40000)
    date: str | None = Field(default=None, max_length=20)
    published: bool | None = None
    youtube: str | None = Field(default=None, max_length=500)
    upload_id: str | None = Field(default=None, max_length=64)
    # 서버가 길이를 읽지 못한 영상(WebM 등)은 운영자의 브라우저가 재생기에서 읽은 값을 알려 준다. YouTube 영상은 POST /youtube 로 읽은 값
    duration: int | None = Field(default=None, ge=1, le=service.DURATION_MAX)


# ── 누구나 ──


@router.get("/meta")
def meta(settings: SettingsDep) -> dict[str, Any]:
    return {
        "extensions": list(service.VIDEO_EXTENSIONS),
        "video_max_bytes": settings.story_video_max_mb * store.MB,
        "chunk_bytes": CHUNK_BYTES,
        "thumbnail_max_bytes": IMAGE_UPLOAD_MAX_BYTES,
        "title_max": service.TITLE_MAX,
        "description_max": service.DESCRIPTION_MAX,
    }


@router.get("/count")
def count_videos(db: DbDep) -> dict[str, int]:
    return {"videos": db.scalar(select(func.count()).select_from(StoryVideo).where(StoryVideo.published.is_(True))) or 0}


@router.get("/videos")
def list_videos(db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    admin = _is_admin(settings, _user(db, session))
    q = select(StoryVideo).order_by(StoryVideo.video_date.desc(), StoryVideo.created_at.desc(), StoryVideo.id.desc()).limit(LIST_MAX)
    if not admin:
        q = q.where(StoryVideo.published.is_(True))
    return {"videos": [service.video_out(v, admin) for v in db.scalars(q)], "admin": admin}


@router.get("/videos/{code}")
def get_video(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    v, admin = _visible_video(db, settings, code, session)
    return service.video_out(v, admin)


@router.get("/videos/{code}/file")
def video_file(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    v, _admin_view = _visible_video(db, settings, code, session)
    if v.source != "file" or not v.storage_key or not v.file_format:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "영상 파일이 없습니다.")
    path = service.dirs(settings).video_file(v.storage_key, v.file_format)
    if not path.is_file():
        log.error("Story 영상 파일이 없다: %s", v.code)
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "영상 파일이 없습니다.")
    headers = {
        "X-Content-Type-Options": "nosniff",
        # 영상 주소를 바로 열어도 스크립트가 돌지 않게 (재생에는 영향이 없다)
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Cache-Control": VIDEO_CACHE,
    }
    media_type = service.MEDIA_TYPES[v.file_format]
    if settings.story_accel_prefix:
        # nginx 가 파일을 보내고 구간 요청(Range)도 처리한다. Content-Type 은 이 응답의 것을 그대로 쓴다
        let_nginx_read(path)
        headers["X-Accel-Redirect"] = f"{settings.story_accel_prefix}{path.name}"
        return Response(status_code=200, media_type=media_type, headers=headers)
    return FileResponse(path, media_type=media_type, headers=headers)


@router.get("/videos/{code}/thumbnail")
def video_thumbnail(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    v, _admin_view = _visible_video(db, settings, code, session)
    path = service.dirs(settings).thumbnail(v.code)
    if not v.has_thumbnail or not path.is_file():
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "썸네일이 없습니다.")
    return FileResponse(path, media_type="image/webp", headers={"X-Content-Type-Options": "nosniff", "Cache-Control": IMAGE_CACHE})


# ── 운영자: 영상 파일 올리기 ──


@router.post("/uploads", status_code=status.HTTP_201_CREATED)
def start_upload(body: UploadStart, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _admin(db, settings, session)
    name = safe_file_name(body.file_name, tuple(service.VIDEO_EXTENSIONS))
    if name is None:
        raise api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_type", f"올릴 수 있는 영상 형식은 {_ext_text()} 입니다 (파일 이름 200자까지).")
    if body.size > settings.story_video_max_mb * store.MB:
        raise api_error(status.HTTP_413_CONTENT_TOO_LARGE, "too_large", f"파일이 너무 큽니다. {settings.story_video_max_mb:,}MB 까지 올릴 수 있습니다.")
    now = utcnow()
    service.purge_expired(db, settings, now)
    service.dirs(settings).ensure()
    upload = StoryUpload(id=new_upload_id(), user_id=user.id, file_name=name, size=body.size, created_at=now, expires_at=now + service.UPLOAD_TTL)
    db.add(upload)
    db.commit()
    return {"id": upload.id, "file_name": name, "chunk_bytes": CHUNK_BYTES}


def _own_upload(db: Session, upload_id: str, user_id: str) -> StoryUpload:
    u = db.get(StoryUpload, upload_id) if UPLOAD_ID.match(upload_id) else None
    if u is None or u.user_id != user_id or u.status == "used" or u.expires_at <= utcnow():
        raise api_error(status.HTTP_404_NOT_FOUND, "upload_not_found", "올리던 파일을 찾을 수 없습니다. 처음부터 다시 올려 주세요.")
    return u


@router.put("/uploads/{upload_id}")
async def upload_chunk(
    upload_id: str,
    request: Request,
    db: DbDep,
    settings: SettingsDep,
    session: SessionDep,
    offset: Annotated[int, Query(ge=0)],
) -> dict[str, int]:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > CHUNK_BYTES:
        raise api_error(status.HTTP_413_CONTENT_TOO_LARGE, "chunk_too_large", "조각이 너무 큽니다.")
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > CHUNK_BYTES:
            raise api_error(status.HTTP_413_CONTENT_TOO_LARGE, "chunk_too_large", "조각이 너무 큽니다.")
    return await run_in_threadpool(_store_chunk, db, settings, session, upload_id, offset, bytes(data))


def _store_chunk(db: Session, settings: Settings, session: AuthSession, upload_id: str, offset: int, data: bytes) -> dict[str, int]:
    u = _own_upload(db, upload_id, session.user_id)
    if u.status != "receiving":
        raise api_error(status.HTTP_409_CONFLICT, "upload_done", "이미 다 받은 파일입니다.")
    if not data:
        raise api_error(status.HTTP_400_BAD_REQUEST, "empty_chunk", "빈 조각입니다.")
    if offset != u.received:
        raise api_error(status.HTTP_409_CONFLICT, "bad_offset", f"이어 올릴 위치가 맞지 않습니다 ({u.received}).")
    if u.received + len(data) > u.size:
        raise api_error(status.HTTP_400_BAD_REQUEST, "too_much", "처음에 알린 크기보다 큰 파일입니다.")
    path = service.dirs(settings).upload_part(u.id)
    with _chunk_lock:
        try:
            u.received = write_chunk(path, data, offset)
        except ValueError:
            raise api_error(status.HTTP_409_CONFLICT, "bad_offset", "업로드가 끊겼습니다. 처음부터 다시 올려 주세요.") from None
        db.commit()
    return {"received": u.received}


def _upload_out(u: StoryUpload) -> dict[str, Any]:
    return {"upload_id": u.id, "file_name": u.file_name, "size": u.size, "format": u.file_format, "duration": u.duration}


@router.post("/uploads/{upload_id}/complete")
def complete_upload(upload_id: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    """다 받은 파일이 확장자와 같은 영상 형식인지 본다 (앞 64바이트). MP4 는 길이도 읽는다 (상자 머리만). 다르면 지우고 415"""
    _admin(db, settings, session)
    u = _own_upload(db, upload_id, session.user_id)
    if u.status == "ready":
        return _upload_out(u)
    part = service.dirs(settings).upload_part(u.id)
    if u.received != u.size or not part.is_file() or part.stat().st_size != u.size:
        raise api_error(status.HTTP_409_CONFLICT, "incomplete", "파일을 아직 다 받지 못했습니다.")
    expected = service.format_of_name(u.file_name)
    try:
        found = service.sniff_video(part)
    except OSError:
        found = None
    if found is None or found != expected:
        remove(part)
        u.status = "used"
        db.commit()
        raise api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_file", f"영상 파일이 아니거나 확장자와 내용이 다릅니다 ({_ext_text()}).")
    u.file_format = found
    u.duration = service.mp4_duration(part) if found == "mp4" else None
    u.status = "ready"
    db.commit()
    return _upload_out(u)


@router.delete("/uploads/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_upload(upload_id: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    u = _own_upload(db, upload_id, session.user_id)
    remove(service.dirs(settings).upload_part(u.id))
    u.status = "used"
    db.commit()


def _attach_file(db: Session, settings: Settings, v: StoryVideo, upload_id: str, user_id: str) -> None:
    """다 올린 파일을 영상 파일로 옮긴다 (같은 디스크라서 이름만 바뀐다). 예전 파일은 지운다"""
    u = _own_upload(db, upload_id, user_id)
    d = service.dirs(settings)
    part = d.upload_part(u.id)
    if u.status != "ready" or not u.file_format:
        raise api_error(status.HTTP_409_CONFLICT, "upload_not_ready", "파일 확인이 끝나지 않았습니다.")
    if not part.is_file():
        raise api_error(status.HTTP_404_NOT_FOUND, "upload_not_found", "올리던 파일을 찾을 수 없습니다. 처음부터 다시 올려 주세요.")
    d.ensure()
    old = d.video_file(v.storage_key, v.file_format) if v.storage_key and v.file_format else None
    key = new_storage_key()
    part.replace(d.video_file(key, u.file_format))
    let_nginx_read(d.video_file(key, u.file_format))
    if old is not None:
        remove(old)
    v.storage_key, v.file_format, v.file_name, v.size, v.duration = key, u.file_format, u.file_name, u.size, u.duration
    u.status = "used"


# ── 운영자: YouTube 영상 정보 읽기 ──

_YOUTUBE_ERRORS = {
    "not_found": (status.HTTP_404_NOT_FOUND, "YouTube에서 이 영상의 정보를 읽을 수 없습니다. 비공개이거나 지워진 영상일 수 있습니다."),
    # 502·504 는 Cloudflare 가 자기 오류 화면으로 바꾸므로 503 으로 알린다
    "unavailable": (status.HTTP_503_SERVICE_UNAVAILABLE, "YouTube에서 영상 정보를 읽지 못했습니다. 잠시 뒤 다시 시도하거나 제목과 설명을 직접 써 주세요."),
}


@router.post("/youtube")
def youtube_lookup(body: YoutubeLookup, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    """YouTube 영상의 제목·설명·게시일·길이·채널·태그 (ADR-0023). 아무것도 저장하지 않는다.

    서버가 여는 주소는 영상 ID 로 만든 www.youtube.com 주소뿐이다 (운영자가 넣은 주소를 열지 않는다).
    """
    _admin(db, settings, session)
    yid = _youtube_id(body.youtube)
    same = db.scalar(select(StoryVideo).where(StoryVideo.youtube_id == yid))
    existing = {"code": same.code, "title": same.title} if same is not None else None
    db.commit()  # YouTube 를 기다리는 동안 DB 연결을 붙잡지 않는다
    try:
        info = youtube.lookup(yid)
    except youtube.YoutubeError as e:
        code, message = _YOUTUBE_ERRORS.get(e.code, _YOUTUBE_ERRORS["unavailable"])
        raise api_error(code, f"youtube_{e.code}", message) from None
    return {**asdict(info), "tags": list(info.tags), "existing": existing}


# ── 운영자: 영상 넣기·고치기·지우기 ──


@router.post("/videos", status_code=status.HTTP_201_CREATED)
def create_video(body: VideoIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _admin(db, settings, session)
    now = utcnow()
    v = StoryVideo(
        code=new_code(),
        source=body.source,
        title=_title(body.title),
        description=_description(body.description),
        video_date=_date(body.date),
        created_by=user.id,
        created_at=now,
        updated_at=now,
    )
    if body.source == "youtube":
        v.youtube_id = _youtube(db, body.youtube or "")
        v.duration = body.duration
    else:
        if not body.upload_id:
            raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "영상 파일을 먼저 올려 주세요.")
        _attach_file(db, settings, v, body.upload_id, user.id)
    _set_published(v, body.published)
    db.add(v)
    db.commit()
    log.info("Story 영상을 넣음: %s (%s)", v.code, v.source)
    return service.video_out(v, admin=True)


@router.patch("/videos/{code}")
def edit_video(code: str, body: VideoPatch, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _admin(db, settings, session)
    v = _video(db, code)
    if body.title is not None:
        v.title = _title(body.title)
    if body.description is not None:
        v.description = _description(body.description)
    if body.date is not None:
        v.video_date = _date(body.date)
    if body.youtube is not None:
        if v.source != "youtube":
            raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "올린 영상 파일에는 YouTube 주소를 넣을 수 없습니다.")
        yid = _youtube(db, body.youtube, except_id=v.id)
        if yid != v.youtube_id:
            v.youtube_id, v.duration = yid, None  # 다른 영상이다. 길이는 아래에서 다시 받는다
    if body.upload_id is not None:
        if v.source != "file":
            raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "YouTube 영상에는 파일을 올릴 수 없습니다.")
        _attach_file(db, settings, v, body.upload_id, user.id)
    if body.duration is not None and body.upload_id is None:
        v.duration = body.duration
    if body.published is not None:
        _set_published(v, body.published)
    v.updated_at = utcnow()
    db.commit()
    return service.video_out(v, admin=True)


@router.delete("/videos/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_video(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    _admin(db, settings, session)
    v = _video(db, code)
    service.delete_video_files(settings, v)
    db.delete(v)
    db.commit()
    log.info("Story 영상을 지움: %s", code)


@router.put("/uploads/thumbnails/{code}")
async def upload_thumbnail(code: str, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    data = await read_limited(request, IMAGE_UPLOAD_MAX_BYTES, "썸네일 그림")
    return await run_in_threadpool(_save_thumbnail, db, settings, session, code, data)


def _save_thumbnail(db: Session, settings: Settings, session: AuthSession, code: str, data: bytes) -> dict[str, Any]:
    """그림(PNG·JPEG·WebP)을 자식 프로세스에서 WebP 로 다시 그린다. 원본은 내주지 않는다"""
    _admin(db, settings, session)
    v = _video(db, code)
    if not data:
        raise api_error(status.HTTP_400_BAD_REQUEST, "empty", "빈 파일입니다.")
    d = service.dirs(settings)
    d.ensure()
    tmp_id = new_upload_id()
    src, out = d.tmp / f"{tmp_id}.src", d.tmp / f"{tmp_id}.webp"
    try:
        src.write_bytes(data)
        result = run_screenshot_isolated(src, out)
        head = out.read_bytes()[:12] if out.is_file() else b""
        if "error" in result or head[:4] != b"RIFF" or head[8:12] != b"WEBP" or out.stat().st_size > IMAGE_MAX_BYTES:
            raise api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_image", str(result.get("error") or "그림을 처리하지 못했습니다."))
        out.replace(d.thumbnail(v.code))
    finally:
        remove(src)
        remove(out)
    v.has_thumbnail = True
    v.updated_at = utcnow()
    db.commit()
    return service.video_out(v, admin=True)


@router.delete("/videos/{code}/thumbnail")
def delete_thumbnail(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    v = _video(db, code)
    remove(service.dirs(settings).thumbnail(v.code))
    v.has_thumbnail = False
    v.updated_at = utcnow()
    db.commit()
    return service.video_out(v, admin=True)
