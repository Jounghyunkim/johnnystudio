"""Story 영상 API (ADR-0021): 운영자만 영상 파일을 올리거나 YouTube 주소를 넣고 설명을 쓴다. 공개한 영상은 누구나 본다."""

from __future__ import annotations

import json
import struct
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.config import Settings
from app.story import service, youtube
from app.story.models import StoryUpload, StoryVideo
from tests.conftest import FakeMailer, make_client
from tests.test_showroom import png
from tests.test_store import ADMIN, Accounts

YT = "dQw4w9WgXcQ"


@pytest.fixture
def story_settings(settings: Settings, tmp_path: Path) -> Settings:
    return replace(settings, store_dir=tmp_path / "store", story_dir=tmp_path / "story", store_admins=frozenset({ADMIN}), store_clamscan="")


@pytest.fixture
def people(story_settings: Settings, mailer: FakeMailer) -> Iterator[Accounts]:
    for c in make_client(story_settings, mailer):
        yield Accounts(c, mailer)


# ── 견본 영상 ──


def box(kind: bytes, payload: bytes) -> bytes:
    return struct.pack(">I4s", 8 + len(payload), kind) + payload


def mp4(seconds: int = 125, timescale: int = 1000, version: int = 0, moov_last: bool = True, mdat: int = 4096) -> bytes:
    """ftyp · moov(mvhd) · mdat 만 있는 MP4. moov_last 면 mdat 뒤에 moov (휴대폰 녹화 파일처럼)"""
    if version == 1:
        mvhd = box(b"mvhd", bytes([1, 0, 0, 0]) + struct.pack(">QQIQ", 0, 0, timescale, seconds * timescale) + bytes(80))
    else:
        mvhd = box(b"mvhd", bytes([0, 0, 0, 0]) + struct.pack(">IIII", 0, 0, timescale, seconds * timescale) + bytes(80))
    moov = box(b"moov", mvhd + box(b"trak", bytes(16)))
    data = box(b"mdat", bytes(range(256)) * (mdat // 256))
    return box(b"ftyp", b"isom\x00\x00\x02\x00isomiso2mp41") + (data + moov if moov_last else moov + data)


WEBM = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\xf7\x81\x01\x42\xf2\x81\x04\x42\xf3\x81\x08\x42\x82\x84webm\x42\x87\x81\x04\x42\x85\x81\x02" + bytes(2000)


def upload(c: TestClient, data: bytes, name: str = "clip.mp4", chunk: int | None = None) -> dict:
    r = c.post("/api/story/uploads", json={"file_name": name, "size": len(data)})
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    step = chunk or len(data)
    for offset in range(0, len(data), step):
        r = c.put(f"/api/story/uploads/{uid}?offset={offset}", content=data[offset : offset + step], headers={"Content-Type": "application/octet-stream"})
        assert r.status_code == 200, r.text
    r = c.post(f"/api/story/uploads/{uid}/complete")
    assert r.status_code == 200, r.text
    return r.json()


def add_youtube(c: TestClient, url: str = f"https://www.youtube.com/watch?v={YT}&t=42s", **fields) -> dict:  # noqa: ANN003
    body = {"source": "youtube", "youtube": url, "title": "첫 영상", "description": "## 소개\n\n이렇게 만들었습니다.", "date": "2026-11-30"} | fields
    r = c.post("/api/story/videos", json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ── 글자 읽기 (단위) ──


@pytest.mark.parametrize(
    "raw",
    [
        YT,
        f"https://www.youtube.com/watch?v={YT}",
        f"https://youtube.com/watch?feature=share&v={YT}&t=10",
        f"http://m.youtube.com/watch?v={YT}",
        f"https://youtu.be/{YT}?si=abc",
        f"youtu.be/{YT}",
        f"https://www.youtube.com/shorts/{YT}",
        f"https://www.youtube.com/embed/{YT}?rel=0",
        f"https://www.youtube-nocookie.com/embed/{YT}",
        f"https://www.youtube.com/live/{YT}?feature=share",
        f"  https://music.youtube.com/watch?v={YT}  ",
    ],
)
def test_youtube_id_reads_common_urls(raw: str) -> None:
    assert service.youtube_id(raw) == YT


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "abc",
        f"https://evil.example/watch?v={YT}",
        f"https://youtube.com.evil.example/watch?v={YT}",
        "https://www.youtube.com/watch?v=short",
        f"https://www.youtube.com/channel/{YT}",
        f"javascript:alert(1)//{YT}",
        f"ftp://youtu.be/{YT}",
    ],
)
def test_youtube_id_rejects_others(raw: str) -> None:
    assert service.youtube_id(raw) is None


def test_mp4_duration_and_sniff(tmp_path: Path) -> None:
    cases = {
        "v0.mp4": (mp4(125), 125),
        "v1.mp4": (mp4(3725, timescale=600, version=1), 3725),
        "moov-first.mp4": (mp4(7, moov_last=False), 7),
    }
    for name, (data, seconds) in cases.items():
        p = tmp_path / name
        p.write_bytes(data)
        assert service.sniff_video(p) == "mp4"
        assert service.mp4_duration(p) == seconds, name
    # 64비트 크기 상자(largesize) 뒤의 moov 도 찾는다
    big = struct.pack(">I4sQ", 1, b"mdat", 16 + 100) + bytes(100)
    p = tmp_path / "large.mp4"
    p.write_bytes(box(b"ftyp", b"isom\x00\x00\x02\x00") + big + box(b"moov", box(b"mvhd", bytes(4) + struct.pack(">IIII", 0, 0, 10, 50) + bytes(80))))
    assert service.mp4_duration(p) == 5
    # 망가진 상자 크기면 길이를 모른다고 한다 (멈추거나 넘치지 않는다)
    p = tmp_path / "broken.mp4"
    p.write_bytes(box(b"ftyp", b"isom") + struct.pack(">I4s", 3, b"mdat") + bytes(40))
    assert service.mp4_duration(p) is None
    w = tmp_path / "a.webm"
    w.write_bytes(WEBM)
    assert service.sniff_video(w) == "webm"
    t = tmp_path / "a.txt"
    t.write_bytes(b"hello world, this is not a video at all" * 3)
    assert service.sniff_video(t) is None


# ── 권한 ──


def test_only_admin_can_add(people: Accounts) -> None:
    guest = people.use(None)
    assert guest.post("/api/story/uploads", json={"file_name": "a.mp4", "size": 10}).status_code == 401
    assert guest.post("/api/story/videos", json={"source": "youtube", "youtube": YT, "title": "x"}).status_code == 401
    member = people.use("member@example.com")
    for r in (
        member.post("/api/story/uploads", json={"file_name": "a.mp4", "size": 10}),
        member.post("/api/story/videos", json={"source": "youtube", "youtube": YT, "title": "x"}),
    ):
        assert r.status_code == 403 and r.json()["detail"]["code"] == "not_admin"
    v = add_youtube(people.use(ADMIN))
    member = people.use("member@example.com")
    code = v["code"]
    assert member.patch(f"/api/story/videos/{code}", json={"title": "바꿈"}).status_code == 403
    assert member.delete(f"/api/story/videos/{code}").status_code == 403
    assert member.put(f"/api/story/uploads/thumbnails/{code}", content=png()).status_code == 403


# ── YouTube ──


def test_youtube_video_draft_then_publish(people: Accounts) -> None:
    admin = people.use(ADMIN)
    v = add_youtube(admin)
    assert v["source"] == "youtube" and v["youtube_id"] == YT and v["published"] is False and v["file"] is None
    assert v["date"] == "2026-11-30" and v["description"].startswith("## 소개")
    code = v["code"]

    # 비공개 영상은 운영자에게만 있다
    listed = admin.get("/api/story/videos").json()
    assert listed["admin"] is True and [x["code"] for x in listed["videos"]] == [code]
    guest = people.use(None)
    assert guest.get("/api/story/videos").json() == {"videos": [], "admin": False}
    assert guest.get(f"/api/story/videos/{code}").status_code == 404
    assert people.use("member@example.com").get(f"/api/story/videos/{code}").status_code == 404

    assert guest.get("/api/story/count").json() == {"videos": 0}
    r = people.use(ADMIN).patch(f"/api/story/videos/{code}", json={"published": True, "title": "  첫 영상 (고침) "})
    assert r.status_code == 200 and r.json()["published"] is True and r.json()["title"] == "첫 영상 (고침)"
    guest = people.use(None)
    cards = guest.get("/api/story/videos").json()["videos"]
    assert [c["code"] for c in cards] == [code]
    assert "published" not in cards[0] and "file" not in cards[0] and cards[0]["published_at"]
    assert guest.get(f"/api/story/videos/{code}").json()["title"] == "첫 영상 (고침)"
    assert guest.get("/api/story/count").json() == {"videos": 1}
    assert guest.get(f"/api/story/videos/{code}/file").status_code == 404  # YouTube 는 파일이 없다


def test_youtube_errors(people: Accounts) -> None:
    admin = people.use(ADMIN)
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": "https://vimeo.com/123", "title": "x"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "invalid_youtube"
    v = add_youtube(admin)
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": f"https://youtu.be/{YT}", "title": "또"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "duplicate"
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": YT, "title": "   "})
    assert r.status_code == 400
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": "abcdefghijk", "title": "x" * 101})
    assert r.status_code == 400
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": "abcdefghijk", "title": "x", "date": "2026-13-01"})
    assert r.status_code == 400
    r = admin.post("/api/story/videos", json={"source": "youtube", "youtube": "abcdefghijk", "title": "x", "description": "가" * 10001})
    assert r.status_code == 400
    # 같은 영상의 주소를 다시 넣는 것은 괜찮다. 파일 영상에 YouTube 주소는 안 된다
    assert admin.patch(f"/api/story/videos/{v['code']}", json={"youtube": f"https://youtu.be/{YT}"}).status_code == 200
    r = admin.patch(f"/api/story/videos/{v['code']}", json={"upload_id": "0" * 32})
    assert r.status_code == 400


def test_list_order_by_date_then_newest(people: Accounts) -> None:
    admin = people.use(ADMIN)
    a = add_youtube(admin, url="aaaaaaaaaaa", title="가", date="2026-10-01")
    b = add_youtube(admin, url="bbbbbbbbbbb", title="나", date="2026-11-01")
    c = add_youtube(admin, url="ccccccccccc", title="다", date="2026-10-01")
    assert [v["code"] for v in admin.get("/api/story/videos").json()["videos"]] == [b["code"], c["code"], a["code"]]


# ── 영상 파일 ──


def test_file_video_upload_play_and_range(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    data = mp4(125, mdat=64 * 1024)
    up = upload(admin, data, "  내 영상.MP4", chunk=20000)
    assert up["format"] == "mp4" and up["duration"] == 125 and up["file_name"] == "내 영상.MP4"
    r = admin.post("/api/story/videos", json={"source": "file", "upload_id": up["upload_id"], "title": "녹화", "published": False})
    assert r.status_code == 201, r.text
    v = r.json()
    code = v["code"]
    assert v["duration"] == 125 and v["file"] == {"name": "내 영상.MP4", "size": len(data)} and v["format"] == "mp4"
    # 업로드는 한 번만 쓴다
    again = admin.post("/api/story/videos", json={"source": "file", "upload_id": up["upload_id"], "title": "또"})
    assert again.status_code == 404

    assert people.use(None).get(f"/api/story/videos/{code}/file").status_code == 404  # 비공개
    admin = people.use(ADMIN)
    r = admin.get(f"/api/story/videos/{code}/file")
    assert r.status_code == 200 and r.content == data
    assert r.headers["content-type"] == "video/mp4" and r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["content-security-policy"].startswith("sandbox")

    admin.patch(f"/api/story/videos/{code}", json={"published": True})
    guest = people.use(None)
    r = guest.get(f"/api/story/videos/{code}/file", headers={"Range": "bytes=100-199"})
    assert r.status_code == 206 and r.content == data[100:200]
    assert r.headers["content-range"] == f"bytes 100-199/{len(data)}"
    files = list((story_settings.story_dir / "videos").iterdir())
    assert len(files) == 1 and files[0].suffix == ".mp4" and "영상" not in files[0].name


def test_webm_upload_and_duration_from_browser(people: Accounts) -> None:
    admin = people.use(ADMIN)
    up = upload(admin, WEBM, "clip.webm")
    assert up["format"] == "webm" and up["duration"] is None
    v = admin.post("/api/story/videos", json={"source": "file", "upload_id": up["upload_id"], "title": "웹엠", "published": True}).json()
    r = admin.patch(f"/api/story/videos/{v['code']}", json={"duration": 61})
    assert r.json()["duration"] == 61
    r = people.use(None).get(f"/api/story/videos/{v['code']}/file")
    assert r.headers["content-type"] == "video/webm"


def test_bad_uploads(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    r = admin.post("/api/story/uploads", json={"file_name": "movie.avi", "size": 100})
    assert r.status_code == 415
    r = admin.post("/api/story/uploads", json={"file_name": "big.mp4", "size": 2048 * 1024 * 1024 + 1})
    assert r.status_code == 413
    # 확장자는 mp4 인데 내용이 다르면 지운다
    body = b"MZ" + bytes(500)
    r = admin.post("/api/story/uploads", json={"file_name": "fake.mp4", "size": len(body)})
    uid = r.json()["id"]
    admin.put(f"/api/story/uploads/{uid}?offset=0", content=body)
    r = admin.post(f"/api/story/uploads/{uid}/complete")
    assert r.status_code == 415 and r.json()["detail"]["code"] == "bad_file"
    assert not (story_settings.story_dir / "uploads" / f"{uid}.part").exists()
    # WebM 내용을 .mp4 로 올려도 안 된다
    r = admin.post("/api/story/uploads", json={"file_name": "x.mp4", "size": len(WEBM)})
    uid = r.json()["id"]
    admin.put(f"/api/story/uploads/{uid}?offset=0", content=WEBM)
    assert admin.post(f"/api/story/uploads/{uid}/complete").status_code == 415
    # 다 받기 전에는 확인하지 않는다, 위치가 맞지 않는 조각은 받지 않는다
    data = mp4()
    uid = admin.post("/api/story/uploads", json={"file_name": "a.mp4", "size": len(data)}).json()["id"]
    assert admin.put(f"/api/story/uploads/{uid}?offset=5", content=data[:10]).status_code == 409
    admin.put(f"/api/story/uploads/{uid}?offset=0", content=data[:10])
    assert admin.post(f"/api/story/uploads/{uid}/complete").status_code == 409
    assert admin.delete(f"/api/story/uploads/{uid}").status_code == 204
    assert admin.put(f"/api/story/uploads/{uid}?offset=10", content=data[10:20]).status_code == 404
    # 운영자가 아니면 다 올린 업로드도 쓸 수 없다
    up = upload(admin, data)
    member = people.use("member@example.com")
    assert member.post("/api/story/videos", json={"source": "file", "upload_id": up["upload_id"], "title": "x"}).status_code == 403


def test_replace_file_thumbnail_and_delete(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    first = upload(admin, mp4(10))
    v = admin.post("/api/story/videos", json={"source": "file", "upload_id": first["upload_id"], "title": "바꿀 영상", "published": True}).json()
    code = v["code"]
    videos = story_settings.story_dir / "videos"
    old = next(videos.iterdir())

    second = upload(admin, mp4(20))
    r = admin.patch(f"/api/story/videos/{code}", json={"upload_id": second["upload_id"]})
    assert r.status_code == 200 and r.json()["duration"] == 20
    assert not old.exists() and len(list(videos.iterdir())) == 1

    # 썸네일: 다시 그린 WebP 만 내준다
    r = admin.put(f"/api/story/uploads/thumbnails/{code}", content=png(320, 180), headers={"Content-Type": "application/octet-stream"})
    assert r.status_code == 200 and r.json()["has_thumbnail"] is True
    r = people.use(None).get(f"/api/story/videos/{code}/thumbnail")
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp" and r.content[8:12] == b"WEBP"
    admin = people.use(ADMIN)
    assert admin.put(f"/api/story/uploads/thumbnails/{code}", content=b"not an image").status_code == 415
    r = admin.delete(f"/api/story/videos/{code}/thumbnail")
    assert r.json()["has_thumbnail"] is False
    assert people.use(None).get(f"/api/story/videos/{code}/thumbnail").status_code == 404

    admin = people.use(ADMIN)
    admin.put(f"/api/story/uploads/thumbnails/{code}", content=png())
    assert admin.delete(f"/api/story/videos/{code}").status_code == 204
    assert list(videos.iterdir()) == [] and list((story_settings.story_dir / "thumbs").iterdir()) == []
    assert admin.get(f"/api/story/videos/{code}").status_code == 404


def test_accel_redirect_in_production_style(story_settings: Settings, mailer: FakeMailer) -> None:
    for c in make_client(replace(story_settings, story_accel_prefix="/_story_videos/"), mailer):
        people = Accounts(c, mailer)
        admin = people.use(ADMIN)
        up = upload(admin, mp4())
        v = admin.post("/api/story/videos", json={"source": "file", "upload_id": up["upload_id"], "title": "x", "published": True}).json()
        r = people.use(None).get(f"/api/story/videos/{v['code']}/file")
        assert r.status_code == 200 and r.content == b""
        assert r.headers["x-accel-redirect"].startswith("/_story_videos/") and r.headers["x-accel-redirect"].endswith(".mp4")
        assert r.headers["content-type"] == "video/mp4" and r.headers["cache-control"].startswith("private")
        # nginx 일꾼(www-data)이 읽을 수 있어야 한다 (Store 의 files/ 와 같다)
        path = story_settings.story_dir / "videos" / r.headers["x-accel-redirect"].rsplit("/", 1)[1]
        assert path.stat().st_mode & 0o777 == 0o644 and path.parent.stat().st_mode & 0o777 == 0o751


def test_account_deletion_keeps_videos(people: Accounts, story_settings: Settings) -> None:
    admin = people.use(ADMIN)
    v = add_youtube(admin, published=True)
    data = mp4()
    uid = admin.post("/api/story/uploads", json={"file_name": "a.mp4", "size": len(data)}).json()["id"]
    admin.put(f"/api/story/uploads/{uid}?offset=0", content=data[:100])
    part = story_settings.story_dir / "uploads" / f"{uid}.part"
    assert part.exists()
    assert admin.delete("/api/account").status_code == 204
    assert not part.exists()
    assert people.use(None).get(f"/api/story/videos/{v['code']}").status_code == 200
    db = people.client.app.state.db  # type: ignore[attr-defined]
    with db.new_session() as s:
        assert s.scalar(select(StoryVideo)).created_by is None
        assert s.scalar(select(StoryUpload)) is None


# ── YouTube 영상 정보 읽기 (ADR-0023) ──


def watch_page(yid: str = YT, **details) -> bytes:  # noqa: ANN003
    """YouTube 영상 페이지처럼 ytInitialPlayerResponse 가 들어 있는 HTML"""
    player = {
        "playabilityStatus": {"status": "OK", "playableInEmbed": True},
        "videoDetails": {
            "videoId": yid,
            "title": "  겨울 \u202e바다  산책 ",
            "lengthSeconds": "754",
            "keywords": ["바다", "#산책", "바다", "x" * 61, 7],
            "channelId": "UC" + "a" * 22,
            "shortDescription": "겨울 바다를 걸었습니다.\r\n\r\n\r\n\r\n0:00 시작\n1:30 파도\x07\nhttps://example.com/a_b",
            "author": "JohnnyStudio",
        }
        | details,
        "microformat": {"playerMicroformatRenderer": {"publishDate": "2026-11-20T18:30:00-08:00", "ownerProfileUrl": "http://www.youtube.com/@johnny"}},
    }
    other = {"videoDetails": {"videoId": "zzzzzzzzzzz", "title": "다른 영상"}}
    html = f"<html><script>var ytInitialPlayerResponse = {json.dumps(other)};</script>"
    html += f"<script>var ytInitialPlayerResponse = {json.dumps(player)};var meta = 1;</script></html>"
    return html.encode()


OEMBED = json.dumps({"title": "겨울 바다 산책", "author_name": "JohnnyStudio", "author_url": "https://www.youtube.com/@johnny"}).encode()


class FakeYoutube:
    """youtube.http_get 대신: 주소마다 정해 둔 (상태, 본문)을 주고 부른 주소를 적는다"""

    def __init__(self, page: tuple[int, bytes], oembed: tuple[int, bytes] = (404, b"")) -> None:
        self.page, self.oembed, self.calls = page, oembed, []

    def __call__(self, url: str, max_bytes: int) -> tuple[int, bytes]:
        self.calls.append(url)
        assert url.startswith(("https://www.youtube.com/watch?v=", "https://www.youtube.com/oembed?url=")), url
        return self.oembed if "/oembed?" in url else self.page


def test_parse_watch_reads_and_cleans() -> None:
    info = youtube.parse_watch(watch_page().decode(), YT)
    assert info is not None and info.complete
    assert info.title == "겨울 바다 산책"  # 방향 바꾸기 문자를 지우고 공백을 하나로
    assert info.description == "겨울 바다를 걸었습니다.\n\n0:00 시작\n1:30 파도\nhttps://example.com/a_b"
    assert info.published_at == "2026-11-20T18:30:00-08:00" and info.duration == 754
    assert info.channel == "JohnnyStudio" and info.channel_url == "https://www.youtube.com/@johnny"
    assert info.tags == ("바다", "산책") and info.embeddable is True
    # 다른 영상의 정보만 있거나 형식이 바뀐 페이지
    assert youtube.parse_watch(watch_page().decode(), "aaaaaaaaaaa") is None
    assert youtube.parse_watch("<html>ytInitialPlayerResponse = {broken", YT) is None
    assert youtube.parse_watch(watch_page(title="  ").decode(), YT) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("http://www.youtube.com/@jawed", "https://www.youtube.com/@jawed"),
        ("https://www.youtube.com/channel/UC" + "b" * 22 + "/", "https://www.youtube.com/channel/UC" + "b" * 22),
        ("https://evil.example/@jawed", None),
        ("https://www.youtube.com.evil.example/@jawed", None),
        ("https://user@www.youtube.com/@jawed", None),
        ("javascript:alert(1)", None),
        ("https://www.youtube.com/redirect?q=https://evil.example", None),
        (None, None),
    ],
)
def test_channel_url_only_youtube(raw: str | None, expected: str | None) -> None:
    assert youtube._channel_url(raw) == expected  # noqa: SLF001


def test_watch_page_odd_values() -> None:
    page = watch_page(lengthSeconds="0", channelId="nope", keywords="바다", author="")
    info = youtube.parse_watch(page.decode().replace("2026-11-20T18:30:00-08:00", "어제").replace("http://www.youtube.com/@johnny", "https://evil.example/"), YT)
    assert info is not None
    assert (info.duration, info.published_at, info.channel_url, info.tags, info.channel) == (None, None, None, (), "")


def test_youtube_lookup_fills_form(people: Accounts, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeYoutube((200, watch_page()))
    monkeypatch.setattr(youtube, "http_get", fake)
    admin = people.use(ADMIN)
    # 운영자가 넣은 주소가 아니라 영상 ID 로 만든 주소만 연다
    r = admin.post("/api/story/youtube", json={"youtube": f"https://youtu.be/{YT}?si=abc&t=3"})
    assert r.status_code == 200, r.text
    assert fake.calls == [f"https://www.youtube.com/watch?v={YT}"]
    body = r.json()
    assert body["youtube_id"] == YT and body["title"] == "겨울 바다 산책" and body["duration"] == 754
    assert body["tags"] == ["바다", "산책"] and body["complete"] is True and body["existing"] is None
    assert admin.get("/api/story/videos").json()["videos"] == []  # 저장하지 않는다

    # 읽은 길이를 함께 보내면 YouTube 영상에도 길이가 남는다
    v = add_youtube(admin, duration=body["duration"])
    assert v["duration"] == 754
    again = admin.post("/api/story/youtube", json={"youtube": YT}).json()
    assert again["existing"] == {"code": v["code"], "title": "첫 영상"}
    # 다른 영상으로 바꾸면 예전 길이는 지운다 (새 길이를 보내면 그것으로)
    assert admin.patch(f"/api/story/videos/{v['code']}", json={"youtube": "aaaaaaaaaaa"}).json()["duration"] is None
    assert admin.patch(f"/api/story/videos/{v['code']}", json={"youtube": YT, "duration": 60}).json()["duration"] == 60
    assert admin.patch(f"/api/story/videos/{v['code']}", json={"youtube": YT, "title": "그대로"}).json()["duration"] == 60


def test_youtube_lookup_only_admin(people: Accounts, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeYoutube((200, watch_page()))
    monkeypatch.setattr(youtube, "http_get", fake)
    assert people.use(None).post("/api/story/youtube", json={"youtube": YT}).status_code == 401
    r = people.use("member@example.com").post("/api/story/youtube", json={"youtube": YT})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "not_admin"
    r = people.use(ADMIN).post("/api/story/youtube", json={"youtube": "https://vimeo.com/123"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "invalid_youtube"
    assert fake.calls == []  # 운영자가 아니거나 YouTube 주소가 아니면 바깥에 요청하지 않는다


def test_youtube_lookup_falls_back_and_fails(people: Accounts, monkeypatch: pytest.MonkeyPatch) -> None:
    admin = people.use(ADMIN)
    # 영상 페이지의 형식이 바뀌었다 → oEmbed 의 제목·채널만
    fake = FakeYoutube((200, b"<html>consent</html>"), (200, OEMBED))
    monkeypatch.setattr(youtube, "http_get", fake)
    body = admin.post("/api/story/youtube", json={"youtube": YT}).json()
    assert body["title"] == "겨울 바다 산책" and body["channel"] == "JohnnyStudio" and body["complete"] is False
    assert body["description"] == "" and body["published_at"] is None and body["duration"] is None
    assert len(fake.calls) == 2 and "/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D" + YT in fake.calls[1]
    # 없는 영상·비공개 영상
    for oembed_status in (404, 401):
        monkeypatch.setattr(youtube, "http_get", FakeYoutube((200, b"<html></html>"), (oembed_status, b"")))
        r = admin.post("/api/story/youtube", json={"youtube": YT})
        assert r.status_code == 404 and r.json()["detail"]["code"] == "youtube_not_found"
    # YouTube 에 닿지 못했다 (다른 곳으로 보내는 302 도 따라가지 않는다)
    for page, oembed in (((0, b""), (0, b"")), ((302, b""), (500, b"")), ((200, watch_page("zzzzzzzzzzz")), (200, b"not json"))):
        monkeypatch.setattr(youtube, "http_get", FakeYoutube(page, oembed))
        r = admin.post("/api/story/youtube", json={"youtube": YT})
        assert r.status_code == 503 and r.json()["detail"]["code"] == "youtube_unavailable"


def test_http_get_does_not_follow_redirects(monkeypatch: pytest.MonkeyPatch) -> None:
    """3xx 는 따라가지 않는다 (YouTube 가 아닌 곳을 열지 않는다). 닿지 못하면 (0, b"")"""
    handler = youtube._NoRedirect()  # noqa: SLF001
    assert handler.redirect_request(None, None, 302, "Found", {}, "http://169.254.169.254/") is None
    assert youtube.http_get("http://127.0.0.1:9/", 10) == (0, b"")
