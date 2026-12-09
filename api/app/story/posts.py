"""Story 글 엔드포인트 (/api/story/, ADR-0024): 운영자의 손글씨 글꼴 파일(서체)과, 그 서체로 보이는 글.

서버는 글꼴 파일을 풀지 않는다 (앞 4바이트로 형식만 본다). '타이핑한 글자 → 손글씨'는 보는 사람의 브라우저가 글꼴로 그린다.
그림을 만들지 않으므로 작업 큐·자식 프로세스가 없다.

누구나 (로그인 없이)
  GET  /post-meta                          한도·고를 수 있는 값 (화면의 안내 문구)
  GET  /posts                              공개한 글 목록: 본문은 앞부분만 (운영자에게는 비공개 글도, admin: true)
  GET  /posts/{code}                       글 하나 (본문 전체)
  GET  /fonts/{code}/file                  글꼴 파일. 공개한 글이 쓰는 서체만 누구에게나 준다 (그 밖에는 운영자만, 아니면 404)

운영자 (JOHNNYSTUDIO_STORE_ADMINS 의 이메일)
  GET  /fonts                              서체 목록 (서체마다 쓰는 글 수)
  POST /fonts                              서체 만들기 (이름) → 이어서 파일을 올린다
  PUT  /uploads/fonts/{code}?name=         글꼴 파일 올리기·바꾸기 (.ttf .otf .woff2, 8MB 까지.
                                           nginx 의 /api/story/uploads 본문 한도 안에 두려고 이 경로에 있다)
  PATCH /fonts/{code}                      이름·기본 서체·글자 범위 요약
  DELETE /fonts/{code}                     서체 지우기 (쓰는 글이 있으면 409)
  POST /posts · PATCH /posts/{code} · DELETE /posts/{code}   글 넣기·고치기·지우기

글 본문은 3,000자까지다: 요청 본문이 nginx 의 /api/ 기본 한도(16k) 안에 들어온다 (한글 3바이트, 그 밖의 글자 4바이트까지).
더 길게 받으려면 nginx 에 /api/story/posts location 을 따로 둬야 한다.
"""

from __future__ import annotations

import json
import logging
import re
import secrets
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..auth import DbDep, SettingsDep, api_error
from ..config import Settings
from ..db import AuthSession, utcnow
from ..store import service as store
from ..store.files import new_storage_key, remove, safe_file_name
from ..store.models import new_code
from ..store.router import OptionalSessionDep, SessionDep, _admin, _user, read_limited
from . import service
from .models import JITTER_MAX, PAPERS, TEXT_SIZES, StoryFont, StoryPost
from .router import _date, _is_admin, _title

log = logging.getLogger("johnnystudio.story")
router = APIRouter(prefix="/api/story")

BODY_MAX = 3000
FONT_NAME_MAX = 40
FONT_MAX_BYTES = 8 * 1024 * 1024
FONT_MEDIA_TYPES = {"ttf": "font/ttf", "otf": "font/otf", "woff2": "font/woff2"}
FONT_EXTENSIONS = tuple(f".{f}" for f in FONT_MEDIA_TYPES)
# 저장 키가 무작위라 파일을 바꾸면 주소(?k=)도 바뀐다. 비공개로 돌린 글의 글꼴은 그 브라우저에만 남는다
FONT_CACHE = "private, max-age=2592000, immutable"
EXCERPT = 160
LIST_MAX = 500
SEED_MAX = 2**31 - 1

_CODE = re.compile(r"[0-9A-Za-z]{4,12}")


# ── 도우미 ──


def sniff_font(head: bytes) -> str | None:
    """글꼴 파일의 앞 4바이트로 형식을 본다. 글꼴 모음(ttcf)·WOFF 1 은 받지 않는다"""
    magic = head[:4]
    if magic in (b"\x00\x01\x00\x00", b"true"):
        return "ttf"
    if magic == b"OTTO":
        return "otf"
    if magic == b"wOF2":
        return "woff2"
    return None


def _font(db: Session, code: str) -> StoryFont:
    f = db.scalar(select(StoryFont).where(StoryFont.code == code)) if _CODE.fullmatch(code) else None
    if f is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "서체를 찾을 수 없습니다.")
    return f


def _post(db: Session, code: str) -> StoryPost:
    p = db.scalar(select(StoryPost).where(StoryPost.code == code)) if _CODE.fullmatch(code) else None
    if p is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "글을 찾을 수 없습니다.")
    return p


def _visible_post(db: Session, settings: Settings, code: str, session: AuthSession | None) -> tuple[StoryPost, bool]:
    """(글, 보는 사람이 운영자인가). 비공개 글은 운영자에게만 있다 (그 밖에는 404, 있는지도 알리지 않는다)"""
    p = _post(db, code)
    admin = _is_admin(settings, _user(db, session))
    if not p.published and not admin:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "글을 찾을 수 없습니다.")
    return p, admin


def _font_name(raw: str) -> str:
    text = store.clean_line(raw)
    if not text:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "서체 이름을 입력해 주세요.")
    if len(text) > FONT_NAME_MAX:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"서체 이름은 {FONT_NAME_MAX}자까지 쓸 수 있습니다.")
    return text


def _body(raw: str) -> str:
    text = store.clean_text(raw)
    if not text:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", "본문을 입력해 주세요.")
    if len(text) > BODY_MAX:
        raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_field", f"본문은 {BODY_MAX:,}자까지 쓸 수 있습니다.")
    return text


def _usable_font(db: Session, code: str | None) -> StoryFont:
    """글에 쓸 서체: 고른 것, 없으면 기본 서체, 그것도 없으면 가장 최근에 올린 것. 글꼴 파일이 있어야 한다"""
    if code:
        f = _font(db, code)
        if not f.storage_key:
            raise api_error(status.HTTP_400_BAD_REQUEST, "font_not_ready", "이 서체에는 아직 글꼴 파일이 없습니다.")
        return f
    ready = select(StoryFont).where(StoryFont.storage_key.is_not(None))
    f = db.scalar(ready.where(StoryFont.is_default.is_(True))) or db.scalar(ready.order_by(StoryFont.created_at.desc(), StoryFont.id.desc()))
    if f is None:
        raise api_error(status.HTTP_400_BAD_REQUEST, "no_font", "먼저 '내 손글씨'에서 손글씨 글꼴 파일을 올려 주세요.")
    return f


def _set_published(p: StoryPost, published: bool) -> None:
    if published and p.published_at is None:
        p.published_at = utcnow()
    p.published = published


def font_out(f: StoryFont, posts: int | None = None) -> dict[str, Any]:
    """서체 하나. 글에 붙어 나갈 때는 주소·이름·형식만, 운영자의 서체 목록에는 파일 정보와 쓰는 글 수도"""
    out: dict[str, Any] = {
        "code": f.code,
        "name": f.name,
        "format": f.file_format,
        # ?k= 는 캐시를 가르는 값일 뿐이다 (서버는 읽지 않는다)
        "url": f"/api/story/fonts/{f.code}/file?k={f.storage_key[:12]}" if f.storage_key else None,
    }
    if posts is not None:
        try:
            coverage = json.loads(f.coverage) if f.coverage else None
        except ValueError:
            coverage = None
        out |= {
            "file": {"name": f.file_name, "size": f.size} if f.storage_key else None,
            "coverage": coverage,
            "is_default": f.is_default,
            "posts": posts,
            "created_at": store.iso(f.created_at),
            "updated_at": store.iso(f.updated_at),
        }
    return out


def post_out(p: StoryPost, font: StoryFont | None, admin: bool, full: bool = True) -> dict[str, Any]:
    """글 하나. full 이 아니면(목록) 본문은 앞부분만. 비공개 여부는 운영자에게만 보인다"""
    out: dict[str, Any] = {
        "code": p.code,
        "title": p.title,
        "excerpt": p.body[:EXCERPT],
        "length": len(p.body),
        "date": p.post_date.isoformat(),
        "font": font_out(font) if font else None,
        "paper": p.paper,
        "text_size": p.text_size,
        "jitter": p.jitter,
        "seed": p.seed,
        "created_at": store.iso(p.created_at),
        "updated_at": store.iso(p.updated_at),
        "published_at": store.iso(p.published_at),
    }
    if full:
        out["body"] = p.body
    if admin:
        out["published"] = p.published
    return out


# ── 입력 모양 ──


class FontIn(BaseModel):
    name: str = Field(max_length=200)


class CoverageIn(BaseModel):
    """글꼴에 들어 있는 글자 수 (운영자의 브라우저가 cmap 에서 센 값)"""

    hangul: int = Field(ge=0, le=11172)
    latin: int = Field(ge=0, le=52)
    digits: int = Field(ge=0, le=10)
    punct: int = Field(ge=0, le=64)
    chars: int = Field(ge=0, le=1_114_112)


class FontPatch(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    is_default: bool | None = None
    coverage: CoverageIn | None = None


class PostIn(BaseModel):
    title: str = Field(max_length=400)
    body: str = Field(max_length=4 * BODY_MAX)
    date: str | None = Field(default=None, max_length=20)
    font: str | None = Field(default=None, max_length=12)
    paper: Literal[PAPERS] = "lined"  # type: ignore[valid-type]
    text_size: Literal[TEXT_SIZES] = "m"  # type: ignore[valid-type]
    jitter: int = Field(default=1, ge=0, le=JITTER_MAX)
    # 흔들림의 씨앗 값: 쓰면서 미리 본 모양 그대로 저장한다. 안 주면 서버가 정한다
    seed: int | None = Field(default=None, ge=0, le=SEED_MAX)
    published: bool = False


class PostPatch(BaseModel):
    title: str | None = Field(default=None, max_length=400)
    body: str | None = Field(default=None, max_length=4 * BODY_MAX)
    date: str | None = Field(default=None, max_length=20)
    font: str | None = Field(default=None, max_length=12)
    paper: Literal[PAPERS] | None = None  # type: ignore[valid-type]
    text_size: Literal[TEXT_SIZES] | None = None  # type: ignore[valid-type]
    jitter: int | None = Field(default=None, ge=0, le=JITTER_MAX)
    # 흔들림 모양을 바꾼다 (화면의 '다시 흔들기')
    seed: int | None = Field(default=None, ge=0, le=SEED_MAX)
    published: bool | None = None


# ── 누구나 ──


@router.get("/post-meta")
def post_meta() -> dict[str, Any]:
    return {
        "title_max": service.TITLE_MAX,
        "body_max": BODY_MAX,
        "papers": list(PAPERS),
        "text_sizes": list(TEXT_SIZES),
        "jitter_max": JITTER_MAX,
        "font_extensions": list(FONT_EXTENSIONS),
        "font_max_bytes": FONT_MAX_BYTES,
        "font_name_max": FONT_NAME_MAX,
    }


@router.get("/posts")
def list_posts(db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    admin = _is_admin(settings, _user(db, session))
    q = select(StoryPost).order_by(StoryPost.post_date.desc(), StoryPost.created_at.desc(), StoryPost.id.desc()).limit(LIST_MAX)
    if not admin:
        q = q.where(StoryPost.published.is_(True))
    posts = list(db.scalars(q))
    fonts = {f.id: f for f in db.scalars(select(StoryFont).where(StoryFont.id.in_({p.font_id for p in posts})))} if posts else {}
    return {"posts": [post_out(p, fonts.get(p.font_id), admin, full=False) for p in posts], "admin": admin}


@router.get("/posts/{code}")
def get_post(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    p, admin = _visible_post(db, settings, code, session)
    return post_out(p, db.get(StoryFont, p.font_id), admin)


@router.get("/fonts/{code}/file")
def font_file(code: str, db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> Response:
    f = _font(db, code)
    missing = api_error(status.HTTP_404_NOT_FOUND, "not_found", "서체를 찾을 수 없습니다.")
    if not _is_admin(settings, _user(db, session)):
        used = db.scalar(select(func.count()).select_from(StoryPost).where(StoryPost.font_id == f.id, StoryPost.published.is_(True)))
        if not used:
            raise missing
    if not f.storage_key or f.file_format not in FONT_MEDIA_TYPES:
        raise missing
    path = service.dirs(settings).font_file(f.storage_key, f.file_format)
    if not path.is_file():
        log.error("Story 글꼴 파일이 없다: %s", f.code)
        raise missing
    headers = {
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Cache-Control": FONT_CACHE,
    }
    return FileResponse(path, media_type=FONT_MEDIA_TYPES[f.file_format], headers=headers)


# ── 운영자: 서체 ──


def _post_counts(db: Session) -> dict[int, int]:
    return {font_id: n for font_id, n in db.execute(select(StoryPost.font_id, func.count()).group_by(StoryPost.font_id))}


@router.get("/fonts")
def list_fonts(db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    counts = _post_counts(db)
    fonts = db.scalars(select(StoryFont).order_by(StoryFont.is_default.desc(), StoryFont.created_at.desc(), StoryFont.id.desc()))
    return {"fonts": [font_out(f, counts.get(f.id, 0)) for f in fonts]}


@router.post("/fonts", status_code=status.HTTP_201_CREATED)
def create_font(body: FontIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _admin(db, settings, session)
    now = utcnow()
    f = StoryFont(code=new_code(), name=_font_name(body.name), created_by=user.id, created_at=now, updated_at=now)
    db.add(f)
    db.commit()
    return font_out(f, 0)


@router.put("/uploads/fonts/{code}")
async def upload_font(
    code: str, request: Request, db: DbDep, settings: SettingsDep, session: SessionDep, name: Annotated[str, Query(max_length=400)] = ""
) -> dict[str, Any]:
    data = await read_limited(request, FONT_MAX_BYTES, "글꼴 파일")
    return await run_in_threadpool(_save_font, db, settings, session, code, data, name)


def _save_font(db: Session, settings: Settings, session: AuthSession, code: str, data: bytes, name: str) -> dict[str, Any]:
    """글꼴 파일을 그대로 둔다 (풀거나 고치지 않는다). 형식은 앞 4바이트로만 본다"""
    _admin(db, settings, session)
    f = _font(db, code)
    file_format = sniff_font(data)
    if file_format is None or len(data) < 64:
        raise api_error(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "bad_font", f"글꼴 파일이 아닙니다. {' '.join(FONT_EXTENSIONS)} 파일을 올려 주세요."
        )
    d = service.dirs(settings)
    d.ensure()
    key = new_storage_key()
    d.font_file(key, file_format).write_bytes(data)
    if f.storage_key and f.file_format:
        remove(d.font_file(f.storage_key, f.file_format))
    f.storage_key, f.file_format, f.size = key, file_format, len(data)
    f.file_name = safe_file_name(name, FONT_EXTENSIONS) or f"handwriting.{file_format}"
    f.coverage = ""  # 다른 파일이다. 글자 범위는 운영자의 브라우저가 다시 알려 준다
    if not db.scalar(select(func.count()).select_from(StoryFont).where(StoryFont.is_default.is_(True))):
        f.is_default = True  # 처음 올린 서체가 기본이 된다
    f.updated_at = utcnow()
    db.commit()
    log.info("Story 서체의 글꼴 파일을 올림: %s (%s, %d바이트)", f.code, file_format, len(data))
    return font_out(f, _post_counts(db).get(f.id, 0))


@router.patch("/fonts/{code}")
def edit_font(code: str, body: FontPatch, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    f = _font(db, code)
    if body.name is not None:
        f.name = _font_name(body.name)
    if body.coverage is not None:
        f.coverage = json.dumps(body.coverage.model_dump(), separators=(",", ":"))
    if body.is_default is True:
        if not f.storage_key:
            raise api_error(status.HTTP_400_BAD_REQUEST, "font_not_ready", "글꼴 파일을 올린 서체만 기본으로 둘 수 있습니다.")
        for other in db.scalars(select(StoryFont).where(StoryFont.is_default.is_(True), StoryFont.id != f.id)):
            other.is_default = False
        f.is_default = True
    elif body.is_default is False:
        f.is_default = False
    f.updated_at = utcnow()
    db.commit()
    return font_out(f, _post_counts(db).get(f.id, 0))


@router.delete("/fonts/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_font(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    _admin(db, settings, session)
    f = _font(db, code)
    used = _post_counts(db).get(f.id, 0)
    if used:
        raise api_error(status.HTTP_409_CONFLICT, "font_in_use", f"이 서체를 쓰는 글이 {used}편 있습니다. 그 글의 서체를 바꾸거나 글을 지운 뒤 지워 주세요.")
    if f.storage_key and f.file_format:
        remove(service.dirs(settings).font_file(f.storage_key, f.file_format))
    was_default = f.is_default
    db.delete(f)
    db.flush()
    if was_default:
        # 기본 서체를 지웠으면 글꼴 파일이 있는 서체 중 가장 최근 것이 기본이 된다 (새 글이 고를 서체가 화면과 같게)
        heir = db.scalar(select(StoryFont).where(StoryFont.storage_key.is_not(None)).order_by(StoryFont.created_at.desc(), StoryFont.id.desc()))
        if heir is not None:
            heir.is_default = True
    db.commit()
    log.info("Story 서체를 지움: %s", code)


# ── 운영자: 글 ──


@router.post("/posts", status_code=status.HTTP_201_CREATED)
def create_post(body: PostIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    user = _admin(db, settings, session)
    font = _usable_font(db, body.font)
    now = utcnow()
    p = StoryPost(
        code=new_code(),
        title=_title(body.title),
        body=_body(body.body),
        font_id=font.id,
        paper=body.paper,
        text_size=body.text_size,
        jitter=body.jitter,
        seed=body.seed if body.seed is not None else secrets.randbelow(SEED_MAX + 1),
        post_date=_date(body.date),
        created_by=user.id,
        created_at=now,
        updated_at=now,
    )
    _set_published(p, body.published)
    db.add(p)
    db.commit()
    log.info("Story 글을 넣음: %s", p.code)
    return post_out(p, font, admin=True)


@router.patch("/posts/{code}")
def edit_post(code: str, body: PostPatch, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    p = _post(db, code)
    if body.title is not None:
        p.title = _title(body.title)
    if body.body is not None:
        p.body = _body(body.body)
    if body.date is not None:
        p.post_date = _date(body.date)
    if body.font is not None:
        p.font_id = _usable_font(db, body.font).id
    if body.paper is not None:
        p.paper = body.paper
    if body.text_size is not None:
        p.text_size = body.text_size
    if body.jitter is not None:
        p.jitter = body.jitter
    if body.seed is not None:
        p.seed = body.seed
    if body.published is not None:
        _set_published(p, body.published)
    p.updated_at = utcnow()
    db.commit()
    return post_out(p, db.get(StoryFont, p.font_id), admin=True)


@router.delete("/posts/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(code: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> None:
    _admin(db, settings, session)
    db.delete(_post(db, code))
    db.commit()
    log.info("Story 글을 지움: %s", code)
