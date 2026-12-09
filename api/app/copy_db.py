"""개발 DB 의 내용을 운영 DB 로 옮긴다 (1회, deploy/README.md §3-11).

    cd api
    .venv/bin/python -m app.copy_db --source sqlite:///data/dev.sqlite3 --env-file /opt/johnnystudio/api.env --dry-run
    .venv/bin/python -m app.copy_db --source sqlite:///data/dev.sqlite3 --env-file /opt/johnnystudio/api.env

왜: 출시 전까지 운영자가 사이트 화면에서 넣은 것(회원 계정, Store 앱·버전, Showroom 서비스, Story 영상·글·서체, 즐겨찾기,
History 의 부모 노드)은 개발 DB(SQLite)에만 있다. 운영 DB(PostgreSQL)를 처음 만들 때 한 번 옮긴다.
파일(설치 파일·아이콘·그림·영상·글꼴)은 이 도구가 옮기지 않는다: scripts/copy-dev-data.sh 가 DB 다음에 폴더를 복사한다.

- 대상 DB 에 이미 줄이 하나라도 있으면 멈춘다 (덮어쓰지 않는다). 테이블은 없으면 만든다.
- 로그인 링크·세션·로그인 실패 기록·올리다 만 파일은 옮기지 않는다 (하루 안에 사라지는 값이다. 운영에서는 다시 로그인한다).
- 한 트랜잭션으로 넣는다. 중간에 실패하면 대상 DB 는 그대로다.
- 비밀값(DB 주소의 비밀번호)과 회원 이메일은 화면에 찍지 않는다. 테이블 이름과 줄 수만 찍는다.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from sqlalchemy import Engine, Integer, func, insert, select, text

from . import bookmarks, lifelog  # noqa: F401  (라우터 모듈: 테이블은 db.py 에 있다)
from .config import ConfigError, load_settings
from .db import Base, make_engine
from .showroom import models as _showroom_models  # noqa: F401  (Base.metadata 에 테이블을 올린다)
from .store import models as _store_models  # noqa: F401
from .story import models as _story_models  # noqa: F401

# 옮기지 않는 테이블: 하루 안에 사라지는 값
TRANSIENT_TABLES = frozenset({"login_tokens", "sessions", "login_failures", "store_uploads", "story_uploads"})
CHUNK = 500


class CopyError(Exception):
    pass


def table_counts(engine: Engine) -> dict[str, int]:
    """테이블마다 줄 수. 아직 없는 테이블은 0"""
    from sqlalchemy import inspect

    insp = inspect(engine)
    counts: dict[str, int] = {}
    with engine.connect() as conn:
        for table in Base.metadata.sorted_tables:
            counts[table.name] = conn.execute(select(func.count()).select_from(table)).scalar_one() if insp.has_table(table.name) else 0
    return counts


def copy_database(source: Engine, target: Engine, *, dry_run: bool = False) -> dict[str, int]:
    """source 의 줄을 target 으로 옮기고, 테이블마다 옮긴(옮길) 줄 수를 돌려준다."""
    src_counts = table_counts(source)
    filled = {name: n for name, n in table_counts(target).items() if n > 0}
    if filled:
        raise CopyError(f"대상 DB 에 이미 내용이 있다 (덮어쓰지 않는다): {', '.join(f'{k} {v}줄' for k, v in filled.items())}")

    plan = {t.name: src_counts[t.name] for t in Base.metadata.sorted_tables if t.name not in TRANSIENT_TABLES}
    if dry_run:
        return plan

    Base.metadata.create_all(target)
    with source.connect() as src, target.begin() as dst:
        # sorted_tables: 다른 테이블을 가리키는 테이블이 뒤에 온다 (users → store_apps → store_releases …)
        for table in Base.metadata.sorted_tables:
            if table.name in TRANSIENT_TABLES or src_counts[table.name] == 0:
                continue
            rows = [dict(r) for r in src.execute(select(table)).mappings()]
            for i in range(0, len(rows), CHUNK):
                dst.execute(insert(table), rows[i : i + CHUNK])
        if target.dialect.name == "postgresql":
            # 번호를 그대로 넣었으므로 다음 번호가 겹치지 않게 시퀀스를 맞춘다
            for table in Base.metadata.sorted_tables:
                pk = [c for c in table.primary_key.columns if isinstance(c.type, Integer) and c.autoincrement is not False]
                if len(table.primary_key.columns) != 1 or not pk:
                    continue
                col = pk[0].name
                dst.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('{table.name}', '{col}'), "  # noqa: S608  (이름은 코드의 모델에서 온다)
                        f"COALESCE((SELECT MAX({col}) FROM {table.name}), 1), (SELECT MAX({col}) FROM {table.name}) IS NOT NULL)"
                    )
                )
    return plan


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.copy_db", description="개발 DB 의 내용을 운영 DB 로 옮긴다 (1회)")
    p.add_argument("--source", required=True, help="원본 DB 주소 (예: sqlite:///data/dev.sqlite3)")
    p.add_argument("--env-file", required=True, type=Path, help="대상 DB 의 설정 파일 (예: /opt/johnnystudio/api.env)")
    p.add_argument("--dry-run", action="store_true", help="옮길 줄 수만 본다 (대상 DB 를 바꾸지 않는다)")
    args = p.parse_args(argv)

    try:
        settings = load_settings({"JOHNNYSTUDIO_ENV_FILE": str(args.env_file)})
        settings.validate()
    except ConfigError as err:
        print(f"✗ 설정 파일: {err}", file=sys.stderr)
        return 1
    if args.source.startswith("sqlite:///") and not Path(args.source.removeprefix("sqlite:///")).is_file():
        print("✗ 원본 DB 파일이 없다", file=sys.stderr)
        return 1

    source, target = make_engine(args.source), make_engine(settings.database_url)
    try:
        plan = copy_database(source, target, dry_run=args.dry_run)
    except CopyError as err:
        print(f"✗ {err}", file=sys.stderr)
        return 1
    finally:
        source.dispose()
        target.dispose()

    for name, n in plan.items():
        if n:
            print(f"  {name}: {n}줄")
    total = sum(plan.values())
    print(f"{'옮길' if args.dry_run else '✓ 옮긴'} 줄: {total} (대상 DB: {target.dialect.name})")
    if not args.dry_run:
        print("  다음: 파일을 복사한다 (scripts/copy-dev-data.sh 가 이어서 한다) → sudo systemctl restart johnnystudio-api")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
