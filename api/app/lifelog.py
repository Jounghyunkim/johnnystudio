"""Life Log 의 부모 노드 (/api/lifelog/, ADR-0025).

Life Log 의 기록마다 "어느 기록에서 갈라졌나"(부모 노드)를 운영자가 고른다. 부모가 없는 기록은 루트(본줄)다.
같은 부모를 고른 기록들은 그 부모에서 갈라진 브랜치 하나에 시간순으로 놓인다 (그리기는 웹 lib/timeline-graph.ts).

    GET  /api/lifelog/links                   → {links: [{child, parent}], admin}   누구나
    POST /api/lifelog/links {child, parent}   → 같은 모양                            운영자만. parent 가 null 이면 루트로 돌린다

기록의 이름표 (웹 lib/timeline-graph.ts 의 …NodeId 와 같은 규칙):
    video:<영상 코드> · app:<Store 앱 코드> · service:<Showroom 서비스 코드> · asset:<작품 파일 slug> · log:<날짜>:<제목 해시 8자리>

- Life Log 의 기록은 여러 곳(작품 파일·content/lifelog.yaml·Store·Showroom·Story 영상)에서 오므로 관계만 여기 한곳에 둔다.
  작품 파일·마일스톤은 저장소에 있어 API 는 그 기록이 있는지, 날짜가 앞뒤가 맞는지 알 수 없다 → 모양과 고리만 본다.
  없는 기록을 가리키는 관계, 부모가 더 나중인 관계는 브라우저가 그리지 않는다 (루트로 둔다).
- 운영자가 아닌 사람에게는 공개하지 않은 영상·앱·서비스가 낀 관계를 주지 않는다 (코드가 있는지도 알리지 않는다).
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .auth import DbDep, SettingsDep, api_error
from .db import LifeLogLink, utcnow
from .showroom.models import ShowroomService
from .store import service as store
from .store.models import StoreApp
from .store.router import OptionalSessionDep, SessionDep, _admin, _user
from .story.models import StoryVideo

router = APIRouter(prefix="/api/lifelog")

KEY_PATTERN = (
    r"^(?:(?:video|app|service):[0-9A-Za-z]{4,12}"
    r"|asset:[a-z0-9]+(?:-[a-z0-9]+)*"
    r"|log:\d{4}(?:-\d{2}){0,2}:[0-9a-f]{8})$"
)
KEY_MAX = 80
# 관계의 수. Life Log 의 기록을 모두 이어도 넉넉하다
MAX_LINKS = 2000

Key = Annotated[str, Field(min_length=1, max_length=KEY_MAX, pattern=KEY_PATTERN)]


class LinkIn(BaseModel):
    child: Key
    # null: 부모 없음 (루트 = 본줄)
    parent: Key | None = None


def _all(db: Session) -> list[LifeLogLink]:
    return list(db.scalars(select(LifeLogLink).order_by(LifeLogLink.id)))


def _codes(keys: set[str], kind: str) -> set[str]:
    prefix = f"{kind}:"
    return {k[len(prefix) :] for k in keys if k.startswith(prefix)}


def _hidden(db: Session, links: list[LifeLogLink]) -> set[str]:
    """방문자에게 보이지 않는 기록의 이름표: 공개하지 않았거나 지운 영상·앱·서비스"""
    keys = {k for link in links for k in (link.child, link.parent)}
    hidden: set[str] = set()
    for kind, model, public in (
        ("video", StoryVideo, StoryVideo.published.is_(True)),
        ("app", StoreApp, StoreApp.status == "published"),
        ("service", ShowroomService, ShowroomService.status == "published"),
    ):
        codes = _codes(keys, kind)
        if codes:
            shown = set(db.scalars(select(model.code).where(model.code.in_(sorted(codes)), public)))
            hidden |= {f"{kind}:{c}" for c in codes - shown}
    return hidden


def _out(db: Session, admin: bool) -> dict[str, Any]:
    links = _all(db)
    hidden = set() if admin else _hidden(db, links)
    return {
        "links": [{"child": x.child, "parent": x.parent} for x in links if x.child not in hidden and x.parent not in hidden],
        "admin": admin,
    }


@router.get("/links")
def list_links(db: DbDep, settings: SettingsDep, session: OptionalSessionDep) -> dict[str, Any]:
    return _out(db, store.is_admin(settings, _user(db, session)))


def _makes_loop(db: Session, child: str, parent: str) -> bool:
    """parent 에서 위로 올라가다 child 를 만나는가 (자기에서 갈라진 기록을 부모로 고르면 고리가 된다)"""
    up = {x.child: x.parent for x in _all(db) if x.child != child}
    seen: set[str] = set()
    cur: str | None = parent
    while cur is not None and cur not in seen:
        if cur == child:
            return True
        seen.add(cur)
        cur = up.get(cur)
    return False


@router.post("/links")
def set_parent(body: LinkIn, db: DbDep, settings: SettingsDep, session: SessionDep) -> dict[str, Any]:
    _admin(db, settings, session)
    # 두 탭이 같은 기록을 거의 함께 고치면 한쪽이 겹침 오류를 받는다: 다시 읽고 한 번 더 한다
    for attempt in range(2):
        link = db.scalar(select(LifeLogLink).where(LifeLogLink.child == body.child))
        if body.parent is None:
            if link is not None:
                db.delete(link)
        else:
            if _makes_loop(db, body.child, body.parent):
                raise api_error(status.HTTP_400_BAD_REQUEST, "invalid_parent", "자기 자신이나 자기에서 갈라진 기록은 부모로 고를 수 없습니다.")
            if link is None:
                count = db.scalar(select(func.count()).select_from(LifeLogLink)) or 0
                if count >= MAX_LINKS:
                    raise api_error(status.HTTP_409_CONFLICT, "too_many_links", f"부모 노드는 {MAX_LINKS:,}개까지 정할 수 있습니다.")
                db.add(LifeLogLink(child=body.child, parent=body.parent))
            else:
                link.parent = body.parent
                link.updated_at = utcnow()
        try:
            db.commit()
            break
        except IntegrityError:
            db.rollback()
            if attempt:
                raise
    return _out(db, True)
