"""Story 글 API (ADR-0024): 운영자만 손글씨 글꼴 파일(서체)을 올리고 글을 쓴다. 공개한 글과 그 글의 글꼴은 누구나 본다."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.story import posts
from tests.conftest import FakeMailer, make_client
from tests.test_store import ADMIN, Accounts

MEMBER = "member@example.com"
# 내용은 글꼴이 아니다: 서버는 앞 4바이트만 본다 (풀지 않는다)
TTF = b"\x00\x01\x00\x00" + bytes(range(256)) * 2
OTF = b"OTTO" + bytes(200)
WOFF2 = b"wOF2" + bytes(200)
COVERAGE = {"hangul": 11172, "latin": 52, "digits": 10, "punct": 30, "chars": 11400}


@pytest.fixture
def story_settings(settings: Settings, tmp_path: Path) -> Settings:
    return replace(settings, store_dir=tmp_path / "store", story_dir=tmp_path / "story", store_admins=frozenset({ADMIN}), store_clamscan="")


@pytest.fixture
def people(story_settings: Settings, mailer: FakeMailer) -> Iterator[Accounts]:
    for c in make_client(story_settings, mailer):
        yield Accounts(c, mailer)


def add_font(c: TestClient, name: str = "내 손글씨", data: bytes = TTF, file_name: str = "my hand.ttf") -> dict:
    r = c.post("/api/story/fonts", json={"name": name})
    assert r.status_code == 201, r.text
    code = r.json()["code"]
    r = c.put(f"/api/story/uploads/fonts/{code}", params={"name": file_name}, content=data, headers={"Content-Type": "application/octet-stream"})
    assert r.status_code == 200, r.text
    return r.json()


def add_post(c: TestClient, **fields) -> dict:  # noqa: ANN003
    body = {"title": "첫 글", "body": "안녕하세요.\n손글씨로 쓴 글입니다.", "date": "2026-12-01"} | fields
    r = c.post("/api/story/posts", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_sniff_font() -> None:
    assert posts.sniff_font(TTF) == "ttf"
    assert posts.sniff_font(b"true" + bytes(8)) == "ttf"
    assert posts.sniff_font(OTF) == "otf"
    assert posts.sniff_font(WOFF2) == "woff2"
    for other in (b"", b"wOFF" + bytes(8), b"ttcf" + bytes(8), b"MZ\x90\x00", b"<svg"):
        assert posts.sniff_font(other) is None


def test_body_limit_fits_the_default_request_limit() -> None:
    """본문 한도는 nginx 의 /api/ 기본 본문 한도(16k) 안이어야 한다 (가장 큰 4바이트 글자로 가득 채워도)"""
    assert posts.BODY_MAX * 4 + 100 * 4 + 512 < 16 * 1024


# ── 권한 ──


def test_only_admin_can_write(people: Accounts) -> None:
    guest = people.use(None)
    assert guest.get("/api/story/fonts").status_code == 401
    assert guest.post("/api/story/fonts", json={"name": "x"}).status_code == 401
    assert guest.post("/api/story/posts", json={"title": "x", "body": "y"}).status_code == 401
    member = people.use(MEMBER)
    for r in (
        member.get("/api/story/fonts"),
        member.post("/api/story/fonts", json={"name": "x"}),
        member.post("/api/story/posts", json={"title": "x", "body": "y"}),
    ):
        assert r.status_code == 403 and r.json()["detail"]["code"] == "not_admin"
    admin = people.use(ADMIN)
    font = add_font(admin)
    post = add_post(admin)
    member = people.use(MEMBER)
    assert member.put(f"/api/story/uploads/fonts/{font['code']}", content=TTF).status_code == 403
    assert member.patch(f"/api/story/fonts/{font['code']}", json={"name": "바꿈"}).status_code == 403
    assert member.delete(f"/api/story/fonts/{font['code']}").status_code == 403
    assert member.patch(f"/api/story/posts/{post['code']}", json={"title": "바꿈"}).status_code == 403
    assert member.delete(f"/api/story/posts/{post['code']}").status_code == 403


def test_meta_is_public(people: Accounts) -> None:
    meta = people.use(None).get("/api/story/post-meta").json()
    assert meta["body_max"] == 3000 and meta["title_max"] == 100
    assert meta["papers"] == ["plain", "lined", "letter"] and meta["text_sizes"] == ["s", "m", "l"] and meta["jitter_max"] == 2
    assert meta["font_extensions"] == [".ttf", ".otf", ".woff2"] and meta["font_max_bytes"] == 8 * 1024 * 1024


# ── 서체 ──


def test_font_upload_replace_and_default(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    # 파일을 올리기 전에는 글에 쓸 수 없다
    r = admin.post("/api/story/fonts", json={"name": "  내   손글씨 "})
    empty = r.json()
    assert empty["name"] == "내 손글씨" and empty["url"] is None and empty["file"] is None and empty["is_default"] is False
    r = admin.post("/api/story/posts", json={"title": "x", "body": "y", "font": empty["code"]})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "font_not_ready"
    assert admin.patch(f"/api/story/fonts/{empty['code']}", json={"is_default": True}).status_code == 400

    r = admin.put(f"/api/story/uploads/fonts/{empty['code']}", params={"name": "../내 글씨.TTF"}, content=TTF)
    assert r.status_code == 200, r.text
    first = r.json()
    assert first["format"] == "ttf" and first["file"] == {"name": "내 글씨.TTF", "size": len(TTF)}
    assert first["is_default"] is True  # 처음 올린 서체가 기본이 된다
    assert first["url"].startswith(f"/api/story/fonts/{first['code']}/file?k=")
    fonts_dir = story_settings.story_dir / "fonts"
    old = next(fonts_dir.iterdir())
    assert old.suffix == ".ttf" and "글씨" not in old.name and old.read_bytes() == TTF

    # 글자 범위 요약 (운영자의 브라우저가 알려 준다)
    r = admin.patch(f"/api/story/fonts/{first['code']}", json={"coverage": COVERAGE})
    assert r.json()["coverage"] == COVERAGE
    assert admin.patch(f"/api/story/fonts/{first['code']}", json={"coverage": COVERAGE | {"hangul": 20000}}).status_code == 422

    # 파일을 바꾸면 옛 파일은 지워지고 주소·글자 범위가 바뀐다
    r = admin.put(f"/api/story/uploads/fonts/{first['code']}", content=WOFF2)
    second = r.json()
    assert second["format"] == "woff2" and second["url"] != first["url"] and second["coverage"] is None
    assert second["file"]["name"] == "handwriting.woff2"
    assert not old.exists() and [p.suffix for p in fonts_dir.iterdir()] == [".woff2"]

    # 기본 서체는 하나뿐이다
    other = add_font(admin, "두 번째", OTF, "second.otf")
    assert other["is_default"] is False
    assert admin.patch(f"/api/story/fonts/{other['code']}", json={"is_default": True}).json()["is_default"] is True
    listed = admin.get("/api/story/fonts").json()["fonts"]
    assert [(f["name"], f["is_default"]) for f in listed] == [("두 번째", True), ("내 손글씨", False)]


def test_bad_font_uploads(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    code = admin.post("/api/story/fonts", json={"name": "x"}).json()["code"]
    for data in (b"", b"MZ" + bytes(500), b"wOFF" + bytes(500), b"ttcf" + bytes(500), TTF[:20]):
        r = admin.put(f"/api/story/uploads/fonts/{code}", content=data)
        assert r.status_code == 415 and r.json()["detail"]["code"] == "bad_font"
    r = admin.put(f"/api/story/uploads/fonts/{code}", content=b"\x00\x01\x00\x00" + bytes(posts.FONT_MAX_BYTES))
    assert r.status_code == 413
    assert admin.put("/api/story/uploads/fonts/nope1234", content=TTF).status_code == 404
    assert not (story_settings.story_dir / "fonts").exists() or list((story_settings.story_dir / "fonts").iterdir()) == []
    assert admin.post("/api/story/fonts", json={"name": "   "}).status_code == 400
    assert admin.post("/api/story/fonts", json={"name": "가" * 41}).status_code == 400


def test_font_file_is_public_only_when_a_published_post_uses_it(people: Accounts) -> None:
    admin = people.use(ADMIN)
    font = add_font(admin)
    post = add_post(admin)  # 비공개
    url = font["url"]
    r = admin.get(url)
    assert r.status_code == 200 and r.content == TTF and r.headers["content-type"] == "font/ttf"
    assert r.headers["x-content-type-options"] == "nosniff" and "immutable" in r.headers["cache-control"]
    assert people.use(None).get(url).status_code == 404
    assert people.use(MEMBER).get(url).status_code == 404

    people.use(ADMIN).patch(f"/api/story/posts/{post['code']}", json={"published": True})
    assert people.use(None).get(url).content == TTF
    people.use(ADMIN).patch(f"/api/story/posts/{post['code']}", json={"published": False})
    assert people.use(None).get(url).status_code == 404


def test_font_in_use_cannot_be_deleted(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    font = add_font(admin)
    post = add_post(admin)
    assert admin.get("/api/story/fonts").json()["fonts"][0]["posts"] == 1
    r = admin.delete(f"/api/story/fonts/{font['code']}")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "font_in_use"
    assert admin.delete(f"/api/story/posts/{post['code']}").status_code == 204
    assert admin.delete(f"/api/story/fonts/{font['code']}").status_code == 204
    assert list((story_settings.story_dir / "fonts").iterdir()) == []
    assert admin.get("/api/story/fonts").json() == {"fonts": []}


def test_deleting_the_default_font_promotes_another(people: Accounts) -> None:
    admin = people.use(ADMIN)
    first = add_font(admin, name="볼펜")
    second = add_font(admin, name="연필", data=OTF, file_name="pencil.otf")
    empty = admin.post("/api/story/fonts", json={"name": "파일 없음"}).json()  # 글꼴 파일을 올리지 않은 서체
    assert [f["is_default"] for f in admin.get("/api/story/fonts").json()["fonts"]] == [True, False, False]
    # 기본이 아닌 서체를 지우면 기본은 그대로
    assert admin.delete(f"/api/story/fonts/{empty['code']}").status_code == 204
    assert admin.get("/api/story/fonts").json()["fonts"][0]["code"] == first["code"]
    # 기본 서체를 지우면 남은 서체가 기본이 된다
    assert admin.delete(f"/api/story/fonts/{first['code']}").status_code == 204
    left = admin.get("/api/story/fonts").json()["fonts"]
    assert [(f["code"], f["is_default"]) for f in left] == [(second["code"], True)]
    assert admin.delete(f"/api/story/fonts/{second['code']}").status_code == 204
    assert admin.get("/api/story/fonts").json() == {"fonts": []}


# ── 글 ──


def test_post_needs_a_font(people: Accounts) -> None:
    admin = people.use(ADMIN)
    r = admin.post("/api/story/posts", json={"title": "x", "body": "y"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "no_font"
    add_font(admin)
    assert admin.post("/api/story/posts", json={"title": "x", "body": "y", "font": "nope1234"}).status_code == 404


def test_post_draft_then_publish(people: Accounts) -> None:
    admin = people.use(ADMIN)
    font = add_font(admin)
    assert add_post(admin, seed=1234)["seed"] == 1234  # 미리 본 흔들림 그대로
    post = add_post(admin, paper="letter", text_size="l", jitter=2)
    code = post["code"]
    assert post["published"] is False and post["body"].startswith("안녕하세요.\n") and post["date"] == "2026-12-01"
    assert post["font"] == {"code": font["code"], "name": "내 손글씨", "format": "ttf", "url": font["url"]}
    assert (post["paper"], post["text_size"], post["jitter"]) == ("letter", "l", 2) and 0 <= post["seed"] < 2**31

    listed = admin.get("/api/story/posts").json()
    assert listed["admin"] is True and listed["posts"][0]["code"] == code and len(listed["posts"]) == 2
    assert "body" not in listed["posts"][0] and listed["posts"][0]["excerpt"].startswith("안녕하세요.")
    guest = people.use(None)
    assert guest.get("/api/story/posts").json() == {"posts": [], "admin": False}
    assert guest.get(f"/api/story/posts/{code}").status_code == 404
    assert people.use(MEMBER).get(f"/api/story/posts/{code}").status_code == 404

    r = people.use(ADMIN).patch(f"/api/story/posts/{code}", json={"published": True, "title": "  첫 글 (고침) ", "seed": 7})
    assert r.status_code == 200 and r.json()["published"] is True and r.json()["title"] == "첫 글 (고침)" and r.json()["seed"] == 7
    guest = people.use(None)
    cards = guest.get("/api/story/posts").json()["posts"]
    assert [c["code"] for c in cards] == [code] and "published" not in cards[0] and cards[0]["published_at"]
    shown = guest.get(f"/api/story/posts/{code}").json()
    assert shown["title"] == "첫 글 (고침)" and shown["body"].endswith("글입니다.") and "published" not in shown


def test_post_validation(people: Accounts) -> None:
    admin = people.use(ADMIN)
    add_font(admin)
    ok = {"title": "x", "body": "y"}
    for bad in (
        {"title": "   "},
        {"title": "가" * 101},
        {"body": "  \n "},
        {"body": "가" * 3001},
        {"date": "2026-13-01"},
    ):
        assert admin.post("/api/story/posts", json=ok | bad).status_code == 400, bad
    for bad in ({"paper": "gold"}, {"text_size": "xl"}, {"jitter": 3}, {"jitter": -1}):
        assert admin.post("/api/story/posts", json=ok | bad).status_code == 422, bad
    # 한도까지는 받는다. 제어 문자는 지우고 줄바꿈은 남긴다
    post = add_post(admin, body="가" * 3000)
    assert post["length"] == 3000
    r = admin.patch(f"/api/story/posts/{post['code']}", json={"body": "첫 줄\r\n둘째 줄‮\x07\n\n\n\n넷째 줄  "})
    assert r.json()["body"] == "첫 줄\n둘째 줄\n\n넷째 줄"
    assert admin.patch(f"/api/story/posts/{post['code']}", json={"seed": 2**31}).status_code == 422


def test_post_can_switch_fonts_and_list_order(people: Accounts) -> None:
    admin = people.use(ADMIN)
    first = add_font(admin, "가체")
    second = add_font(admin, "나체", OTF, "b.otf")
    a = add_post(admin, title="가", date="2026-10-01")  # 기본 서체 = 처음 올린 것
    b = add_post(admin, title="나", date="2026-11-01", font=second["code"])
    c = add_post(admin, title="다", date="2026-10-01")
    assert a["font"]["code"] == first["code"] and b["font"]["code"] == second["code"]
    listed = admin.get("/api/story/posts").json()["posts"]
    assert [p["code"] for p in listed] == [b["code"], c["code"], a["code"]]
    assert [p["font"]["name"] for p in listed] == ["나체", "가체", "가체"]
    r = admin.patch(f"/api/story/posts/{a['code']}", json={"font": second["code"]})
    assert r.json()["font"]["format"] == "otf"
    counts = {f["name"]: f["posts"] for f in admin.get("/api/story/fonts").json()["fonts"]}
    assert counts == {"가체": 1, "나체": 2}


def test_account_deletion_keeps_posts_and_fonts(people: Accounts) -> None:
    admin = people.use(ADMIN)
    font = add_font(admin)
    post = add_post(admin, published=True)
    assert admin.delete("/api/account").status_code == 204
    guest = people.use(None)
    assert guest.get(f"/api/story/posts/{post['code']}").status_code == 200
    assert guest.get(font["url"]).status_code == 200
