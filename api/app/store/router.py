"""Store 엔드포인트 (/api/store/, ADR-0012).

누구나 (로그인 없이)
  GET  /meta                                   분류·플랫폼(받는 형식)·신고 사유·한도
  GET  /apps?q=&category=&platform=&sort=new|name   공개된 앱 목록 (platform: windows·android·macos·linux, ADR-0020)
  GET  /apps/{code}                            앱 상세 (공개된 것. 올린 사람·운영자는 검토 중인 것도)
  GET  /apps/{code}/icon                       아이콘 PNG
  GET  /apps/{code}/releases/{id}/download     내려받기 (운영은 nginx 가 보낸다: X-Accel-Redirect)
  POST /apps/{code}/reports                    신고 (로그인하지 않아도 된다. IP 당 1시간 5번)

올리는 회원 (로그인)
  GET  /me · POST /me/publisher                표시 이름·약관 동의, 한도·사용량
  PATCH /me/publisher                          표시 이름만 정하거나 바꾸기 (가입 화면·계정·설정 화면. 약관 동의와 따로다, ADR-0033)
  GET  /me/apps                                내 앱 (상태·반려 사유 포함)
  POST /uploads → PUT /uploads/{id}?offset= (8MB 조각) → POST /uploads/{id}/complete?platform= (분석) → POST /apps 또는 /apps/{code}/releases
                                               플랫폼(platform)마다 받는 형식이 다르다. 앱의 플랫폼은 만들 때 정하고, 새 버전은 같은 플랫폼 파일만 받는다
  PATCH·DELETE /apps/{code}, DELETE /apps/{code}/releases/{id}
                                               POST /apps·PATCH 의 date: 앱의 날짜 (YYYY-MM-DD, 없으면 올리는 날. myStory 가 공식 앱을 이 날짜에 놓는다, ADR-0034)
                                               POST /apps·PATCH 의 install: 설치 방식 (device·adb. adb 는 Android 앱만, 없으면 device, ADR-0035)
  PUT  /uploads/icons/{code}                   아이콘 바꾸기 (그림 1MB 까지 → 256px PNG 로 다시 그린다.
                                               nginx 의 /api/store/uploads 본문 한도 안에 두려고 이 경로에 있다)
  PUT  /apps/{code}/page                       소개 자료 (기능·사용 방법·질문·링크·그림 순서와 설명, ADR-0013)
  PUT  /uploads/gallery/{code}                 소개 그림 하나 올리기 (5MB 까지 → 긴 변 1600px WebP 로 다시 그린다)
  GET  /apps/{code}/gallery/{image_id}         소개 그림 (누구나, 앱을 볼 수 있으면)

운영자 (JOHNNYSTUDIO_STORE_ADMINS 의 이메일)
  GET  /admin/overview                         검토 대기·신고·차단 목록
  POST /admin/releases/{id}/approve|reject|rescan, /admin/apps/{code}/hide|unhide,
       /admin/reports/{id}/resolve, /admin/publishers/{user_id}/block|unblock

새 앱과 새 버전은 운영자가 승인해야 공개된다. 승인 전에 ClamAV 검사가 뒤에서 돈다 (service.scan_release).
"""

from __future__ import annotations

import base64
import logging
import re
import threading
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..auth import DbDep, SettingsDep, api_error, client_ip, optional_session, required_session
from ..config import Settings
from ..db import AuthSession, User, utcnow
from ..listing import GALLERY_MAX, IMAGE_ID, IMAGE_UPLOAD_MAX_BYTES, Gallery, ListingError, PageIn, clean_page, meta_out
from ..security import ip_hash
from . import service
from .analyze import PLATFORM_EXTENSIONS, BinaryValidationError, run_icon_isolated, run_isolated, validate_binary
from .files import UPLOAD_ID, let_nginx_read, new_storage_key, new_upload_id, remove, safe_file_name, sha256_of, write_chunk
from .models import (
    CATEGORIES,
    DEFAULT_INSTALL,
    DEFAULT_PLATFORM,
    PLATFORM_INSTALLS,
    PLATFORMS,
    REPORT_REASONS,
    StoreApp,
    StoreAppPage,
    StoreAppPlatform,
    StorePublisher,
    StoreRelease,
    StoreReport,
    StoreUpload,
    new_code,
)
from .scan import find_clamscan

log = logging.getLogger("johnnystudio.store")
router = APIRouter(prefix="/api/store")

# 조각 하나의 최대 크기. nginx 의 client_max_body_size(9m)·Cloudflare 요청 한도 아래, Next 개발 서버 프록시(10MB) 아래
CHUNK_BYTES = 8 * 1024 * 1024
REPORT_IP_LIMIT = 5
# universal: 여러 CPU 를 함께 담은 파일 (macOS 유니버설 바이너리, 여러 ABI 의 APK)
ARCHES = ("x64", "x86", "arm64", "arm", "anycpu", "neutral", "universal", "unknown")
VERSION = re.compile(r"^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}$")
# 운영자로 오해할 수 있는 표시 이름 (운영자 계정은 쓸 수 있다)
RESERVED_NAMES = ("johnnystudio", "johnny studio", "운영자", "관리자", "admin", "administrator", "moderator")
ICON_MAX_BYTES = 512 * 1024  # 다시 그린 256px PNG
ICON_UPLOAD_MAX_BYTES = 1024 * 1024  # 회원이 올리는 아이콘 그림
DESCRIPTION_MAX = 10000  # 설명 (Markdown 일부를 글자로 그린다. Microsoft Store 설명 한도와 같다, ADR-0013)
NOTES_MAX = 1500  # 바뀐 점 (Microsoft Store '이번 버전의 새로운 기능' 한도와 같다)
# 그림·아이콘을 내줄 때. 그림 ID 는 무작위라 한 번 올린 그림은 바뀌지 않는다 (숨긴 앱의 그림은 그 브라우저에만 남는다)
IMAGE_CACHE = "private, max-age=604800"

_chunk_lock = threading.Lock()

SessionDep = Annotated[AuthSession, Depends(required_session)]
OptionalSessionDep = Annotated[AuthSession | None, Depends(optional_session)]


# ── 의존성·도우미 ──


def _user(db: Session, session: AuthSession | None) -> User | None:
    return db.get(User, session.user_id) if session else None


def _signed_in(db: Session, session: AuthSession) -> User:
    user = db.get(User, session.user_id)
    if user is None:
        raise api_error(status.HTTP_401_UNAUTHORIZED, "not_signed_in", "로그인이 필요합니다.")
    return user


def _admin(db: Session, settings: Settings, session: AuthSession) -> User:
    user = _signed_in(db, session)
    if not service.is_admin(settings, user):
        raise api_error(status.HTTP_403_FORBIDDEN, "not_admin", "운영자만 할 수 있습니다.")
    return user


def _publisher(db: Session, user_id: str) -> StorePublisher | None:
    return db.get(StorePublisher, user_id)


def _app(db: Session, code: str) -> StoreApp:
    app = db.scalar(select(StoreApp).where(StoreApp.code == code)) if re.fullmatch(r"[0-9A-Za-z]{4,12}", code) else None
    if app is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "앱을 찾을 수 없습니다.")
    return app


def _can_see_private(settings: Settings, user: User | None, app: StoreApp) -> bool:
    return user is not None and (user.id == app.owner_id or service.is_admin(settings, user))


def _visible_app(db: Session, settings: Settings, code: str, user: User | None) -> tuple[StoreApp, StorePublisher | None, bool]:
    """(앱, 올린 회원, 비공개 정보까지 보이는가). 볼 수 없으면 404 (있는지도 알리지 않는다)"""
    app = _app(db, code)
    publisher = _publisher(db, app.owner_id)
    private = _can_see_private(settings, user, app)
    if not private and not service.is_public(app, publisher):
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "앱을 찾을 수 없습니다.")
    return app, publisher, private


def _owner_out(settings: Settings, app: StoreApp, publisher: StorePublisher, user: User) -> dict[str, Any]:
    """앱을 올린 회원에게 주는 응답. GET /apps/{code} 처럼 viewer 를 넣는다: 화면이 이 값으로 앱 캐시를 바꾼다"""
    admin = service.is_admin(settings, user)
    out = service.app_out(app, publisher, private=True, official=admin)
    out["viewer"] = {"owner": True, "admin": admin}
    return out


def _owned_app(db: Session, code: str, user: User) -> StoreApp:
    app = _app(db, code)
    if app.owner_id != user.id:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "앱을 찾을 수 없습니다.")
    return app


def _editable_app(db: Session, settings: Settings, code: str, user: User) -> tuple[StoreApp, bool]:
    """정보·아이콘을 고칠 앱과 '운영자가 남의 앱을 고치는가'. 올린 사람과 운영자만 고친다 (그 밖에는 404)"""
    app = _app(db, code)
    if app.owner_id == user.id:
        publisher = _publisher(db, user.id)
        if publisher is not None and publisher.blocked_at is not None:
            raise api_error(status.HTTP_403_FORBIDDEN, "blocked", "이 계정은 Store 앱을 고칠 수 없습니다.")
        return app, False
    if service.is_admin(settings, user):
        return app, True
    raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "앱을 찾을 수 없습니다.")


def _deletable_app(db: Session, settings: Settings, code: str, user: User) -> tuple[StoreApp, bool]:
    """지울 앱과 '운영자가 남의 앱을 지우는가'. 올린 사람(차단돼도 자기 앱은 지운다)과 운영자만 (그 밖에는 404)"""
    app = _app(db, code)
    if app.owner_id == user.id:
        return app, False
    if service.is_admin(settings, user):
        return app, True
    raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "앱을 찾을 수 없습니다.")


def _edited_out(db: Session, settings: Settings, app: StoreApp, as_admin: bool) -> dict[str, Any]:
    if as_admin:
        log.info("Store 운영자가 앱 정보를 고침: %s", app.code)
        return _owner_view(db, app, settings)
    return service.app_out(app, _publisher(db, app.owner_id), private=True, official=service.is_official(db, settings, app.owner_id))


def _ready_publisher(db: Session, settings: Settings, user: User) -> StorePublisher:
    """앱을 올릴 수 있는 회원인가"""
    if not settings.store_uploads_open and not service.is_admin(settings, user):
        raise api_error(status.HTTP_403_FORBIDDEN, "uploads_closed", "지금은 새 앱을 받지 않습니다. 잠시 뒤 다시 확인해 주세요.")
    p = _publisher(db, user.id)
    if p is None or p.terms_version != service.TERMS_VERSION:
        raise api_error(status.HTTP_403_FORBIDDEN, "needs_publisher", "먼저 표시 이름을 정하고 Store 이용약관에 동의해 주세요.")
    if p.blocked_at is not None:
        reason = f" (사유: {p.blocked_reason})" if p.blocked_reason else ""
        raise api_error(status.HTTP_403_FORBIDDEN, "blocked", f"이 계정은 Store 에 앱을 올릴 수 없습니다{reason}.")
    return p


def _field(value: str, cleaner, label: str, max_len: int, required: bool = False) -> str:  # noqa: ANN001
    text = cleaner(value)
    if required and not text:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"{label}을(를) 입력해 주세요.")
    if len(text) > max_len:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"{label}은(는) {max_len}자까지 쓸 수 있습니다.")
    return text


def _version(raw: str) -> str:
    v = raw.strip().lstrip("vV")
    if not VERSION.match(v):
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "버전은 1.2.3 처럼 영문·숫자·. + _ - 로 40자까지 씁니다.")
    return v


def _post_date(raw: str | None, now: datetime) -> date | None:
    """게시물의 날짜 (ADR-0034. Showroom 도 쓴다). 보내지 않았으면 None: 새 게시물은 올리는 날, 고칠 때는 그대로 둔다"""
    if raw is None or not raw.strip():
        return None
    day = service.clean_date(raw.strip(), now)
    if day is None:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "날짜는 2026-12-01 처럼 쓰고, 1970년부터 오늘까지의 날을 고릅니다.")
    return day


def _category(raw: str) -> str:
    if raw not in CATEGORIES:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "분류를 목록에서 골라 주세요.")
    return raw


def _platform(raw: str) -> str:
    if raw not in PLATFORMS:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "플랫폼을 목록(windows·android·macos·linux)에서 골라 주세요.")
    return raw


def _install(raw: str | None, platform: str) -> str | None:
    """설치 방식 (ADR-0035). 보내지 않았으면 None: 새 앱은 기본값, 고칠 때는 그대로 둔다"""
    if raw is None or not raw.strip():
        return None
    method = raw.strip()
    if method not in PLATFORM_INSTALLS[platform]:
        raise api_error(
            status.HTTP_400_BAD_REQUEST,
            "invalid_field",
            f"{PLATFORMS[platform]} 앱의 설치 방식은 {' · '.join(PLATFORM_INSTALLS[platform])} 중에서 고릅니다 (adb 는 Android 앱만).",
        )
    return method


def _extensions_text(platform: str) -> str:
    return " ".join(".AppImage" if e == ".appimage" else e for e in PLATFORM_EXTENSIONS[platform])


def _arch(raw: str | None, fallback: str) -> str:
    if raw is None:
        return fallback if fallback in ARCHES else "unknown"
    if raw not in ARCHES:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "아키텍처 값이 올바르지 않습니다.")
    return raw


def _content_disposition(name: str) -> str:
    stem, _, ext = name.rpartition(".")
    ascii_stem = re.sub(r"[^A-Za-z0-9._ -]+", "_", stem.encode("ascii", "ignore").decode()).strip(" ._") or "download"
    fallback = f"{ascii_stem}.{re.sub(r'[^A-Za-z0-9]', '', ext)}"
    return f"attachment; filename=\"{fallback}\"; filename*=UTF-8''{quote(name, safe='')}"


# ── 입력 모양 ──


class PublisherIn(BaseModel):
    display_name: str = Field(max_length=200)
    agree_terms: bool = False
    age_14: bool = False


class UploadStart(BaseModel):
    file_name: str = Field(max_length=400)
    size: int = Field(ge=1)
    platform: str = Field(default=DEFAULT_PLATFORM, max_length=20)


class AppIn(BaseModel):
    upload_id: str = Field(max_length=64)
    platform: str = Field(default=DEFAULT_PLATFORM, max_length=20)
    name: str = Field(max_length=400)
    summary: str = Field(default="", max_length=800)
    description: str = Field(default="", max_length=40000)
    category: str = Field(default="other", max_length=40)
    version: str = Field(max_length=100)
    notes: str = Field(default="", max_length=6000)
    arch: str | None = Field(default=None, max_length=20)
    # 앱의 날짜 (YYYY-MM-DD, ADR-0034). 없으면 올리는 날
    date: str | None = Field(default=None, max_length=20)
    # 설치 방식 (device·adb, ADR-0035). 없으면 device
    install: str | None = Field(default=None, max_length=20)


class ReleaseIn(BaseModel):
    upload_id: str = Field(max_length=64)
    version: str = Field(max_length=100)
    notes: str = Field(default="", max_length=6000)
    arch: str | None = Field(default=None, max_length=20)


class AppPatch(BaseModel):
    name: str | None = Field(default=None, max_length=400)
    summary: str | None = Field(default=None, max_length=800)
    description: str | None = Field(default=None, max_length=40000)
    category: str | None = Field(default=None, max_length=40)
    date: str | None = Field(default=None, max_length=20)
    install: str | None = Field(default=None, max_length=20)


class ReportIn(BaseModel):
    reason: str = Field(max_length=40)
    detail: str = Field(max_length=6000)
    contact: str = Field(default="", max_length=320)


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=600)


class ResolveIn(BaseModel):
    status: Literal["actioned", "dismissed"]
    note: str = Field(default="", max_length=600)


# ── 누구나 ──


@router.get("/meta")
def meta(settings: SettingsDep) -> dict[str, Any]:
    return {
        "categories": CATEGORIES,
        # 플랫폼과 받는 형식 (ADR-0020). 화면의 하위 메뉴·이름은 웹(lib/store-platforms.ts)에 따로 있다
        "platforms": {p: {"label": label, "extensions": [".AppImage" if e == ".appimage" else e for e in PLATFORM_EXTENSIONS[p]]} for p, label in PLATFORMS.items()},
        "report_reasons": REPORT_REASONS,
        "limits": service.limits_out(settings),
        "chunk_bytes": CHUNK_BYTES,
        "terms_version": service.TERMS_VERSION,
        "uploads_open": settings.store_uploads_open,
        "scan_required": settings.store_require_scan,
        "scanner": find_clamscan(settings.store_clamscan) is not None,
        "listing": meta_out(),
    }


@router.get("/apps")
def list_apps(
    db: DbDep,
    settings: SettingsDep,
    q: Annotated[str, Query(max_length=100)] = "",
    category: Annotated[str, Query(max_length=40)] = "",
    platform: Annotated[str, Query(max_length=20)] = "",
    sort: Literal["new", "name"] = "new",
    official: bool = False,
) -> dict[str, Any]:
    """공개된 앱. official=true 면 운영자 계정이 올린 '공식' 앱만 (Library 가 쓴다, ADR-0015). platform 은 그 플랫폼의 앱만 (ADR-0020)"""
    official_owners = service.official_ids(db, settings)
    stmt = (
        select(StoreApp, StorePublisher)
        .join(StorePublisher, StorePublisher.user_id == StoreApp.owner_id)
        .outerjoin(StoreAppPage, StoreAppPage.app_id == StoreApp.id)
        .where(StoreApp.status == "published", StorePublisher.blocked_at.is_(None))
    )
    if official:
        stmt = stmt.where(StoreApp.owner_id.in_(sorted(official_owners)))
    if category in CATEGORIES:
        stmt = stmt.where(StoreApp.category == category)
    if platform in PLATFORMS:  # 플랫폼 기록이 없는 앱은 Windows
        stmt = stmt.outerjoin(StoreAppPlatform, StoreAppPlatform.app_id == StoreApp.id).where(
            func.coalesce(StoreAppPlatform.platform, DEFAULT_PLATFORM) == platform
        )
    words = service.clean_line(q).lower()
    if words:
        like = f"%{words.replace('%', '').replace('_', '')}%"
        stmt = stmt.where(
            func.lower(StoreApp.name).like(like) | func.lower(StoreApp.summary).like(like) | func.coalesce(StoreAppPage.search_text, "").like(like)
        )
    if sort == "name":
        stmt = stmt.order_by(func.lower(StoreApp.name), StoreApp.id)
    else:
        stmt = stmt.order_by(func.coalesce(StoreApp.published_at, StoreApp.created_at).desc(), StoreApp.id.desc())
    rows = db.execute(stmt.limit(500)).all()
    apps = [service.card_out(app, pub, official=app.owner_id in official_owners) for app, pub in rows if service.is_public(app, pub)]
    return {"apps": apps}


@router.get("/apps/{code}")
def get_app(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    user = _user(db, session)
    app, publisher, private = _visible_app(db, settings, code, user)
    out = service.app_out(app, publisher, private=private, files_origin=settings.store_files_origin, official=service.is_official(db, settings, app.owner_id))
    out["viewer"] = {"owner": user is not None and user.id == app.owner_id, "admin": service.is_admin(settings, user)}
    return out


@router.get("/apps/{code}/icon")
def app_icon(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    app, _, _ = _visible_app(db, settings, code, _user(db, session))
    path = service.dirs(settings).app_icon(app.code)
    if not app.has_icon or not path.is_file():
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "아이콘이 없습니다.")
    return FileResponse(path, media_type="image/png", headers={"X-Content-Type-Options": "nosniff"})


@router.get("/apps/{code}/gallery/{image_id}")
def app_gallery_image(code: str, image_id: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    app, _, _ = _visible_app(db, settings, code, _user(db, session))
    ids = {g.get("id") for g in (app.page.data.get("gallery", []) if app.page else [])}
    path = Gallery(settings, "store", app.code).path(image_id) if IMAGE_ID.match(image_id) and image_id in ids else None
    if path is None or not path.is_file():
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "그림이 없습니다.")
    return FileResponse(path, media_type="image/webp", headers={"X-Content-Type-Options": "nosniff", "Cache-Control": IMAGE_CACHE})


def _first_part(request: Request) -> bool:
    """파일의 처음부터 받는 요청인가. 나눠 받기·이어 받기의 뒤 조각(Range 가 0 이 아닌 곳에서 시작)은 내려받기 수에 세지 않는다.

    안드로이드 Chrome 은 한 파일을 여러 조각으로 나눠 받는다: 첫 요청(200) 뒤에 Range 요청(206)이 이어진다 (2026-12-05 운영 로그)
    """
    wanted = request.headers.get("range")
    return wanted is None or re.fullmatch(r"bytes=0-\d*", wanted.strip()) is not None


@router.get("/apps/{code}/releases/{release_id}/download")
def download(code: str, release_id: int, request: Request, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    user = _user(db, session)
    app, publisher, private = _visible_app(db, settings, code, user)
    r = next((x for x in app.releases if x.id == release_id), None)
    allowed = r is not None and r.stored and (private or (r.status == "published" and service.is_public(app, publisher)))
    if r is None or not allowed:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "파일을 찾을 수 없습니다.")
    path = service.dirs(settings).release_file(r.storage_key)
    if not path.is_file():
        log.error("Store 파일이 없다: 버전 %d", r.id)
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "파일을 찾을 수 없습니다.")
    if not private and _first_part(request):  # 올린 사람·운영자가 받은 것, 나눠 받는 뒤 조각은 세지 않는다
        r.download_count += 1
        app.download_count += 1
        db.commit()
    headers = {
        "Content-Disposition": _content_disposition(r.file_name),
        "X-Content-Type-Options": "nosniff",
        # 혹시 브라우저가 파일을 열어 보더라도 스크립트·플러그인이 돌지 않게
        "Content-Security-Policy": "sandbox; default-src 'none'",
    }
    if settings.store_accel_prefix:
        let_nginx_read(path)
        headers["X-Accel-Redirect"] = f"{settings.store_accel_prefix}{r.storage_key}"
        return Response(status_code=200, media_type="application/octet-stream", headers=headers)
    return FileResponse(path, media_type="application/octet-stream", headers=headers)


@router.post("/apps/{code}/reports", status_code=status.HTTP_202_ACCEPTED)
def report_app(
    code: str, body: ReportIn, request: Request, db: DbDep, settings: SettingsDep, session: OptionalSessionDep
) -> dict[str, bool]:
    app, _, _ = _visible_app(db, settings, code, _user(db, session))
    if body.reason not in REPORT_REASONS:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "신고 사유를 골라 주세요.")
    detail = _field(body.detail, service.clean_text, "신고 내용", 4000, required=True)
    if len(detail) < 10:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "무엇이 문제인지 10자 이상 적어 주세요.")
    contact = _field(body.contact, service.clean_line, "연락처", 320)
    now = utcnow()
    iph = ip_hash(settings.secret, client_ip(request))
    recent = db.scalar(
        select(func.count()).select_from(StoreReport).where(StoreReport.ip_hash == iph, StoreReport.created_at > now - timedelta(hours=1))
    )
    if (recent or 0) >= REPORT_IP_LIMIT:
        raise api_error(status.HTTP_429_TOO_MANY_REQUESTS, "too_many_requests", "신고가 너무 많습니다. 1시간 뒤에 다시 시도해 주세요.")
    db.add(
        StoreReport(
            app_id=app.id,
            app_code=app.code,
            app_name=app.name,
            reason=body.reason,
            detail=detail,
            contact=contact,
            reporter_id=session.user_id if session else None,
            ip_hash=iph,
            created_at=now,
        )
    )
    db.commit()
    log.info("Store 신고 접수: %s (%s)", app.code, body.reason)
    return {"ok": True}


# ── 올리는 회원 ──


@router.get("/me")
def my_store(db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _signed_in(db, session)
    return {
        "publisher": service.publisher_out(_publisher(db, user.id)),
        "admin": service.is_admin(settings, user),
        # 운영자는 합계·횟수 한도가 null 이다 (한도 없음)
        "limits": service.limits_out(settings, user),
        "usage": service.usage(db, user.id, utcnow()),
        "uploads_open": settings.store_uploads_open,
        "terms_version": service.TERMS_VERSION,
    }


def _display_name(raw: str, settings: Settings, user: User) -> str:
    """표시 이름 검사: 2~30자, 운영자로 오해할 이름 금지 (운영자 본인은 써도 된다)"""
    name = _field(raw, service.clean_line, "표시 이름", 30, required=True)
    if len(name) < 2:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "표시 이름은 2자 이상 씁니다.")
    folded = name.casefold().replace(" ", "")
    if not service.is_admin(settings, user) and any(word.replace(" ", "") in folded for word in RESERVED_NAMES):
        raise api_error(status.HTTP_400_BAD_REQUEST, "reserved_name", "운영자로 오해할 수 있는 이름은 쓸 수 없습니다.")
    return name


def _check_rename(p: StorePublisher, name: str) -> None:
    """이용 제한(차단)된 회원은 표시 이름을 바꾸지 못한다 (검토·신고 기록의 이름이 흐려지지 않게)"""
    if p.blocked_at is not None and name != p.display_name:
        raise api_error(status.HTTP_403_FORBIDDEN, "blocked", "이용 제한 중에는 표시 이름을 바꿀 수 없습니다.")


@router.post("/me/publisher")
def set_publisher(body: PublisherIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _signed_in(db, session)
    name = _display_name(body.display_name, settings, user)
    if not body.agree_terms or not body.age_14:
        raise api_error(status.HTTP_400_BAD_REQUEST, "needs_agreement", "Store 이용약관 동의와 만 14세 이상 확인이 필요합니다.")
    now = utcnow()
    p = _publisher(db, user.id)
    if p is not None:
        _check_rename(p, name)
    if p is None:
        p = StorePublisher(user_id=user.id, display_name=name, terms_version=service.TERMS_VERSION, agreed_at=now, created_at=now)
        db.add(p)
    else:
        p.display_name = name
        if p.terms_version != service.TERMS_VERSION:
            p.terms_version = service.TERMS_VERSION
            p.agreed_at = now
    db.commit()
    return {"publisher": service.publisher_out(p)}


class PublisherRename(BaseModel):
    display_name: str = Field(max_length=200)


@router.patch("/me/publisher")
def rename_publisher(body: PublisherRename, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    """표시 이름만 정하거나 바꾼다 (약관 동의와 따로다). 바꾼 이름은 헤더·계정 화면과 앱·서비스 화면에 바로 보인다.

    아직 없으면 약관에 동의하지 않은 상태로 만든다 (ADR-0033: 가입할 때 표시 이름을 받는다).
    앱·서비스를 올리려면 POST 로 약관에 동의해야 한다 (_ready_publisher 가 약관 판을 본다).
    """
    user = _signed_in(db, session)
    name = _display_name(body.display_name, settings, user)
    p = _publisher(db, user.id)
    if p is None:
        now = utcnow()
        p = StorePublisher(user_id=user.id, display_name=name, terms_version=service.NO_TERMS, agreed_at=now, created_at=now)
        db.add(p)
    else:
        _check_rename(p, name)
        p.display_name = name
    db.commit()
    return {"publisher": service.publisher_out(p)}


@router.get("/me/apps")
def my_apps(db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _signed_in(db, session)
    publisher = _publisher(db, user.id)
    apps = db.scalars(select(StoreApp).where(StoreApp.owner_id == user.id).order_by(StoreApp.created_at.desc()))
    official = service.is_admin(settings, user)
    return {"apps": [service.app_out(a, publisher, private=True, official=official) for a in apps]}


@router.post("/uploads", status_code=status.HTTP_201_CREATED)
def start_upload(body: UploadStart, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _signed_in(db, session)
    _ready_publisher(db, settings, user)
    platform = _platform(body.platform)
    name = safe_file_name(body.file_name, tuple(PLATFORM_EXTENSIONS[platform]))
    if name is None:
        raise api_error(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            "bad_type",
            f"{PLATFORMS[platform]} 앱으로 올릴 수 있는 형식은 {_extensions_text(platform)} 입니다 (파일 이름 200자까지).",
        )
    limits = service.limits_out(settings, user)
    file_max, quota, daily = limits["file_max_bytes"], limits["user_quota_bytes"], limits["daily_uploads"]
    if file_max is not None and body.size > file_max:
        raise api_error(status.HTTP_413_CONTENT_TOO_LARGE, "too_large", f"파일이 너무 큽니다. {settings.store_file_max_mb}MB 까지 올릴 수 있습니다.")
    now = utcnow()
    service.purge_expired(db, settings, now)
    used = service.usage(db, user.id, now)
    # 운영자는 횟수·합계 한도가 없다 (limits_out)
    if daily is not None and used["uploads_24h"] >= daily:
        raise api_error(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "daily_limit",
            f"24시간 동안 올릴 수 있는 횟수({daily}번)를 모두 썼습니다. 내일 다시 시도해 주세요.",
        )
    if quota is not None and used["bytes_used"] + body.size > quota:
        raise api_error(
            status.HTTP_409_CONFLICT,
            "quota",
            f"올려 둔 파일이 한도({settings.store_user_quota_mb}MB)를 넘습니다. 쓰지 않는 버전을 지우고 다시 올려 주세요.",
        )
    d = service.dirs(settings)
    d.ensure()
    upload = StoreUpload(id=new_upload_id(), user_id=user.id, file_name=name, size=body.size, created_at=now, expires_at=now + service.UPLOAD_TTL)
    db.add(upload)
    db.commit()
    return {"id": upload.id, "file_name": name, "chunk_bytes": CHUNK_BYTES}


def _own_upload(db: Session, upload_id: str, user_id: str) -> StoreUpload:
    u = db.get(StoreUpload, upload_id) if UPLOAD_ID.match(upload_id) else None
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


@router.post("/uploads/{upload_id}/complete")
def complete_upload(
    upload_id: str, db: DbDep, settings: SettingsDep, session: SessionDep, platform: Annotated[str, Query(max_length=20)] = DEFAULT_PLATFORM
) -> dict[str, Any]:
    """다 받은 파일을 그 플랫폼의 형식으로 분석한다. 확장자와 내용이 다르면 지우고 415"""
    platform = _platform(platform)
    u = _own_upload(db, upload_id, session.user_id)
    if u.status == "ready" and u.analysis is not None:
        if u.analysis.get("platform", DEFAULT_PLATFORM) != platform:
            raise api_error(status.HTTP_409_CONFLICT, "platform_mismatch", "이미 다른 플랫폼으로 분석한 파일입니다. 처음부터 다시 올려 주세요.")
        return _analysis_out(settings, u)
    d = service.dirs(settings)
    part = d.upload_part(u.id)
    if u.received != u.size or not part.is_file() or part.stat().st_size != u.size:
        raise api_error(status.HTTP_409_CONFLICT, "incomplete", "파일을 아직 다 받지 못했습니다.")

    def discard(message: str) -> Exception:
        remove(part)
        remove(d.upload_icon(u.id))
        u.status = "used"
        db.commit()
        return api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_file", message)

    try:
        file_type = validate_binary(part, u.file_name, platform)  # 앞·끝 몇 바이트와 zip 목록만 본다 (이 프로세스에서 해도 안전하다)
    except BinaryValidationError as exc:
        raise discard(str(exc)) from None
    except (OSError, ValueError):
        raise discard("파일을 읽을 수 없습니다.") from None
    result = run_isolated(part, u.file_name, d.upload_icon(u.id), platform)
    if "error" in result:
        raise discard(str(result["error"])[:300])
    icon = d.upload_icon(u.id)
    if icon.is_file() and (icon.stat().st_size > ICON_MAX_BYTES or not icon.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"):
        remove(icon)

    analyzed = not result.get("failed")
    warnings = [str(w)[:300] for w in result.get("warnings", [])][:10]
    if not analyzed:
        warnings.append("파일에서 앱 정보를 읽지 못했습니다. 이름과 버전을 직접 입력해 주세요.")
    suggested = result.get("suggested") or {}
    sha = sha256_of(part)
    duplicate = db.execute(
        select(StoreApp.name, StoreRelease.version)
        .join(StoreRelease, StoreRelease.app_id == StoreApp.id)
        .where(StoreApp.owner_id == u.user_id, StoreRelease.sha256 == sha)
        .limit(1)
    ).first()
    if duplicate:
        warnings.append(f"이미 올린 파일과 같습니다: {duplicate.name} {duplicate.version}")
    u.sha256 = sha
    u.status = "ready"
    u.analysis = {
        "platform": platform,
        "analyzed": analyzed,
        "file_type": file_type,
        "arch": str(result.get("architecture") or "unknown")[:12],
        "signed": bool(result.get("is_signed")),
        # 분석이 끝나지 않았으면 서명 여부를 모른다 (Windows 는 예전처럼 '서명 없음'으로 둔다)
        "signed_known": bool(result.get("signed_known", True)) if analyzed else platform == DEFAULT_PLATFORM,
        "bundle_id": service.clean_line(str(result.get("bundle_id") or ""))[:200],
        "min_os": service.clean_line(str(result.get("min_os") or ""))[:60],
        "is_installer": bool(result.get("is_installer")),
        "inner_path": str(result.get("inner_path") or "")[:200],
        "product_name": str(result.get("product_name") or "")[:200],
        "company_name": str(result.get("company_name") or "")[:200],
        "file_description": str(result.get("file_description") or "")[:300],
        "product_version": str(result.get("product_version") or "")[:60],
        "legal_copyright": str(result.get("legal_copyright") or "")[:200],
        "suggested": {
            "name": service.clean_line(str(suggested.get("name") or ""))[:80],
            "version": str(suggested.get("version") or "")[:40],
            "summary": service.clean_line(str(suggested.get("summary") or ""))[:160],
        },
        "warnings": warnings,
    }
    db.commit()
    return _analysis_out(settings, u)


def _analysis_out(settings: Settings, u: StoreUpload) -> dict[str, Any]:
    icon = service.dirs(settings).upload_icon(u.id)
    return {
        "upload_id": u.id,
        "file_name": u.file_name,
        "size": u.size,
        "sha256": u.sha256,
        **(u.analysis or {}),
        "icon": "data:image/png;base64," + base64.b64encode(icon.read_bytes()).decode() if icon.is_file() else None,
    }


@router.delete("/uploads/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_upload(upload_id: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    u = _own_upload(db, upload_id, session.user_id)
    d = service.dirs(settings)
    remove(d.upload_part(u.id))
    remove(d.upload_icon(u.id))
    u.status = "used"  # 하루 횟수에는 남는다
    db.commit()


def _take_upload(db: Session, settings: Settings, upload_id: str, user_id: str) -> StoreUpload:
    u = _own_upload(db, upload_id, user_id)
    if u.status != "ready" or u.analysis is None or u.sha256 is None:
        raise api_error(status.HTTP_409_CONFLICT, "upload_not_ready", "파일 분석이 끝나지 않았습니다.")
    if not service.dirs(settings).upload_part(u.id).is_file():
        raise api_error(status.HTTP_404_NOT_FOUND, "upload_not_found", "올리던 파일을 찾을 수 없습니다. 처음부터 다시 올려 주세요.")
    return u


def _same_platform(u: StoreUpload, platform: str) -> None:
    """올린 파일을 분석한 플랫폼과 앱의 플랫폼이 같은가 (Windows 앱에 APK 를 새 버전으로 올리지 못하게)"""
    analyzed = (u.analysis or {}).get("platform", DEFAULT_PLATFORM)
    if analyzed != platform:
        raise api_error(
            status.HTTP_400_BAD_REQUEST,
            "platform_mismatch",
            f"{PLATFORMS.get(analyzed, analyzed)} 파일입니다. {PLATFORMS[platform]} 앱에는 {PLATFORMS[platform]} 파일만 올릴 수 있습니다.",
        )


def _new_release(settings: Settings, app: StoreApp, u: StoreUpload, version: str, notes: str, arch: str | None) -> StoreRelease:
    """업로드 파일을 버전 파일로 옮긴다 (같은 디스크라서 이름만 바뀐다)"""
    d = service.dirs(settings)
    analysis = u.analysis or {}
    key = new_storage_key()
    d.upload_part(u.id).replace(d.release_file(key))
    let_nginx_read(d.release_file(key))
    now = utcnow()
    r = StoreRelease(
        version=version,
        notes=notes,
        file_name=u.file_name,
        storage_key=key,
        size=u.size,
        sha256=u.sha256 or "",
        file_type=str(analysis.get("file_type") or "exe"),
        arch=_arch(arch, str(analysis.get("arch") or "unknown")),
        signed=bool(analysis.get("signed")),
        meta={
            k: analysis.get(k)
            for k in ("is_installer", "inner_path", "product_name", "company_name", "product_version", "legal_copyright", "bundle_id", "min_os", "signed_known")
            if k in analysis
        },
        created_at=now,
    )
    app.releases.append(r)
    icon = d.upload_icon(u.id)
    if icon.is_file():
        if not app.has_icon:
            icon.replace(d.app_icon(app.code))
            app.has_icon = True
        else:
            remove(icon)
    u.status = "used"
    app.updated_at = now
    return r


async def read_limited(request: Request, limit: int, label: str) -> bytes:
    """본문을 limit 까지만 읽는다 (넘으면 413). Showroom 그림 올리기도 쓴다"""
    declared = request.headers.get("content-length")
    too_big = api_error(status.HTTP_413_CONTENT_TOO_LARGE, "too_large", f"{label}은(는) {limit // (1024 * 1024)}MB 까지 올릴 수 있습니다.")
    if declared and declared.isdigit() and int(declared) > limit:
        raise too_big
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > limit:
            raise too_big
    return bytes(data)


@router.put("/uploads/icons/{code}")
async def upload_icon(code: str, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    data = await read_limited(request, ICON_UPLOAD_MAX_BYTES, "아이콘 그림")
    return await run_in_threadpool(_save_icon, db, settings, session, code, data)


def _save_icon(db: Session, settings: Settings, session: AuthSession, code: str, data: bytes) -> dict[str, Any]:
    user = _signed_in(db, session)
    app, as_admin = _editable_app(db, settings, code, user)
    if not data:
        raise api_error(status.HTTP_400_BAD_REQUEST, "empty", "빈 파일입니다.")
    d = service.dirs(settings)
    d.ensure()
    tmp_id = new_upload_id()
    src, out = d.uploads / f"{tmp_id}.icon-src", d.upload_icon(tmp_id)
    try:
        src.write_bytes(data)
        result = run_icon_isolated(src, out)
        if "error" in result or not out.is_file() or out.stat().st_size > ICON_MAX_BYTES or out.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
            raise api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_image", str(result.get("error") or "그림을 처리하지 못했습니다."))
        out.replace(d.app_icon(app.code))
    finally:
        remove(src)
        remove(out)
    app.has_icon = True
    app.updated_at = utcnow()
    db.commit()
    return _edited_out(db, settings, app, as_admin)


def _listing_error(err: ListingError) -> Exception:
    return api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", str(err))


@router.put("/uploads/gallery/{code}", status_code=status.HTTP_201_CREATED)
async def upload_gallery_image(code: str, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    data = await read_limited(request, IMAGE_UPLOAD_MAX_BYTES, "그림")
    return await run_in_threadpool(_save_gallery_image, db, settings, session, code, data)


def _save_gallery_image(db: Session, settings: Settings, session: AuthSession, code: str, data: bytes) -> dict[str, Any]:
    """그림 하나를 다시 그려 그림 모음 끝에 넣는다. 순서·설명·기능 연결은 PUT /apps/{code}/page 로 정한다"""
    user = _signed_in(db, session)
    app, as_admin = _editable_app(db, settings, code, user)
    page = dict(app.page.data) if app.page else {}
    gallery = list(page.get("gallery", []))
    if len(gallery) >= GALLERY_MAX:
        raise api_error(status.HTTP_409_CONFLICT, "gallery_full", f"그림은 {GALLERY_MAX}장까지 넣을 수 있습니다. 쓰지 않는 그림을 빼고 저장한 뒤 올려 주세요.")
    try:
        image = Gallery(settings, "store", app.code).save(data)
    except ListingError as err:
        raise api_error(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_image", str(err)) from None
    now = utcnow()
    service.set_page(app, {**page, "gallery": [*gallery, image]}, now)
    app.updated_at = now
    db.commit()
    if as_admin:
        log.info("Store 운영자가 앱 그림을 올림: %s", app.code)
    return {"image": image}


@router.put("/apps/{code}/page")
def save_page(code: str, body: PageIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    """소개 자료 저장. 이름·소개·설명·분류처럼 바로 반영한다 (신고·숨김으로 사후 대응, ADR-0012 결정 9)"""
    user = _signed_in(db, session)
    app, as_admin = _editable_app(db, settings, code, user)
    try:
        data = clean_page(body, app.page.data if app.page else None)
    except ListingError as err:
        raise _listing_error(err) from None
    now = utcnow()
    service.set_page(app, data, now)
    app.updated_at = now
    db.commit()
    Gallery(settings, "store", app.code).keep_only({g["id"] for g in data["gallery"]})
    return _edited_out(db, settings, app, as_admin)


@router.post("/apps", status_code=status.HTTP_201_CREATED)
def create_app(
    body: AppIn, background: BackgroundTasks, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep
) -> dict[str, Any]:
    user = _signed_in(db, session)
    publisher = _ready_publisher(db, settings, user)
    name = _field(body.name, service.clean_line, "앱 이름", 80, required=True)
    summary = _field(body.summary, service.clean_line, "한 줄 소개", 160)
    description = _field(body.description, service.clean_text, "설명", DESCRIPTION_MAX)
    notes = _field(body.notes, service.clean_text, "바뀐 점", NOTES_MAX)
    category = _category(body.category)
    version = _version(body.version)
    platform = _platform(body.platform)
    install = _install(body.install, platform) or DEFAULT_INSTALL
    u = _take_upload(db, settings, body.upload_id, user.id)
    _same_platform(u, platform)
    now = utcnow()
    day = _post_date(body.date, now) or service.local_day(now)
    code = new_code()
    while db.scalar(select(StoreApp.id).where(StoreApp.code == code)) is not None:
        code = new_code()
    app = StoreApp(
        code=code, owner_id=user.id, name=name, summary=summary, description=description, category=category, created_at=now, updated_at=now
    )
    app.target = StoreAppPlatform(platform=platform)
    service.set_app_date(app, day)
    if install != DEFAULT_INSTALL:  # 기본값은 기록 없이 둔다
        service.set_app_install(app, install)
    db.add(app)
    r = _new_release(settings, app, u, version, notes, body.arch)
    db.commit()
    background.add_task(service.scan_release, request.app.state.db, settings, r.id)
    log.info("Store 새 앱 접수: %s (검토 대기)", app.code)
    return _owner_out(settings, app, publisher, user)


@router.post("/apps/{code}/releases", status_code=status.HTTP_201_CREATED)
def add_release(
    code: str, body: ReleaseIn, background: BackgroundTasks, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep
) -> dict[str, Any]:
    user = _signed_in(db, session)
    publisher = _ready_publisher(db, settings, user)
    app = _owned_app(db, code, user)
    if app.status == "hidden":
        raise api_error(status.HTTP_403_FORBIDDEN, "hidden", "운영자가 숨긴 앱에는 새 버전을 올릴 수 없습니다. 운영자에게 문의해 주세요.")
    version = _version(body.version)
    notes = _field(body.notes, service.clean_text, "바뀐 점", NOTES_MAX)
    u = _take_upload(db, settings, body.upload_id, user.id)
    _same_platform(u, app.platform)
    same = next((r for r in app.releases if r.version == version), None)
    if same is not None:
        if same.status != "rejected":
            raise api_error(status.HTTP_409_CONFLICT, "duplicate_version", f"{version} 버전이 이미 있습니다. 버전을 올려 주세요.")
        app.releases.remove(same)  # 반려된 같은 버전은 지우고 다시 받는다
        db.flush()
    r = _new_release(settings, app, u, version, notes, body.arch)
    if app.status == "rejected":
        app.status = "pending"  # 다시 검토를 받는다
        app.status_reason = ""
    db.commit()
    background.add_task(service.scan_release, request.app.state.db, settings, r.id)
    log.info("Store 새 버전 접수: %s %s (검토 대기)", app.code, version)
    return _owner_out(settings, app, publisher, user)


@router.patch("/apps/{code}")
def edit_app(code: str, body: AppPatch, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _signed_in(db, session)
    app, as_admin = _editable_app(db, settings, code, user)
    if body.name is not None:
        app.name = _field(body.name, service.clean_line, "앱 이름", 80, required=True)
    if body.summary is not None:
        app.summary = _field(body.summary, service.clean_line, "한 줄 소개", 160)
    if body.description is not None:
        app.description = _field(body.description, service.clean_text, "설명", DESCRIPTION_MAX)
    if body.category is not None:
        app.category = _category(body.category)
    now = utcnow()
    day = _post_date(body.date, now)
    if day is not None:
        service.set_app_date(app, day)
    install = _install(body.install, app.platform)
    if install is not None and install != app.install:
        service.set_app_install(app, install)
    app.updated_at = now
    db.commit()
    return _edited_out(db, settings, app, as_admin)


@router.delete("/apps/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_app(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    user = _signed_in(db, session)
    app, as_admin = _deletable_app(db, settings, code, user)
    service.delete_app_files(settings, app)
    for report in db.scalars(select(StoreReport).where(StoreReport.app_id == app.id)):
        report.app_id = None
    db.delete(app)
    db.commit()
    log.info("Store 앱 삭제%s: %s", " (운영자)" if as_admin else "", code)


@router.delete("/apps/{code}/releases/{release_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_release(code: str, release_id: int, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    user = _signed_in(db, session)
    app, as_admin = _deletable_app(db, settings, code, user)
    r = next((x for x in app.releases if x.id == release_id), None)
    if r is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "버전을 찾을 수 없습니다.")
    remove(service.dirs(settings).release_file(r.storage_key))
    app.releases.remove(r)
    app.updated_at = utcnow()
    db.commit()
    log.info("Store 버전 삭제%s: %s %s", " (운영자)" if as_admin else "", app.code, r.version)


# ── 운영자 ──


def _owner_view(db: Session, app: StoreApp, settings: Settings) -> dict[str, Any]:
    owner = db.get(User, app.owner_id)
    official = service.is_admin(settings, owner)
    return service.app_out(app, _publisher(db, app.owner_id), private=True, owner=owner, official=official)


@router.get("/admin/overview")
def admin_overview(db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    now = utcnow()
    service.purge_expired(db, settings, now)
    db.commit()
    pending_ids = db.scalars(select(StoreRelease.app_id).where(StoreRelease.status == "pending").distinct())
    pending = [db.get(StoreApp, i) for i in pending_ids]
    reports = db.scalars(select(StoreReport).where(StoreReport.status == "open").order_by(StoreReport.created_at))
    hidden = db.scalars(select(StoreApp).where(StoreApp.status == "hidden").order_by(StoreApp.updated_at.desc()).limit(50))
    recent = db.scalars(
        select(StoreApp).where(StoreApp.status == "published").order_by(StoreApp.updated_at.desc()).limit(30)
    )
    blocked = db.execute(
        select(StorePublisher, User).join(User, User.id == StorePublisher.user_id).where(StorePublisher.blocked_at.is_not(None))
    ).all()
    return {
        "scan_required": settings.store_require_scan,
        "scanner": find_clamscan(settings.store_clamscan) is not None,
        "pending": [_owner_view(db, a, settings) for a in pending if a is not None],
        "reports": [
            {
                "id": r.id,
                "app_code": r.app_code,
                "app_name": r.app_name,
                "app_exists": r.app_id is not None,
                "reason": r.reason,
                "reason_label": REPORT_REASONS.get(r.reason, r.reason),
                "detail": r.detail,
                "contact": r.contact,
                "signed_in": r.reporter_id is not None,
                "created_at": service.iso(r.created_at),
            }
            for r in reports
        ],
        "hidden": [_owner_view(db, a, settings) for a in hidden],
        "recent": [_owner_view(db, a, settings) for a in recent],
        "blocked": [
            {"user_id": p.user_id, "email": u.email, "display_name": p.display_name, "reason": p.blocked_reason, "blocked_at": service.iso(p.blocked_at)}
            for p, u in blocked
        ],
    }


def _release(db: Session, release_id: int) -> StoreRelease:
    r = db.get(StoreRelease, release_id)
    if r is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "버전을 찾을 수 없습니다.")
    return r


@router.post("/admin/releases/{release_id}/approve")
def approve_release(release_id: int, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    r = _release(db, release_id)
    if r.status != "pending" or not r.stored:
        raise api_error(status.HTTP_409_CONFLICT, "not_pending", "검토 대기 중인 버전이 아닙니다.")
    if r.scan_status in ("queued", "scanning"):
        raise api_error(status.HTTP_409_CONFLICT, "scan_running", "검사가 아직 끝나지 않았습니다. 잠시 뒤 다시 시도해 주세요.")
    if r.scan_status == "infected":
        raise api_error(status.HTTP_409_CONFLICT, "infected", "악성코드가 탐지된 파일은 공개할 수 없습니다.")
    if settings.store_require_scan and r.scan_status != "clean":
        raise api_error(status.HTTP_409_CONFLICT, "scan_required", "ClamAV 검사에서 '탐지 없음'이 나와야 공개할 수 있습니다. 다시 검사해 주세요.")
    now = utcnow()
    r.status = "published"
    r.status_reason = ""
    r.reviewed_at = now
    app = r.app
    if app.status in ("pending", "rejected"):
        app.status = "published"
        app.status_reason = ""
    if app.published_at is None:
        app.published_at = now
    app.updated_at = now
    db.commit()
    log.info("Store 승인: %s %s", app.code, r.version)
    return _owner_view(db, app, settings)


@router.post("/admin/releases/{release_id}/reject")
def reject_release(release_id: int, body: ReasonIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    r = _release(db, release_id)
    if r.status == "rejected":
        raise api_error(status.HTTP_409_CONFLICT, "already_rejected", "이미 반려한 버전입니다.")
    reason = _field(body.reason, service.clean_line, "반려 사유", 300, required=True)
    service.reject_release(settings, r, reason, utcnow())
    db.commit()
    log.info("Store 반려: %s %s", r.app.code, r.version)
    return _owner_view(db, r.app, settings)


@router.post("/admin/releases/{release_id}/rescan", status_code=status.HTTP_202_ACCEPTED)
def rescan_release(
    release_id: int, background: BackgroundTasks, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep
) -> dict[str, bool]:
    _admin(db, settings, session)
    r = _release(db, release_id)
    if not r.stored:
        raise api_error(status.HTTP_409_CONFLICT, "no_file", "파일이 지워진 버전입니다.")
    r.scan_status = "queued"
    db.commit()
    background.add_task(service.scan_release, request.app.state.db, settings, r.id)
    return {"ok": True}


@router.post("/admin/apps/{code}/hide")
def hide_app(code: str, body: ReasonIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    app = _app(db, code)
    app.status = "hidden"
    app.status_reason = _field(body.reason, service.clean_line, "숨기는 사유", 300, required=True)
    app.updated_at = utcnow()
    db.commit()
    log.info("Store 숨김: %s", code)
    return _owner_view(db, app, settings)


@router.post("/admin/apps/{code}/unhide")
def unhide_app(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    app = _app(db, code)
    if app.status != "hidden":
        raise api_error(status.HTTP_409_CONFLICT, "not_hidden", "숨긴 앱이 아닙니다.")
    app.status = "published" if any(r.status == "published" for r in app.releases) else "pending"
    app.status_reason = ""
    app.updated_at = utcnow()
    db.commit()
    return _owner_view(db, app, settings)


@router.post("/admin/reports/{report_id}/resolve")
def resolve_report(report_id: int, body: ResolveIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, bool]:
    _admin(db, settings, session)
    r = db.get(StoreReport, report_id)
    if r is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "신고를 찾을 수 없습니다.")
    r.status = body.status
    r.note = service.clean_line(body.note)[:300]
    r.resolved_at = utcnow()
    db.commit()
    return {"ok": True}


@router.post("/admin/publishers/{user_id}/block")
def block_publisher(user_id: str, body: ReasonIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, bool]:
    admin = _admin(db, settings, session)
    if user_id == admin.id:
        raise api_error(status.HTTP_400_BAD_REQUEST, "self", "자기 계정은 차단할 수 없습니다.")
    p = _publisher(db, user_id)
    if p is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "Store 에 앱을 올린 적이 없는 회원입니다.")
    p.blocked_at = utcnow()
    p.blocked_reason = _field(body.reason, service.clean_line, "차단 사유", 300, required=True)
    db.commit()
    log.info("Store 회원 차단")
    return {"ok": True}


@router.post("/admin/publishers/{user_id}/unblock")
def unblock_publisher(user_id: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, bool]:
    _admin(db, settings, session)
    p = _publisher(db, user_id)
    if p is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "Store 에 앱을 올린 적이 없는 회원입니다.")
    p.blocked_at = None
    p.blocked_reason = ""
    db.commit()
    return {"ok": True}
