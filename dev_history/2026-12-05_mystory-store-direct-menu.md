# 2026-12-05: 헤더의 History 를 myStory 로, Store 는 펼치지 않고 '전체 앱'으로

> **작업자**: 정현 님 / Claude Code (Claude Fable 5.2)
> **관련**: [ADR-0032](../docs/04_architecture/adr/0032-mystory-store-direct.md) (제안됨), [ADR-0028](../docs/04_architecture/adr/0028-library-first-history.md), [ADR-0020](../docs/04_architecture/adr/0020-store-platforms.md). 커밋 없음 (브랜치 `feat/store-showroom-admin-settings`, 마지막 커밋 `c3f7614` 위의 작업 트리)

## 목표

사용자 요청 두 가지.

1. "마지막 작업 내역 정리 및 요약" (읽기만)
2. "상단 History를 myStory로 수정해 주세요. 그리고 Store는 하위 메뉴를 펼치지 말고 "전체 앱"으로 이동하도록 수정해 주세요."

## 한 일

- **직전 작업 요약**: `docs/ROADMAP.md` 와 git 상태를 읽어 2026-12-05 '출시 상태로 올리기' 작업과 남은 일을 정리해 알렸다 (파일은 고치지 않았다).
- **헤더: `Library · myStory · Work with me · About | Store · Showroom`** (`web/src/lib/nav.ts`)
  - `HISTORY_NAV.label` 을 `myStory` 로. 주소 `/history/` 와 코드 이름(`HISTORY_NAV`, `app/history/`)은 그대로다
  - `NavGroup` 의 `direct` 를 없애고 `spread`(바닥글에 항목을 풀어 놓는다: Library 만)를 넣었다. 묶음은 헤더에서 모두 '묶음 주소로 바로 가는 칸 하나'다. 바닥글의 Store 는 전과 같이 이름 하나다
- **펼침 메뉴 코드 삭제** (`web/src/components/nav-links.tsx`): 쓰는 곳이 없어진 `Dropdown`(넓은 화면 `<details>`)·`Group`(휴대폰 메뉴의 들여 쓴 목록)과 그 import 를 지웠다. 휴대폰 메뉴에서도 Store 는 한 칸이다
- **화면 문구의 History → myStory**: 홈('최근 기록' 안내·'myStory 전체 보기'), 영상·글·사진·하드웨어의 빈 화면 안내, About 의 Phase 1 설명, 부모 노드 안내(`life-log-parent.tsx`), 작품 지우기 안내(`official-delete.tsx`, `lib/admin/store.ts` 의 참조 이름), `content/assets/johnnystudio.md` 의 소개 글. 페이지 제목은 `HISTORY_NAV.label` 을 써서 함께 바뀐다
- **테스트**: `nav.test.ts` 를 새 메뉴에 맞췄다 (묶음은 펼치지 않는다, Store 의 첫 항목 '전체 앱'이 묶음 주소와 같다, 바닥글에 'History' 가 없다). `lib/admin/store.test.ts` 의 참조 이름
- **문서**: ADR-0032 새로 씀, ADR-0028·0020 의 상태 줄에 바뀐 곳 표시, `adr/README.md` 목록, `AGENTS.md` §1·§5, `SITEMAP.md`, `ARCHITECTURE.md`, `features/store.md`, `ROADMAP.md`

## 결정 (→ ADR)

- 'History' 의 화면 이름을 'myStory' 로, 헤더의 Store 는 펼치지 않고 `/store/`('전체 앱')로 → [ADR-0032](../docs/04_architecture/adr/0032-mystory-store-direct.md) (**제안됨**, 사용자 확인 전)
  - 요청은 '상단'만 말했지만 메뉴와 페이지 제목·안내 문구를 함께 바꿨다 (ADR-0028 결정 2 와 같은 범위). 이 범위는 AI 가 정한 것이다. 메뉴만 바꾸길 원하면 되돌린다

## 확인 (어떻게 검증했나)

- `npx tsc --noEmit`: 출력 없음 (통과)
- `npx eslint src/lib/nav.ts src/components/nav-links.tsx src/lib/nav.test.ts`: 출력 없음 (통과). 나머지 파일은 린트를 따로 돌리지 않았다
- `npx vitest run`: 28개 파일, 326개 테스트 통과
- 개발 서버(`127.0.0.1:4000`)의 `/`, `/store/windows/`, `/history/` 를 `curl` 로 받아 확인: 주 메뉴가 `Library · myStory · Work with me · About · Store · Showroom` 이고 `<details>` 가 없다. `/history/` 의 `<title>` 은 `myStory · JohnnyStudio`. 세 페이지의 HTML 에 'History' 글자가 남지 않았다
- **미검증**
  - `./scripts/check.sh` 전체 (API 테스트, 출시 빌드, `check_site.py`, 셸·CRLF 검사)
  - 브라우저에서 눈으로 본 화면 (넓은 화면·휴대폰 메뉴), 메뉴가 켜지는 표시(`aria-current`)는 서버가 내준 HTML 에 없어 `curl` 로는 보지 못했다
  - 바닥글·About·빈 화면 안내의 바뀐 문구를 화면에서 직접 보지 않았다 (소스의 글자만 바꾸고 `grep` 으로 남은 곳이 없는지만 봤다)

## 남은 일 · 다음 세션

- [ ] ADR-0032 확인 (제안됨 → 채택됨). myStory 를 메뉴에만 쓸지, 지금처럼 페이지 제목·안내 문구까지 쓸지
- [ ] `./scripts/check.sh` 전체를 돌리고 커밋 (작업 트리에 2026-11-27 이후의 변경이 함께 쌓여 있다)
- [ ] ROADMAP "현재 위치"의 남은 일 네 가지는 그대로다: 출시 빌드 설치(사용자 sudo), 실제 콘텐츠, 메일 발송 방법, 출시 체크리스트 뒤 검색 차단 풀기

## 메모

- **공개 주소가 개발 서버를 내보내는 중이라 이번 변경은 저장하는 순간 방문자 화면에 반영됐다** (AGENTS.md §1).
- 'myStory' 는 Library 탭의 주소 `/story/…`(영상·사진·글·하드웨어), 바닥글의 My Studio 와 이름이 비슷하다. ADR-0032 의 재검토 조건에 적었다.
- `dev_history/` 의 직전 파일은 `2026-11-26_admin-settings-official-apps.md` 다. 그 뒤(2026-11-27 ~ 12-05)의 작업은 ROADMAP·ADR(0015~0031)·커밋 메시지에는 있지만 작업 로그가 없다. 이 로그는 이번 세션에서 한 일만 다룬다.
- 화면 이름은 같은 날 Life Log → History → myStory 로 두 번 바뀌었다. 코드·API·문서의 기능 이름은 계속 'Life Log' 다.

## 추가 (16:15)

- **ADR-0032 채택됨**: 사용자 확인 "페이지 제목·안내 문구까지 쓰고". ADR 상태 줄, `adr/README.md`, `ROADMAP.md`, `AGENTS.md` 를 '채택됨'으로 고쳤다. `deploy/README.md` 의 'History' 두 곳(§3-11, §5)도 myStory 로 맞췄다.
- **`./scripts/check.sh` 전체 통과** (종료 코드 0): 타입 → 린트 → 테스트(28개 파일, 326개) → 회원 API 테스트(pytest) → 출시 빌드(HTML 58개, CSP 해시의 인라인 스크립트 744개) → 빌드 결과 검사 → 셸 문법 → CRLF. 위 "미검증"의 첫 줄은 이것으로 확인했다. 브라우저로 눈으로 본 화면은 여전히 미검증이다.
- **서버의 지금 상태를 읽기만으로 확인했다** (sudo 없이, 16:10 무렵)
  - 공개 주소에서 `/admin/` 200, `/api/docs` 200, `/api/openapi.json` 200, `/__admin/` 401: **`deploy/README.md` §0-1 의 가드가 아직 설치되지 않았다** (`/etc/nginx/snippets/` 에 `johnnystudio-dev-guard.conf` 없음)
  - `/opt/johnnystudio` 없음, `johnnystudio-api`·`johnnystudio-backup.timer` 서비스 없음, `clamscan` 없음. PostgreSQL 은 돌고 있다. 개발 서버는 `0.0.0.0:4000`, 개발 API 3001, 관리 서버 3002
  - `api/.env.local` 에 SMTP 값과 `JOHNNYSTUDIO_STORE_ADMINS` 가 채워져 있다 (값은 읽지 않았다). 운영 `api.env` 에 같은 값을 쓸 수 있다
- 사용자에게 직접 할 일(§0-1 → §0-2 의 1~10)을 명령과 함께 안내했다. 실행은 사용자가 한다.

## 추가 (17:25)

사용자가 `deploy/README.md` §0 을 직접 실행해 **출시 빌드가 공개 주소로 나가고 있다** (이 세션에서 읽기만으로 확인: 443 → `127.0.0.1:8081`, 릴리스 `20261205-164743`(커밋 `c3f7614` + 커밋 안 된 변경), `johnnystudio-api`(PostgreSQL)·`clamav-freshclam`·`johnnystudio-backup.timer` active, 바깥에서 `/admin/`·`/api/docs` 404, CSP·HSTS 헤더 있음. 개발 서버 4000·3001 은 꺼져 있다).

### 한 일

- **`/store/manage/` 에 공개된 버전의 '다시 검사'** (사용자 확인: "버전마다 다시 검사 버튼이 없다"): 버튼이 검토 대기 버전에만 있었다. '최근 공개한 앱'의 앱마다 공개된 버전의 검사 결과와 '다시 검사', 위쪽에 '공개한 버전 모두 다시 검사 (N)'를 넣었다 (`components/store/store-manage.tsx`). 검사 중인 버전이 있으면 10초마다 Store 현황을 다시 읽는다. API 는 그대로다 (`POST admin/releases/{id}/rescan` 은 공개된 버전도 받는다. 검사는 서버에서 한 번에 하나씩 돈다). 직전 안내("버전마다 다시 검사를 누른다", `deploy/README.md` §3-11)가 틀렸던 것이라 그 줄도 고쳤다.
- **운영자 소개**: `Profile` 스키마에 `owner`(`name`·`intro`, 선택)를 더하고 `content/profile.yaml` 에 사용자 문구를 그대로 넣었다. About 의 '만드는 사람'이 이름·소개·연락처를 보인다.
- **개인정보처리방침**: 운영자 이름(김정현), 메일 발송(Google 의 Gmail 메일 서버. `api.env` 의 SMTP 호스트가 `smtp.gmail.com` 인 것만 확인했다), 백업 사본 14일(`deploy/backup.sh` 의 기본값). `TODO(content)` 세 곳을 지웠다. Store 이용약관(`store-terms.md`)의 운영자 이름은 건드리지 않았다 (약관 판을 올릴지 정해야 한다).
- **'takescreenshot' → 'TakeScreenShot'**: 운영 DB(PostgreSQL)의 `store_apps` 한 줄을 API 의 모델로 고쳤다 (`name`, `updated_at`). 그 전에 개발 서버가 꺼진 줄 모르고 개발 DB(`api/data/dev.sqlite3`)의 같은 줄도 고쳤다 (운영에는 영향 없음).
- **앱 9개의 날짜 퍼뜨리기** (사용자 요청 "적절히 퍼뜨려줘"): `content/assets/*.md` 의 `date` 를 2026-11-16 에서 아래처럼 바꿨다. **기록에 근거한 날짜가 아니라 AI 가 임의로 놓은 것이다.** 범위(2026-09-27 이후 ~ 2026-11-16 이전)만 근거가 있다: Tauri 설치 파일 7개의 NSIS 머리 시각이 2026-09-27 이고 Store 에 올린 날이 2026-11-16 이다. 순서는 버전이 높은 것(1.0.0)을 앞에 두었을 뿐이다. `downloads` 의 `released: 2026-11-16`(Store 에 올린 날)과 DB 의 날짜는 그대로다.
  - TakeScreenShot 09-29, Screen-REC 10-06, CMG Monitor 10-12, Johnny Mecro 10-18, SpaceSense AI 10-24, WLT 10-29, Johnny-Dir 11-03, SmartFolder Organizer 11-08, SentinelLite-AV 11-13
  - '만든 이유 한 줄'은 쓰지 않았다 (사용자가 준 내용이 없다. 타임라인에는 지금처럼 작품의 한 줄 소개가 보인다)
- **문서**: `AGENTS.md` §1·§8 과 `deploy/README.md` 머리말을 '출시 빌드가 나간다'로, `ROADMAP.md` 현재 위치·체크박스, `features/store.md`, `CONTENT_GUIDE.md`(`owner`·`services`)

### 확인

- `./scripts/check.sh` 전체 통과 (종료 코드 0. 웹 326개, API 269개 통과·1개 건너뜀, HTML 58개)
- 빌드 결과(`web/out`): About 에 운영자 이름·소개가 있고 '준비 중' 문구가 없다. 개인정보처리방침에 운영자·Gmail·14일이 있고 `TODO(` 가 없다. `/history/` 에 새 날짜 9개가 있고 2026-11-16 은 없다
- 운영 API: `GET /api/store/apps/SSPJ9WXx` 의 이름이 `TakeScreenShot`, 바깥 주소의 공식 목록에도 같은 이름
- **미검증**: 다시 검사 버튼을 브라우저에서 눌러 보지 못했다 (운영자 로그인이 필요하다. 타입·린트·빌드만 통과). 실제 ClamAV 검사 결과가 화면에 차례로 나타나는지, 요청 제한(429)에 걸리지 않는지는 배포 뒤 사용자가 확인한다

### 남은 일

- [ ] `./deploy/deploy.sh` (사용자 요청 시): 이번 세션에서 고친 것은 배포해야 방문자에게 보인다
- [ ] 배포 뒤 `/store/manage/` → '공개한 버전 모두 다시 검사'
- [ ] Work with me 의 서비스 목록 (지금 네 항목은 AI 가 추정한 초안이다. 사용자에게 형식을 안내했다), myStory 의 실제 날짜·만든 이유
- [ ] 운영 주소에서 가입·재설정 메일 수신 확인, 공유기의 4000 포트 넘기기 닫기, 백업의 바깥 사본
- [ ] 커밋 (작업 트리에 2026-11-27 이후 변경이 쌓여 있다)

## 추가 (17:41): 가입할 때 표시 이름

사용자 요청: "회원 가입 과정에서 사용자 이름(표시 이름) 입력받을 수 있도록 수정해 줘." → [ADR-0033](../docs/04_architecture/adr/0033-display-name-at-signup.md) (**제안됨**)

### 한 일

- **가입 화면**: 메일 링크의 '계속하기' 뒤 화면이 새 계정이면 표시 이름(필수, 2~30자)과 비밀번호를 함께 받는다 (`components/auth/password-form.tsx` 의 `askDisplayName`, `verify-view.tsx`). 이름을 먼저 저장하고 이어서 비밀번호를 저장한 뒤 헤더의 내 정보를 다시 읽는다.
- **API** (`api/app/store/router.py`): `PATCH /api/store/me/publisher` 가 행이 없으면 409 대신 **약관 미동의 상태**(`terms_version = ""`)로 만든다. 표시 이름 검사(길이·운영자로 오해할 이름)는 그대로다. 앱·서비스 올리기는 전처럼 지금 판의 약관 동의가 있어야 한다. 응답의 `agreed_at` 은 미동의면 `null`, 설정 화면의 'Store 올리는 회원' 수는 약관에 동의한 회원만 센다 (`service.py`·`site.py`).
- **스키마는 바꾸지 않았다** (운영 PostgreSQL 은 스키마가 코드와 다르면 API 가 시작을 멈춘다. 마이그레이션 도구가 아직 없다).
- **함께 고친 화면**: 계정·설정의 표시 이름 양식은 약관 동의 칸 없이 이름만 정한다 (`display-name.tsx`). 올리기 전 안내는 이름만 정한 회원에게 '바뀐 이용약관'이 아니라 '올리기 전에'를 보인다 (`store-upload.tsx`). 회원 상세의 약관 줄은 미동의면 '동의하지 않음' (`member-list.tsx`).
- **문구**: 가입 안내·가입 페이지 설명·계정 화면, 홈의 질문(`profile.yaml`), 개인정보처리방침(받는 정보에 표시 이름, '실명·전화번호는 받지 않는다', 표시 이름이 공개되는 때).
- **문서**: ADR-0033, `adr/README.md`, `AGENTS.md` §1, `ROADMAP.md`, `SITEMAP.md`, `features/store.md`·`settings.md`

### 확인

- `./scripts/check.sh` 전체 통과 (종료 코드 0. 웹 326개, API 269개 통과·1개 건너뜀)
- API 테스트에 더한 것: 약관 동의 없이 이름 정하기(검사 규칙, `terms_current` false, `agreed_at` null), 이름만으로는 올릴 수 없음, 그 뒤 약관 동의, 이름만 정한 회원은 올리는 회원 수에 세지 않음
- **미검증**: 가입 화면을 브라우저에서 끝까지 해 보지 못했다 (개발 서버가 꺼져 있고 실제 메일 링크가 필요하다). 타입·린트·빌드만 통과했다. 배포 뒤 새 주소로 한 번 가입해 본다

### 남은 일

- [ ] ADR-0033 확인 (표시 이름을 필수로 둘지 포함)
- [ ] `sudo systemctl restart johnnystudio-api` → `./deploy/deploy.sh` (API 를 먼저: 새 화면이 옛 API 를 부르면 가입 마지막 단계에서 409 가 난다)
- [ ] 배포 뒤 시험 가입: 표시 이름이 헤더에 보이는지, `/store/new/` 에서 약관 동의를 묻는지

## 추가 (17:49): 가입 완료 화면의 Home 버튼

- 사용자 요청: "가입완료 후 "Home" 버튼 추가하고 Home 화면으로 이동할 수 있도록". 메일 링크를 연 뒤의 마지막 화면(`components/auth/verify-view.tsx`: 가입을 마쳤습니다 · 비밀번호를 저장했습니다 · 로그인했습니다)에 **Home**(`/`) 버튼을 넣었다.
  - 돌아갈 곳(`next`)이 없으면 `Home`(강조) · `My Studio로` · `계정 보기`, 있으면 `이어서 보기`(강조) · `Home` · `계정 보기`. 'My Studio로'는 강조에서 보통 버튼으로 바뀌었다 (강조 버튼을 하나만 두려고. AI 의 판단이다)
  - 가입뿐 아니라 같은 화면을 쓰는 재설정·링크 로그인에도 보인다
- 확인: `./scripts/check.sh` 전체 통과 (종료 코드 0). 브라우저에서는 보지 못했다 (**미검증**, 배포 뒤 시험 가입 때 함께 본다)

## 추가 (17:52): 배포

- 사용자 요청 "배포해 줘" → `./deploy/deploy.sh` 실행. 릴리스 `20261205-175140` (커밋 `c3f7614` + 커밋 안 된 변경), 이전 릴리스 `20261205-174301` (사용자가 17:43 에 배포한 것).
  - 배포 전 확인: `johnnystudio-api` 가 17:42:41 에 다시 시작돼 있었다 (API 코드를 마지막으로 고친 17:40 뒤). 그래서 API 재시작을 따로 요청하지 않았다
  - 배포 스크립트의 검사 통과 (웹 326개, API 269개 통과·1개 건너뜀), 스냅샷: 앱 12 · 서비스 4 · 영상 26 · 글 0 · 부모 노드 5
- 바깥 주소(`https://johnnystudio.net`)에서 확인
  - `/`·`/history/`·`/about/`·`/privacy/`·`/signup/`·`/login/verify/`·`/store/manage/` 200, `/admin/` 404, `/api/health` 200
  - 주 메뉴 `Library · myStory · Work with me · About · Store · Showroom`, 펼침 메뉴 없음. `/history/` 제목 `myStory · JohnnyStudio`
  - About 에 운영자 이름, 가입 페이지에 '표시 이름과 비밀번호를 정하면', 개인정보처리방침에 표시 이름·운영자(김정현)
  - `/history/` 본문에 퍼뜨린 날짜가 있고 2026-11-16 은 본문에 없다 (스냅샷 JSON 안의 Store `published_at` 에만 9번 있다: 화면에 보이지 않는 값이고 Store 에 올린 날이다)
  - 배포된 스크립트에 '공개한 버전 모두 다시 검사', '가입: 표시 이름과 비밀번호 정하기', 가입 완료 화면의 `Home` 글자가 들어 있다
- **미검증** (로그인·메일이 필요해 사용자가 본다): 새 이메일로 가입해 표시 이름 → 가입 완료 → Home 버튼, `/store/manage/` 의 '공개한 버전 모두 다시 검사'
