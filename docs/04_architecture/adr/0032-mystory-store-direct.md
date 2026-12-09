# ADR-0032: 'History' 의 화면 이름을 'myStory' 로 바꾸고, Store 는 펼치지 않고 '전체 앱'으로 간다

- **상태**: 채택됨 (2026-12-05 사용자 확인: "페이지 제목·안내 문구까지 쓰고")
- **날짜**: 2026-12-05
- **관련**: [ADR-0028](0028-library-first-history.md) (화면 이름 'History' → 이 ADR 이 결정 2 의 이름을 바꾼다),
  [ADR-0020](0020-store-platforms.md) (Store ▾ 펼침 메뉴 → 이 ADR 이 헤더의 모양만 바꾼다), [ADR-0027](0027-library-life-log-top-menu.md) (Library 를 펼치지 않는 칸으로: 같은 모양),
  [ADR-0030](0030-history-url.md) (주소 `/history/`: 그대로다)

## 맥락

- 사용자 요청 (2026-12-05): "상단 History를 myStory로 수정해 주세요. 그리고 Store는 하위 메뉴를 펼치지 말고 "전체 앱"으로 이동하도록 수정해 주세요."
- 헤더에서 펼치는 메뉴는 Store ▾ 하나만 남아 있었다 (Library 는 ADR-0027 에서 펼치지 않는 칸이 됐다).
- Store 의 목록 페이지에는 이미 머리글 탭(전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱)이 있다 (ADR-0020). 메뉴를 펼치지 않아도 플랫폼별 목록에 한 번 더 눌러 갈 수 있다.
- 화면 이름은 `lib/nav.ts` 의 `HISTORY_NAV` 한곳에서 온다 (메뉴·페이지 제목). 요청은 '상단'만 말했지만 메뉴와 페이지 제목·안내 문구가 다르면 같은 곳을 두 이름으로 부르게 된다.

## 결정

1. **헤더: `Library · myStory · Work with me · About | Store · Showroom`.** 헤더에는 펼치는 메뉴가 없다.
2. **'History' 의 화면 이름은 'myStory' 다.** ADR-0028 결정 2 와 같은 범위다: 메뉴, 페이지 제목, 홈의 '최근 기록' 안내와 버튼, 빈 화면 안내, About 의 Phase 1 설명, 운영자 안내 문구, JohnnyStudio 작품 소개 글.
   - 바꾸지 않는 것은 ADR-0028 결정 3 그대로다 (원칙 이름 `Digital Twin & Life Log`, 코드·API·콘텐츠 파일의 이름, 문서의 기능 이름 'Life Log')
   - **주소는 `/history/` 그대로다** (ADR-0030). 코드의 `HISTORY_NAV`·`app/history/` 이름도 그대로다
3. **Store 는 누르면 바로 `/store/`('전체 앱')로 간다.** 휴대폰 메뉴에서도 'Store' 한 칸이다.
   - 플랫폼별 목록(`/store/<플랫폼>/`)과 머리글 탭·현재 위치는 ADR-0020 그대로다. `/store/` 아래 어느 페이지에서나 헤더의 Store 가 켜진다
   - 바닥글은 전과 같이 'Store' 하나다 (Library 묶음만 풀어 놓는다: `NavGroup.spread`)
   - 펼침 메뉴 코드(`nav-links.tsx` 의 `Dropdown`·`Group`)는 쓰는 곳이 없어 지웠다

## 결과

- **좋아지는 점**: 헤더의 모든 칸이 한 번 누르면 이동한다. Library 와 Store 가 같은 방식(메뉴 한 칸 + 페이지 머리글의 탭)이다.
- **감수할 점**
  - 플랫폼별 목록까지 한 번 더 눌러야 한다 (Store → 탭)
  - 화면 이름(myStory)과 주소(`/history/`), 코드·문서의 기능 이름(Life Log)이 다르다
  - 'myStory' 는 Library 묶음의 주소 `/story/…`(영상·사진·글·하드웨어)와 My Studio 와 이름이 비슷하다. 서로 다른 곳이다
  - 같은 날 이 화면의 이름을 두 번 바꿨다 (Life Log → History → myStory)

## 재검토 조건

- 방문자가 myStory 와 `/story/…`(Library 의 탭), My Studio 를 헷갈리면
- 주소를 화면 이름에 맞추고 싶으면 (`/history/` → 새 주소: 넘겨 주는 페이지가 하나 더 생긴다)
- Store 의 플랫폼이 늘어 탭으로 다 보이지 않으면
