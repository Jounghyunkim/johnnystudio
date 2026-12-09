"""사이트 전체 엔드포인트 (/api/site/). 설정 화면(/settings/)이 쓴다.

누구나
  POST /clear-cache     이 브라우저의 HTTP 캐시(그림·스크립트)를 지우게 한다: 응답 머리글 Clear-Site-Data: "cache".
                        서버에서는 아무것도 바꾸지 않고, 쿠키·브라우저 저장소는 건드리지 않는다 (로그인 유지).
                        브라우저가 HTTPS(또는 localhost)에서만 따른다
운영자 (JOHNNYSTUDIO_STORE_ADMINS)
  GET  /admin/stats     회원·Store·Showroom 현황(개수만)과 운영 설정(비밀값 제외, 읽기 전용).
                        trends: 최근 90일 하루 가입 수(한국 시간 날짜), 마지막 로그인 분포, 내려받기가 많은 앱 (설정 화면의 차트)
  GET  /admin/users     회원 목록 (설정 > 회원 목록). ?q= 이메일·표시 이름 일부, ?sort=joined|login|email, ?page= (50명씩)
  GET  /admin/users/{id}  회원 한 명: 위 값 + 로그인한 기기(세션)·올린 앱·서비스·최근 24시간 로그인 실패 수

현황(/admin/stats)은 개수만 낸다. 회원 한 명씩(이메일 포함)은 운영자에게만 /admin/users 로 낸다 (2026-11-28 사용자 결정,
개인정보처리방침 '운영자는 회원 관리에 이메일을 본다'). 비밀번호 해시·세션 토큰·IP 변환값·즐겨찾기 내용은 내지 않는다 (즐겨찾기는 개수만).
읽기만 한다: 이용 제한은 Store 검토 화면(/store/manage/)에서 한다.
운영 설정은 환경 변수(api.env, 개발은 api/.env.local)가 원본이라 이 화면에서 바꾸지 않는다 (app/config.py).
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from .auth import DbDep, SettingsDep, api_error
from .db import AuthSession, Bookmark, LoginFailure, User, utcnow
from .showroom.models import SERVICE_STATUSES, ShowroomReport, ShowroomService
from .store import service as store
from .store.models import APP_STATUSES, StoreApp, StorePublisher, StoreRelease, StoreReport
from .store.router import SessionDep, _admin
from .store.scan import find_clamscan

router = APIRouter(prefix="/api/site")

TREND_DAYS = 90
KST = timezone(timedelta(hours=9))  # 날짜는 한국 시간으로 나눈다 (사이트를 쓰는 곳)
TOP_DOWNLOADS = 8
MEMBER_PAGE = 50
MemberSort = Literal["joined", "login", "email"]
# 같은 값이면 id 로 차례를 고정한다 (쪽을 넘겨도 회원이 겹치거나 빠지지 않게)
MEMBER_ORDER = {
    "joined": (User.created_at.desc(), User.id),
    "login": (User.last_login_at.desc(), User.id),
    "email": (func.lower(User.email), User.id),
}


def _kst_day(value: datetime) -> date:
    return value.astimezone(KST).date()


def _trends(db: Session, now: datetime) -> dict[str, Any]:
    """차트용 값. 개수만 낸다 (회원 이메일·ID 는 없다)"""
    today = _kst_day(now)
    first = today - timedelta(days=TREND_DAYS - 1)
    since = datetime(first.year, first.month, first.day, tzinfo=KST)
    per_day: dict[date, int] = {}
    for (created,) in db.execute(select(User.created_at).where(User.created_at >= since)).all():
        d = _kst_day(created)
        per_day[d] = per_day.get(d, 0) + 1
    signups = [{"date": (first + timedelta(days=i)).isoformat(), "count": per_day.get(first + timedelta(days=i), 0)} for i in range(TREND_DAYS)]
    before = _count(db, select(func.count()).select_from(User).where(User.created_at < since))

    # 마지막 로그인: 오늘(한국 시간) · 7일 안 · 30일 안 · 그 전
    start_today = datetime(today.year, today.month, today.day, tzinfo=KST)
    edges = [("today", start_today), ("week", start_today - timedelta(days=6)), ("month", start_today - timedelta(days=29))]
    recency: list[dict[str, Any]] = []
    upper: datetime | None = None
    for key, lower in edges:
        where = [User.last_login_at >= lower] + ([User.last_login_at < upper] if upper is not None else [])
        recency.append({"key": key, "count": _count(db, select(func.count()).select_from(User).where(*where))})
        upper = lower
    recency.append({"key": "older", "count": _count(db, select(func.count()).select_from(User).where(User.last_login_at < upper))})

    top = db.execute(
        select(StoreApp.code, StoreApp.name, StoreApp.download_count, StoreApp.owner_id)
        .where(StoreApp.status == "published", StoreApp.download_count > 0)
        .order_by(StoreApp.download_count.desc(), StoreApp.name)
        .limit(TOP_DOWNLOADS)
    ).all()
    return {
        "days": TREND_DAYS,
        "timezone": "Asia/Seoul",
        "signups": signups,
        "members_before": before,
        "login_recency": recency,
        "top_downloads": [{"code": c, "name": n, "count": int(k)} for c, n, k, _ in top],
    }


def _count(db: Session, stmt: Select[Any]) -> int:
    return int(db.scalar(stmt) or 0)


def _by_status(db: Session, model: type[StoreApp] | type[ShowroomService], statuses: tuple[str, ...]) -> dict[str, int]:
    found = {s: int(n) for s, n in db.execute(select(model.status, func.count()).group_by(model.status)).all()}
    return {s: found.get(s, 0) for s in statuses}


@router.post("/clear-cache", status_code=status.HTTP_204_NO_CONTENT)
def clear_cache() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Clear-Site-Data": '"cache"'})


@router.get("/admin/stats")
def admin_stats(db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    now = utcnow()

    def users(*where: Any) -> int:  # noqa: ANN401
        return _count(db, select(func.count()).select_from(User).where(*where))

    def signed_in(*where: Any) -> int:  # noqa: ANN401
        """로그인이 살아 있는 회원 수 (한 회원이 기기 여럿이면 한 번만 센다)"""
        return _count(db, select(func.count(func.distinct(AuthSession.user_id))).where(AuthSession.expires_at > now, *where))

    return {
        "generated_at": store.iso(now),
        "users": {
            "total": users(),
            "new_7d": users(User.created_at >= now - timedelta(days=7)),
            "new_30d": users(User.created_at >= now - timedelta(days=30)),
            "login_7d": users(User.last_login_at >= now - timedelta(days=7)),
            "with_password": users(User.password_hash.is_not(None)),
            "signed_in": signed_in(),
            # 세션의 마지막 사용 시각은 1시간 단위로만 고친다 (app/auth.py LAST_SEEN_RESOLUTION)
            "active_24h": signed_in(AuthSession.last_seen_at >= now - timedelta(hours=24)),
        },
        "store": {
            # 약관에 동의한 회원만 센다 (표시 이름만 정한 회원은 뺀다, ADR-0033)
            "publishers": _count(db, select(func.count()).select_from(StorePublisher).where(StorePublisher.terms_version != store.NO_TERMS)),
            "blocked": _count(db, select(func.count()).select_from(StorePublisher).where(StorePublisher.blocked_at.is_not(None))),
            "apps": _by_status(db, StoreApp, APP_STATUSES),
            "releases_pending": _count(db, select(func.count()).select_from(StoreRelease).where(StoreRelease.status == "pending")),
            "reports_open": _count(db, select(func.count()).select_from(StoreReport).where(StoreReport.status == "open")),
        },
        "showroom": {
            "services": _by_status(db, ShowroomService, SERVICE_STATUSES),
            "reports_open": _count(db, select(func.count()).select_from(ShowroomReport).where(ShowroomReport.status == "open")),
        },
        "trends": _trends(db, now),
        # 운영 설정 (읽기 전용). 비밀값·메일 서버 주소·폴더 경로는 내지 않는다
        "server": {
            "env": settings.env,
            "site_url": settings.site_url,
            "database": "PostgreSQL" if settings.database_url.startswith("postgresql") else "SQLite",
            "mail_backend": settings.mail_backend,
            "session_days": settings.session_days,
            "admins": len(settings.store_admins),
            "uploads_open": settings.store_uploads_open,
            "scan_required": settings.store_require_scan,
            "scanner": find_clamscan(settings.store_clamscan) is not None,
            "file_max_mb": settings.store_file_max_mb,
            "user_quota_mb": settings.store_user_quota_mb,
            "daily_uploads": settings.store_daily_uploads,
            "terms_version": store.TERMS_VERSION,
        },
    }


# ── 회원 목록 (운영자) ──


def _like(q: str) -> str:
    """LIKE 의 와일드카드(% _)와 \\ 를 글자 그대로 찾게 바꾼다"""
    return "%" + q.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _member_counts(db: Session, ids: list[str], now: datetime) -> dict[str, dict[str, Any]]:
    """회원마다: 로그인이 살아 있는 기기(세션) 수와 마지막 사용, 앱·서비스 수(전체·공개), 즐겨찾기 수. 회원 수와 관계없이 쿼리 넷"""
    out: dict[str, dict[str, Any]] = {
        i: {"devices": 0, "last_seen_at": None, "apps": {"total": 0, "published": 0}, "services": {"total": 0, "published": 0}, "bookmarks": 0} for i in ids
    }
    if not ids:
        return out
    live = (
        select(AuthSession.user_id, func.count(), func.max(AuthSession.last_seen_at))
        .where(AuthSession.user_id.in_(ids), AuthSession.expires_at > now)
        .group_by(AuthSession.user_id)
    )
    for uid, k, seen in db.execute(live).all():
        out[uid]["devices"] = int(k)
        out[uid]["last_seen_at"] = seen
    for model, key in ((StoreApp, "apps"), (ShowroomService, "services")):
        owned = select(model.owner_id, model.status, func.count()).where(model.owner_id.in_(ids)).group_by(model.owner_id, model.status)
        for uid, st, k in db.execute(owned).all():
            out[uid][key]["total"] += int(k)
            if st == "published":
                out[uid][key]["published"] += int(k)
    for uid, k in db.execute(select(Bookmark.user_id, func.count()).where(Bookmark.user_id.in_(ids)).group_by(Bookmark.user_id)).all():
        out[uid]["bookmarks"] = int(k)
    return out


def _member(u: User, p: StorePublisher | None, counts: dict[str, Any], admins: frozenset[str]) -> dict[str, Any]:
    return {
        "id": u.id,
        "email": u.email,
        # 가입할 때(또는 나중에) 정하는 표시 이름 (헤더·계정 화면, Store·Showroom 의 '올린 사람'이 같은 값). 정하지 않았으면 null
        "display_name": p.display_name if p else None,
        "admin": u.email.lower() in admins,
        "created_at": store.iso(u.created_at),
        "last_login_at": store.iso(u.last_login_at),
        "has_password": u.password_hash is not None,
        "blocked": p is not None and p.blocked_at is not None,
        **counts,
        "last_seen_at": store.iso(counts["last_seen_at"]),
    }


@router.get("/admin/users")
def admin_users(
    db: DbDep,
    settings: SettingsDep,
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    sort: MemberSort = "joined",
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
) -> dict[str, Any]:
    _admin(db, settings, session)
    now = utcnow()
    stmt = select(User, StorePublisher).outerjoin(StorePublisher, StorePublisher.user_id == User.id)
    q = q.strip()
    if q:
        pattern = _like(q)
        stmt = stmt.where(or_(func.lower(User.email).like(pattern, escape="\\"), func.lower(StorePublisher.display_name).like(pattern, escape="\\")))
    matched = _count(db, select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(stmt.order_by(*MEMBER_ORDER[sort]).limit(MEMBER_PAGE).offset((page - 1) * MEMBER_PAGE)).all()
    counts = _member_counts(db, [u.id for u, _ in rows], now)
    return {
        "generated_at": store.iso(now),
        "total": _count(db, select(func.count()).select_from(User)),
        "matched": matched,
        "page": page,
        "page_size": MEMBER_PAGE,
        "items": [_member(u, p, counts[u.id], settings.store_admins) for u, p in rows],
    }


@router.get("/admin/users/{user_id}")
def admin_user(user_id: str, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    now = utcnow()
    u = db.get(User, user_id)
    if u is None:
        raise api_error(status.HTTP_404_NOT_FOUND, "not_found", "회원을 찾을 수 없습니다. 탈퇴했을 수 있습니다.")
    p = db.get(StorePublisher, user_id)
    sessions = db.scalars(
        select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.expires_at > now).order_by(AuthSession.last_seen_at.desc(), AuthSession.id.desc())
    ).all()
    # 열만 고른다 (앱 전체를 읽으면 버전·소개 자료까지 함께 읽는다)
    apps = db.execute(
        select(StoreApp.code, StoreApp.name, StoreApp.status, StoreApp.download_count, StoreApp.created_at, StoreApp.published_at)
        .where(StoreApp.owner_id == user_id)
        .order_by(StoreApp.created_at.desc(), StoreApp.id.desc())
    ).all()
    services = db.execute(
        select(ShowroomService.code, ShowroomService.name, ShowroomService.url, ShowroomService.status, ShowroomService.created_at, ShowroomService.published_at)
        .where(ShowroomService.owner_id == user_id)
        .order_by(ShowroomService.created_at.desc(), ShowroomService.id.desc())
    ).all()
    failures = _count(db, select(func.count()).select_from(LoginFailure).where(LoginFailure.email == u.email, LoginFailure.created_at >= now - timedelta(hours=24)))
    return {
        "generated_at": store.iso(now),
        "member": _member(u, p, _member_counts(db, [user_id], now)[user_id], settings.store_admins),
        "password_changed_at": store.iso(u.password_changed_at),
        "login_failures_24h": failures,
        "publisher": None
        if p is None
        else {
            "display_name": p.display_name,
            "terms_version": p.terms_version,
            # 약관에 동의한 적이 없으면 terms_version 은 빈 값, agreed_at 은 null
            "agreed_at": store.iso(p.agreed_at) if p.terms_version != store.NO_TERMS else None,
            "blocked_at": store.iso(p.blocked_at),
            "blocked_reason": p.blocked_reason,
        },
        # 세션의 마지막 사용 시각은 1시간 단위로만 고친다 (app/auth.py LAST_SEEN_RESOLUTION). 접속 IP·기기 이름은 저장하지 않는다
        "sessions": [
            {"method": x.method, "created_at": store.iso(x.created_at), "last_seen_at": store.iso(x.last_seen_at), "expires_at": store.iso(x.expires_at)} for x in sessions
        ],
        "apps": [
            {"code": c, "name": n, "status": st, "downloads": int(d), "created_at": store.iso(cr), "published_at": store.iso(pub)} for c, n, st, d, cr, pub in apps
        ],
        "services": [
            {"code": c, "name": n, "url": url, "status": st, "created_at": store.iso(cr), "published_at": store.iso(pub)} for c, n, url, st, cr, pub in services
        ],
    }
