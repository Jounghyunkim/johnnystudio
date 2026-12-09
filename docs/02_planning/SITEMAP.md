# 사이트맵

> **상태**: Phase 1 구현 완료 (자리표시 콘텐츠 일부 남음). Phase 2 회원 가입·로그인 구현 (메일 발송 설정 전). 구역 구조는 [ideation.md](../ideation.md) §0.
> **Last Updated**: 2026-12-05

## 페이지

| 주소 | 구역 | 페이지 | 역할 | 상태 |
|---|---|---|---|---|
| `/` | — | 홈 (랜딩) | 히어로(한 줄 정의 + 다루는 작품 8가지 유형과 공개 개수 (2026-11-27: '데스크톱 툴' → '데스크톱 앱', '안드로이드 앱' 추가, ADR-0016. 개수와 '공개 작품'은 Library 와 같은 목록(작품 파일 + Store·Showroom 공식 목록)을 브라우저에서 센다, 2026-11-29), 버튼: Library 둘러보기 · Store · Showroom (2026-12-05: '함께 일하기' 버튼은 뺐다. 마지막 안내의 버튼과 메뉴는 그대로)), 대표 작품(하나면 넓은 카드), 이렇게 쓰세요(둘러보기·바로 쓰기·모아 두기·함께 일하기), 최근 기록, 자주 묻는 질문, 마지막 안내 — **여섯 구역** (2026-12-05 사이트 검토: '일하는 원칙'·'함께 일하는 방식'은 About·Work with me 와 같은 내용이라 뺐다). 유형 표는 작품이 있는 유형만 줄로 보이고 나머지는 '준비 중' 한 줄. 공개 작품·기록 수와 최근 기록은 빌드할 때 읽은 공개 목록으로 HTML 에 들어 있다 ([ADR-0031](../04_architecture/adr/0031-build-snapshot.md)). 문구는 `profile.yaml` 의 `landing` | ✅ |
| `/library/` | Showcase | Library | 앱·서비스 작품 (영상·사진·글·하드웨어는 Story 페이지, ADR-0018): 검색, 유형 필터, 정렬. 상태가 주소(`?q=&type=&sort=`)에 남는다. 유형(웹 서비스·데스크톱 앱 …)마다 칸을 나누고 칸 사이에 가로 점선, 카드는 1280px 부터 4칸 (2026-11-26). **Store·Showroom 에서 JohnnyStudio(운영자 계정)가 올린 공식 앱·서비스만** 모은 곳이다: 빌드된 카드(작품 파일)를 브라우저에서 공식 목록(`?official=true`)에 맞추고, 카드를 누르면 Store 앱·Showroom 서비스 화면으로 간다 (2026-11-27, [ADR-0015](../04_architecture/adr/0015-library-as-official-view.md)). 회원 앱·서비스는 Store·Showroom 에만 (시험이 확인한다). **웹 서비스 칸은 사이트 화면을 크게**: 한 줄에 두 장(휴대폰 한 장), 위에 Showroom 소개 자료 그림 모음의 첫 장(16:9), 없으면 아이콘을 크게 (2026-11-28 사용자 요청, `site-card.tsx`) | ✅ |
| `/library/<slug>/` | Showcase | 작품 상세 | Store·Showroom 으로 옮긴 작품(`storeApp`·`showroomService`)은 그 화면으로 **넘겨 주기만** 한다 (meta refresh + 링크, 색인 안 함). 코드가 없는 작품(영상·사진·글·하드웨어, 옮기지 않은 앱)만 유형별 뷰어(실행·다운로드·체험·영상·사진·원문), 소개, 비슷한 작품 | ✅ |
| `/store/` | Store | Store 전체 앱 | 머리글에 현재 위치(`Store › 전체 앱`)와 Store 탭(전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱). Library 의 공식 앱('공식', 누르면 Library 상세) + 회원이 올리고 운영자가 승인한 앱(모든 플랫폼, 카드에 플랫폼 이름): 검색·분류·정렬(`?q=&category=&sort=`). 회원 앱은 브라우저에서 API 로 읽는다. 개발 서버의 운영자에게는 공식 카드에 작품 지우기(Library 에서도 사라짐) ([ADR-0012](../04_architecture/adr/0012-member-store.md), [기능 명세](features/store.md)) | ✅ |
| `/store/windows/` · `/store/android/` · `/store/macos/` · `/store/linux/` | Store | Store 플랫폼별 앱 | 전체 앱과 같은 목록을 그 플랫폼만 (API `?platform=`). 머리글의 '<플랫폼> 앱 올리기'는 그 플랫폼을 고른 채로 `/store/new/?platform=` 을 연다. 빈 목록이면 '앱 올리기' ([ADR-0020](../04_architecture/adr/0020-store-platforms.md), 2026-11-30) | ✅ |
| `/store/app/?id=<코드>` | Store | Store 앱 상세 | 현재 위치 `Store › Android 앱 › 앱 이름`. Library 의 데스크톱 앱을 누르면 오는 설명 화면이기도 하다 (즐겨찾기는 Library 와 같은 slug, ADR-0015). 대표 그림, 내려받기, 검사 결과·SHA-256·플랫폼에 맞는 확인 명령·서명 문구·설치 방법(ADR-0020)·VirusTotal 검색 링크, 소개 자료(추천 대상·기능·화면·사용 방법·설명·질문, 옆에 '한눈에'), 이전 버전, 공유 주소, 신고. 올린 사람·운영자에게는 머리글의 '편집'(소개 꾸미기 화면: 이름·설명·분류·아이콘·소개 자료)과 앱/버전 지우기, 올린 사람에게 새 버전 올리기 (겹치던 '정보 고치기'·'아이콘 바꾸기'·'검토 화면'은 2026-11-26 에 뺐다) | ✅ |
| `/store/new/` | Store | 앱 올리기 | 로그인 → 표시 이름·약관 동의 → **플랫폼 고르기**(Windows·Android·Mac·Linux, `?platform=` 에 남는다, ADR-0020) → 그 형식의 파일 → 분석으로 채운 양식 + AI 키트(프롬프트 복사·소개 자료 불러오기)·소개 자료 편집 → 검토 요청. `?app=<코드>` 는 새 버전. 색인 안 함 ([ADR-0013](../04_architecture/adr/0013-listing-kit.md)) | ✅ |
| `/store/listing/?app=<코드>` | Store | 앱 소개 꾸미기 | 소개 자료 편집·불러오기·미리보기·Microsoft Store 제출용 항목. 올린 사람·운영자. 색인 안 함 ([기능 명세](features/listing.md)) | ✅ |
| `/store/guide/` | Store | 소개 자료 만들기 | 항목 표(Microsoft Store 칸과 대조), 파일 묶음, 지킬 것, 프롬프트 복사·양식 내려받기 (Store·Showroom 공용) | ✅ |
| `/store/mine/` | Store | 내 앱 | 검토 상태·사유·검사 결과, 고치기·아이콘·새 버전·지우기. 색인 안 함 | ✅ |
| `/store/manage/` | (운영) | Store·Showroom 검토 | 검토 대기·신고·숨김·차단, 앱마다 편집(소개 꾸미기 화면 `/store/listing/?app=`)·아이콘 바꾸기·지우기 (아래에 Showroom 절, 서비스마다 편집·지우기). 운영자 이메일만 (API 가 판단). Store·Showroom 목록의 '검토' 버튼(운영자에게만 보임)으로 들어온다. 색인 안 함 | ✅ |
| `/store/terms/` | Store | Store·Showroom 이용약관 | `content/pages/store-terms.md` | ✅ (운영자·연락처는 `TODO(content)`) |
| `/showroom/` | Showroom | Showroom 목록 | Library 의 웹 서비스('공식') + 회원이 소개하고 운영자가 승인한 웹 서비스. 검색·분류·정렬. 카드는 사이트 화면을 크게(그림 모음의 첫 장, 한 줄에 두 장, Library 웹 서비스와 같은 카드, 2026-11-28). 카드의 '열기'는 새 탭. 개발 서버의 운영자에게는 공식 카드에 작품 지우기 ([기능 명세](features/showroom.md)) | ✅ |
| `/showroom/service/?id=<코드>` | Showroom | 서비스 상세 | 대표 그림, 서비스 열기, 소개 자료(Store 와 같은 절), 공유 주소, 신고. 소개한 사람·운영자에게는 머리글의 '편집'(소개 꾸미기 화면)과 '서비스 지우기' (겹치던 '검토 화면'은 2026-11-26 에 뺐다. 검토는 목록 머리글의 '검토') | ✅ |
| `/showroom/new/` | Showroom | 서비스 등록 | 로그인 → 표시 이름·약관 → AI 키트·소개 자료 편집(이름·주소·분류·그림 모음 …) → 검토 요청. 색인 안 함 | ✅ |
| `/showroom/listing/?id=<코드>` | Showroom | 서비스 소개 꾸미기 | 소개 자료 편집·불러오기. 소개한 사람·운영자. 색인 안 함 | ✅ |
| `/showroom/mine/` | Showroom | 내 서비스 | 검토 상태·사유, 고치기(주소를 바꾸면 다시 검토), 소개 꾸미기, 아이콘, 지우기. 색인 안 함 | ✅ |
| `/history/` | Showcase | myStory (기능 이름: Life Log) | 화면 이름은 myStory 다 (2026-12-05, ADR-0032. 전에는 History, ADR-0028). 주소도 `/history/` 로 옮겼고 옛 주소 `/log/` 는 곧바로 넘겨 주는 페이지다 (색인 안 함, [ADR-0030](../04_architecture/adr/0030-history-url.md)). 빌드할 때 읽은 공개 목록으로 기록이 HTML 에 들어 있다 (ADR-0031). 작품 + 마일스톤 타임라인, 연도별. 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스와 공개한 Story 영상은 브라우저에서 더한다. 앱·서비스는 올리거나 고칠 때 정한 날짜에 놓인다 (처음 값은 등록한 날. 작품 파일과 이어진 것은 Store·Showroom 화면에서 날짜를 정하면 그 날짜가 작품 파일의 날짜를 이긴다, 2026-12-07, [ADR-0034](../04_architecture/adr/0034-post-dates.md)). 같은 이름의 작품은 먼저 공개한 유형이 본줄, 다른 유형은 브랜치 (2026-12-01, ADR-0022). 운영자는 줄마다 '부모 노드'를 고른다: 같은 부모의 기록은 "OOO에서 갈라진 브랜치" 하나에 시간순 (2026-12-04, ADR-0025) | ✅ |
| `/story/photo/` · `/story/hardware/` | Story | 사진 · 하드웨어 | 그 유형의 작품만 (빌드된 HTML). 없으면 '준비 중'과 Library·myStory 로 가는 길. 카드는 작품 상세로, 상세의 현재 위치는 `Library › 사진 › 작품` (2026-11-27, ADR-0018. 묶음 이름은 2026-12-05 ADR-0027) | ✅ |
| `/story/article/` | Story | 글 | **운영자가 사이트 화면에서 쓴 글이 운영자의 손글씨로 보인다.** 목록은 브라우저가 `/api/story/posts` 에서 읽는다 (카드 = 종이 위 손글씨 앞부분·제목·날짜). 운영자에게 '글 쓰기'·'내 손글씨'·비공개 글. 머리글에 'Blog 전체 보기', 작품 파일의 글 작품이 있으면 아래 '블로그 글' (2026-12-04, [ADR-0024](../04_architecture/adr/0024-story-posts-handwriting-font.md), [기능 명세](features/story-article.md)) | ✅ |
| `/story/article/read/?p=<코드>` | Story | 글 읽기 | 종이 위의 손글씨 글·제목·날짜·서체 이름·링크 복사·다른 글. '보통 글씨로 보기'(사이트 글꼴로), '이미지로 저장'(브라우저가 PNG 로). 운영자: 편집·공개 전환·지우기 | ✅ |
| `/story/article/new/` · `/story/article/edit/?p=<코드>` | Story | 글 쓰기 · 고치기 | 운영자만. 제목·본문(글자만, 3,000자, 서체에 없는 글자 알림)·서체·종이·글자 크기·흔들림·날짜·공개. 쓰는 동안 아래에 손글씨로 보인다. 색인 안 함 | ✅ |
| `/story/article/handwriting/` | Story | 내 손글씨 | 운영자만. 서체(손글씨 글꼴 파일 .ttf .otf .woff2) 올리기·글자 범위·기본 서체·파일 바꾸기·지우기, '변환해 보기'(글 → 손글씨 PNG, 저장하지 않는다 → '이 글로 글 쓰기'). 색인 안 함 | ✅ |
| `/story/video/` | Story | 영상 | **운영자가 사이트 화면에서 넣은 영상**(영상 파일·YouTube)과 설명. 목록은 브라우저가 `/api/story/videos` 에서 읽는다. 운영자에게 '영상 넣기'·비공개 영상. 작품 파일의 영상 작품이 있으면 아래 '작품 영상' (2026-12-01, [ADR-0021](../04_architecture/adr/0021-story-videos-in-api.md), [기능 명세](features/story-video.md)) | ✅ |
| `/story/video/new/` · `/story/video/edit/?v=<코드>` | Story | 영상 넣기·고치기 | 운영자만 (검색엔진 제외). YouTube 주소를 넣으면 제목·설명·날짜·길이를 YouTube 정보로 채운다 (2026-12-03, [ADR-0023](../04_architecture/adr/0023-youtube-autofill.md)) | ✅ |
| `/story/video/watch/?v=<코드>` | Story | 영상 보기 | 재생기(파일은 사이트에서, YouTube 는 누를 때만)·제목·날짜·길이·설명·링크 복사·다른 영상. 운영자: 오른쪽 위 '영상 넣기'·편집·공개 전환·지우기·'지금 장면을 썸네일로' | ✅ |
| `/story/video/new/` · `/story/video/edit/?v=<코드>` | Story | 영상 넣기 · 고치기 | 운영자만. 파일은 고르는 즉시 8MB 조각으로 올린다. 제목·설명(Markdown, 미리보기)·날짜·공개·썸네일. 색인 안 함 | ✅ |

**Library 묶음의 페이지**(Library · 영상 · 사진 · 글 · 하드웨어)는 머리글 제목 위에 현재 위치(`Library › 영상`. 맨 앞 Library 는 `/library/` 링크, Library 페이지 자체에는 없다), 머리글 아래 가로줄에 **탭**(Library · Blog ↗ · 영상 · 사진 · 글 · 하드웨어)을 둔다. 헤더의 Library 는 펼치지 않으므로 Blog·영상·사진·글·하드웨어로 가는 길은 이 탭과 바닥글이다. Life Log 는 헤더 맨 위 칸의 페이지라 현재 위치·탭이 없다 (2026-12-05, [ADR-0027](../04_architecture/adr/0027-library-life-log-top-menu.md). 전에는 묶음 이름이 Story 였고 Life Log 가 첫 탭이었다, ADR-0018 결정 6). 지금 페이지의 탭에 밑줄. 휴대폰에서는 탭 줄만 옆으로 넘긴다 (2026-11-28, ADR-0018 결정 5).
| `/about/` | Showcase | About | 원칙, 운영 방식(셀프 호스팅), 로드맵, 운영자 소개 | ✅ (운영자 소개는 자리표시) |
| `/work/` | Work with me | 함께 일하기 | 서비스, 진행 방식(GitHub 대응), Client Room 미리보기(`#client-room`), 연락 | ✅ (서비스·연락처는 초안) |
| `/studio/` | My Studio | My Studio | 즐겨찾기 모아 보기. **로그인했으면 계정(DB)에 저장**되어 다른 브라우저·기기에서도 같고, 로그인하지 않으면 이 브라우저에만 저장된다. 로그인하면 브라우저 목록을 계정으로 옮긴다 (2026-11-27, [ADR-0017](../04_architecture/adr/0017-member-bookmarks.md)). 위에 저장 위치를 알린다. 두 구역: **JohnnyStudio**(Library 작품, Store 의 '공식' 앱 포함)와 **Store**(회원 앱, 공개 목록을 받아 브라우저에서 고른다) | ✅ |
| `404` | — | 오류 | 없는 주소 안내 | ✅ |
| `/login/` | My Studio | 로그인 | 이메일 + 비밀번호, 아이디(이메일) 기억하기(브라우저 저장). `?next=` 로 돌아올 곳. '비밀번호를 잊었나요?', '가입하기' 링크 ([ADR-0008](../04_architecture/adr/0008-password-login.md)) | ✅ |
| `/signup/` | My Studio | 가입 | 이메일을 받아 인증 메일을 보낸다. 인증 뒤 화면에서 표시 이름과 비밀번호를 정한다 ([ADR-0033](../04_architecture/adr/0033-display-name-at-signup.md)) | ✅ |
| `/login/reset/` | My Studio | 비밀번호 재설정 | 가입한 이메일로 링크를 보낸다. 색인 안 함 | ✅ |
| `/login/verify/#t=…` | My Studio | 이메일 확인 | 메일 링크가 여는 곳. **계속하기**를 눌러야 링크가 쓰인다. 가입·재설정이면 이어서 비밀번호를 정한다. **새로 가입한 계정은 같은 화면에서 표시 이름도 정한다** (필수, 2~30자, 2026-12-05). 색인 안 함 | ✅ |
| `/account/` | My Studio | 계정 | 계정 정보: 이메일·**표시 이름**(보기·바꾸기, 설정 화면과 같은 값, 2026-11-28)·가입일·마지막 로그인, 로그아웃, 모든 기기에서 로그아웃. 비밀번호 정하기·바꾸기와 회원 탈퇴는 설정 › 계정 설정으로 옮겼고(2026-11-28 사용자 요청), 그리로 가는 링크를 둔다. 색인 안 함 | ✅ |
| `/settings/` | — | 설정 | 헤더 오른쪽 위 **설정**(⚙) 버튼 (2026-11-28 바닥글에서 옮김). **왼쪽 메뉴(사이드바)에서 고른 칸 하나만** 보인다(주소 #조각, 휴대폰 폭은 메뉴가 위에 가로로, 2026-11-28 사용자 요청): **계정 설정**(`#account`, 첫 메뉴: 내 계정 카드·표시 이름 바꾸기, 비밀번호 정하기·바꾸기, 회원 탈퇴 `<dialog>` 확인. 내 계정은 사용자 현황에서, 비밀번호·탈퇴는 계정 화면에서 옮김, 2026-11-28) · 앱 설정(`#app`: 테마·로그인 이메일 기억, 운영자에게는 운영 설정 읽기 전용) · 일반 설정(`#general`: 캐시 지우기·이 브라우저 저장 값 지우기) · 사용자 현황(`#users`, 운영자만: 회원·Store·Showroom 전체 현황 대시보드, 2026-11-28 참고 그림의 배치로: 왼쪽 KPI 칸 여섯(최근 7일 로그인 비율 링 포함), 오른쪽 차트 카드: 가입 추이 30·90일, 마지막 로그인, 앱·서비스 상태 도넛, 로그인 유지·비밀번호 비율 게이지, 주별 가입 증감, 내려받기 상위 앱) · 회원 목록(`#members`, 운영자만: 이메일·표시 이름 찾기, 정렬, 50명씩, 이메일을 누르면 회원 자세히 `<dialog>`: 계정·게시자·로그인한 기기·올린 앱과 서비스. 보기만, 2026-11-28 사용자 요청). 색인 안 함 ([기능 명세](features/settings.md)) | ✅ |
| `/privacy/` | — | 개인정보처리방침 | `content/pages/privacy.md`. 바닥글·로그인 화면에서 연결 | ✅ (운영자·연락처·발송 업체는 `TODO(content)`) |
| `/admin/` | (운영) | 작품 관리 | **개발 서버 전용** (`page.dev.tsx`, 출시 빌드에 없음). 작품 현황·검사, 새 작품, 편집, 이미지·다운로드 파일 올리기, 공개·초안·삭제. `dev.sh` 가 찍는 `#k=<토큰>` 주소로 연다 ([ADR-0009](../04_architecture/adr/0009-local-portfolio-manager.md), [기능 명세](features/portfolio-manager.md)) | ✅ |
| `/rooms/…` | Client Room | 의뢰인 룸 | Phase 3 | — |
| `play.<도메인>` | Showcase | 웹 패키지 샌드박스 | 별도 출처. Phase 1.5 | — |

## 메뉴

- **헤더**: **Library** · **myStory** · Work with me · About **|** **Store** · Showroom. 펼치는 메뉴가 없다 (2026-12-05, [ADR-0032](../04_architecture/adr/0032-mystory-store-direct.md)). Library 가 맨 앞이고, myStory 는 Life Log 의 화면 이름이다 (`/history/`, 전에는 'History', [ADR-0028](../04_architecture/adr/0028-library-first-history.md)). Library 는 펼치지 않고 누르면 바로 `/library/` 로 간다. `/library/…`·`/story/…` 에서 켜진다 (2026-12-05, [ADR-0027](../04_architecture/adr/0027-library-life-log-top-menu.md). 전에는 'Story ▾' 펼침 메뉴 아래에 Life Log · Library · Blog · 영상 · 사진 · 글 · 하드웨어가 있었다, [ADR-0018](../04_architecture/adr/0018-story-menu.md)). Blog(바깥 블로그 `profile.yaml` 의 `blog`, 새 탭) · 영상 · 사진 · 글 · 하드웨어는 Library 페이지 머리글의 탭과 바닥글에 있다. Store 는 펼치지 않고 누르면 바로 `/store/`('전체 앱')로 간다. 전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱은 Store 페이지 머리글의 탭이다 (2026-11-30, [ADR-0020](../04_architecture/adr/0020-store-platforms.md). 전에는 'Store ▾' 펼침 메뉴였다). 1024px 보다 좁으면 메뉴 버튼 안, 구분선 뒤에 Store · Showroom. 오른쪽 위 버튼은 색을 모두 연두색(accent, 밝은 테마는 초록)으로 맞춘다 (2026-11-28 사용자 요청): 테마(넓은 화면) · ⚙ 설정 · ★ My Studio · 계정 (· 휴대폰은 메뉴 ☰). 순서는 2026-11-28 사용자 요청.
  - My Studio: 즐겨찾기가 없으면 ★ 아이콘만, 있으면 ★ 를 칠하고 **바로 옆에 개수** (`★ 3`)
  - 계정: 로그인 전에는 아이콘 + '로그인' 글자(→ `/login/`, 휴대폰 폭에서는 아이콘만, 2026-12-05), 로그인하면 사람 아이콘 + **표시 이름**(→ `/account/`, 정하지 않았으면 아이콘만). 폭이 모자라면 이름 끝을 `…` 로 줄이고, 휴대폰 폭에서는 아이콘만. 이메일은 글자로 보이지 않는다: 마우스를 올리면 툴팁, 화면 읽기 프로그램은 '계정 보기: 표시 이름 (이메일)', 휴대폰 메뉴 버튼(`<details>`, JS 없이도 열림) 맨 위에 표시 이름과 전체 이메일
  - 표시 이름은 로그인한 회원의 Store 정보(`/api/store/me`)에서 읽는다. 로그인한 사람이 바뀌면 이전 값을 지우고 다시 읽는다
  - 360px 보다 좁으면 왼쪽 로고의 'JohnnyStudio' 글자를 숨기고 로고만 둔다
- **빈 유형 숨기기** (2026-12-05, ADR-0031): 작품이 없는 유형(지금은 사진·글·하드웨어)의 Library 탭과 바닥글 링크는 방문자에게 보이지 않는다. 운영자에게는 탭이 보인다 (넣는 곳이므로). 페이지는 남아 있어 주소로 열면 '준비 중' 안내가 나온다. 영상·글이 비었는지는 빌드 스냅샷이 있을 때만 판단한다
- **바닥글**: 같은 메뉴를 풀어 두 줄로(Library · Blog · 영상 · 사진 · 글 · 하드웨어 · myStory · Work with me · About · Store · Showroom. Store 는 풀지 않고 'Store' 하나) + My Studio, 운영 방식 한 줄, 개인정보처리방침, 외부 채널 링크(`profile.yaml` 의 `links`), 오른쪽 아래에 테마 선택(어둡게·밝게·시스템). 설정 버튼은 2026-11-28 에 헤더로 옮겼다
- **테마 버튼**: 헤더 오른쪽(넓은 화면), 휴대폰 메뉴 맨 아래

## 콘텐츠 목록

| 작품 | 유형 | 상태 | 비고 |
|---|---|---|---|
| Arkurator | 웹 서비스 | **공개** | https://arkurator.net. 아이콘은 Showroom 의 것을 둥글게 다듬어 씀 (2026-11-26, 예전 대표 그림 `logo.webp` 는 쓰지 않음) |
| JohnnyStudio | 웹 서비스 | **공개** | https://johnnystudio.net (이 사이트). 2026-11-26 Showroom 의 소개(`26FyFAKB`)에서 이름·소개·설명·아이콘을 가져와 등록, 시작한 날은 첫 작업 로그(2026-11-05) |
| Johnny Mecro · Johnny-Dir · SmartFolder Organizer · Screen-REC · SpaceSense AI · TakeScreenShot · SentinelLite-AV · WLT · CMG Monitor | 데스크톱 앱 | **공개** (9개) | JohnnyStore 에서 옮김 (2026-11-22, [ADR-0011](../04_architecture/adr/0011-absorb-johnnystore.md)). 설치 파일은 서버 설정 뒤 `/opt/johnnystudio/files` 로 옮긴다. 옛 초안 '하드웨어 모니터링 앱'·'SSH 터미널 클라이언트'는 CMG Monitor·WLT 로 대신했다. Microsoft Store 주소: CMG Monitor·Johnny-Dir·WLT·Screen-REC·TakeScreenShot (2026-11-24) |
| My Claude Inspector | 데스크톱 앱 | **공개** | 2026-11-24 추가. 설치 파일 v0.1.2 (GitHub Releases 와 SHA-256 같음), 랭킹 웹·GitHub 링크. M8 서비스는 deploy/README §9 |
| JohnnyPlanner | 데스크톱 앱 | **공개** (개발 중) | 2026-11-24 설치 파일 추가. Microsoft Store 주소 확인 필요 `[확인 필요]` |

## 정해야 할 것

- [ ] 대표 작품 5~10개의 실제 내용 (ideation §9-3)
- [ ] 제공 서비스와 공개 연락처 (§9-4)
- [ ] 언어 (한국어만 / 한·영)
- [ ] 운영자 소개 범위 (§9-7)
