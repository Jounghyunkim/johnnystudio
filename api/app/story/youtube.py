"""YouTube 영상 정보 읽기 (ADR-0023): 운영자가 넣는 YouTube 영상의 제목·설명·게시일·길이를 양식에 미리 채운다.

- 요청하는 곳은 www.youtube.com 의 두 주소뿐이다 (영상 페이지, oEmbed). 주소는 확인한 영상 ID 11자로만 만든다
  (운영자가 넣은 주소를 그대로 열지 않는다). 다른 곳으로 보내는 응답(3xx)은 따라가지 않는다.
- 쿠키·계정·API 키 없이 읽는다. 이 사이트나 운영자를 알리는 값을 보내지 않는다.
- 영상 페이지 읽기는 비공식이다. YouTube 가 형식을 바꾸면 못 읽는다. 그때는 oEmbed(공식)의 제목·채널만 주고,
  그것도 안 되면 오류를 낸다 (운영자가 지금까지처럼 직접 쓴다).
- 읽은 값은 저장하지 않는다. 운영자가 양식에서 보고 고친 뒤 '영상 넣기'를 눌러야 저장된다.
"""

from __future__ import annotations

import json
import logging
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from urllib.parse import urlencode, urlsplit

from ..store.service import clean_line, clean_text

log = logging.getLogger("johnnystudio.story")

YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
WATCH_URL = "https://www.youtube.com/watch"
OEMBED_URL = "https://www.youtube.com/oembed"
TIMEOUT = 8  # 초. 두 번 요청해도 nginx 의 /api/ 응답 기한(30초) 안이다
PAGE_MAX_BYTES = 6 * 1024 * 1024  # 영상 페이지는 1~2MB 다
OEMBED_MAX_BYTES = 64 * 1024
DESCRIPTION_MAX = 20000  # YouTube 설명은 5,000자까지다. 넉넉히 자른다
TAGS_MAX = 30
TAG_MAX = 60
DURATION_MAX = 10 * 24 * 3600
# 브라우저와 같은 페이지를 받으려고 흔한 모양으로 둔다 (사이트 이름을 넣지 않는다)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Accept-Language": "ko,en;q=0.8",
}

_PLAYER = re.compile(r"ytInitialPlayerResponse\s*=\s*(?=\{)")
_CHANNEL_ID = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
_CHANNEL_PATH = re.compile(r"^/(?:@[^/\s]{1,100}|channel/UC[A-Za-z0-9_-]{22}|c/[^/\s]{1,100}|user/[^/\s]{1,100})/?$")


@dataclass(frozen=True)
class YoutubeInfo:
    youtube_id: str
    title: str
    # YouTube 에 쓴 설명 그대로 (글자만). Markdown 으로 짜는 일은 웹이 한다 (lib/story-youtube.ts)
    description: str
    # 게시 시각 (ISO 8601, 시간대 포함) 또는 날짜만. 모르면 None
    published_at: str | None
    duration: int | None
    channel: str
    channel_url: str | None
    tags: tuple[str, ...]
    # 다른 사이트에서 재생할 수 있는가 (이 사이트는 youtube-nocookie.com 으로 재생한다). 모르면 None
    embeddable: bool | None
    # 영상 페이지까지 읽었다. False 면 oEmbed 의 제목·채널뿐이다
    complete: bool


class YoutubeError(Exception):
    """code: not_found (없거나 비공개) | unavailable (YouTube 에 닿지 못했거나 읽지 못했다)"""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args: Any, **_kwargs: Any) -> None:
        return None


def http_get(url: str, max_bytes: int) -> tuple[int, bytes]:
    """(상태 코드, 본문). 닿지 못했으면 (0, b""). 3xx 는 따라가지 않고 그 상태 코드를 돌려준다. 테스트는 이 함수를 바꿔 끼운다"""
    opener = urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(urllib.request.Request(url, headers=HEADERS), timeout=TIMEOUT) as res:
            body = res.read(max_bytes + 1)
            return (res.status, body) if len(body) <= max_bytes else (0, b"")
    except urllib.error.HTTPError as e:
        return e.code, b""
    except (OSError, ValueError):  # URLError·시간 초과·TLS 오류는 OSError 다
        return 0, b""


def _text(value: object) -> str:
    return value if isinstance(value, str) else ""


def _channel_url(raw: object) -> str | None:
    """YouTube 채널 주소만 받는다 (https 로 바꿔서). 다른 곳이면 None"""
    try:
        u = urlsplit(_text(raw).strip())
    except ValueError:
        return None
    if u.scheme not in {"http", "https"} or (u.hostname or "").lower() not in {"www.youtube.com", "youtube.com"} or u.port is not None:
        return None
    if u.username is not None or not _CHANNEL_PATH.match(u.path):
        return None
    return f"https://www.youtube.com{u.path.rstrip('/')}"


def _published(raw: object) -> str | None:
    text = _text(raw).strip()
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
            return datetime.fromisoformat(text).date().isoformat()
        at = datetime.fromisoformat(text)
    except ValueError:
        return None
    return at.isoformat() if at.tzinfo is not None else at.date().isoformat()


def _duration(raw: object) -> int | None:
    try:
        seconds = int(raw) if isinstance(raw, (str, int)) and not isinstance(raw, bool) else 0
    except ValueError:
        return None
    return seconds if 0 < seconds <= DURATION_MAX else None


def _tags(raw: object) -> tuple[str, ...]:
    out: list[str] = []
    seen: set[str] = set()
    for item in raw if isinstance(raw, list) else []:
        tag = clean_line(_text(item)).lstrip("#").strip()
        if tag and len(tag) <= TAG_MAX and tag.casefold() not in seen:
            seen.add(tag.casefold())
            out.append(tag)
        if len(out) >= TAGS_MAX:
            break
    return tuple(out)


def _player_response(html: str, yid: str) -> dict[str, Any] | None:
    """영상 페이지 안의 ytInitialPlayerResponse = {...} 중 이 영상의 것"""
    decoder = json.JSONDecoder()
    for m in _PLAYER.finditer(html):
        try:
            data, _end = decoder.raw_decode(html, m.end())
        except (ValueError, RecursionError):
            continue
        details = data.get("videoDetails") if isinstance(data, dict) else None
        if isinstance(details, dict) and details.get("videoId") == yid:
            return data
    return None


def parse_watch(html: str, yid: str) -> YoutubeInfo | None:
    """영상 페이지에서 제목·설명·게시일·길이·채널·태그를 읽는다. 이 영상의 정보가 없으면 None (비공개·지워짐·형식이 바뀜)"""
    data = _player_response(html, yid)
    if data is None:
        return None
    details: dict[str, Any] = data["videoDetails"]
    title = clean_line(_text(details.get("title")))
    if not title:
        return None
    micro = data.get("microformat")
    micro = micro.get("playerMicroformatRenderer") if isinstance(micro, dict) else None
    micro = micro if isinstance(micro, dict) else {}
    playability = data.get("playabilityStatus")
    embeddable = playability.get("playableInEmbed") if isinstance(playability, dict) else None
    channel_id = _text(details.get("channelId"))
    return YoutubeInfo(
        youtube_id=yid,
        title=title,
        description=clean_text(_text(details.get("shortDescription")))[:DESCRIPTION_MAX],
        published_at=_published(micro.get("publishDate")) or _published(micro.get("uploadDate")),
        duration=_duration(details.get("lengthSeconds")),
        channel=clean_line(_text(details.get("author")) or _text(micro.get("ownerChannelName"))),
        channel_url=_channel_url(micro.get("ownerProfileUrl"))
        or (f"https://www.youtube.com/channel/{channel_id}" if _CHANNEL_ID.match(channel_id) else None),
        tags=_tags(details.get("keywords")),
        embeddable=embeddable if isinstance(embeddable, bool) else None,
        complete=True,
    )


def parse_oembed(body: bytes, yid: str) -> YoutubeInfo | None:
    """oEmbed 응답(공식): 제목과 채널만 있다"""
    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        return None
    title = clean_line(_text(data.get("title"))) if isinstance(data, dict) else ""
    if not title:
        return None
    return YoutubeInfo(
        youtube_id=yid,
        title=title,
        description="",
        published_at=None,
        duration=None,
        channel=clean_line(_text(data.get("author_name"))),
        channel_url=_channel_url(data.get("author_url")),
        tags=(),
        embeddable=True,  # oEmbed 는 퍼갈 수 있는 영상에만 답한다
        complete=False,
    )


def lookup(yid: str) -> YoutubeInfo:
    """영상 페이지 → (못 읽으면) oEmbed. 둘 다 안 되면 YoutubeError"""
    if not YOUTUBE_ID.match(yid):
        raise YoutubeError("not_found")
    watch = f"{WATCH_URL}?{urlencode({'v': yid})}"
    status, body = http_get(watch, PAGE_MAX_BYTES)
    if status == 200:
        info = parse_watch(body.decode("utf-8", "replace"), yid)
        if info is not None:
            return info
    o_status, o_body = http_get(f"{OEMBED_URL}?{urlencode({'url': watch, 'format': 'json'})}", OEMBED_MAX_BYTES)
    if o_status == 200:
        info = parse_oembed(o_body, yid)
        if info is not None:
            log.warning("YouTube 영상 페이지를 읽지 못해 oEmbed 만 썼다 (페이지 상태 %s)", status)
            return info
    log.warning("YouTube 영상 정보를 읽지 못했다 (페이지 상태 %s, oEmbed 상태 %s)", status, o_status)
    # oEmbed: 400·404 는 없는 영상, 401·403 은 비공개이거나 퍼가기를 막은 영상
    raise YoutubeError("not_found" if o_status in {400, 401, 403, 404} else "unavailable")
