"""설정 화면용 API (/api/site/): 운영자 현황(개수만)과 브라우저 캐시 지우기."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import replace

import pytest

from app.config import Settings
from tests.conftest import FakeMailer, make_client
from tests.test_store import ADMIN, Accounts, approve_latest, become_publisher, submit

SITE_URL = "https://notes.example.com/"


@pytest.fixture
def store_settings(settings: Settings, tmp_path) -> Settings:  # noqa: ANN001
    return replace(settings, store_dir=tmp_path / "store", store_admins=frozenset({ADMIN}), store_clamscan="", store_file_max_mb=123)


@pytest.fixture
def people(store_settings: Settings, mailer: FakeMailer) -> Iterator[Accounts]:
    for c in make_client(store_settings, mailer):
        yield Accounts(c, mailer)


def test_clear_cache_sends_clear_site_data(people: Accounts) -> None:
    guest = people.use(None)
    r = guest.post("/api/site/clear-cache")
    assert r.status_code == 204
    assert r.headers["clear-site-data"] == '"cache"'
    # 쿠키·저장소는 지우지 않는다 (로그인이 풀리면 안 된다)
    assert "cookies" not in r.headers["clear-site-data"] and "storage" not in r.headers["clear-site-data"]
    # 다른 출처에서 온 요청은 받지 않는다 (상태를 바꾸는 요청과 같은 검사)
    assert guest.post("/api/site/clear-cache", headers={"Origin": "https://evil.example"}).status_code == 403


def test_admin_stats_counts_only(people: Accounts) -> None:
    dev = people.use("dev@example.com")
    become_publisher(dev)
    approve_latest(people, submit(dev))  # 공개 1
    dev = people.use("dev@example.com")
    submit(dev, name="둘째 도구")  # 검토 대기 1
    dev = people.use("dev@example.com")
    assert dev.post("/api/showroom/services", json={"name": "메모", "url": SITE_URL}).status_code == 201
    # 표시 이름만 정한 회원(약관 미동의)은 'Store 올리는 회원'에 세지 않는다 (ADR-0033)
    assert people.use("other@example.com").patch("/api/store/me/publisher", json={"display_name": "이름만"}).status_code == 200

    # 운영자만 본다
    assert people.use("dev@example.com").get("/api/site/admin/stats").status_code == 403
    assert people.use(None).get("/api/site/admin/stats").status_code == 401

    r = people.use(ADMIN).get("/api/site/admin/stats")
    assert r.status_code == 200, r.text
    s = r.json()
    u = s["users"]
    assert u["total"] == 3 and u["new_7d"] == 3 and u["new_30d"] == 3 and u["login_7d"] == 3
    assert u["signed_in"] == 3 and u["active_24h"] == 3 and u["with_password"] == 0
    assert s["store"]["publishers"] == 1 and s["store"]["blocked"] == 0
    assert s["store"]["apps"] == {"pending": 1, "published": 1, "rejected": 0, "hidden": 0}
    assert s["store"]["releases_pending"] == 1 and s["store"]["reports_open"] == 0
    assert s["showroom"]["services"] == {"pending": 1, "published": 0, "rejected": 0, "hidden": 0}
    server = s["server"]
    assert server["file_max_mb"] == 123 and server["admins"] == 1 and server["database"] == "SQLite" and server["scanner"] is False

    # 차트용 추이: 90일 하루 가입 수(오늘에 3명), 마지막 로그인(모두 오늘), 내려받기 상위(아직 없음)
    t = s["trends"]
    assert t["days"] == 90 and len(t["signups"]) == 90 and t["signups"][-1]["count"] == 3 and sum(d["count"] for d in t["signups"]) == 3
    assert t["members_before"] == 0 and [r["key"] for r in t["login_recency"]] == ["today", "week", "month", "older"]
    assert [r["count"] for r in t["login_recency"]] == [3, 0, 0, 0] and t["top_downloads"] == []

    # 개수만 낸다: 회원 이메일·비밀값이 응답에 없다
    text = r.text
    assert "dev@example.com" not in text and "other@example.com" not in text and ADMIN not in text
    assert "secret" not in text and "smtp_password" not in text and "database_url" not in text


def test_admin_users_lists_members_for_admin_only(people: Accounts) -> None:
    dev = people.use("dev@example.com")
    become_publisher(dev, "만드는 김")
    approve_latest(people, submit(dev))  # 공개 앱 1
    dev = people.use("dev@example.com")
    assert dev.post("/api/showroom/services", json={"name": "메모", "url": SITE_URL}).status_code == 201  # 검토 대기 서비스 1
    assert dev.post("/api/account/bookmarks", json={"items": ["hello"]}).status_code == 200
    people.use("other_1@example.com")

    # 운영자만 본다
    assert people.use("dev@example.com").get("/api/site/admin/users").status_code == 403
    assert people.use(None).get("/api/site/admin/users").status_code == 401

    admin = people.use(ADMIN)
    r = admin.get("/api/site/admin/users")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 3 and body["matched"] == 3 and body["page"] == 1 and body["page_size"] == 50
    by_email = {m["email"]: m for m in body["items"]}
    d = by_email["dev@example.com"]
    assert d["display_name"] == "만드는 김" and d["admin"] is False and d["blocked"] is False and d["has_password"] is False
    assert d["apps"] == {"total": 1, "published": 1} and d["services"] == {"total": 1, "published": 0} and d["bookmarks"] == 1
    assert d["devices"] == 1 and d["last_seen_at"] and d["created_at"] and d["last_login_at"]
    assert by_email[ADMIN]["admin"] is True and by_email["other_1@example.com"]["display_name"] is None
    # 비밀값·토큰은 내지 않는다
    assert "password_hash" not in r.text and "token" not in r.text and "ip_hash" not in r.text

    def emails(**params: object) -> list[str]:
        res = admin.get("/api/site/admin/users", params=params)
        assert res.status_code == 200, res.text
        return [m["email"] for m in res.json()["items"]]

    # 찾기: 이메일·표시 이름의 일부 (대소문자 무시). LIKE 의 % _ 는 글자 그대로 찾는다
    assert emails(q="OTHER") == ["other_1@example.com"]
    assert emails(q="만드는") == ["dev@example.com"]
    assert emails(q="%") == [] and emails(q="_") == ["other_1@example.com"]
    # 정렬: 이메일 순, 쪽을 넘기면 빈 목록
    assert emails(sort="email") == sorted([ADMIN, "dev@example.com", "other_1@example.com"])
    assert emails(page=2) == []
    assert admin.get("/api/site/admin/users", params={"sort": "nope"}).status_code == 422
    assert admin.get("/api/site/admin/users", params={"q": "x" * 101}).status_code == 422

    # 한 명 자세히: 게시자 정보, 로그인한 기기, 올린 앱·서비스
    r = admin.get(f"/api/site/admin/users/{d['id']}")
    assert r.status_code == 200, r.text
    one = r.json()
    assert one["member"]["email"] == "dev@example.com" and one["password_changed_at"] is None and one["login_failures_24h"] == 0
    assert one["publisher"]["display_name"] == "만드는 김" and one["publisher"]["blocked_at"] is None and one["publisher"]["agreed_at"]
    assert [s["method"] for s in one["sessions"]] == ["link"]
    assert [(a["status"], a["downloads"]) for a in one["apps"]] == [("published", 0)]
    assert [(s["name"], s["url"], s["status"]) for s in one["services"]] == [("메모", SITE_URL, "pending")]
    assert "password_hash" not in r.text and "token" not in r.text
    assert admin.get("/api/site/admin/users/nope").status_code == 404
    assert people.use("dev@example.com").get(f"/api/site/admin/users/{d['id']}").status_code == 403
