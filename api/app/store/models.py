"""Store 테이블. db.py 의 Base 를 함께 써서 시작할 때 create_all 로 만든다.

- 기존 users 테이블에는 열을 더하지 않는다. 회원의 Store 정보(표시 이름·약관 동의·차단)는 store_publishers 에 둔다.
- 운영 DB 가 생긴 뒤로는 있는 테이블에 열을 더하지 않는다 (시작할 때 스키마가 다르면 멈춘다, db.ensure_schema).
  새로 받는 값은 새 테이블에 둔다: 소개 자료(store_app_pages) · 플랫폼(store_app_platforms) · 날짜(store_app_dates) · 설치 방식(store_app_installs).
- 상태 값은 문자열이다 (enum 타입 없이 두 DB 에서 똑같이 동작하게).
- 회원이 탈퇴하면 그 회원의 앱·버전·업로드가 함께 지워진다 (외래 키 CASCADE + files.purge_user 가 파일을 지운다).
  신고는 처리 기록으로 남기고 신고자·앱 연결만 끊는다 (SET NULL).
"""

from __future__ import annotations

import secrets
from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, Boolean, Date, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..db import Base, UTCDateTime, utcnow

# 앱 상태: 검토 대기 → 공개 | 반려. 공개한 앱은 운영자가 숨길 수 있다
APP_STATUSES = ("pending", "published", "rejected", "hidden")
# 버전(설치 파일) 상태
RELEASE_STATUSES = ("pending", "published", "rejected")
# 검사 상태: 대기 → 검사 중 → 탐지 없음 | 탐지 | 실패 | 건너뜀(ClamAV 없음)
SCAN_STATUSES = ("queued", "scanning", "clean", "infected", "error", "skipped")
# 업로드: 받는 중 → 분석까지 끝남 → 버전으로 씀
UPLOAD_STATUSES = ("receiving", "ready", "used")
REPORT_STATUSES = ("open", "actioned", "dismissed")

# 앱이 도는 곳 (ADR-0020, 메뉴 Store ▾ 의 순서). 받는 형식은 analyze.PLATFORM_EXTENSIONS.
# 앱 하나는 플랫폼 하나다 (같은 앱의 macOS 판은 앱을 하나 더 올린다)
PLATFORMS: dict[str, str] = {"windows": "Windows", "android": "Android", "macos": "macOS", "linux": "Linux"}
# 플랫폼 기록이 없는 앱 (플랫폼을 나누기 전에 올린 앱은 모두 Windows 다)
DEFAULT_PLATFORM = "windows"

# 설치 방식 (ADR-0035): 앱 화면의 버전 칸이 이 값에 맞는 설치 안내를 보여 준다. 안내문은 웹(lib/store-platforms.ts)에 있다.
# device: 그 기기에서 파일을 열어 설치한다 · adb: PC 에 내려받아 USB 로 이은 Android 기기에 adb install 로 설치한다
INSTALL_METHODS = ("device", "adb")
# 기록이 없는 앱 (설치 방식을 받기 전에 올린 앱)
DEFAULT_INSTALL = "device"
# 플랫폼마다 고를 수 있는 설치 방식 (웹 lib/store-platforms.ts 의 PLATFORM_INSTALLS 와 같아야 한다. store-platforms.test.ts 가 비교한다)
PLATFORM_INSTALLS: dict[str, tuple[str, ...]] = {
    "windows": ("device",),
    "android": ("device", "adb"),
    "macos": ("device",),
    "linux": ("device",),
}

# JohnnyStore 와 같은 분류
CATEGORIES: dict[str, str] = {
    "utility": "유틸리티",
    "productivity": "생산성",
    "developer": "개발 도구",
    "media": "미디어",
    "game": "게임",
    "security": "보안",
    "system": "시스템",
    "other": "기타",
}

# JohnnyStore 와 같은 신고 사유
REPORT_REASONS: dict[str, str] = {
    "malware": "악성코드·유해 프로그램",
    "copyright": "저작권·상표 등 권리 침해",
    "illegal": "불법 프로그램·콘텐츠",
    "privacy": "개인정보 노출",
    "spam": "스팸·허위 정보·사칭",
    "other": "기타",
}

# 짧은 공개 코드 (/store/app/?id=…). 헷갈리는 글자(0 O 1 l I)를 뺐다 (JohnnyStore 와 같다)
CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"


def new_code(length: int = 8) -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(length))


class StorePublisher(Base):
    """회원의 표시 이름과 Store 이용약관 동의 기록.

    표시 이름은 가입할 때(또는 나중에 계정·설정 화면에서) 정한다 (ADR-0033). 그때는 약관에 동의하지 않은 상태로 만든다:
    terms_version 이 빈 값이면 아직 동의하지 않은 회원이고, agreed_at 은 뜻이 없다 (열이 비어 있을 수 없어 만든 시각이 들어간다).
    앱·서비스를 올리려면 지금 판의 약관에 동의해야 한다 (router 의 _ready_publisher).
    """

    __tablename__ = "store_publishers"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(40))
    terms_version: Mapped[str] = mapped_column(String(20))
    agreed_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    blocked_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    blocked_reason: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class StoreApp(Base):
    __tablename__ = "store_apps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    summary: Mapped[str] = mapped_column(String(160), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(20), default="other")
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    # 반려·숨김 사유 (올린 사람에게 보인다)
    status_reason: Mapped[str] = mapped_column(String(300), default="")
    has_icon: Mapped[bool] = mapped_column(Boolean, default=False)
    download_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    published_at: Mapped[datetime | None] = mapped_column(UTCDateTime())

    releases: Mapped[list[StoreRelease]] = relationship(
        back_populates="app",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="StoreRelease.created_at.desc(), StoreRelease.id.desc()",
        lazy="selectin",
    )
    # 소개 자료 (ADR-0013). 없을 수도 있다. 테이블에 열을 더하지 않으려고 따로 둔다
    page: Mapped[StoreAppPage | None] = relationship(cascade="all, delete-orphan", passive_deletes=True, lazy="selectin")
    # 플랫폼 (ADR-0020). 열을 더하면 개발 DB 를 다시 만들어야 해서 따로 둔다. 없으면 Windows
    target: Mapped[StoreAppPlatform | None] = relationship(cascade="all, delete-orphan", passive_deletes=True, lazy="selectin")
    # 날짜 (ADR-0034). 날짜를 받기 전에 올린 앱에는 없다 → 등록한 날 (service.app_date)
    dated: Mapped[StoreAppDate | None] = relationship(cascade="all, delete-orphan", passive_deletes=True, lazy="selectin")
    # 설치 방식 (ADR-0035). 설치 방식을 받기 전에 올린 앱에는 없다 → 기기에서 바로 설치
    installing: Mapped[StoreAppInstall | None] = relationship(cascade="all, delete-orphan", passive_deletes=True, lazy="selectin")

    @property
    def platform(self) -> str:
        return self.target.platform if self.target is not None else DEFAULT_PLATFORM

    @property
    def install(self) -> str:
        """설치 방식. 그 플랫폼에서 고를 수 없는 값이 남아 있으면 기본값으로 읽는다"""
        method = self.installing.method if self.installing is not None else DEFAULT_INSTALL
        return method if method in PLATFORM_INSTALLS.get(self.platform, ()) else DEFAULT_INSTALL


class StoreAppPlatform(Base):
    """앱의 플랫폼 (windows · android · macos · linux, ADR-0020). 앱을 만들 때 정하고 바꾸지 않는다 (버전 파일의 형식이 플랫폼마다 달라서)"""

    __tablename__ = "store_app_platforms"

    app_id: Mapped[int] = mapped_column(ForeignKey("store_apps.id", ondelete="CASCADE"), primary_key=True)
    platform: Mapped[str] = mapped_column(String(16), default=DEFAULT_PLATFORM, index=True)


class StoreAppDate(Base):
    """앱의 날짜 (ADR-0034): 이 앱을 만든·내놓은 날. 올릴 때 받고(처음 값은 올리는 날) 나중에 고칠 수 있다.

    myStory(Life Log)가 공식 앱을 이 날짜에 놓는다. 검토·공개 시각(published_at)과 따로다: 예전에 만든 앱을 오늘 올려도 만든 날에 놓인다.
    """

    __tablename__ = "store_app_dates"

    app_id: Mapped[int] = mapped_column(ForeignKey("store_apps.id", ondelete="CASCADE"), primary_key=True)
    app_date: Mapped[date] = mapped_column(Date)


class StoreAppInstall(Base):
    """앱의 설치 방식 (device · adb, ADR-0035). 올릴 때 고르고 나중에 바꿀 수 있다.

    휴대폰에서 APK 를 바로 열어 설치하면 안 되는 Android 앱(예: 접근성 권한이 '제한된 설정'으로 잠기는 앱)은 adb 로 둔다.
    """

    __tablename__ = "store_app_installs"

    app_id: Mapped[int] = mapped_column(ForeignKey("store_apps.id", ondelete="CASCADE"), primary_key=True)
    method: Mapped[str] = mapped_column(String(16), default=DEFAULT_INSTALL)


class StoreAppPage(Base):
    """앱의 소개 자료 (연관 검색어·기능·사용 방법·질문·링크·그림 모음). 모양은 app/listing.py"""

    __tablename__ = "store_app_pages"

    app_id: Mapped[int] = mapped_column(ForeignKey("store_apps.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # 목록 검색용 (연관 검색어, 소문자)
    search_text: Mapped[str] = mapped_column(String(400), default="")
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class StoreRelease(Base):
    """앱의 한 버전 = 설치 파일 하나. 운영자가 승인해야 내려받을 수 있다."""

    __tablename__ = "store_releases"
    __table_args__ = (UniqueConstraint("app_id", "version", name="uq_store_release_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    app_id: Mapped[int] = mapped_column(ForeignKey("store_apps.id", ondelete="CASCADE"), index=True)
    version: Mapped[str] = mapped_column(String(40))
    notes: Mapped[str] = mapped_column(Text, default="")
    # 내려받을 때 쓰는 이름. 저장은 무작위 키(files/<storage_key>)로 한다
    file_name: Mapped[str] = mapped_column(String(200))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    # 파일이 아직 있는가 (반려·탐지되면 파일을 지우고 기록만 남긴다)
    stored: Mapped[bool] = mapped_column(Boolean, default=True)
    size: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    # exe msi msix zip 7z (Windows) · apk · dmg pkg zip (macOS) · appimage deb rpm tar.gz tar.xz (Linux)
    file_type: Mapped[str] = mapped_column(String(8))
    arch: Mapped[str] = mapped_column(String(12), default="unknown")
    # 서명 블록이 있는가: Authenticode·APK 서명·macOS 코드 서명·패키지 서명 (서명이 유효한지는 확인하지 않는다).
    # dmg·AppImage·tar 는 확인하지 않는다 (meta.signed_known = False)
    signed: Mapped[bool] = mapped_column(Boolean, default=False)
    meta: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    status_reason: Mapped[str] = mapped_column(String(300), default="")
    scan_status: Mapped[str] = mapped_column(String(16), default="queued")
    scan_engine: Mapped[str] = mapped_column(String(80), default="")
    scan_detail: Mapped[str] = mapped_column(String(300), default="")
    scanned_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    download_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime())

    app: Mapped[StoreApp] = relationship(back_populates="releases")


class StoreUpload(Base):
    """조각으로 받는 중이거나, 받아서 분석까지 끝나 앱·버전 등록을 기다리는 파일 (하루 뒤 지운다).

    하루 업로드 횟수 제한은 이 기록으로 센다. 그래서 버전으로 쓴 뒤에도(used) 이틀 동안 남긴다.
    """

    __tablename__ = "store_uploads"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    file_name: Mapped[str] = mapped_column(String(200))
    size: Mapped[int] = mapped_column(BigInteger)
    received: Mapped[int] = mapped_column(BigInteger, default=0)
    status: Mapped[str] = mapped_column(String(16), default="receiving")
    sha256: Mapped[str | None] = mapped_column(String(64))
    analysis: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())


class StoreReport(Base):
    """신고. 앱이나 신고자 계정이 지워져도 처리 기록은 남긴다 (앱 이름·코드를 따로 적어 둔다)."""

    __tablename__ = "store_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    app_id: Mapped[int | None] = mapped_column(ForeignKey("store_apps.id", ondelete="SET NULL"), index=True)
    app_code: Mapped[str] = mapped_column(String(12))
    app_name: Mapped[str] = mapped_column(String(80))
    reason: Mapped[str] = mapped_column(String(16))
    detail: Mapped[str] = mapped_column(Text)
    # 답을 받을 연락처 (선택). 권리자 신고처럼 회원이 아닌 사람도 신고할 수 있다
    contact: Mapped[str] = mapped_column(String(320), default="")
    reporter_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # 요청 횟수 제한용 (IP 를 그대로 저장하지 않는다)
    ip_hash: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)
    note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
