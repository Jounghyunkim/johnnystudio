"""Store 공통 로직: 공개 여부, 응답 모양, 검사 작업, 정리. router.py 와 auth.py(회원 탈퇴)가 함께 쓴다.

auth.py 가 이 모듈을 가져오므로 여기서는 auth.py 를 가져오지 않는다 (순환 참조 방지).
"""

from __future__ import annotations

import logging
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..config import Settings
from ..db import Database, User, utcnow
from ..listing import page_out, remove_gallery, search_text
from .files import StoreDirs, remove
from .models import (
    CATEGORIES,
    PLATFORMS,
    StoreApp,
    StoreAppDate,
    StoreAppInstall,
    StoreAppPage,
    StoreAppPlatform,
    StorePublisher,
    StoreRelease,
    StoreReport,
    StoreUpload,
)
from .scan import scan_file

log = logging.getLogger("johnnystudio.store")

# Store·Showroom 이용약관 판. 약관(content/pages/store-terms.md)을 고칠 때마다 바꾼다. 바꾸면 올리는 회원이 다시 동의한다.
# 날짜(약관의 updated)를 쓰고, 같은 날 다시 고치면 .2 처럼 붙인다 (2026-11-24.2: Showroom 조항, .3: 운영자가 앱 정보를 고친다, 2026-11-26: 소개 자료·서비스 주소까지,
# 2026-11-30: 앱 파일 형식을 플랫폼별로 (Android·macOS·Linux, ADR-0020))
TERMS_VERSION = "2026-12-05"
# 표시 이름만 정하고 약관에는 아직 동의하지 않은 회원의 terms_version (ADR-0033: 가입할 때 표시 이름을 받는다)
NO_TERMS = ""
UPLOAD_TTL = timedelta(hours=24)
# 하루 업로드 횟수를 세려고, 다 쓴 업로드 기록도 이틀 동안 남긴다
USED_UPLOAD_RETENTION = timedelta(days=2)
# 처리한 신고는 1년 뒤 지운다 [확인 필요: 보관 기간]
REPORT_RETENTION = timedelta(days=365)
MB = 1024 * 1024
# 게시물의 날짜 (ADR-0034)는 한국 날짜다: myStory 의 다른 날짜(작품 파일·영상)가 한국 날짜라서 맞춘다. 한국은 서머타임이 없다
KST = timezone(timedelta(hours=9))
DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DATE_MIN = date(1970, 1, 1)


def dirs(settings: Settings) -> StoreDirs:
    return StoreDirs(settings.store_dir)


def is_admin(settings: Settings, user: User | None) -> bool:
    return user is not None and user.email.lower() in settings.store_admins


def official_ids(db: Session, settings: Settings) -> set[str]:
    """운영자 계정(JOHNNYSTUDIO_STORE_ADMINS)의 회원 ID. 이 계정이 올린 앱·서비스는 '공식'이다 (ADR-0014)"""
    if not settings.store_admins:
        return set()
    return set(db.scalars(select(User.id).where(func.lower(User.email).in_(sorted(settings.store_admins)))))


def is_official(db: Session, settings: Settings, owner_id: str) -> bool:
    return owner_id in official_ids(db, settings)


def iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


# ── 게시물의 날짜 (ADR-0034. Showroom 도 함께 쓴다) ──


def local_day(value: datetime) -> date:
    """시각 → 한국 날짜 (등록한 날을 날짜의 처음 값으로 쓸 때)"""
    return value.astimezone(KST).date()


def clean_date(raw: str, now: datetime) -> date | None:
    """'2026-12-07' → 날짜. 모양이 다르거나, 없는 날이거나, 1970년보다 앞이거나, 내일보다 뒤면 None.

    내일까지 받는 것은 한국보다 시각이 빠른 곳에서 올리는 회원 때문이다 (그곳의 오늘이 한국의 내일일 수 있다).
    """
    if not DATE_PATTERN.match(raw):
        return None
    try:
        day = date.fromisoformat(raw)
    except ValueError:
        return None
    return day if DATE_MIN <= day <= local_day(now) + timedelta(days=1) else None


def app_date(app: StoreApp) -> date:
    """앱의 날짜: 올린 사람이 정한 날, 없으면(날짜를 받기 전에 올린 앱) 등록한 날"""
    return app.dated.app_date if app.dated is not None else local_day(app.created_at)


def set_app_date(app: StoreApp, day: date) -> None:
    if app.dated is None:
        app.dated = StoreAppDate(app_date=day)
    else:
        app.dated.app_date = day


def set_app_install(app: StoreApp, method: str) -> None:
    """설치 방식 (ADR-0035). 값 검사는 router 의 _install 이 한다"""
    if app.installing is None:
        app.installing = StoreAppInstall(method=method)
    else:
        app.installing.method = method


def date_out(day: date, chosen: bool) -> dict[str, Any]:
    """응답의 날짜 칸. date_set: 올린 사람이 정한 날짜인가 (false 면 등록한 날로 채운 값).

    웹의 myStory 는 작품 파일과 이어진 앱·서비스의 날짜를 date_set 일 때만 이 값으로 바꾼다 (그 전에는 작품 파일의 날짜)
    """
    return {"date": day.isoformat(), "date_set": chosen}


# ── 입력 정리 ──


def clean_line(raw: str) -> str:
    """한 줄 글: 유니코드 정규화, 제어·서식 문자(방향 바꾸기 문자 포함) 제거, 공백 하나로"""
    text = unicodedata.normalize("NFC", raw)
    text = "".join(" " if c in "\t\n\r" else c for c in text if c in "\t\n\r" or unicodedata.category(c)[0] != "C")
    return re.sub(r"\s+", " ", text).strip()


def clean_text(raw: str) -> str:
    """여러 줄 글: 줄바꿈만 남기고 제어 문자를 지운다. 빈 줄은 두 줄까지"""
    text = unicodedata.normalize("NFC", raw).replace("\r\n", "\n").replace("\r", "\n")
    text = "".join(c for c in text if c in "\n\t" or unicodedata.category(c)[0] != "C").replace("\t", "    ")
    text = re.sub(r"[ 　]+\n", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


# ── 공개 여부 ──


def releases_newest_first(app: StoreApp) -> list[StoreRelease]:
    # 커밋 뒤에도 관계 목록을 다시 읽지 않으므로(expire_on_commit=False) 여기서 정렬한다
    return sorted(app.releases, key=lambda r: (r.created_at, r.id or 0), reverse=True)


def public_releases(app: StoreApp) -> list[StoreRelease]:
    return [r for r in releases_newest_first(app) if r.status == "published" and r.stored]


def is_public(app: StoreApp, publisher: StorePublisher | None) -> bool:
    """방문자에게 보이는가: 공개 상태 + 올린 회원이 차단되지 않음 + 내려받을 버전이 있음"""
    return app.status == "published" and publisher is not None and publisher.blocked_at is None and bool(public_releases(app))


# ── 응답 모양 ──


def download_path(app: StoreApp, r: StoreRelease) -> str:
    return f"/api/store/apps/{app.code}/releases/{r.id}/download"


def platform_out(app: StoreApp) -> dict[str, str]:
    return {"platform": app.platform, "platform_label": PLATFORMS.get(app.platform, app.platform)}


def release_out(r: StoreRelease, private: bool, files_origin: str = "") -> dict[str, Any]:
    meta = r.meta or {}
    path = download_path(r.app, r)
    out: dict[str, Any] = {
        "id": r.id,
        # 공개 내려받기만 파일 전용 출처로 보낸다. 검토용(비공개)은 로그인 쿠키가 있는 이 사이트에서 받아야 한다
        "download_url": path if private or not files_origin or r.status != "published" else f"{files_origin}{path}",
        "version": r.version,
        "notes": r.notes,
        "file_name": r.file_name,
        "size": r.size,
        "sha256": r.sha256,
        "file_type": r.file_type,
        "arch": r.arch,
        "signed": r.signed,
        # 서명을 확인할 수 있는 형식인가 (dmg·AppImage·tar 는 확인하지 않는다). 예전 버전(Windows)은 모두 확인했다
        "signed_known": bool(meta.get("signed_known", True)),
        "is_installer": bool(meta.get("is_installer")),
        "inner_path": meta.get("inner_path") or "",
        "company_name": meta.get("company_name") or "",
        "legal_copyright": meta.get("legal_copyright") or "",
        # 패키지 이름 (Android applicationId · macOS 번들 ID · deb·rpm 패키지)과 최소 환경 (Android 8.0 이상 등)
        "bundle_id": meta.get("bundle_id") or "",
        "min_os": meta.get("min_os") or "",
        "scan": {"status": r.scan_status, "engine": r.scan_engine, "checked_at": iso(r.scanned_at)},
        "created_at": iso(r.created_at),
    }
    if private:
        out |= {
            "status": r.status,
            "status_reason": r.status_reason,
            "stored": r.stored,
            "download_count": r.download_count,
            "reviewed_at": iso(r.reviewed_at),
        }
        out["scan"]["detail"] = r.scan_detail
    return out


def app_out(
    app: StoreApp,
    publisher: StorePublisher | None,
    *,
    private: bool,
    owner: User | None = None,
    files_origin: str = "",
    official: bool = False,
) -> dict[str, Any]:
    releases = releases_newest_first(app) if private else public_releases(app)
    out: dict[str, Any] = {
        "code": app.code,
        "official": official,
        **platform_out(app),
        "name": app.name,
        "summary": app.summary,
        "description": app.description,
        "category": app.category,
        "category_label": CATEGORIES.get(app.category, "기타"),
        "publisher": publisher.display_name if publisher else "",
        "has_icon": app.has_icon,
        **date_out(app_date(app), app.dated is not None),
        # 설치 방식 (ADR-0035): 앱 화면의 버전 칸이 이 값에 맞는 설치 안내를 보여 준다
        "install": app.install,
        "published_at": iso(app.published_at),
        "updated_at": iso(app.updated_at),
        "releases": [release_out(r, private, files_origin) for r in releases],
        "page": page_out(app.page.data if app.page else None),
    }
    if private:
        out |= {
            "status": app.status,
            "status_reason": app.status_reason,
            "public": is_public(app, publisher),
            "download_count": app.download_count,
            "created_at": iso(app.created_at),
        }
    if owner is not None:  # 운영자 화면
        out["owner"] = {
            "id": owner.id,
            "email": owner.email,
            "blocked": bool(publisher and publisher.blocked_at),
            "blocked_reason": publisher.blocked_reason if publisher else "",
        }
    return out


def card_out(app: StoreApp, publisher: StorePublisher | None, *, official: bool = False) -> dict[str, Any]:
    latest = public_releases(app)[0]
    return {
        "code": app.code,
        "official": official,
        **platform_out(app),
        "name": app.name,
        "summary": app.summary,
        "category": app.category,
        "category_label": CATEGORIES.get(app.category, "기타"),
        "publisher": publisher.display_name if publisher else "",
        "has_icon": app.has_icon,
        "version": latest.version,
        "arch": latest.arch,
        "size": latest.size,
        "updated_at": iso(latest.reviewed_at or latest.created_at),
        # 앱의 날짜: myStory(Life Log)가 공식 앱을 이 날짜에 놓는다 (ADR-0034)
        **date_out(app_date(app), app.dated is not None),
        # 처음 공개한 때: 같은 날짜의 기록끼리 앞뒤를 가린다 (날짜를 받기 전에는 이 날이 Life Log 의 날짜였다, ADR-0022)
        "published_at": iso(app.published_at),
    }


def publisher_out(p: StorePublisher | None) -> dict[str, Any] | None:
    if p is None:
        return None
    return {
        "display_name": p.display_name,
        "terms_version": p.terms_version,
        "terms_current": p.terms_version == TERMS_VERSION,
        # 약관에 동의한 적이 없으면 null (agreed_at 열에는 만든 시각이 들어 있다)
        "agreed_at": iso(p.agreed_at) if p.terms_version != NO_TERMS else None,
        "blocked": p.blocked_at is not None,
        "blocked_reason": p.blocked_reason,
    }


# ── 사용량 ──


def usage(db: Session, user_id: str, now: datetime) -> dict[str, int]:
    from sqlalchemy import func

    stored = db.scalar(
        select(func.coalesce(func.sum(StoreRelease.size), 0))
        .join(StoreApp, StoreApp.id == StoreRelease.app_id)
        .where(StoreApp.owner_id == user_id, StoreRelease.stored.is_(True))
    )
    waiting = db.scalar(
        select(func.coalesce(func.sum(StoreUpload.size), 0)).where(
            StoreUpload.user_id == user_id, StoreUpload.status != "used"
        )
    )
    today = db.scalar(
        select(func.count()).select_from(StoreUpload).where(
            StoreUpload.user_id == user_id, StoreUpload.created_at > now - timedelta(hours=24)
        )
    )
    return {"bytes_used": int(stored or 0) + int(waiting or 0), "uploads_24h": int(today or 0)}


def limits_out(settings: Settings, user: User | None = None) -> dict[str, int | None]:
    """올리기 한도. 운영자에게는 올려 둔 파일 합계와 24시간 횟수 한도가 없다 (None).

    파일 하나의 크기는 운영자도 같다: ClamAV 가 이 크기까지만 검사한다 (scan_file 의 --max-filesize).
    user 없이 부르면 회원의 한도다 (/meta, 설정 화면).
    """
    unlimited = is_admin(settings, user)
    return {
        "file_max_bytes": settings.store_file_max_mb * MB,
        "user_quota_bytes": None if unlimited else settings.store_user_quota_mb * MB,
        "daily_uploads": None if unlimited else settings.store_daily_uploads,
    }


# ── 상태 바꾸기 ──


def reject_release(settings: Settings, r: StoreRelease, reason: str, now: datetime) -> None:
    """버전을 반려하고 파일을 지운다 (기록은 남는다). 검토 중인 앱에 남은 버전이 없으면 앱도 반려한다."""
    r.status = "rejected"
    r.status_reason = reason[:300]
    r.reviewed_at = now
    if r.stored:
        remove(dirs(settings).release_file(r.storage_key))
        r.stored = False
    app = r.app
    if app.status == "pending" and all(x.status == "rejected" for x in app.releases):
        app.status = "rejected"
        app.status_reason = reason[:300]


def delete_app_files(settings: Settings, app: StoreApp) -> None:
    d = dirs(settings)
    for r in app.releases:
        remove(d.release_file(r.storage_key))
    remove(d.app_icon(app.code))
    remove_gallery(settings, "store", app.code)


def set_page(app: StoreApp, data: dict[str, Any], now: datetime) -> None:
    """소개 자료를 바꾼다 (JSON 은 새 dict 로 넣어야 바뀐 것으로 친다)"""
    if app.page is None:
        app.page = StoreAppPage(data=data, search_text=search_text(data), updated_at=now)
    else:
        app.page.data = dict(data)
        app.page.search_text = search_text(data)
        app.page.updated_at = now


def purge_expired(db: Session, settings: Settings, now: datetime) -> None:
    """기한이 지난 업로드 파일을 지우고, 오래된 기록을 지운다"""
    d = dirs(settings)
    for u in db.scalars(select(StoreUpload).where(StoreUpload.status != "used", StoreUpload.expires_at < now)):
        remove(d.upload_part(u.id))
        remove(d.upload_icon(u.id))
        u.status = "used"
    db.execute(
        delete(StoreUpload).where(StoreUpload.status == "used", StoreUpload.created_at < now - USED_UPLOAD_RETENTION)
    )
    db.execute(
        delete(StoreReport).where(StoreReport.status != "open", StoreReport.resolved_at < now - REPORT_RETENTION)
    )


def purge_user(db: Session, settings: Settings, user_id: str) -> None:
    """회원 탈퇴: 그 회원의 앱·버전·업로드 파일과 기록을 지운다. 신고 기록은 남기고 연결만 끊는다.

    커밋은 부르는 쪽(auth.delete_account)이 한다.
    """
    d = dirs(settings)
    apps = list(db.scalars(select(StoreApp).where(StoreApp.owner_id == user_id)))
    for app in apps:
        delete_app_files(settings, app)
    for upload_id in db.scalars(select(StoreUpload.id).where(StoreUpload.user_id == user_id)):
        remove(d.upload_part(upload_id))
        remove(d.upload_icon(upload_id))
    app_ids = [a.id for a in apps]
    if app_ids:
        db.execute(update(StoreReport).where(StoreReport.app_id.in_(app_ids)).values(app_id=None))
        db.execute(delete(StoreRelease).where(StoreRelease.app_id.in_(app_ids)))
        db.execute(delete(StoreAppPage).where(StoreAppPage.app_id.in_(app_ids)))
        db.execute(delete(StoreAppPlatform).where(StoreAppPlatform.app_id.in_(app_ids)))
        db.execute(delete(StoreAppDate).where(StoreAppDate.app_id.in_(app_ids)))
        db.execute(delete(StoreAppInstall).where(StoreAppInstall.app_id.in_(app_ids)))
        db.execute(delete(StoreApp).where(StoreApp.id.in_(app_ids)))
    db.execute(delete(StoreUpload).where(StoreUpload.user_id == user_id))
    db.execute(update(StoreReport).where(StoreReport.reporter_id == user_id).values(reporter_id=None))
    db.execute(delete(StorePublisher).where(StorePublisher.user_id == user_id))
    if apps:
        log.info("회원 탈퇴: Store 앱 %d개를 지웠다", len(apps))


# ── 검사 (뒤에서 돈다) ──


def scan_release(database: Database, settings: Settings, release_id: int) -> None:
    """버전 파일을 ClamAV 로 검사하고 결과를 남긴다. 탐지되면 바로 반려하고 파일을 지운다 (공개된 버전이어도)."""
    with database.new_session() as s:
        r = s.get(StoreRelease, release_id)
        if r is None or not r.stored:
            return
        r.scan_status = "scanning"
        s.commit()
        path = dirs(settings).release_file(r.storage_key)

    result = scan_file(path, settings.store_clamscan, settings.store_file_max_mb)

    with database.new_session() as s:
        r = s.get(StoreRelease, release_id)
        if r is None:
            return  # 검사하는 동안 지워졌다
        now = utcnow()
        r.scan_status = result.status
        r.scan_engine = result.engine[:80]
        r.scan_detail = result.detail[:300]
        r.scanned_at = now
        if result.status == "infected":
            reject_release(settings, r, f"ClamAV 가 악성코드를 탐지했습니다 ({result.detail})", now)
            log.warning("Store 검사: 버전 %d 에서 탐지 → 반려", release_id)
        s.commit()
