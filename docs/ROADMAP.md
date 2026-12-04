# JohnnyStudio 포털 로드맵

> **Last Updated**: 2026-12-05
> 제품 단계(Phase 1~4)는 [ideation.md](ideation.md) §6 을 따른다.

## 현재 위치

**Phase 1 (공개 허브) 구현 완료, 공개 준비 중.** 화면·뷰어·콘텐츠 체계·검사·배포 도구는 갖췄다.
**Phase 2 의 회원 가입(이메일 인증)·로그인(이메일 + 비밀번호)을 먼저 구현했다** ([ADR-0007](04_architecture/adr/0007-magic-link-auth-api.md), [ADR-0008](04_architecture/adr/0008-password-login.md)). 로컬에서 동작을 확인했고, 서버 설정과 메일 발송 설정이 남았다.
코드는 GitHub `Jounghyunkim/johnnystudio` 에 올렸다 (2026-11-06). CI 는 아직 없다.
**작품 등록·관리 도구**를 만들었다 (2026-11-09, [ADR-0009](04_architecture/adr/0009-local-portfolio-manager.md)): `dev.sh` 의 관리 화면 `/admin/` 과 CLI 로 작품을 만들고, 채우고, 공개한다. 콘텐츠 채우기(아래 2번)는 이 도구로 한다.
**JohnnyStore 를 흡수하기로 했다** (2026-11-22, [통합 문서](02_planning/features/johnnystore-integration.md), [ADR-0011](04_architecture/adr/0011-absorb-johnnystore.md)). 파일을 올리는 사람은 운영자뿐이다. 스토어의 Windows 앱 9개를 작품으로 옮겨 공개했다 (공개 작품 10개). 스토어 서비스와 저장소(`../johnnystore`)는 보관본을 남기고 지웠다. 다음은 설치 파일 분석·ClamAV 검사(S2) (아래 "JohnnyStore 통합").
**회원 Store 와 Showroom(회원 웹 서비스 소개)을 만들었다** (2026-11-24, 메뉴 About 오른쪽 구분선 뒤, [ADR-0012](04_architecture/adr/0012-member-store.md) 제안됨, [기능 명세](02_planning/features/store.md)): 메뉴 Store(`/store/`), 회원이 Windows 앱을 올리면 ClamAV 검사와 운영자 승인을 거쳐 공개된다. ADR-0011 의 '운영자만 올린다'를 바꿨다. 운영자는 목록의 '검토' 버튼으로 검토 화면에 가고, 회원 앱을 고치거나 지운다. 운영 서버 설정(§3-7)이 남았다 (아래 "Store").
**Store·Showroom 게시물의 소개 자료를 만들었다** (2026-11-25, [ADR-0013](04_architecture/adr/0013-listing-kit.md) 제안됨, [기능 명세](02_planning/features/listing.md)): 기능·그림 모음·사용 방법·질문·만든 이·지원 정보를 Microsoft Store 등록 항목과 같은 한도로 두고, AI 프롬프트 복사·md/zip 불러오기·소개 꾸미기·Microsoft Store 제출용 항목·안내(`/store/guide/`). 운영 nginx 다시 설치가 남았다 (아래 "소개 자료").
**운영자 관리·설정 화면·공식 앱 DB 이전** (2026-11-26, [작업 로그](../dev_history/2026-11-26_admin-settings-official-apps.md)): 운영자가 Store·Showroom 의 모든 것을 고치고 지운다. 설정 화면(`/settings/`)에 사용자 현황·차트·캐시 지우기·표시 이름 바꾸기.
운영자의 공식 앱 11개와 웹 서비스(Arkurator·JohnnyStudio)를 Store·Showroom DB 에서 관리한다 ([ADR-0014](04_architecture/adr/0014-official-apps-in-store-db.md) 제안됨, `scripts/import-official.sh`). Library 는 관리자 작품 13개, 유형별 칸·4칸. 커밋은 브랜치 `feat/store-showroom-admin-settings` 에 있고 main 에 합치기 전이다.
**Library = Store·Showroom 의 공식 앱·서비스** (2026-11-27, [ADR-0015](04_architecture/adr/0015-library-as-official-view.md) 제안됨): 카드를 누르면 Store 앱·Showroom 서비스 화면으로 가고, `/library/<slug>/` 는 그리로 넘겨 주기만 한다. 목록은 브라우저에서 `?official=true` 목록에 맞춘다. 즐겨찾기는 어디서 눌러도 같은 값(slug).
**Store 를 플랫폼별로 나눴다** (2026-11-30, [ADR-0020](04_architecture/adr/0020-store-platforms.md) 제안됨): 메뉴 **Store ▾**(전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱, Story 처럼 현재 위치·탭), 앱 올리기에서 플랫폼을 고르고 그 형식(.apk · .dmg .pkg .zip · .AppImage .deb .rpm .tar.gz .tar.xz)을 올린다. APK·macOS·Linux 분석은 새 의존성 없이 새로 썼다. 약관 판 `2026-11-30` (아래 "Store").
**Story › 영상을 만들었다** (2026-12-01, [ADR-0021](04_architecture/adr/0021-story-videos-in-api.md) 제안됨, [기능 명세](02_planning/features/story-video.md)): 운영자가 `/story/video/` 에서 영상 파일(.mp4 .m4v .mov .webm, 2GB)을 올리거나 YouTube 주소를 넣고 영상마다 설명(Markdown)을 쓴다. 공개·비공개, 장면 썸네일. API·DB 에 두고 영상 파일은 nginx 가 X-Accel 로 내준다. 운영 서버 설정(deploy/README §3-9)이 남았다 (아래 "Story 영상").
**YouTube 영상을 넣을 때 제목·설명·날짜·길이를 자동으로 채운다** (2026-12-03, [ADR-0023](04_architecture/adr/0023-youtube-autofill.md) 제안됨): 주소를 넣으면 API 가 YouTube 에서 읽고, 설명을 소개·목차·링크·영상 정보로 정리한다. 저장은 운영자가 누를 때만.
**Story › 글을 만들었다** (2026-12-04, [ADR-0024](04_architecture/adr/0024-story-posts-handwriting-font.md) 제안됨, [기능 명세](02_planning/features/story-article.md)): 운영자가 손글씨로 만든 글꼴 파일을 서체로 올리고 `/story/article/` 에서 글을 쓰면 그 손글씨로 보인다. 글은 글자 그대로 저장하고 브라우저가 그린다 (서버에 모델·그림 처리·새 의존성 없음). 종이·글자 흔들림·PNG 저장. 운영자의 실제 손글씨 글꼴 만들기와 배포가 남았다 (아래 "Story 글").
**Life Log 의 부모 노드와 Library 의 영상** (2026-12-04, [ADR-0025](04_architecture/adr/0025-life-log-parent-nodes.md)·[ADR-0026](04_architecture/adr/0026-library-includes-story-videos.md) 제안됨): 운영자가 Life Log 화면에서 기록마다 부모 노드를 고르면 "OOO에서 갈라진 브랜치"로 이어진다 (같은 부모의 기록은 브랜치 하나에 시간순, 기본은 루트). Library 에 공개한 Story 영상도 보인다.
**같은 기기에 My Claude Inspector 를 띄웠다** (2026-11-24, `127.0.0.1:3300`, Library 작품으로도 공개). 인터넷 공개 주소(DNS·nginx·certbot)는 사용자가 한다 (아래 "같은 서버의 다른 서비스").
남은 일은 다음 네 가지다.

1. ideation §9 열린 질문에 답한다 (§9-6 큰 파일 배포 채널은 답함: 홈 서버만)
2. **실제 콘텐츠**를 채운다 (작품은 13개 공개. 서비스, 연락처, 개인정보처리방침의 운영자·연락처가 남았다)
3. **도메인 + Cloudflare Tunnel** 로 공개한다
4. 로그인·Store·Showroom 을 쓰려면 **메일 발송 방법**을 정하고 회원 API·Store 를 서버에 설치한다 ([deploy/README.md](../deploy/README.md) §3, §3-7)

---

## 기반 ✅

### Phase 0: 개발 준비 ✅

- [x] 개발 폴더 구조, AI 작업 가이드(`AGENTS.md`·`CLAUDE.md`·`/worklog`·`/adr`), git 저장소

### 비전·기획 ✅ (사용자 확인 남음)

- [x] 사용자 원안 검토 → [ideation.md](ideation.md) v2 (네 구역, 원칙별 실천 기준, 리스크 10건, 스택 도입 시점)
- [x] [PHILOSOPHY.md](01_vision/PHILOSOPHY.md) 초안 v1, [SITEMAP.md](02_planning/SITEMAP.md), [CONTENT_GUIDE.md](02_planning/CONTENT_GUIDE.md), [DESIGN_SYSTEM.md](03_design/DESIGN_SYSTEM.md)
- [x] ADR-0004 (Next.js 정적 내보내기), ADR-0005 (파일 콘텐츠), ADR-0006 (Cloudflare Tunnel)
- [ ] **사용자 확인**: ideation §9 열린 질문 7개, PHILOSOPHY 의 `[확인 필요]` 항목

## Phase 1: 공개 허브 (Showcase) ⏳

### 구현 ✅

- [x] Next.js 16 + TypeScript + Tailwind 4 (`web/`), 다크 디자인 시스템, Pretendard 자체 호스팅
- [x] 콘텐츠 체계: `content/` + zod 스키마 + 초안·샘플 처리 + 완성도 검사
- [x] 페이지: 홈, Library(검색·유형 필터·정렬, 주소에 상태 저장), 작품 상세, Life Log, About, Work with me, My Studio(브라우저 저장 즐겨찾기), 404
- [x] 홈을 랜딩페이지로 다시 구성 (2026-11-06): 다루는 작품 보드, 이렇게 쓰세요, 원칙, 함께 일하는 방식, 자주 묻는 질문 (`profile.yaml` 의 `landing`)
- [x] 유형별 뷰어: 실행, 다운로드(SHA-256·검증 방법·서명 안내), 웹 패키지(샌드박스 자리), YouTube 라이트 임베드, 사진 갤러리, 원문 링크
- [x] 검사 파이프라인 (`check.sh`: 타입·린트·웹 테스트 108개·API 테스트 55개·출시 빌드·빌드 결과 검사, 2026-11-09 기준)
- [x] 배포 도구: 출시 빌드 배포, `/files/`, nginx(127.0.0.1:8081, CSP, 캐시), Cloudflare Tunnel 설정 예시, `file-meta.sh`

### 작품 관리 도구 ✅ (2026-11-09)

- [x] 검토·설계: [기능 명세](02_planning/features/portfolio-manager.md) (운영 관리자 화면·외부 CMS·라우트 핸들러를 검토하고 로컬 관리 도구로 결정)
- [x] 관리 화면 `/admin/` (개발 서버 전용): 현황·검사, 새 작품, 편집, 이미지·설치 파일 올리기(조각, SHA-256), 공개·초안·삭제
- [x] 관리 서버(127.0.0.1, 토큰) + CLI(`npm --prefix web run admin -- …`), 출시 빌드에 `/admin/` 이 없는지 검사
- [x] 개발 미리보기가 콘텐츠 변경을 바로 반영 (캐시 무효화), 완성도 검사가 본문 `TODO(` 도 잡음
- [x] 개발 미리보기에서 `/files/` 내려받기 (2026-11-22, 관리 서버가 읽기 전용으로 내준다)
- [ ] 2단계 (필요해지면): Life Log·서비스 편집, 이미지 크기(px) 경고, 바뀐 파일·검사 실행 보기, 출시 빌드 미리보기(`preview.sh`)의 `/files/`

### 콘텐츠 ⏳

- [x] 대표 작품 5~10개 등록 (2026-11-22): JohnnyStore 의 Windows 앱 9개를 옮겨 공개 작품이 10개가 됐다 (Arkurator 포함). 초안 '하드웨어 모니터링'·'SSH 터미널'은 CMG Monitor·WLT 로 대신했다
- [x] 초안 2개(Skill Hub, 로봇 프로젝트)는 사용자 요청으로 지웠다 (`.local/trash`, 2026-11-26)
- [x] Library 4칸(1280px 부터)·유형별 칸과 가로 점선, 관리자 작품만 보이게 (시험), Arkurator 아이콘, JohnnyStudio 작품 등록 (2026-11-26)
- [x] Library 를 Store·Showroom 의 공식 목록으로: 카드 → Store 앱·Showroom 서비스 화면, 옛 상세 주소는 넘겨 주기, 공식 목록(`?official=true`)에 맞추기, 즐겨찾기 하나로 ([ADR-0015](04_architecture/adr/0015-library-as-official-view.md)) (2026-11-27)
- [x] 작품 유형: '데스크톱 툴' → '데스크톱 앱', '안드로이드 앱'(Google Play 주소·APK) 추가 ([ADR-0016](04_architecture/adr/0016-android-app-type.md)) (2026-11-27)
- [x] 메뉴 'Story ▾'(Library · Life Log · Blog · 영상 · 사진 · 글 · 하드웨어), 유형별 페이지 `/story/<유형>/`, Library 는 앱·서비스만 ([ADR-0018](04_architecture/adr/0018-story-menu.md)) (2026-11-27)
- [x] Story 아래 페이지에 현재 위치(`Story › 영상`)와 Story 탭 (ADR-0018 결정 5) (2026-11-28)
- [x] Story 의 첫 화면을 Life Log 로: Story ▾·탭·바닥글 순서를 Life Log · Library · Blog · … 로 (ADR-0018 결정 6) (2026-12-03)
- [x] 헤더를 Life Log · Library · Work with me · About | Store ▾ · Showroom 으로: 'Story ▾' 를 펼치지 않는 'Library'(바로 `/library/`)로 바꾸고 Life Log 를 맨 위 칸으로. Blog·영상·사진·글·하드웨어는 Library 페이지의 탭과 바닥글, 현재 위치는 `Library › 영상` ([ADR-0027](04_architecture/adr/0027-library-life-log-top-menu.md)) (2026-12-05)
- [x] 홈 히어로의 '함께 일하기' 버튼을 뺐다 (마지막 안내의 버튼과 메뉴는 그대로) (2026-12-05)
- [x] 헤더 오른쪽 위를 연두색으로 통일(테마 · ★ My Studio 와 개수 · 계정과 표시 이름 · ⚙ 설정). 설정 버튼을 바닥글에서 헤더로 (2026-11-28)
- [x] 헤더 오른쪽 위 순서를 테마 · 설정 · 즐겨찾기 · 계정으로 (2026-11-28)
- [x] 설정 화면을 왼쪽 메뉴(사이드바)로, 메뉴마다 칸 하나. 내 계정 카드는 계정 설정으로, 사용자 현황은 운영자만 (2026-11-28)
- [x] 설정 > 사용자 현황을 참고 그림(KPI 대시보드)의 배치로: KPI 칸·비율 링·도넛·반원 게이지·주별 가입 증감 (2026-11-28) [실제 운영자 화면 확인 필요]
- [x] 설정 > 회원 목록(운영자만): 이메일·표시 이름 찾기·정렬·50명씩, 회원 자세히(계정·게시자·로그인한 기기·올린 앱과 서비스). 개인정보처리방침에 '운영자의 회원 관리' 추가 (2026-11-29) [실제 운영자 계정으로 확인 필요]
- [x] 홈 '다루는 작품'·'공개 작품' 개수를 Library 와 같게: 작품 파일만 세서 Showroom 에만 올린 공식 서비스 2개가 빠졌었다 (웹 서비스 2 → 4, 공개 작품 13 → 15) (2026-11-29)
- [x] Life Log·홈 '최근 기록'에 Store·Showroom 에만 올린 공식 앱·서비스를 더한다: Store 화면에서 올린 Android 앱 Pingpong League 가 빠졌었다 (작품 파일이 없어서). 목록 API 에 `published_at` ([ADR-0022](04_architecture/adr/0022-life-log-official-apps.md)) (2026-12-01)
- [x] Life Log 에 공개한 Story 영상도 더한다. 같은 이름의 작품은 먼저 공개한 유형을 본줄로, 나중에 더한 다른 유형(웹 서비스 → 안드로이드 앱)을 브랜치로 그린다 (git 그래프처럼, ADR-0022 결정 9~12) (2026-12-01)
- [x] Life Log 의 부모 노드: 운영자가 `/log/` 에서 줄마다 '부모 노드'를 고른다 (API `lifelog_links`, 기본은 루트). 같은 부모를 고른 기록들은 "<부모 제목>에서 갈라진 브랜치" 하나에 시간순, 브랜치 위의 기록에서도 갈라진다 ([ADR-0025](04_architecture/adr/0025-life-log-parent-nodes.md)) (2026-12-04) [실제 운영자 계정으로 저장 확인 필요]
- [x] Library 에 공개한 Story 영상을 '영상' 칸으로 더하고, 홈 '공개 작품'·'다루는 작품' 개수도 같은 목록을 센다 ([ADR-0026](04_architecture/adr/0026-library-includes-story-videos.md)) (2026-12-04)
- [x] 헤더 오른쪽 위의 테마·설정 버튼을 흰색으로 (밝은 테마에서는 짙은 남색, 즐겨찾기·계정은 연두색 그대로) (2026-11-29)
- [x] Showroom 서비스 주소·소개 자료 링크에 http 와 공인 IP 주소 허용, http 서비스에 암호화 안 됨 알림 ([ADR-0019](04_architecture/adr/0019-showroom-http-and-public-ip.md)) (2026-11-28)
- [x] 계정 정보에 표시 이름(보기·바꾸기). 'Store·Showroom 표시 이름'을 '표시 이름' 하나로 (2026-11-28)
- [x] Library 웹 서비스와 Showroom 목록: 사이트 화면(소개 자료 그림 모음의 첫 장)을 크게, 한 줄에 두 장 (2026-11-28)
- [ ] Store 의 'takescreenshot' 이름을 작품 파일과 같은 'TakeScreenShot' 으로 (Library 에서 불러온 뒤 이름이 바뀌어 보인다)
- [ ] 대표 작품(`featured`) 고르기 (관리 화면 `/admin/` 으로)
- [ ] 앱 9개의 설치 파일(180MB, 지금 `.local/files/`)을 서버 설정(deploy/README §2-1) 뒤 `/opt/johnnystudio/files/` 로 옮기기: `rsync -a .local/files/ /opt/johnnystudio/files/`
- [ ] 작품 이미지 (webp), 다운로드 파일 업로드
- [ ] `profile.yaml` 의 서비스 목록·연락처, About 운영자 소개 (`grep -rn "TODO(content)"`)
- [x] 뷰어 예시 `sample-*` 5개 지움 (2026-11-24, 커밋 `7ec8ffc` 에 남아 있다)
- [x] Microsoft Store 주소 (`microsoftStore`): CMG Monitor·Johnny-Dir·WLT·Screen-REC·TakeScreenShot (2026-11-24). 카드·상세에 Microsoft Store 아이콘 (`brand/microsoft-store.svg`, 같은 날)
- [ ] 사용자: JohnnyPlanner·SpaceSense AI 의 Microsoft Store 주소 (받은 주소가 각각 CMG Monitor·Screen-REC 의 것이었다), 나머지 앱(Johnny Mecro·SmartFolder Organizer·SentinelLite-AV)도 있으면
- [ ] 사용자: Microsoft Store 아이콘을 지금처럼(다시 그린 그림) 쓸지, Microsoft 공식 배지로 바꿀지

### 품질 ⏳

- [ ] 브라우저 상호작용 테스트를 저장소에 넣는다 (임시 Playwright 스크립트로 확인만 함: 2026-11-05 사이트 18개, 2026-11-09 관리 화면 23개)
- [ ] Lighthouse(성능·접근성) 점검, 스크린리더 확인
- 참고: pixtuoid 의 Playwright·Lighthouse CI·gitleaks 설정 ([pixtuoid 검토](02_planning/features/pixtuoid.md) §3 D, 2026-11-23)

### 공개 ⏳

- [ ] 도메인 결정 → DNS 를 Cloudflare 로 ([ADR-0006](04_architecture/adr/0006-cloudflare-tunnel.md))
  - 2026-11-22 확인: `johnnystudio.net` 이 이미 집 공인 IP 를 가리키고, 저장소 밖 nginx 사이트(certbot HTTPS, 2026-11-16)가 443 → `127.0.0.1:4000`(지금은 개발 서버)으로 넘긴다. 이 도메인을 쓸지, Tunnel 로 바꿀지 정해야 한다 `[확인 필요]`
- [ ] 서버 1회 설정 + Tunnel ([deploy/README.md](../deploy/README.md) §2, §4, sudo 필요: 사용자)
- [ ] 출시 체크리스트 ([deploy/README.md](../deploy/README.md) §7): 색인 허용, sitemap, canonical, OG 이미지
- [x] GitHub 원격 저장소 연결 (2026-11-06, `Jounghyunkim/johnnystudio`, `main` push 완료. 공개 여부 확인 전)
- [ ] CI 로 `scripts/check.sh` 실행 (참고: [pixtuoid 검토](02_planning/features/pixtuoid.md) §3 D)

## Store (회원 앱) ⏳ (구현 완료, 운영 설정 전)

> [기능 명세](02_planning/features/store.md) · [ADR-0012](04_architecture/adr/0012-member-store.md) (제안됨): 회원이 올린 Windows 앱을 운영자가 승인한 뒤 공개한다. 파일은 지금은 같은 도메인에서 낸다.

- [x] 결정 (2026-11-24, 사용자): 운영자 승인 후 공개, Windows 파일 내려받기만, 지금은 johnnystudio.net, 메뉴 이름 Store → ADR-0012
- [x] API `api/app/store/`: 조각 업로드, 설치 파일 분석(JohnnyStore `pe_extractor`, 자식 프로세스), ClamAV, 검토·숨김·차단·신고, X-Accel 내려받기, 아이콘 바꾸기, 탈퇴 정리. 의존성 4개 추가 (pefile·icoextract·pillow·olefile)
- [x] 화면: `/store/` · `/store/app/` · `/store/new/` · `/store/mine/` · `/store/manage/` · `/store/terms/`, 메뉴 Store
- [x] Store 목록에 Library 의 공개된 Windows 앱 10개를 '공식'으로 함께 (2026-11-24, 원본은 `content/` 그대로)
- [x] 개발 서버 운영자 이메일 설정 (`api/.env.local`, 2026-11-24)
- [x] 운영자 '검토' 버튼(Store·Showroom 목록, 운영자에게만), 운영자가 회원 앱 정보·아이콘 고치기 (검토 화면·앱 상세, 약관 판 `2026-11-24.3`) (2026-11-24)
- [x] 올린 사람·운영자가 앱·버전 지우기 (내 앱·앱 상세·검토 화면) (2026-11-24)
- [x] 공식 앱·서비스를 DB 로 ([ADR-0014](04_architecture/adr/0014-official-apps-in-store-db.md)): Store 앱 11개·Showroom Arkurator 를 개발 DB 로 옮김, '공식' 표시, Library 는 'Store에서 내려받기', `scripts/import-official.sh` (2026-11-26)
- [ ] 운영 서버: 운영 DB 를 만든 뒤 `scripts/import-official.sh` 한 번 (deploy/README §3-8)
- [ ] 사용자: ADR-0014 확정
- [x] Store 앱 즐겨찾기, My Studio 를 JohnnyStudio·Store 두 구역으로 (2026-11-24)
- [ ] (원하면) Showroom 서비스도 즐겨찾기
- [x] 문서: Store 이용약관(JohnnyStore 문안을 고침), 개인정보처리방침, nginx·systemd·`api.env.example`, deploy/README §3-7
- [x] 확인: API 테스트 107개, 실제 nginx 로 22개 항목, 헤드리스 Chrome 화면 15장, `check.sh` 통과
- [ ] 사용자: ADR-0012 확정, 한도 기본값(300MB · 2GB · 24시간 10번)과 신고 보관 기간(1년) 확인
- [ ] 사용자: Store 이용약관의 운영자 이름·연락처·시행일 (`TODO(content)`), 법률 검토 여부 `[확인 필요]`
- [ ] 사용자: 약관 제5조 5 (운영자가 회원 앱·서비스의 정보·아이콘·소개 자료·서비스 주소를 고친다) 문안 확인 (AI 가 쓴 문안, 판 `2026-11-26`)
- [ ] 운영 서버 설정 (deploy/README §3-7, sudo: 사용자): `/opt/johnnystudio/store`, `sudo apt install clamav clamav-freshclam`, 운영자 이메일, nginx·systemd 다시 설치, 확인 1~5
- [ ] Store 파일 백업 (DB 백업과 같은 주기) `[확인 필요]`
- [x] Store ▾ 플랫폼별 하위 메뉴(전체 앱 · Windows · Android · Mac · Linux 앱)·탭·현재 위치, 앱 올리기의 플랫폼 고르기, 플랫폼별 형식 검사와 분석(APK 매니페스트·resources.arsc·적응형 아이콘, .app·.icns·Mach-O, pkg, dmg, deb·rpm·AppImage), 상세의 플랫폼별 확인 명령·서명 문구·설치 방법, Library 의 Store Android 앱은 '안드로이드 앱' 칸 ([ADR-0020](04_architecture/adr/0020-store-platforms.md)) (2026-11-30)
- [ ] 사용자: ADR-0020 확정 (앱 하나 = 플랫폼 하나, 받는 형식), 약관 제1조 4 문안 (판 `2026-11-30`, AI 가 쓴 문안)
- [ ] 실제 APK·dmg·pkg·.app zip·deb·rpm·AppImage 파일로 분석 확인 (지금은 테스트가 만든 견본 파일로만) `[확인 필요]`
- [ ] (재검토 조건이 생기면) 공개 내려받기를 별도 등록 도메인으로: `JOHNNYSTUDIO_STORE_FILES_ORIGIN` + 그 도메인의 nginx server 블록
- [ ] (나중에) 공유 키트(바로 받기 링크·배지·QR)를 Store 앱에도

## 소개 자료 (Store·Showroom 게시물 꾸미기) ⏳ (구현 완료, 운영 설정 전)

> [기능 명세](02_planning/features/listing.md) · [ADR-0013](04_architecture/adr/0013-listing-kit.md) (제안됨): 항목은 Microsoft Store 와 함께 쓰고, md·zip 은 브라우저에서 읽고, 웹 화면 캡처는 AI 도구가 회원 PC 에서 한다.

- [x] 항목 검토 (Microsoft Store Partner Center 칸·한도와 대조, 2026-11-25)
- [x] API: `app/listing.py`, 새 테이블 2개, 소개 자료 저장·그림 올리기·그림 내주기, 연관 검색어 검색, 설명 10,000자·바뀐 점 1,500자
- [x] 웹: AI 키트(프롬프트 복사·양식 내려받기), md·zip 불러오기(의존성 없는 zip 읽기), 편집·미리보기, Microsoft Store 제출용 항목, 상세의 리뷰 글 모양, 소개 꾸미기 `/store/listing/`·`/showroom/listing/`, 안내 `/store/guide/`
- [x] nginx: `/api/store/apps`·`/api/showroom/services` 본문 128k, 그림 요청 제한 따로
- [x] 확인: API 테스트 10개, 웹 테스트 16개, 실제 nginx 15개 항목, 헤드리스 Chrome 30개 항목, `check.sh` 통과
- [ ] 사용자: ADR-0013 확정, 이용약관을 고칠지(소개 자료·지원 연락처 공개) `[확인 필요]`
- [ ] 사용자: 실제 AI 도구(Claude Code·Gemini CLI)로 프롬프트를 써 보고 양식이 맞는지
- [ ] 운영 서버: nginx 다시 설치 (deploy/README §3-7 의 4)
- [ ] (원하면) Library 관리 도구(`/admin/`)에서도 같은 양식 불러오기

## Story 영상 ⏳ (구현 완료, 운영 설정 전)

> [기능 명세](02_planning/features/story-video.md) · [ADR-0021](04_architecture/adr/0021-story-videos-in-api.md) (제안됨): 운영자만 사이트 화면에서 넣고, API·DB 에 둔다 (사용자 결정 2026-12-01).

- [x] API `api/app/story/`: 8MB 조각 업로드·형식 확인·MP4 길이, YouTube 주소 읽기(ID 만), 공개·비공개, 썸네일(자식 프로세스 WebP), X-Accel 영상 파일(Range), 공개 영상 수. 테이블 `story_*` 2개 (2026-12-01)
- [x] 화면: `/story/video/`(목록·운영자 '영상 넣기') · `/story/video/watch/?v=` · `/story/video/new/` · `/story/video/edit/?v=`, '지금 장면을 썸네일로', 홈 '다루는 작품'의 영상 줄에 공개 수 (2026-12-01)
- [x] nginx(`/api/story/uploads`·`/api/story/videos`·`/_story_videos/`, 요청 제한 `johnnystudio_story_upload`), systemd `ReadWritePaths`, `api.env.example`, deploy/README §3-9
- [x] 확인: API 테스트 30개, 웹 테스트 23개, 실제 nginx 14개 항목, 헤드리스 Chromium 32개 항목, `check.sh` (2026-12-01)
- [x] YouTube 주소를 넣으면 제목·설명(소개·목차·링크·영상 정보)·날짜·길이를 채운다: `POST /api/story/youtube`(운영자, 영상 ID 로 만든 `www.youtube.com` 주소만), `lib/story-youtube.ts`, 썸네일 칸에 YouTube 썸네일 바로 보이기 ([ADR-0023](04_architecture/adr/0023-youtube-autofill.md)). 확인: API 테스트 14개·웹 테스트 14개 추가, 헤드리스 Chromium 26개 항목(실제 YouTube 영상 2개), `check.sh` (2026-12-03)
- [ ] 사용자: ADR-0021·ADR-0023 확정, 한도(파일 2GB · 설명 10,000자) 확인
- [ ] 운영 서버에서 YouTube 정보 읽기 확인 (deploy/README §3-9 의 6): 운영 API 가 `www.youtube.com` 에 나갈 수 있어야 한다 `[확인 필요]`
- [ ] 운영 서버 설정 (deploy/README §3-9, sudo: 사용자): `/opt/johnnystudio/story`, nginx·systemd 다시 설치, 확인 1~5
- [ ] 실제 휴대폰·카메라 영상(H.264 MP4, HEVC .mov)으로 재생 확인 `[확인 필요]` (시험 Chromium 에는 H.264 가 없어 WebM 으로만 재생을 확인했다)
- [ ] 영상 폴더 백업 주기 `[확인 필요]`
- [ ] (원하면) 태그·재생 목록, 큰 파일 이어 올리기

## Story 글 ⏳ (구현 완료, 손글씨 글꼴 만들기·배포 전)

> [기능 명세](02_planning/features/story-article.md) · [ADR-0024](04_architecture/adr/0024-story-posts-handwriting-font.md) (제안됨): 운영자의 손글씨 글 모음. 서체 = 손글씨 글꼴 파일, 글은 글자로 저장하고 브라우저가 그린다 (사용자 결정 2026-12-04).

- [x] `docs/손글씨_기능.md` 검토와 공개 대안 비교 (조합형 글꼴 도구 6개·한글 생성 모델 7개·변환기 4개, README·모델 카드만 읽음) → MX-Font 대신 글꼴 파일 방식 (2026-12-04)
- [x] API `api/app/story/posts.py`: 서체(글꼴 파일 올리기·바꾸기·기본·글자 범위 요약·지우기), 글(쓰기·고치기·공개·지우기), 글꼴 파일은 공개 글이 쓰는 서체만 공개. 테이블 `story_fonts`·`story_posts` (2026-12-04)
- [x] 화면: `/story/article/`(목록) · `read/?p=`('보통 글씨로 보기'·'이미지로 저장') · `new/` · `edit/?p=` · `handwriting/`(내 손글씨: 서체 관리·변환해 보기). 종이 3종·글자 크기 3단·흔들림 3단, 서체에 없는 글자 알림 (2026-12-04)
- [x] 확인: API 테스트 14개, 웹 테스트 37개, 헤드리스 Chromium 34개 항목(출시 빌드 + CSP 헤더, 시험용 글꼴, 두 테마·390px), `check.sh` (2026-12-04). nginx·systemd·`api.env` 는 바뀌지 않는다 (deploy/README §3-10)
- [ ] 사용자: **실제 손글씨 글꼴 만들기** (명세 §4 의 비교 시험: 폰트공방·ayun-jeong 사이트 등에서 종이에 쓴 글씨로 TTF 를 만들어 '내 손글씨'에 올린다). 결과를 보고 방식·도구를 정한다
- [ ] 사용자: ADR-0024 확정 (특히 **손글씨 글꼴 파일이 공개되는 것**), 본문 한도 3,000자, 어두운 테마의 종이 색, '글' 메뉴 설명 문구(`lib/story.ts` 의 `TODO(content)`)
- [ ] 실제 손글씨 글꼴로 두 테마·실제 휴대폰에서 확인 `[확인 필요]` (지금까지는 네모·세모로만 된 시험용 글꼴과 Chromium 으로만 봤다. Firefox·Safari·iOS 는 보지 못했다)
- [ ] 운영 서버: 배포 뒤 deploy/README §3-10 의 확인 (운영 PostgreSQL 에 테이블이 생기는지, 글꼴 파일 응답 헤더)
- [ ] (원하면) 사이트 안에서 사진으로 글꼴 만들기(명세 §7), Life Log·홈 '다루는 작품'의 글 줄에 공개 글 더하기

## 같은 서버의 다른 서비스 ⏳

- [x] My Claude Inspector: 최신 코드(`c6acf01`)를 M8 `127.0.0.1:3300` 에서 실행, Library 작품 `my-claude-inspector` (설치 파일 v0.1.2) (2026-11-24, deploy/README §9)
- [ ] 사용자: 공개 주소 DNS(예: `inspector.johnnystudio.net`) → nginx 사이트·certbot (deploy/README §9). 공개되면 작품 링크 '사용량 랭킹'을 M8 주소로 바꿀지 정한다
- [ ] M8 을 다시 켜면 `screen` 세션이 사라진다. 오래 둘 거면 systemd 서비스로 (sudo)

## Showroom (회원 웹 서비스) ⏳ (구현 완료, 운영 설정 전)

> [기능 명세](02_planning/features/showroom.md) · [ADR-0012](04_architecture/adr/0012-member-store.md) 결정 12·13: Store 와 같은 수준에서 회원이 만든 웹 서비스를 소개한다. 메뉴는 About 오른쪽 구분선 뒤 (Store · Showroom).

- [x] 메뉴: Library · Life Log · Work with me · About | Store · Showroom, 홈 히어로에 Store·Showroom 버튼 (2026-11-24. 처음의 Library 펼침 메뉴는 같은 날 바꿨다)
- [x] API `api/app/showroom/`, 화면 `/showroom/` · `/showroom/service/` · `/showroom/new/` · `/showroom/mine/`, 검토는 `/store/manage/` 안
- [x] Library 의 웹 서비스(Arkurator)를 '공식'으로 함께
- [x] 약관에 Showroom 조항 (판 `2026-11-24.2`, 올리는 회원이 다시 동의), 개인정보처리방침
- [ ] 사용자: 이름(Showroom)·분류 9개·한도(24시간 10개, 회원당 50개) 확인
- [x] 운영자가 Showroom 서비스도 고치기·지우기 (서비스 상세·검토 화면·소개 꾸미기). 운영자가 고치면 상태 그대로, 운영자가 바꾼 주소는 다시 검토하지 않는다 (약관 판 `2026-11-26`) (2026-11-26)
- [ ] 운영 서버: nginx 다시 설치 (deploy/README §3-7 확인 6)

## JohnnyStore 통합 ⏳ (S1·S5 완료)

> [통합 문서](02_planning/features/johnnystore-integration.md) · [ADR-0011](04_architecture/adr/0011-absorb-johnnystore.md): JohnnyStudio 기준으로 흡수하고, 파일을 올리는 사람은 운영자뿐이다.
> 2026-11-24 에 회원 업로드를 운영자 승인제로 받기로 바꿨다 (S5 → 위 "Store", ADR-0012).
> S1 이 위 "콘텐츠"의 데스크톱 앱을 채운다 (초안 `ssh-terminal`·`hardware-monitor` 는 스토어의 WLT·CMG Monitor 로 대신한다).

- [x] 검토: 두 서비스 비교, 철학 충돌(누가 올리나), 일원화 방식, 구조, 보안·운영, 단계 계획 (2026-11-22)
- [x] 결정 (2026-11-22): 올리기는 운영자만(Q1), 겹치는 앱 2개는 같은 앱(Q3), 상태·날짜는 스토어와 같게(Q4: 운영 중, 2026-11-16) → ADR-0011
- [x] 스토어(4000)가 공인 주소로 열려 있고 가입이 `open` 이던 것을 닫았다 (Q8, 통합 문서 §5 X1)
- [x] 나머지 결정 (2026-11-22): 이름 "JohnnyStore" 는 남기지 않음(Q2), 옛 링크 리다이렉트 없음(Q5), 검사는 로컬 ClamAV 만(Q6), 설치 파일은 홈 서버에서만(Q7), 저장소 제거(Q9)
- [x] 스토어 종료·저장소 제거: 전체를 `~/workspace/backup/johnnystore/johnnystore-20261122.tar.gz` 로 보관·확인한 뒤 지웠다 (통합 문서 §3-3)
- [x] S0 준비: JohnnyStudio 미커밋 작업 커밋 (2026-11-22, 작품 관리 `f336188` + 통합 문서)
- [x] S1 콘텐츠 이관 (2026-11-22): 보관본의 앱 9개 → `content/assets/` → 공개 (운영 중, 2026-11-16). 설치 파일 SHA-256 9개 일치. S2 의 앱 아이콘(`icon`)도 앞당겨 넣었다
- [ ] S2 배포 엔진: 설치 파일 분석·ClamAV 검사를 관리 도구에, 상세 화면에 아키텍처·검사 결과, OG (ADR 예정. 2026-11-25 에 0013 은 소개 자료가 썼다). 분석기·검사 모듈은 Store 에서 먼저 만들었다(`api/app/store/analyze.py`·`scan.py`). 관리 서버가 부르는 연결이 남았다. 먼저 사용자가 `sudo apt install clamav`. 앱 9개는 ClamAV 설치 뒤 한 번에 검사
- [ ] S3 공유 키트: `/d/<slug>/`, 배지, QR (도메인 확정 뒤)
- [x] GitHub 저장소 삭제 (2026-11-22, 먼저 bundle 로 보관)
- [ ] 마무리: S2 이식 뒤 보관본(tar.gz·bundle) 삭제 (분석기·약관 문안은 Store 로 옮겼다). 공유기 4000 포트는 JohnnyStudio 개발 서버가 쓴다 (인터넷 공개 개발을 끝내면 닫는다)
- 비공개 공유(테스터·의뢰인)는 Phase 3 Client Room 에서 (ADR-0011 결정 5). 회원 업로드는 Store 에서 운영자 승인제로 (ADR-0012)

## Phase 1.5: 웹 패키지 샌드박스 (선택)

- [ ] 별도 출처(`play.<도메인>`)에서 zip 패키지 서빙, CSP `frame-src` 에 추가
- 로그인이 생겼으므로 웹 패키지는 **절대 포털과 같은 출처**(`<도메인>/…`)에 두지 않는다 (ideation R4: 패키지 안의 스크립트가 로그인 세션으로 API 를 부를 수 있다). 지금은 `playUrl` 을 쓰는 작품이 없고, CSP `frame-src` 가 YouTube 만 허용한다

## Phase 2: 회원과 My Studio ⏳

### 회원 가입·로그인 ✅ (2026-11-05, 서버 설치 전)

- [x] ADR-0007: 매직 링크 + FastAPI(`api/`, 인증 단일 권위), 웹은 정적 유지, CSP 는 페이지별 해시 `<meta>` (서버 모드·nonce·Docker 는 보류)
- [x] API: 링크 요청·확인(=가입), 세션 쿠키, 로그아웃, 모든 기기 로그아웃, 탈퇴. 요청 제한, Origin 검사. pytest 55개 (SQLite·PostgreSQL 18 모두 통과)
- [x] 화면: `/login/`, `/login/verify/`, `/account/`, 헤더의 로그인/계정, `/privacy/` (초안)
- [x] ADR-0008 (2026-11-06): 가입은 이메일 인증 → 비밀번호 설정, 로그인은 이메일 + 비밀번호(scrypt), `/signup/`·`/login/reset/`, 비밀번호 변경, 실패 횟수 제한
- [x] 배포 도구: nginx `/api/`, systemd 유닛, `api.env.example`, `app.check_config`, `dev.sh`·`preview.sh` 가 API 도 띄움
- [ ] 메일 발송 방법 결정 (SMTP 업체, SPF·DKIM) `[확인 필요]`
- [ ] 서버 설치: PostgreSQL 역할·DB, `api.env`, systemd ([deploy/README.md](../deploy/README.md) §3, sudo: 사용자)
- [ ] 개인정보처리방침: 운영자·연락처·발송 업체·백업 보관 기간 (`TODO(content)`), 법률 검토 여부 `[확인 필요]`
- [ ] DB 백업 (`pg_dump` 주기, 외부 사본). 비밀번호 해시가 들어 있으므로 백업 파일도 암호화한다
- [ ] 운영 DB 에 처음 설치하기 전에 Alembic 기준 마이그레이션 만들기 (ADR-0008 결정 9)
- [ ] (Phase 3 전) 2단계 인증 검토

### 그 밖의 Phase 2

- [x] 설정 화면 `/settings/` (헤더 오른쪽 위 ⚙ 버튼, 2026-11-28 바닥글에서 옮김): 사용자 현황(운영자 전체 현황은 개수만 + 차트: 가입 추이·마지막 로그인·상태·내려받기 상위), 표시 이름 바꾸기, 앱 설정(테마·이메일 기억, 운영 설정 읽기 전용), 캐시 지우기(`Clear-Site-Data`)·저장 값 지우기 ([기능 명세](02_planning/features/settings.md)) (2026-11-26)
- [x] 설정 화면에 **계정 설정** 칸(일반 설정 아래): 비밀번호 정하기·바꾸기와 회원 탈퇴를 계정 화면에서 옮김. 계정 화면에는 계정 정보·로그아웃과 이리로 오는 링크 (2026-11-28)
- [ ] 브랜치 `feat/store-showroom-admin-settings` (`beae0dd`) 를 main 에 합치기
- [ ] (원하면) 운영 설정을 화면에서 바꾸기 (설정 테이블 + ADR 먼저)
- [x] 회원 즐겨찾기를 계정(DB)에: 다른 브라우저·기기에서도 같은 My Studio, 로그인하면 브라우저 목록을 옮김 ([ADR-0017](04_architecture/adr/0017-member-bookmarks.md)) (2026-11-27)
- [ ] (필요하면) Google OAuth
- [ ] 문의 폼

## Phase 3: Client Room

- [ ] 초대·권한, MinIO 비공개 저장소, 만료형 다운로드 링크
- [ ] 결과물 버전 → 검수 요청 → 승인 → 납품, 요청·피드백 스레드
- [ ] 이메일 알림, 감사 로그, 암호화 백업

## Phase 4: 자동 Life Log + JohnnyBot

- [ ] 외부 피드(GitHub, 블로그, YouTube) 수집
- [ ] Arkurator RAG 재사용으로 JohnnyBot (공개 콘텐츠만)
- [ ] 쿠키 없는 셀프 호스팅 분석
