# ADR: 결정 기록

> 되돌리기 어렵거나, 나중에 "왜 이렇게 했지?"라고 물을 만한 결정을 남긴다.

- 새 ADR 은 가장 큰 번호에 1 을 더한 번호로 만든다. 형식은 [../../templates/ADR_TEMPLATE.md](../../templates/ADR_TEMPLATE.md) 를 따른다. (Claude Code: `/adr <제목>`)
- 결정을 바꿀 때는 기존 ADR 을 고치지 않는다. 새 ADR 을 쓰고, 옛 ADR 의 상태만 `대체됨 (→ ADR-NNNN)` 으로 바꾼다.

| 번호 | 제목 | 상태 |
|---|---|---|
| [0001](0001-static-html-stack.md) | 포털은 빌드 없는 정적 HTML/CSS/JS 로 시작한다 | 대체됨 → 0004 |
| [0002](0002-deploy-home-server-nginx.md) | 홈 서버 M8 의 nginx 로 배포한다 (릴리스 폴더 + current 링크) | 일부 대체됨 → 0006 (릴리스 + current 는 유효) |
| [0003](0003-ai-collaboration-docs.md) | AI 협업 문서 체계 (AGENTS.md · docs · dev_history · ADR) | 채택됨 |
| [0004](0004-nextjs-static-export.md) | 프론트엔드는 Next.js + TypeScript + Tailwind, Phase 1 은 정적 내보내기 | 채택됨 (Phase 2 서버 모드 계획은 0007 이 대체) |
| [0005](0005-file-based-content.md) | 공개 콘텐츠는 저장소의 파일(content/)로 두고 스키마로 검증한다 | 채택됨 |
| [0006](0006-cloudflare-tunnel.md) | 외부 공개는 Cloudflare Tunnel, nginx 사이트는 127.0.0.1:8081 전용 | 채택됨. 지금의 공개 경로는 0029 가 대체 (Tunnel 은 나중에 고를 수 있는 길) |
| [0007](0007-magic-link-auth-api.md) | 회원은 매직 링크 + FastAPI(/api/), 웹은 정적 유지, CSP 는 해시로 조인다 | 일부 대체됨 → 0008 ("비밀번호 없음") |
| [0008](0008-password-login.md) | 가입은 이메일 인증, 그다음부터는 이메일 + 비밀번호로 로그인한다 | 채택됨 |
| [0009](0009-local-portfolio-manager.md) | 작품 등록·관리는 개발 서버 전용 관리 화면과 로컬 관리 서버로 한다 | 일부 대체됨 → 0010 (PUBLIC_URL 에서도 켬) |
| [0010](0010-admin-on-public-dev-server.md) | 인터넷에 연 개발 서버(PUBLIC_URL)에서도 작품 관리 화면을 켠다 (실행마다 새 토큰, 운영 다운로드 폴더 안 씀) | 채택됨 |
| [0011](0011-absorb-johnnystore.md) | JohnnyStore 를 JohnnyStudio 로 흡수하고, 파일을 올리는 사람은 운영자뿐이다 | 일부 대체됨 → 0012 (결정 2·6, 결정 4 의 신고·관리자·이용약관) |
| [0012](0012-member-store.md) | 회원 Store·Showroom: 회원이 올린 Windows 앱과 웹 서비스를 운영자 승인 후 공개한다 | 채택됨 |
| [0013](0013-listing-kit.md) | Store·Showroom 소개 자료: Microsoft Store 와 같은 한도의 공통 항목, AI 키트, md·zip 은 브라우저에서 읽는다 (서버는 회원 주소를 캡처하지 않는다) | 채택됨 |
| [0014](0014-official-apps-in-store-db.md) | 운영자의 공식 앱·서비스도 Store·Showroom DB 에서 관리한다 (설치 파일·버전은 DB, Library 소개 글은 작품 파일, 운영자 계정 = 공식) | 채택됨 (0012 결정 8 일부 대체), 결정 2 의 Library 상세 → 0015 |
| [0015](0015-library-as-official-view.md) | Library 는 Store·Showroom 의 공식 앱·서비스를 모아 보는 곳이다 (누르면 Store·Showroom 화면, 옛 상세 주소는 넘겨 주기만, 브라우저에서 공식 목록에 맞춤) | 채택됨 |
| [0016](0016-android-app-type.md) | 작품 유형에 '안드로이드 앱'(Google Play·APK)을 더하고, '데스크톱 툴'을 '데스크톱 앱'으로 부른다 | 채택됨 |
| [0017](0017-member-bookmarks.md) | 회원의 즐겨찾기는 계정(DB)에 두고, 비회원은 브라우저에 둔다 (로그인하면 브라우저 목록을 계정에 옮긴다) | 채택됨 |
| [0018](0018-story-menu.md) | 상단 메뉴에 'Story ▾'(Life Log·Library·Blog·영상·사진·글·하드웨어)를 두고, 영상·사진·글·하드웨어는 Story 의 유형별 페이지에 모은다. Story 아래 페이지에 현재 위치·탭 (결정 5, 2026-11-28). Story 의 첫 화면은 Life Log (결정 6, 2026-12-03) | 채택됨 (0012 결정 13 의 구분선 앞을 바꾼다), 결정 3 의 영상 → 0021, 글 → 0024, 결정 1·6 의 헤더 메뉴와 결정 5 의 묶음 이름 → 0027 |
| [0019](0019-showroom-http-and-public-ip.md) | Showroom 서비스 주소·소개 자료 링크에 http 와 공인 IP 주소를 받는다 (localhost·집 안·사내 주소·아이디 포함 주소는 계속 막는다. http 서비스 화면에 암호화 안 됨 알림) | 채택됨 (0012 결정 12 의 https 도메인만, 0013 결정 8 의 https 링크만을 대체) |
| [0020](0020-store-platforms.md) | Store 를 'Store ▾'(전체 앱 · Windows · Android · Mac · Linux 앱)로 나누고, 플랫폼마다 그 형식의 앱을 올린다 (앱 하나 = 플랫폼 하나, 새 의존성 없는 APK·macOS·Linux 분석) | 채택됨 (0012 의 'Windows 파일만'을 넓힌다, 0016 재검토 조건) |
| [0021](0021-story-videos-in-api.md) | Story 영상은 운영자가 사이트 화면에서 넣고 API·DB 에 둔다 (영상 파일 올리기·YouTube 주소, 영상마다 설명, 파일은 nginx 가 X-Accel 로 내준다) | 채택됨 (0018 결정 3 의 영상만, 0005 의 예외), 결정 3 의 'YouTube 에 묻지 않는다' → 0023 |
| [0022](0022-life-log-official-apps.md) | Life Log(페이지·홈의 '최근 기록')에 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스와 공개한 Story 영상을 브라우저에서 더하고, 같은 이름의 작품은 먼저 공개한 유형을 본줄로·다른 유형을 브랜치로 잇는다 | 채택됨 (0015 결과의 'Life Log 에는 나오지 않는다'를 바꾼다) |
| [0023](0023-youtube-autofill.md) | YouTube 영상을 넣을 때 API 서버가 YouTube 에서 제목·설명·게시일·길이를 읽어 양식을 미리 채운다 (키 없이 영상 페이지·oEmbed, 주소는 영상 ID 로만 만든다, 설명은 소개·목차·링크·영상 정보로 정리, 저장은 운영자가 누를 때만) | 채택됨 (0021 결정 3 의 'YouTube 에 묻지 않는다'를 바꾼다) |
| [0024](0024-story-posts-handwriting-font.md) | Story 글은 운영자가 사이트 화면에서 쓰고, 운영자의 손글씨 글꼴 파일로 보인다 (서체 = 글꼴 파일, 글은 글자 그대로 저장하고 보는 사람의 브라우저가 그린다, 서버는 모델·그림을 다루지 않고 글꼴을 풀지 않는다, 흔들림·종이·PNG 는 CSS 와 캔버스) | 채택됨 (0018 결정 3 의 글만, 0005 의 예외) |
| [0025](0025-life-log-parent-nodes.md) | Life Log 의 기록마다 운영자가 부모 노드를 고른다 (API 의 관계 표 하나, 기본은 루트). 같은 부모를 고른 기록들은 "OOO에서 갈라진 브랜치" 하나에 시간순으로 놓인다 | 채택됨 (0022 의 재검토 조건 '운영자가 고르는 칸') |
| [0026](0026-library-includes-story-videos.md) | Library 에 공개한 Story 영상도 '영상' 칸으로 보이고, 홈의 작품 개수도 같은 목록을 센다 | 채택됨 (0015 의 '앱·서비스만', 0018 결정 3 의 영상을 넓힌다) |
| [0027](0027-library-life-log-top-menu.md) | 헤더의 'Story ▾' 를 펼치지 않는 'Library'(누르면 바로 `/library/`)로 바꾸고 Life Log 를 맨 위 칸으로 올린다 (헤더: Life Log · Library · …). Blog·영상·사진·글·하드웨어는 Library 페이지 머리글의 탭과 바닥글, 현재 위치는 `Library › 영상` | 채택됨 (0018 결정 1·6 의 헤더 메뉴와 결정 5 의 묶음 이름·Life Log 탭을 바꾼다), 결정 1 의 순서와 메뉴 이름 'Life Log' → 0028 |
| [0028](0028-library-first-history.md) | 헤더를 Library · History 순으로 되돌리고, 'Life Log' 의 화면 이름을 'History' 로 바꾼다 (원칙 이름, 코드·API 의 이름은 그대로. 주소는 0030 에서 `/history/` 로) | 채택됨 (0027 결정 1 의 순서와 메뉴 이름을 바꾼다), 결정 4 의 주소 `/log/` → 0030, 결정 2 의 이름 'History' → 0032 |
| [0029](0029-direct-public-route.md) | 외부 공개는 지금 쓰는 직접 경로(nginx 443 + Let's Encrypt)를 유지하고, 넘기는 곳만 출시 빌드(127.0.0.1:8081)로 바꾼다. 그때까지 개발 서버의 `/admin/`·API 명세를 막는다. Tunnel 은 나중에 고를 수 있는 길로 남긴다 | 채택됨 (0006 의 'Tunnel 로 공개'를 지금의 공개 경로에 한해 대체) |
| [0030](0030-history-url.md) | History 의 주소를 `/history/` 로 옮기고 `/log/` 는 넘겨 주는 페이지로 남긴다. `/story/…`·`/studio/`·`/work/` 는 그대로 둔다 | 채택됨 (0028 결정 4 를 대체) |
| [0031](0031-build-snapshot.md) | 빌드할 때 공개 목록(공식 앱·서비스·영상·부모 노드)을 API 에서 한 번 읽어 홈·Library·History 의 HTML 에 넣고, 브라우저는 그 뒤 바뀐 것만 맞춘다. 빈 유형의 탭은 방문자에게 숨긴다 | 채택됨 (0005·0015·0022·0026 의 '브라우저에서 맞춘다'에 빌드 시점 값을 더한다) |
| [0032](0032-mystory-store-direct.md) | 'History' 의 화면 이름을 'myStory' 로 바꾸고 (주소 `/history/`·코드 이름은 그대로), 헤더의 Store 는 펼치지 않고 바로 '전체 앱'(`/store/`)으로 간다 (플랫폼은 머리글 탭) | 채택됨 (0028 결정 2 의 이름, 0020 의 헤더 펼침 메뉴를 바꾼다) |
| [0033](0033-display-name-at-signup.md) | 가입할 때(인증 뒤 비밀번호 정하기 화면) 표시 이름을 받고, 표시 이름과 Store 이용약관 동의를 따로 둔다 (`store_publishers` 행을 약관 미동의로 만든다. 스키마는 그대로) | 제안됨 (구현됨. 0007·0008 의 '받는 정보는 이메일·비밀번호뿐', 0012 의 '표시 이름은 약관 동의와 함께'를 바꾼다) |
| [0034](0034-post-dates.md) | Store 앱·Showroom 서비스에도 날짜(만든 날)를 받는다 (처음 값은 등록하는 날, 새 테이블 `store_app_dates`·`showroom_service_dates`). myStory 는 그 날짜에 놓고, 작품 파일과 이어진 것은 화면에서 정한 날짜가 작품 파일의 날짜를 이긴다 | 제안됨 (구현됨. 0022 의 '처음 공개한 날에 놓는다'를 바꾼다) |
| [0035](0035-app-install-method.md) | Store 앱마다 설치 방식(`device`·`adb`)을 고른다 (새 테이블 `store_app_installs`, `adb` 는 Android 앱만). `adb` 면 앱 화면의 버전 칸이 'PC에서 adb로 설치' 순서와 명령을 보인다 | 채택됨 (구현됨. 0020 의 Android 설치 안내에 갈래를 더한다) |
| [0036](0036-deploy-backend-frontend.md) | `deploy.sh [all\|backend\|frontend]` 하나로 회원 API(다시 시작·응답 확인)와 웹(새 릴리스)을 함께 배포한다. sudo 비밀번호는 스크립트가 터미널에서 받고, 터미널이 없으면 멈춘다. `check.sh` 에 `--static`·`--build-only` | 채택됨 (구현됨. 0007 의 '`deploy.sh` 는 재시작을 알려 주기만 한다'를 바꾼다) |
| [0037](0037-listing-shorts-card.md) | 소개 자료에 YouTube Shorts 주소(`shorts_url`)를 받고, Store·Showroom 상세 화면의 오른쪽 패널에서 바로 재생하는 카드를 보인다 (없으면 그리지 않는다). 영상 ID 로 다시 만든 주소만 저장하고 서버는 열지 않는다. 새 테이블·새 외부 출처 없음 | 제안됨 (구현됨. 0013 의 재검토 조건 '영상') |
