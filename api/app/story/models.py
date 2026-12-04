"""Story 영상·글 테이블. db.py 의 Base 로 create_all 에 함께 들어간다 (새 테이블이라 개발 DB 를 다시 만들지 않는다)."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, UTCDateTime, utcnow

# file: 이 사이트에 올린 영상 파일 | youtube: YouTube 영상 (ID 만 저장)
VIDEO_SOURCES = ("file", "youtube")


class StoryVideo(Base):
    __tablename__ = "story_videos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 주소에 쓰는 코드 (/story/video/watch/?v=<코드>). Store 앱 코드와 같은 모양
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    source: Mapped[str] = mapped_column(String(10))
    youtube_id: Mapped[str | None] = mapped_column(String(11))
    # 영상 파일 (source=file): 저장 키는 무작위라 올린 파일 이름이 경로에 들어가지 않는다 (service.StoryDirs.video_file)
    storage_key: Mapped[str | None] = mapped_column(String(40))
    file_format: Mapped[str | None] = mapped_column(String(8))  # mp4 | webm
    file_name: Mapped[str] = mapped_column(String(200), default="")
    size: Mapped[int] = mapped_column(BigInteger, default=0)
    # 영상 길이(초). MP4 는 올릴 때 파일 머리에서 읽는다. 모르면 비워 둔다
    duration: Mapped[int | None] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(100))
    # 설명 (Markdown 일부, 웹은 SafeMarkdown 으로 그린다. HTML 로 넣지 않는다)
    description: Mapped[str] = mapped_column(Text, default="")
    # 목록 순서를 정하는 날 (만든 날·찍은 날). 같은 날이면 나중에 넣은 것이 앞이다
    video_date: Mapped[date] = mapped_column(Date)
    # false 면 운영자에게만 보인다 (비공개)
    published: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    # 썸네일 (다시 그린 WebP). 없으면 YouTube 는 YouTube 썸네일, 파일은 빈 그림
    has_thumbnail: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    published_at: Mapped[datetime | None] = mapped_column(UTCDateTime())


class StoryUpload(Base):
    """조각으로 받는 중이거나 영상에 붙기를 기다리는 영상 파일 (24시간 뒤 지운다)"""

    __tablename__ = "story_uploads"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    file_name: Mapped[str] = mapped_column(String(200))
    size: Mapped[int] = mapped_column(BigInteger)
    received: Mapped[int] = mapped_column(BigInteger, default=0)
    # receiving → ready (형식 확인) → used (영상에 붙었거나 취소)
    status: Mapped[str] = mapped_column(String(16), default="receiving")
    file_format: Mapped[str | None] = mapped_column(String(8))
    duration: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())


# ── Story 글 (ADR-0024): 운영자의 손글씨 글꼴 파일(서체)과, 그 서체로 보이는 글 ──

# 받는 글꼴 형식 → 내줄 때의 Content-Type (service.FONT_MEDIA_TYPES)
FONT_FORMATS = ("ttf", "otf", "woff2")
# 글을 올려 보이는 종이: plain 무지 | lined 줄노트 | letter 편지지
PAPERS = ("plain", "lined", "letter")
TEXT_SIZES = ("s", "m", "l")
JITTER_MAX = 2  # 글자 흔들림: 0 없음 | 1 조금 | 2 많이


class StoryFont(Base):
    """서체 = 손글씨 글꼴 파일 하나. 파일은 서버에서 풀지 않는다 (앞 4바이트로 형식만 본다)"""

    __tablename__ = "story_fonts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(40))
    # 글꼴 파일. 저장 키는 무작위라 올린 파일 이름이 경로에 들어가지 않는다. 파일을 올리기 전에는 비어 있다
    storage_key: Mapped[str | None] = mapped_column(String(40))
    file_format: Mapped[str | None] = mapped_column(String(8))
    file_name: Mapped[str] = mapped_column(String(200), default="")
    size: Mapped[int] = mapped_column(BigInteger, default=0)
    # 글자 범위 요약 (JSON). 운영자의 브라우저가 글꼴의 cmap 을 읽어 알려 준 값이다 (참고용, 서버는 확인하지 않는다)
    coverage: Mapped[str] = mapped_column(Text, default="")
    # 글을 쓸 때 처음 골라지는 서체 (하나만)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class StoryPost(Base):
    __tablename__ = "story_posts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 주소에 쓰는 코드 (/story/article/read/?p=<코드>)
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(100))
    # 본문: 글자만 (Markdown·HTML 이 아니다). 웹은 글자 노드로만 그린다
    body: Mapped[str] = mapped_column(Text)
    # 이 글을 보이는 서체. 글이 쓰는 서체는 지우지 못한다 (router.delete_font 가 409)
    font_id: Mapped[int] = mapped_column(ForeignKey("story_fonts.id"), index=True)
    paper: Mapped[str] = mapped_column(String(10), default="lined")
    text_size: Mapped[str] = mapped_column(String(2), default="m")
    jitter: Mapped[int] = mapped_column(Integer, default=1)
    # 흔들림의 씨앗 값: 같은 글은 볼 때마다 같은 모양이다
    seed: Mapped[int] = mapped_column(Integer, default=0)
    # 목록 순서를 정하는 날 (쓴 날). 같은 날이면 나중에 넣은 것이 앞이다
    post_date: Mapped[date] = mapped_column(Date)
    published: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    published_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
