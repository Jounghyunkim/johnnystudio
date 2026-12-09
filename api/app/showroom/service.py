"""Showroom 공통 로직. auth.py(회원 탈퇴)가 가져오므로 auth.py 를 가져오지 않는다."""

from __future__ import annotations

import ipaddress
import logging
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..config import Settings
from ..db import User
from ..listing import page_out, remove_gallery, search_text
from ..store.files import remove
from ..store.models import StorePublisher
from ..store.service import REPORT_RETENTION, date_out, iso, local_day
from .models import SERVICE_CATEGORIES, ShowroomReport, ShowroomService, ShowroomServiceDate, ShowroomServicePage

log = logging.getLogger("johnnystudio.showroom")

DAILY_SUBMISSIONS = 10  # 회원 한 명이 24시간에 새로 등록할 수 있는 서비스 수
MAX_PER_USER = 50  # 회원 한 명이 둘 수 있는 서비스 수


class Dirs:
    """그림 폴더: <store_dir>/showroom/{icons,shots,tmp}"""

    def __init__(self, settings: Settings) -> None:
        root = settings.store_dir / "showroom"
        self.icons = root / "icons"
        self.shots = root / "shots"
        self.tmp = root / "tmp"

    def ensure(self) -> None:
        for d in (self.icons, self.shots, self.tmp):
            d.mkdir(parents=True, exist_ok=True, mode=0o750)

    @staticmethod
    def _code(code: str) -> str:
        if not re.fullmatch(r"[0-9A-Za-z]{4,12}", code):
            raise ValueError("서비스 코드 형식")
        return code

    def icon(self, code: str) -> Path:
        return self.icons / f"{self._code(code)}.png"

    def shot(self, code: str) -> Path:
        return self.shots / f"{self._code(code)}.webp"


def clean_url(raw: str) -> str | None:
    """서비스 주소: http·https, 사용자 정보 없음, 호스트는 점이 있는 도메인이나 공인 IP 주소. 맞지 않으면 None.

    2026-11-28 부터 http 와 공인 IP 주소도 받는다 (ADR-0019, 그 전에는 https 도메인만).
    localhost 와 집 안·사내·loopback 같은 공인이 아닌 IP 는 계속 받지 않는다: 그 링크는 방문자 자신의 기기·공유기를 가리킨다.
    """
    text = raw.strip()
    if not text or len(text) > 500 or any(c.isspace() or ord(c) < 0x20 for c in text):
        return None
    try:
        parts = urlsplit(text)
        host = parts.hostname or ""
        port = parts.port
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https") or not host or parts.username or parts.password:
        return None
    if host == "localhost" or host.endswith(".localhost"):
        return None
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip is not None:
        if not ip.is_global or ip.is_multicast:
            return None
        host = f"[{ip.compressed}]" if ip.version == 6 else ip.compressed
    else:
        labels = host.strip(".").split(".")
        # 마지막 칸이 숫자인 호스트(127.1, 0x7f.0.0.1 같은 IP 의 다른 표기)는 받지 않는다. 최상위 도메인은 숫자가 아니다
        if len(labels) < 2 or labels[-1].isdigit() or labels[-1].startswith("0x"):
            return None
    netloc = host + (f":{port}" if port else "")
    return urlunsplit((scheme, netloc, parts.path or "/", parts.query, ""))


def host_of(url: str) -> str:
    return urlsplit(url).hostname or url


def is_public(svc: ShowroomService, publisher: StorePublisher | None) -> bool:
    return svc.status == "published" and publisher is not None and publisher.blocked_at is None


def service_date(svc: ShowroomService) -> date:
    """서비스의 날짜 (ADR-0034): 소개한 사람이 정한 날, 없으면(날짜를 받기 전에 등록한 서비스) 등록한 날"""
    return svc.dated.service_date if svc.dated is not None else local_day(svc.created_at)


def set_service_date(svc: ShowroomService, day: date) -> None:
    if svc.dated is None:
        svc.dated = ShowroomServiceDate(service_date=day)
    else:
        svc.dated.service_date = day


def service_out(
    svc: ShowroomService, publisher: StorePublisher | None, *, private: bool, owner: User | None = None, official: bool = False
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "code": svc.code,
        "official": official,
        "name": svc.name,
        "url": svc.url,
        "host": host_of(svc.url),
        "summary": svc.summary,
        "description": svc.description,
        "category": svc.category,
        "category_label": SERVICE_CATEGORIES.get(svc.category, "기타"),
        "publisher": publisher.display_name if publisher else "",
        "has_icon": svc.has_icon,
        "has_screenshot": svc.has_screenshot,
        **date_out(service_date(svc), svc.dated is not None),
        "published_at": iso(svc.published_at),
        "updated_at": iso(svc.updated_at),
        "page": page_out(svc.page.data if svc.page else None),
    }
    if private:
        out |= {
            "status": svc.status,
            "status_reason": svc.status_reason,
            "public": is_public(svc, publisher),
            "created_at": iso(svc.created_at),
            "reviewed_at": iso(svc.reviewed_at),
        }
    if owner is not None:
        out["owner"] = {
            "id": owner.id,
            "email": owner.email,
            "blocked": bool(publisher and publisher.blocked_at),
            "blocked_reason": publisher.blocked_reason if publisher else "",
        }
    return out


def cover_of(svc: ShowroomService) -> dict[str, Any] | None:
    """목록 카드에 크게 보이는 화면 그림: 소개 자료 그림 모음의 첫 장 (2026-11-28 사용자 요청). 없으면 None (예전 화면 그림은 has_screenshot)"""
    gallery = svc.page.data.get("gallery") if svc.page and isinstance(svc.page.data, dict) else None
    for g in gallery or []:
        if isinstance(g, dict) and g.get("id"):
            return {"id": g["id"], "caption": g.get("caption", ""), "width": g.get("width"), "height": g.get("height")}
    return None


def card_out(svc: ShowroomService, publisher: StorePublisher | None, *, official: bool = False) -> dict[str, Any]:
    return {
        "code": svc.code,
        "official": official,
        "name": svc.name,
        "url": svc.url,
        "host": host_of(svc.url),
        "summary": svc.summary,
        "category": svc.category,
        "category_label": SERVICE_CATEGORIES.get(svc.category, "기타"),
        "publisher": publisher.display_name if publisher else "",
        "has_icon": svc.has_icon,
        "has_screenshot": svc.has_screenshot,
        "cover": cover_of(svc),
        "updated_at": iso(svc.published_at or svc.updated_at),
        # 서비스의 날짜: myStory(Life Log)가 공식 서비스를 이 날짜에 놓는다 (ADR-0034)
        **date_out(service_date(svc), svc.dated is not None),
        # 처음 공개한 때: 같은 날짜의 기록끼리 앞뒤를 가린다 (날짜를 받기 전에는 이 날이 Life Log 의 날짜였다, ADR-0022)
        "published_at": iso(svc.published_at),
    }


def delete_files(settings: Settings, code: str) -> None:
    d = Dirs(settings)
    remove(d.icon(code))
    remove(d.shot(code))
    remove_gallery(settings, "showroom", code)


def set_page(svc: ShowroomService, data: dict[str, Any], now: datetime) -> None:
    """소개 자료를 바꾼다 (Store 의 set_page 와 같다)"""
    if svc.page is None:
        svc.page = ShowroomServicePage(data=data, search_text=search_text(data), updated_at=now)
    else:
        svc.page.data = dict(data)
        svc.page.search_text = search_text(data)
        svc.page.updated_at = now


def purge_expired(db: Session, now: datetime) -> None:
    db.execute(delete(ShowroomReport).where(ShowroomReport.status != "open", ShowroomReport.resolved_at < now - REPORT_RETENTION))


def purge_user(db: Session, settings: Settings, user_id: str) -> None:
    """회원 탈퇴: 그 회원의 서비스와 그림을 지운다. 신고 기록은 연결만 끊는다. 커밋은 부르는 쪽이 한다."""
    services = list(db.scalars(select(ShowroomService).where(ShowroomService.owner_id == user_id)))
    for svc in services:
        delete_files(settings, svc.code)
    ids = [s.id for s in services]
    if ids:
        db.execute(update(ShowroomReport).where(ShowroomReport.service_id.in_(ids)).values(service_id=None))
        db.execute(delete(ShowroomServicePage).where(ShowroomServicePage.service_id.in_(ids)))
        db.execute(delete(ShowroomServiceDate).where(ShowroomServiceDate.service_id.in_(ids)))
        db.execute(delete(ShowroomService).where(ShowroomService.id.in_(ids)))
        log.info("회원 탈퇴: Showroom 서비스 %d개를 지웠다", len(ids))
    db.execute(update(ShowroomReport).where(ShowroomReport.reporter_id == user_id).values(reporter_id=None))


def submissions_24h(db: Session, user_id: str, now: datetime) -> int:
    from sqlalchemy import func

    return int(
        db.scalar(
            select(func.count()).select_from(ShowroomService).where(
                ShowroomService.owner_id == user_id, ShowroomService.created_at > now - timedelta(hours=24)
            )
        )
        or 0
    )
