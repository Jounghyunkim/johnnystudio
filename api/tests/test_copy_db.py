"""개발 DB → 운영 DB 로 옮기기 (app/copy_db.py, deploy/README.md §3-11)."""

from __future__ import annotations

import pytest
from sqlalchemy import func, select

from app.copy_db import TRANSIENT_TABLES, CopyError, copy_database, table_counts
from app.db import AuthSession, Base, Bookmark, LifeLogLink, User, make_engine, utcnow
from app.story.models import StoryVideo


@pytest.fixture
def engines(tmp_path):  # noqa: ANN001
    source = make_engine(f"sqlite:///{tmp_path / 'dev.sqlite3'}")
    target = make_engine(f"sqlite:///{tmp_path / 'prod.sqlite3'}")
    Base.metadata.create_all(source)
    yield source, target
    source.dispose()
    target.dispose()


def _fill(engine) -> None:  # noqa: ANN001
    from sqlalchemy.orm import Session

    now = utcnow()
    with Session(engine) as s:
        s.add(User(id="u1", email="operator@example.com", password_hash="scrypt$x", created_at=now))
        s.flush()
        s.add(Bookmark(user_id="u1", item="store:Ab12Cd34", created_at=now))
        s.add(LifeLogLink(child="video:bbbbbbbb", parent="video:aaaaaaaa", updated_at=now))
        s.add(AuthSession(token_hash="h" * 64, user_id="u1", created_at=now, expires_at=now))
        s.commit()


def test_copies_rows_and_skips_transient_tables(engines) -> None:  # noqa: ANN001
    source, target = engines
    _fill(source)

    plan = copy_database(source, target, dry_run=True)
    assert plan["users"] == 1 and plan["bookmarks"] == 1 and plan["lifelog_links"] == 1
    assert not TRANSIENT_TABLES & plan.keys()
    assert sum(table_counts(target).values()) == 0  # 미리 보기는 대상을 바꾸지 않는다

    assert copy_database(source, target) == plan
    counts = table_counts(target)
    assert counts["users"] == 1 and counts["bookmarks"] == 1 and counts["lifelog_links"] == 1
    assert counts["sessions"] == 0  # 세션은 옮기지 않는다 (운영에서 다시 로그인한다)
    with target.connect() as conn:
        user = conn.execute(select(User.__table__)).mappings().one()
        assert user["email"] == "operator@example.com" and user["password_hash"] == "scrypt$x"
        assert user["created_at"].tzinfo is not None  # 시각은 UTC 로 그대로 옮긴다


def test_refuses_non_empty_target(engines) -> None:  # noqa: ANN001
    source, target = engines
    _fill(source)
    copy_database(source, target)
    with pytest.raises(CopyError, match="이미 내용이 있다"):
        copy_database(source, target)
    with target.connect() as conn:
        assert conn.execute(select(func.count()).select_from(User.__table__)).scalar_one() == 1


def test_all_tables_are_known(engines) -> None:  # noqa: ANN001
    """새 테이블을 만들면 옮길지 말지를 여기서 정하게 한다 (모델을 들여오지 않으면 Base.metadata 에 없어서 조용히 빠진다)."""
    names = {t.name for t in Base.metadata.sorted_tables}
    assert TRANSIENT_TABLES <= names
    assert {"users", "store_apps", "store_releases", "showroom_services", "story_videos", "story_fonts", "story_posts", "bookmarks", "lifelog_links"} <= names
    assert StoryVideo.__tablename__ in names
