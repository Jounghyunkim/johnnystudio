"""Life Log 의 부모 노드 (ADR-0025): 운영자가 기록마다 '어느 기록에서 갈라졌나'를 고른다. 관계는 누구나 읽는다."""

from __future__ import annotations

from app.db import LifeLogLink
from app.lifelog import MAX_LINKS
from tests.test_store import ADMIN, Accounts, rows
from tests.test_story import add_youtube, people, story_settings  # noqa: F401  (fixture)

PATH = "/api/lifelog/links"
REV1 = "video:Rev1Code"
REV2 = "video:Rev2Code"
REV3 = "video:Rev3Code"


def put(c, child: str, parent: str | None):  # noqa: ANN001, ANN201
    return c.post(PATH, json={"child": child, "parent": parent})


def links(c) -> list[tuple[str, str]]:  # noqa: ANN001
    return [(x["child"], x["parent"]) for x in c.get(PATH).json()["links"]]


def test_only_admin_can_set_parent(people: Accounts) -> None:  # noqa: F811
    assert put(people.use(None), "asset:wlt", "asset:arkurator").status_code == 401
    r = put(people.use("member@example.com"), "asset:wlt", "asset:arkurator")
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "not_admin"
    assert rows(people.client, LifeLogLink) == []
    # 읽기는 누구나. 운영자에게만 admin: true
    assert people.use(None).get(PATH).json() == {"links": [], "admin": False}
    assert people.use("member@example.com").get(PATH).json() == {"links": [], "admin": False}
    assert people.use(ADMIN).get(PATH).json() == {"links": [], "admin": True}


def test_set_change_and_clear_parent(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    r = put(admin, "asset:wlt", "asset:arkurator")
    assert r.status_code == 200, r.text
    assert r.json() == {"links": [{"child": "asset:wlt", "parent": "asset:arkurator"}], "admin": True}
    # 같은 부모에서 갈라진 기록이 여럿이어도 된다. 기록 하나에 부모는 하나라서 다시 고르면 바뀐다
    put(admin, "asset:cmg-monitor", "asset:arkurator")
    put(admin, "asset:wlt", "log:2025-12-19:0a1b2c3d")
    assert links(admin) == [("asset:wlt", "log:2025-12-19:0a1b2c3d"), ("asset:cmg-monitor", "asset:arkurator")]
    assert len(rows(admin, LifeLogLink)) == 2
    # parent 가 null 이면 루트로 돌아간다. 없던 것을 지워도 성공
    assert put(admin, "asset:wlt", None).status_code == 200
    assert put(admin, "asset:wlt", None).status_code == 200
    assert links(admin) == [("asset:cmg-monitor", "asset:arkurator")]
    assert links(people.use(None)) == [("asset:cmg-monitor", "asset:arkurator")]


def test_rejects_loops(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    r = put(admin, "asset:a", "asset:a")
    assert r.status_code == 400
    assert r.json()["detail"]["code"] == "invalid_parent"
    put(admin, "asset:b", "asset:a")
    put(admin, "asset:c", "asset:b")
    # a ← b ← c 인데 a 의 부모로 c 를 고르면 고리가 된다
    assert put(admin, "asset:a", "asset:c").status_code == 400
    # 고리가 아니면 옮길 수 있다 (c 를 a 바로 아래로)
    assert put(admin, "asset:c", "asset:a").status_code == 200
    assert links(admin) == [("asset:b", "asset:a"), ("asset:c", "asset:a")]


def test_rejects_malformed_keys(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    for bad in ["", "wlt", "video:", "video:../x", "video:abc", "asset:Wlt", "asset:a--b", "log:2025:xyz", "log:2025-12-19:0A1B2C3D", "post:Ab12Cd34", "asset:" + "a" * 80]:
        assert put(admin, bad, "asset:ok").status_code == 422, bad
        assert put(admin, "asset:ok", bad).status_code == 422, bad
    for good in ["video:Ab12Cd34", "app:2LaVGbnd", "service:Xy98Zw76", "asset:my-claude-inspector", "log:2025:0a1b2c3d", "log:2025-12:0a1b2c3d", "log:2025-12-19:0a1b2c3d"]:
        assert put(admin, good, "asset:ok").status_code == 200, good
    assert rows(admin, LifeLogLink) != []


def test_hidden_videos_are_not_told_to_visitors(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    rev1 = add_youtube(admin, title="rev1.0", published=True)
    rev2 = add_youtube(admin, "https://youtu.be/aaaaaaaaaaa", title="rev2.0")  # 비공개
    child, parent = f"video:{rev2['code']}", f"video:{rev1['code']}"
    put(admin, child, parent)
    put(admin, "asset:wlt", child)
    put(admin, "asset:ok", parent)
    assert len(links(admin)) == 3
    # 방문자에게는 공개하지 않은 영상이 낀 관계가 없다 (코드도 보이지 않는다)
    assert links(people.use(None)) == [("asset:ok", parent)]
    assert links(people.use("member@example.com")) == [("asset:ok", parent)]
    # 공개하면 보인다. 지운 영상을 가리키는 관계는 방문자에게 가지 않는다
    admin = people.use(ADMIN)
    assert admin.patch(f"/api/story/videos/{rev2['code']}", json={"published": True}).status_code == 200
    assert len(links(people.use(None))) == 3
    assert people.use(ADMIN).delete(f"/api/story/videos/{rev1['code']}").status_code == 204
    assert links(people.use(None)) == [("asset:wlt", child)]


def test_unknown_apps_and_services_are_hidden_from_visitors(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    put(admin, "app:NoSuchApp1", "asset:ok")
    put(admin, "asset:wlt", "service:NoSuchSvc1")
    assert len(links(admin)) == 2
    assert links(people.use(None)) == []


def test_limit(people: Accounts, monkeypatch) -> None:  # noqa: ANN001, F811
    monkeypatch.setattr("app.lifelog.MAX_LINKS", 2)
    admin = people.use(ADMIN)
    assert put(admin, "asset:a", "asset:root").status_code == 200
    assert put(admin, "asset:b", "asset:root").status_code == 200
    r = put(admin, "asset:c", "asset:root")
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "too_many_links"
    # 이미 있는 관계를 바꾸거나 지우는 것은 한도와 상관없다
    assert put(admin, "asset:a", "asset:b").status_code == 200
    assert put(admin, "asset:b", None).status_code == 200
    assert MAX_LINKS >= 1000


def test_cross_origin_write_is_rejected(people: Accounts) -> None:  # noqa: F811
    admin = people.use(ADMIN)
    assert admin.post(PATH, json={"child": "asset:a", "parent": "asset:b"}, headers={"Origin": "https://evil.example"}).status_code == 403
    assert rows(admin, LifeLogLink) == []
