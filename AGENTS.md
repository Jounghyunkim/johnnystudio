# AGENTS.md — JohnnyStudio AI 작업 가이드

> 이 저장소에서 일하는 **모든 AI 코딩 도구**(Claude Code, Codex, Gemini, Cursor 등)의 공통 규칙이다.
> Claude Code 는 `CLAUDE.md` 가 이 파일을 불러온다. 규칙을 바꿀 때는 **이 파일만** 고친다. ([ADR-0003](docs/04_architecture/adr/0003-ai-collaboration-docs.md))
>
> **Last Updated**: 2026-12-16

## 1. 프로젝트 요약

JohnnyStudio 의 **포털(허브) 웹사이트**다. 정현 님이 만든 모든 것(소프트웨어·영상·사진·글·하드웨어)을 한곳에 모아 보여 주고,
바로 써 보게 하고, 함께 일하는 셀프 호스팅 스튜디오의 관문이다.

- **현재 단계**: Phase 1(공개 허브) 구현 완료. Phase 2 의 회원 가입·로그인(매직 링크, `api/`)을 구현했다. 가입할 때 이메일 인증 뒤 **표시 이름과 비밀번호**를 정한다 (표시 이름은 Store 이용약관 동의와 따로다, 2026-12-05, [ADR-0033](docs/04_architecture/adr/0033-display-name-at-signup.md) 제안됨).
  작품 등록·관리는 개발 서버 전용 관리 화면(`/admin/`)과 CLI 로 한다 (2026-11-09).
  회원이 앱을 올리고 운영자가 승인하면 공개되는 **Store**(`/store/`)와, 회원 웹 서비스를 소개하는 **Showroom**(`/showroom/`)을 만들었다. 메뉴는 About 오른쪽 구분선 뒤에 있다 (2026-11-24, [ADR-0012](docs/04_architecture/adr/0012-member-store.md) 채택됨).
  **헤더는 `Library · myStory · Work with me · About | Store · Showroom`** 이다 (펼치는 메뉴가 없다, [ADR-0032](docs/04_architecture/adr/0032-mystory-store-direct.md) 채택됨). **myStory 는 Life Log 의 화면 이름**이다 (전에는 'History'. 메뉴·페이지 제목·안내 문구만 바꿨다. 주소는 `/history/` 이고 옛 주소 `/log/` 는 넘겨 주는 페이지다 ([ADR-0030](docs/04_architecture/adr/0030-history-url.md)). 원칙 이름 `Digital Twin & Life Log`, 코드·API·문서의 기능 이름 'Life Log' 는 그대로. 이름은 `lib/nav.ts` 의 `HISTORY_NAV`, 2026-12-05, [ADR-0028](docs/04_architecture/adr/0028-library-first-history.md) 채택됨). Library 는 펼치지 않고 바로 `/library/` 로 가고, Blog·영상·사진·글·하드웨어(주소는 `/story/…` 그대로)는 Library 페이지 머리글의 탭과 바닥글에 있다. 현재 위치는 `Library › 영상` 이다 (`lib/nav.ts` 의 `libraryNav`·`LIBRARY_CRUMB`, 2026-12-05, [ADR-0027](docs/04_architecture/adr/0027-library-life-log-top-menu.md) 채택됨).
  Store·Showroom 게시물의 **소개 자료**(기능·그림 모음·사용 방법·질문·만든 이·지원 정보, Microsoft Store 와 같은 한도)와 AI 프롬프트 복사·md/zip 불러오기를 만들었다 (2026-11-25, [ADR-0013](docs/04_architecture/adr/0013-listing-kit.md) 채택됨).
  소개 자료에 **YouTube Shorts 주소**가 있으면 Store·Showroom 상세 화면의 오른쪽 패널에서 바로 재생하는 카드가 보인다 (없으면 그리지 않는다, 2026-12-16, [ADR-0037](docs/04_architecture/adr/0037-listing-shorts-card.md) 제안됨).
  Store 는 **전체 앱 · Windows · Android · Mac · Linux 앱**(`/store/<플랫폼>/`)으로 나뉘고 (메뉴의 Store 는 펼치지 않고 바로 `/store/` '전체 앱'으로 가고, 플랫폼은 그 페이지 머리글의 탭이다, ADR-0032), 앱마다 플랫폼 하나를 정해 그 형식의 파일을 올린다 (2026-11-30, [ADR-0020](docs/04_architecture/adr/0020-store-platforms.md) 채택됨).
  **Story › 영상**(`/story/video/`)은 운영자가 사이트 화면에서 영상 파일을 올리거나 YouTube 주소를 넣고 영상마다 설명을 쓰는 곳이다. API·DB 에 두고 영상 파일은 nginx 가 X-Accel 로 내준다 (2026-12-01, [ADR-0021](docs/04_architecture/adr/0021-story-videos-in-api.md) 채택됨).
  YouTube 주소를 넣으면 API 가 YouTube 에서 제목·설명·게시일·길이를 읽어 양식을 미리 채운다 (2026-12-03, [ADR-0023](docs/04_architecture/adr/0023-youtube-autofill.md) 채택됨).
  **Story › 글**(`/story/article/`)은 운영자가 사이트 화면에서 쓴 글이 운영자의 손글씨로 보이는 곳이다. 손글씨로 만든 글꼴 파일(서체)을 올리면 글은 글자 그대로 저장되고 보는 사람의 브라우저가 그 글꼴로 그린다. 서버에 모델·그림 처리가 없다 (2026-12-04, [ADR-0024](docs/04_architecture/adr/0024-story-posts-handwriting-font.md) 채택됨).
  **Library 는 Store·Showroom 에서 운영자 계정이 올린 '공식' 앱·서비스를 모아 보는 곳**이다. 카드를 누르면 Store 앱·Showroom 서비스 화면으로 가고, 따로 설명 페이지를 두지 않는다 (2026-11-27, [ADR-0015](docs/04_architecture/adr/0015-library-as-official-view.md) 채택됨).
  **Life Log 의 부모 노드**: 운영자가 Life Log 화면에서 기록마다 부모 노드를 고르면 "OOO에서 갈라진 브랜치"로 이어진다 (API 의 관계 표 하나, 기본은 루트, 2026-12-04, [ADR-0025](docs/04_architecture/adr/0025-life-log-parent-nodes.md) 채택됨). **Library 에 공개한 Story 영상도 보인다** (2026-12-04, [ADR-0026](docs/04_architecture/adr/0026-library-includes-story-videos.md) 채택됨).
  **사이트 화면에서 넣는 게시물(영상·글·Store 앱·Showroom 서비스)은 모두 날짜를 받는다.** 날짜 칸의 처음 값은 등록하는 날이고 나중에 고칠 수 있다. myStory 가 그 날짜에 놓는다: 작품 파일과 이어진 앱·서비스는 Store·Showroom 화면에서 날짜를 정했을 때만 작품 파일의 날짜 대신 쓴다 (2026-12-07, [ADR-0034](docs/04_architecture/adr/0034-post-dates.md) 제안됨).
  **Store 앱마다 설치 방식을 고른다** (`device` 기본 · `adb` 는 Android 앱만). `adb` 면 앱 화면의 버전 칸이 'PC에서 adb로 설치' 순서와 명령을 보인다 (YouSkiper 처럼 휴대폰에서 바로 설치하면 안 되는 앱, 2026-12-07, [ADR-0035](docs/04_architecture/adr/0035-app-install-method.md) 채택됨).
  **공개 주소 `johnnystudio.net` 은 출시 빌드를 내보낸다 (2026-12-05 사용자가 설치: nginx 443 → 8081, 운영 API 8082·PostgreSQL, ClamAV, 백업 타이머). 저장소를 고친 것은 `./deploy/deploy.sh` 를 돌려야 방문자에게 보인다** (사용자가 요청했을 때만). `deploy.sh` 는 회원 API 를 다시 시작한 뒤 웹을 배포한다 (`backend`·`frontend` 로 따로도 한다, 2026-12-09, [ADR-0036](docs/04_architecture/adr/0036-deploy-backend-frontend.md) 채택됨). 사이트 화면에서 넣은 것(Store·Showroom·영상·글)은 운영 DB 에 있다: 개발 DB(`api/data/dev.sqlite3`)를 고쳐도 운영에는 반영되지 않는다. 설치 순서는 [deploy/README.md](deploy/README.md) §0 (직접 공개, [ADR-0029](docs/04_architecture/adr/0029-direct-public-route.md)).
  **빌드할 때 공개 목록(공식 앱·서비스·영상·부모 노드)을 API 에서 읽어 홈·Library·myStory 의 HTML 에 넣는다** (2026-12-05, [ADR-0031](docs/04_architecture/adr/0031-build-snapshot.md)). 홈은 여섯 구역이다 (히어로 → 대표 작품 → 이렇게 쓰세요 → 최근 기록 → 자주 묻는 질문 → 마지막 안내).
  **검색 차단은 풀었다** (`SITE_INDEXABLE = true`, 2026-12-08. 배포해야 보인다). 남은 일은 실제 콘텐츠(Work with me 의 서비스 목록, myStory 의 실제 날짜·만든 이유)와 출시 체크리스트의 나머지(Search Console 확인·사이트맵 제출)다. 진행 상황은 [docs/ROADMAP.md](docs/ROADMAP.md).
- **기획의 기준**: [docs/ideation.md](docs/ideation.md) v2 (네 구역·원칙·리스크·단계 계획)와 [docs/01_vision/PHILOSOPHY.md](docs/01_vision/PHILOSOPHY.md) 초안 v1.
  둘 다 사용자 확인 전이다. 기획안이 ADR 과 다르면 ADR 이 우선한다. 바꾸려면 새 ADR 을 쓴다.
- **콘텐츠를 지어내지 않는다.** 작품 정보·서비스·연락처·운영자 소개는 사용자가 준 사실만 쓴다. 모르는 곳은 `draft: true` 와 `TODO(content)` 로 남긴다.

## 2. 작업 시작 전에 읽을 것 (순서대로)

1. [docs/ROADMAP.md](docs/ROADMAP.md): 지금 어느 단계인지, 다음에 할 일이 무엇인지
2. `dev_history/` 에서 가장 최근 파일 1~2개: 직전 세션에서 한 일과 남은 일
3. 작업과 관련된 문서: [docs/README.md](docs/README.md) 의 목록에서 찾는다

## 3. 디렉터리 지도

| 경로 | 용도 |
|---|---|
| `web/` | **Next.js 앱.** `src/app` 페이지, `src/components` 화면 조각(`viewers/` 유형별 뷰어, `auth/` 로그인·계정, `admin/` 작품 관리, `store/` 회원 Store, `showroom/` 회원 웹 서비스, `story/` Story 영상·글(손글씨), `listing/` 소개 자료 보기·편집·AI 키트, `settings/` 설정 화면), `src/lib` 스키마·콘텐츠 읽기·로직(`admin/` 작품 관리 서버·파일 쓰기), `scripts/inject-csp.mjs`, `scripts/admin/` 관리 CLI, `public/` 이미지 |
| `api/` | **회원·Store·Showroom API (FastAPI, Python 3.14, uv).** `app/` 엔드포인트·DB·메일·설정, `app/store/` Store(업로드·분석·ClamAV·검토), `app/showroom/` Showroom(회원 웹 서비스 소개), `app/story/` Story 영상(운영자가 올린 영상 파일·YouTube, ADR-0021. `youtube.py` YouTube 정보 읽기, ADR-0023. `posts.py` 손글씨 서체·글, ADR-0024), `app/listing.py` 소개 자료(항목·한도·그림 모음), `app/site.py` 설정 화면(운영자 현황·회원 목록·캐시 지우기), `app/import_official.py` 공식 앱·서비스를 DB 로 옮기기(ADR-0014), `app/bookmarks.py` 회원 즐겨찾기(ADR-0017), `app/lifelog.py` Life Log 의 부모 노드(ADR-0025), `tests/` pytest. 구조: [ADR-0007](docs/04_architecture/adr/0007-magic-link-auth-api.md), [ADR-0012](docs/04_architecture/adr/0012-member-store.md) |
| `content/` | **콘텐츠 원본.** `assets/<slug>.md`(작품), `lifelog.yaml`, `profile.yaml`, `pages/<slug>.md`(개인정보처리방침 등). 형식: `web/src/lib/schema.ts` |
| `docs/` | 기획·설계 문서. "지금 어떻게 되어 있나"를 쓴다 (항상 최신으로 고쳐 쓴다) |
| `docs/04_architecture/adr/` | 결정 기록(ADR). "왜 이렇게 정했나"를 쓴다 |
| `dev_history/` | 세션별 작업 로그. "언제 무엇을 했나"를 쓴다 (쓰고 나면 고치지 않는다) |
| `deploy/` | 배포·롤백·백업 스크립트, nginx(8081 사이트 `johnnystudio.conf`, 바깥 443 `johnnystudio-front.conf`, 개발 서버 가드)·cloudflared·systemd 설정 템플릿, `api.env.example`, 배포 가이드 |
| `scripts/` | 개발 도구 (미리보기, 검사, 파일 메타, `_admin.sh` 관리 서버 실행, `copy-dev-data.sh` 개발 DB·파일을 운영으로, `make_og_image.py` 공유 그림·favicon 만들기) |
| `.github/workflows/` | CI: push·PR 마다 `scripts/check.sh` |
| `.local/` | (git 제외) 작품 관리 도구의 로컬 상태: 관리 토큰, 다운로드 파일 임시 보관, 휴지통 |
| `.claude/commands/` | Claude Code 슬래시 명령 (`/worklog`, `/adr`) |

## 4. 명령어

Node.js 는 `~/.local/bin/node` (v26 LTS) 다. 의존성은 `npm --prefix web ci` 로 설치한다.
Python 은 시스템 3.14, 패키지 관리는 `uv` 다. API 의존성은 `uv sync --frozen --directory api` (스크립트가 알아서 한다).

```bash
./scripts/dev.sh        # 개발 미리보기 (초안 포함) → http://localhost:3000, 회원 API 127.0.0.1:3001 (로그인 메일은 터미널에)
                        # 작품 관리 화면 /admin/ (관리 서버 127.0.0.1:3002, 터미널의 #k=<토큰> 주소로 연다)
                        # 다른 기기에서: HOST=0.0.0.0 / 인터넷에서(잠깐만): PUBLIC_URL=http://주소:3000 (주소 처리는 dev.sh 머리말)
./scripts/preview.sh    # 출시 빌드 미리보기 (초안 제외, CSP 헤더 + /api/) → http://127.0.0.1:8080
./scripts/check.sh      # 커밋·배포 전 검사: 타입 → 린트 → 테스트 → API 테스트 → 출시 빌드 → 빌드 결과(CSP 해시) → 셸 → CRLF
                        # --static: 빌드 없이 하는 검사만 / --build-only: 출시 빌드와 빌드 결과만 (deploy.sh 가 그 사이에 API 를 다시 시작한다)
JOHNNYSTUDIO_SNAPSHOT_API=http://127.0.0.1:3001 npm --prefix web run build   # 공개 목록 스냅샷을 넣어 빌드 (ADR-0031. 값이 없으면 스냅샷 없이 빌드. deploy.sh 는 운영 API 에서 읽는다)
./scripts/copy-dev-data.sh [--dry-run]   # 개발 DB·올린 파일을 운영으로 (1회, 운영 DB 가 비어 있을 때만. deploy/README §3-11)
./deploy/backup.sh [--list]   # 운영 DB 덤프 + 올린 파일 사본 (deploy/README §3-12)
./scripts/import-official.sh [--dry-run] [--fix-files]   # 공식 앱·서비스(작품 파일)를 Store·Showroom DB 로 옮기고 작품 파일에 코드를 적는다 (ADR-0014)
(cd api && uv run pytest)   # API 테스트만
./scripts/file-meta.sh <파일> <slug>   # 다운로드 파일의 size·sha256 YAML
npm --prefix web run admin -- list|check [slug]|new <slug> --type … --title …|publish <slug>|unpublish <slug>   # 작품 관리 CLI
./deploy/deploy.sh [all|backend|frontend]   # 배포: 사용자가 요청했을 때만 실행 (ADR-0036)
                        # (없음)·all: 검사 → 회원 API 다시 시작 → 출시 빌드 → 새 릴리스 / backend: API 테스트 → API 시작·다시 시작 / frontend: 웹만
                        # all·backend 는 sudo 비밀번호를 터미널에서 받는다: AI 도구는 frontend 만 돌리고, 나머지는 사용자에게 안내한다
./deploy/rollback.sh    # 되돌리기: 사용자가 요청했을 때만 실행
```

## 5. 기술 규칙

### 스택 ([ADR-0004](docs/04_architecture/adr/0004-nextjs-static-export.md))

- Next.js 16 App Router + TypeScript(strict) + Tailwind CSS 4. **웹은 정적 내보내기**(`output: "export"`)다.
  서버가 필요한 기능(API 라우트, 미들웨어, ISR, `next/image` 최적화, `cookies()`·`headers()`)은 쓰지 않는다.
- 서버가 필요한 일(회원·인증, Store·Showroom)은 **`api/` 의 FastAPI 만** 맡는다 (인증 단일 권위). 웹은 같은 출처의 `/api/` 를 `fetch` 로 부른다 ([ADR-0007](docs/04_architecture/adr/0007-magic-link-auth-api.md)).
- **운영 DB 가 있다: 있는 테이블에 열을 더하지 않는다** (API 가 시작할 때 스키마가 다르면 멈춘다, `api/app/db.py`. 마이그레이션 도구는 아직 없다). 새로 받는 값은 새 테이블에 둔다 (`store_app_platforms`·`store_app_dates`·`store_app_installs` 처럼. 새 테이블은 API 를 다시 시작하면 생긴다). 탈퇴 정리(`purge_user`)에 그 테이블을 더한다.
- Python 의존성도 정확한 버전으로 고정한다. `api/pyproject.toml` 의 `exclude-newer` 가 "2주 이상" 규칙을 지킨다.
- 새 의존성은 꼭 필요할 때만 들인다. **정확한 버전으로 고정**하고, **나온 지 2주 이상 된 버전 중 최신**을 고른다. 추가한 이유는 dev_history 에 쓴다.
- Next.js 사용 통계는 끈다 (`NEXT_TELEMETRY_DISABLED=1`, 스크립트에 이미 들어 있다).

### 렌더링

- **서버 컴포넌트가 기본**이다. `"use client"` 는 상호작용(검색·필터, 즐겨찾기, 영상, 사진 확대, 복사, 메뉴)에만 쓴다.
- **콘텐츠는 빌드된 HTML 에 들어 있어야 한다.** 클라이언트에서 콘텐츠를 불러오지 않는다. 예외는 **Store·Showroom 의 회원 앱·서비스**, **Library·Life Log 의 공식 목록**, **Story 영상·글**뿐이다 (빌드 없이 바뀌므로 `/api/store/`·`/api/showroom/`·`/api/story/` 에서 읽는다, ADR-0012·ADR-0021·ADR-0024). Library 는 빌드된 카드(작품 파일)를 브라우저에서 공식 목록(`?official=true`)에 맞춘다 (`lib/library.ts`, ADR-0015). 공개한 Story 영상도 Library 의 '영상' 칸에 더한다 (영상 화면과 같은 목록·캐시, ADR-0026). 홈의 작품 개수('공개 작품'·'다루는 작품')도 같은 목록을 센다 (`components/use-official-assets.ts`, 두 화면의 개수가 같아야 한다. 영상 수를 따로 더하지 않는다).
  Life Log(페이지·홈의 '기록'·'최근 기록')는 빌드된 기록에 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스와 공개한 Story 영상을 더한다 (`lib/life-log.ts`·`components/life-log-timeline.tsx`, [ADR-0022](docs/04_architecture/adr/0022-life-log-official-apps.md)).
  앱·서비스가 놓이는 날은 API 가 주는 `date` 다 (올린 사람이 정한 날, 없으면 등록한 날. 처음 공개한 시각 `published_at` 이 아니다). 작품 파일과 이어진 것은 `date_set` 일 때만 작품 줄의 날짜를 바꾼다 (`applyPostDates`, Library 카드는 `lib/library.ts` 의 `chosenDate`, ADR-0034).
  같은 이름의 작품은 먼저 공개한 유형이 본줄, 다른 유형(웹 서비스 → 안드로이드 앱 등)은 브랜치로 그린다 (`lib/timeline-graph.ts`). 한 줄로 합치지 않는다.
  운영자가 고른 부모 노드(`/api/lifelog/links`, ADR-0025)가 있으면 그 부모에서 갈라진 브랜치에 놓는다 (같은 부모끼리 브랜치 하나, 고른 부모가 유형 브랜치보다 먼저, 받지 못하면 모두 루트). 기록의 이름표(`TimelineItem.id`)는 `lib/timeline-graph.ts` 의 `…NodeId` 와 API `app/lifelog.py` 의 `KEY_PATTERN` 을 함께 고친다.
  작품 링크는 `AssetSummary.href`(`lib/hrefs.ts` 의 `assetHref`)를 쓰고 `/library/<slug>/` 를 직접 만들지 않는다. 정적 내보내기에서 `useSearchParams` 를 쓰지 않는다
  (`lib/use-location-search.ts` 를 쓴다).
  **빌드 스냅샷** (ADR-0031): 홈·Library·myStory 는 `getOfficialSnapshot()`(`lib/content.ts`)을 `OfficialSnapshotProvider`(`components/use-official-assets.ts`)로 넘기고, 목록 훅은 API 응답이 오기 전까지 그 값을 쓴다 (HTML 과 첫 화면이 같다). 스냅샷은 로그인 없이 읽는 공개 목록만 담고 git 에 넣지 않는다 (`web/.snapshot/`). 새 공개 목록을 화면에 더하면 `web/scripts/snapshot-official.mjs`·`lib/types.ts` 의 `OfficialSnapshot` 도 함께 고친다.
  빈 유형(작품이 없는 영상·사진·글·하드웨어)의 탭·바닥글 링크·홈의 유형 줄은 방문자에게 숨긴다 (`getEmptyStoryKinds()`, `lib/nav.ts` 의 `visibleTabs`. 운영자에게는 보인다).
- `"use client"` 파일에서 **값**(배열·객체)을 내보내 서버 컴포넌트에서 쓰지 않는다. 공유할 값은 `src/lib/` 에 둔다.
- `src/lib/content.ts` 는 서버 전용(fs)이다. 클라이언트 컴포넌트에는 `AssetSummary` 같은 가벼운 타입만 넘긴다.
- 클라이언트 컴포넌트는 `src/lib/schema.ts` 에서 **값**을 가져오지 않는다 (zod 가 번들에 들어가고 CSP 위반이 기록된다). 필요한 상수는 `lib/asset-types.ts` 처럼 zod 없는 파일에 둔다.
- **개발 전용 페이지**는 `page.dev.tsx` 로 만든다 (개발 서버에서만 페이지가 되고 출시 빌드에는 없다). 공개 페이지에서 `components/admin`·`lib/admin/{store,server}` 를 가져오지 않는다. 새 개발 전용 경로는 `check_site.py` 의 `DEV_ONLY_PATHS` 에 더한다.
  공개 페이지에서 작품 관리 서버를 불러야 하면(예: Store·Showroom 공식 카드의 작품 지우기) `lib/admin/client` 만 쓰고, `process.env.NODE_ENV !== "production"` 일 때만 그린다 (`components/store/official-delete.tsx`).
- `src/lib` 은 관리 서버가 Node 로 빌드 없이 실행한다. **enum·namespace·생성자 매개변수 속성**(`constructor(readonly x)`)을 쓰지 않는다.
- 로그인 상태는 `lib/auth.ts` 의 `useSession()` 으로만 읽는다. 빌드된 HTML 에는 로그인 상태가 없다.
- 브라우저 저장소(localStorage)는 `try/catch` 로 감싸고 `useSyncExternalStore` 로 읽는다. `useEffect` 안에서 `setState` 하지 않는다 (React Hooks 린트 규칙).

### 콘텐츠 ([ADR-0005](docs/04_architecture/adr/0005-file-based-content.md), [CONTENT_GUIDE](docs/02_planning/CONTENT_GUIDE.md))

- 콘텐츠를 컴포넌트 안에 하드코딩하지 않는다. 작품은 `content/assets/`, 문구는 `content/profile.yaml` 에 둔다.
- 작품을 만들거나 공개할 때는 작품 관리 CLI(`npm --prefix web run admin -- new|check|publish`)를 쓰면 스키마·완성도 검사를 함께 거친다 ([ADR-0009](docs/04_architecture/adr/0009-local-portfolio-manager.md)).
- 스키마를 바꾸면 `schema.ts` → `missingFields()` → `lib/admin/fields.ts`(유형별 필드·키 순서, 관리 화면 입력) → CONTENT_GUIDE → 테스트를 함께 고친다. 필드 목록이 어긋나면 `fields.test.ts` 가 실패한다.
- 큰 파일(exe·zip)은 git 에 넣지 않는다. `/opt/johnnystudio/files/<slug>/` 에 두고 `/files/…` 로 가리킨다.
- 출시 전에 채워야 할 곳에는 `TODO(content)` · `TODO(design)` · `TODO(launch)` 를 남긴다.

### 스타일

- 색·글꼴은 `web/src/app/globals.css` 의 `@theme` 토큰만 쓴다 (`bg-canvas`, `text-fg-muted`, `border-line`, `text-accent` …). 컴포넌트에 `#hex` 를 쓰지 않는다.
  유형별 색 포인트는 `src/lib/type-style.ts` 에만 둔다.
- 테마는 어두운 테마(기본)와 밝은 테마 두 가지다. 토큰은 두 테마 값을 다 갖고 있다. 토큰을 안 거치는 색(Tailwind 팔레트, `shadow-black/…`)을 쓰면
  반드시 `light:` 짝을 단다 (예: `text-emerald-300 light:text-emerald-700`). 흰색 그림은 `light:invert`. 두 테마 모두 대비 AA 를 지킨다 ([DESIGN_SYSTEM](docs/03_design/DESIGN_SYSTEM.md)).
- **인라인 스타일(`style=`)과 `<style>` 블록을 쓰지 않는다.** CSP 가 `style-src 'self'` 다. `scripts/check_site.py` 가 검사한다.
- 오류 문구·되돌릴 수 없는 동작에만 `danger` 토큰을 쓴다.
- 화면 문구는 한국어로 쓰고, 영어 단어 뒤 조사는 붙여 쓴다 ("JohnnyStudio의"). 문서는 기존 관례(띄어 씀)를 따른다.

### 보안·외부 리소스

- 외부 CDN·트래커·외부 이미지 금지. 예외는 CSP 에 허용한 YouTube 썸네일(`i.ytimg.com`)과 재생(`youtube-nocookie.com`)뿐이다.
  새 외부 출처가 필요하면 ADR 을 쓰고 `deploy/nginx/johnnystudio.conf` 의 CSP 와 `check_site.py` 허용 목록을 함께 고친다.
- 외부 링크는 `target="_blank" rel="noopener noreferrer"` 로 연다 (`ExternalButton`).
- 사이트 주소·검색 허용은 `lib/site-url.ts` 한곳에 둔다 (`SITE_URL`, `SITE_INDEXABLE`). `robots.txt`(`app/robots.ts`)·`sitemap.xml`(`app/sitemap.ts`)·canonical·Open Graph 가 이 값을 쓴다. **검색 공개는 `SITE_INDEXABLE` 하나로 켜고 끈다** (2026-12-08 부터 `true`). Search Console 확인 값(`GOOGLE_SITE_VERIFICATION`)도 여기 있다. `robots.txt` 는 `/api/` 만 막고, 검색에 올리지 않을 화면(로그인·가입·계정·관리)은 그 페이지 `metadata` 의 `robots` 로 뺀다 (robots.txt 로 막으면 noindex 를 읽지 못한다). 새 공개 페이지는 `app/sitemap.ts` 에 더한다.
- 인라인 `<script>` 는 빌드 뒤 `inject-csp.mjs` 가 넣은 페이지별 해시 CSP `<meta>` 로만 허용된다. 빌드 결과를 손으로 고치지 않는다 (`check_site.py` 가 해시를 맞춰 본다).
- 회원 API: 비밀번호는 scrypt 해시(`api/app/passwords.py`), 토큰·세션은 SHA-256 해시만 저장하고, 로그에 이메일·토큰·비밀번호를 남기지 않는다.
  로그인 실패 응답은 "없는 계정"과 "틀린 비밀번호"를 구분하지 않는다 ([ADR-0008](docs/04_architecture/adr/0008-password-login.md)). 상태를 바꾸는 엔드포인트는 Origin 검사(미들웨어)를 거친다. 새 개인정보를 받게 되면 `content/pages/privacy.md` 를 함께 고친다.
- 웹 패키지 iframe 의 `sandbox` 에 `allow-same-origin` 을 넣지 않는다.
- Store (회원이 올린 것): 설치 파일·그림은 API 프로세스에서 파싱하지 않고 `app/store/analyze.py` 자식 프로세스(시간·메모리 한도)에서 다룬다 (API 프로세스는 앞·끝 몇 바이트만). 아이콘은 다시 그린 PNG 만 내준다.
  받는 형식은 플랫폼마다 다르다: `analyze.PLATFORM_EXTENSIONS` 와 웹 `lib/store-platforms.ts` 를 함께 고친다 (`store-platforms.test.ts` 가 비교한다, ADR-0020). 설치 방식도 같다: `models.INSTALL_METHODS`·`PLATFORM_INSTALLS` 와 웹의 같은 이름 (ADR-0035). 화면에 보이는 명령 안의 회원 파일 이름은 작은따옴표로 감싼다 (`shQuote`·`psQuote`).
  회원이 쓴 글은 HTML 로 넣지 않는다 (`dangerouslySetInnerHTML` 금지). 내려받기는 `attachment`·`octet-stream`·`nosniff`·`CSP: sandbox` 다. 공개는 운영자 승인 뒤에만 한다.
  Showroom 의 회원 서비스 링크는 `rel="noopener noreferrer nofollow ugc"` (`lib/showroom.ts` 의 `UGC_REL`), 승인 뒤 주소를 바꾸면 다시 검토한다.
- Story 영상 (ADR-0021): 넣고 고치는 사람은 운영자뿐이다 (권한은 API 가 판단). 영상 파일은 API 프로세스에서 디코딩하지 않는다 (앞 64바이트·MP4 상자 머리만). YouTube 는 ID 만 저장한다. 설명은 `SafeMarkdown` 으로만 그린다.
  운영자가 YouTube 주소를 넣으면 API 가 YouTube 에서 제목·설명·게시일·길이를 읽어 양식을 채운다 (ADR-0023, `app/story/youtube.py`): 서버가 여는 주소는 **확인한 영상 ID 로 만든 `www.youtube.com` 의 영상 페이지·oEmbed 뿐**이고(운영자가 넣은 주소를 그대로 열지 않는다, 3xx 를 따라가지 않는다), 사이트를 알리는 값을 보내지 않으며, 읽은 값은 저장하지 않는다. 다른 곳을 열게 되면 새 ADR 을 쓴다.
  YouTube 의 설명은 Markdown 이 아니다. 설명 칸에 넣을 때 `lib/story-youtube.ts` 가 기호를 막고 소개·목차·링크·영상 정보로 정리한다 (지어내지 않는다).
- Story 글 (ADR-0024): 서체는 운영자가 올린 손글씨 글꼴 파일이고, 글은 글자로 저장해 **브라우저가 그 글꼴로 그린다** (서버는 그림을 만들지 않고 글꼴을 풀지 않는다: 앞 4바이트만, `posts.sniff_font` 와 웹 `lib/sfnt-cmap.ts` 의 `fontFormatOf` 가 같은 규칙). 넣고 고치는 사람은 운영자뿐이다.
  글꼴은 `lib/handwriting-font.ts` 가 `FontFace` 로 정해 둔 자리 4개(`.font-hand-1`~`4`)에 등록한다. 글꼴 이름·흔들림·종이를 **인라인 스타일로 주지 않는다** (`globals.css` 의 `.hand-…`·`.hj-N` 클래스. 흔들림 값은 `lib/handwriting-jitter.ts` 와 같아야 하고 테스트가 비교한다).
  본문은 글자로만 그린다 (HTML·Markdown 이 아니다). 글꼴 파일은 공개 글이 쓰는 서체만 누구에게나 준다. 본문 한도(3,000자)는 nginx 의 `/api/` 본문 한도 16k 안에 들어가게 정한 값이다 (올리려면 nginx 도 함께 고친다).
- 소개 자료 (ADR-0013): md·zip 은 **브라우저에서만** 읽는다 (`lib/listing-bundle.ts`, `lib/zip.ts`). 서버는 zip 을 받지 않고, **회원이 준 주소를 서버에서 열거나 캡처하지 않는다** (홈 서버 내부망 SSRF).
  회원 설명의 Markdown 은 `components/listing/listing-view.tsx` 의 `SafeMarkdown`(marked 토큰 → React 요소)으로만 그린다. 항목·한도를 바꾸면 `api/app/listing.py`·`lib/listing.ts`·`lib/listing-fields.ts`·`lib/listing-msstore.ts`·양식(`listing-format.ts`·`listing-prompt.ts`)을 함께 고친다 (Microsoft Store 한도와 맞춘다).
  Shorts 영상(`shorts_url`, ADR-0037): 서버는 YouTube 주소에서 읽은 **영상 ID 로 다시 만든 주소만** 저장하고 그 주소를 열지 않는다 (`listing._shorts`, Story 영상과 같은 `youtube_id` 규칙). 화면은 저장된 주소에서 다시 읽은 ID 로만 재생기를 그린다 (`ShortsCard` → `YouTubeLite`, 누르기 전에는 썸네일만). YouTube 주소 읽기는 `lib/youtube-id.ts` 한곳에 있다 (API 의 규칙과 함께 고친다).

### 접근성

- 모든 이미지에 `alt`, 아이콘에는 `aria-hidden`, 아이콘만 있는 버튼에는 `sr-only` 이름을 단다.
- 키보드만으로 모든 기능을 쓸 수 있어야 한다. 대화상자는 `<dialog>` 를 쓴다. 색 대비는 WCAG AA 기준이다.

### 형식

- 줄바꿈은 LF, 들여쓰기는 2칸 (Python 4칸). `.editorconfig` 를 따른다.

## 6. 문서화 규칙

- 문서는 한국어로 쓴다. 파일 상단에 `> **Last Updated**: YYYY-MM-DD` 를 단다. 확인하지 않은 값에는 `[확인 필요]` 를 붙인다.
- **기술·구조 결정**은 `docs/04_architecture/adr/NNNN-<slug>.md` 로 남긴다. 결정을 뒤집을 때는 기존 ADR 을 고치지 않고 새 ADR 로 대체한다.
- **세션이 끝날 때** `dev_history/YYYY-MM-DD_<slug>.md` 를 쓴다 (형식: `docs/templates/WORKLOG_TEMPLATE.md`).
  실행해서 확인한 것과 확인하지 못한 것을 구분해서 쓴다.
- 할 일을 끝내거나 단계가 바뀌면 [docs/ROADMAP.md](docs/ROADMAP.md) 의 체크박스와 "현재 위치"를 갱신한다.

## 7. Git

- 커밋 메시지: Conventional Commits 형식에 한국어 설명. `type(scope): 무엇을 — 왜`
  - type: `feat` `fix` `docs` `style` `refactor` `chore` `deploy`
  - 예: `feat(library): 유형 필터에 개수 표시 — 검색 결과를 한눈에`
- 커밋 전에 `./scripts/check.sh` 를 통과시킨다.
- 커밋과 푸시는 사용자가 요청할 때만 한다.

## 8. 서버 주의사항 (중요)

- 이 저장소는 **홈 서버 GMKtec M8** (`jounghyun-kim-M8`, Ubuntu 26.04, 유선 `192.168.0.206`) 위에 있다.
  같은 nginx 가 **Arkurator 백엔드**(`johnnyhouse.iptime.org`, 80/443 → `127.0.0.1:8000`)를 운영 중이다.
- JohnnyStudio 사이트는 **`127.0.0.1:8081`** 에서만 듣는다. 바깥은 nginx 443 블록(`/etc/nginx/sites-available/johnnystudio.net`, Let's Encrypt)이 받아 넘긴다 ([ADR-0029](docs/04_architecture/adr/0029-direct-public-route.md). Cloudflare Tunnel 은 나중에 고를 수 있는 길, [ADR-0006](docs/04_architecture/adr/0006-cloudflare-tunnel.md)).
  2026-12-05 부터 그 443 블록이 출시 빌드(`127.0.0.1:8081`)로 넘긴다 (그 전에는 개발 서버 `127.0.0.1:4000` 이었다).
  배포 위치는 `/opt/johnnystudio/{releases,current,files,api.env}` 다.
- 회원 API 는 **`127.0.0.1:8082`** (systemd `johnnystudio-api`), DB 는 같은 PostgreSQL 의 **별도 역할·DB `johnnystudio`** 다.
  개발용 API 는 3001(dev.sh)·8090(preview.sh) 포트를 쓴다. Arkurator 의 DB·역할은 건드리지 않는다.
- 같은 기기의 다른 서비스: **My Claude Inspector** (`~/workspace/myclaudeinspector`) 가 `0.0.0.0:3300` (`screen` 세션 `MyClaudeInspector`, 2026-11-28 사용자 결정으로 모든 화면을 포트로 바로 공개). 공개 경로와 다시 띄우는 법은 deploy/README.md §9
- 기존 `/etc/nginx/sites-*/arkurator-backend`, `/etc/nginx/snippets/arkurator-*`, `/opt/arkurator/`, `127.0.0.1:8000` 은 **절대 건드리지 않는다.**
- `sudo` 가 필요한 작업(nginx 사이트 추가·reload, `/opt` 디렉터리 생성, cloudflared 설치, 회원 API 다시 시작)은 직접 실행하지 않는다.
  `./deploy/deploy.sh`(= `all`)·`deploy.sh backend` 도 sudo 를 부른다 (터미널이 없으면 아무것도 바꾸지 않고 멈춘다). AI 도구는 `deploy.sh frontend` 만 돌린다.
  명령을 정리해서 사용자가 자기 터미널에서 실행하도록 안내한다.
- 비밀값(`.env`, `api.env`, 개인키, 인증서, cloudflared 인증 파일)은 커밋하지 않는다.
