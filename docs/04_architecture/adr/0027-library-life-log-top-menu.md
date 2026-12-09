# ADR-0027: 상단 메뉴의 'Story ▾' 를 펼치지 않는 'Library' 로 바꾸고, Life Log 를 맨 위 칸으로 올린다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현"). 결정 1 의 순서 'Life Log · Library' 와 메뉴 이름 'Life Log' 는 대체됨 → [ADR-0028](0028-library-first-history.md): 헤더는 Library · History
- **날짜**: 2026-12-05
- **관련**: [ADR-0018](0018-story-menu.md) (Story ▾ 메뉴와 Story 탭 → 이 ADR 이 결정 1·6 의 헤더 메뉴와 결정 5 의 묶음 이름·Life Log 탭을 바꾼다),
  [ADR-0012](0012-member-store.md) 결정 13 (구분선), [ADR-0020](0020-store-platforms.md) (Store ▾)

## 맥락

- 사용자 요청 (2026-12-05): "Story의 Life Log 메뉴를 상위로 빼고 상단 메뉴에도 표시되도록 수정해줘. 또한 Story 메뉴는 Library 명칭 및 클릭했을 때 펼침 없이 바로 Library로 이동 하도록 변경해 주세요."
- 사용자 요청 (2026-12-05, 같은 날 이어서): "Life Log, Library 순으로 상단 메뉴 순서 변경해 주세요." → 결정 1 의 순서
- 헤더는 `Story ▾ · Work with me · About | Store ▾ · Showroom` 이었다 (ADR-0018). Story ▾ 아래에 Life Log · Library · Blog · 영상 · 사진 · 글 · 하드웨어가 있어서, Library 와 Life Log 는 한 번 더 눌러야 갔다 (ADR-0018 의 '나빠지는 점').
- 요청은 헤더의 두 칸(Library, Life Log)만 정했다. Story ▾ 아래에 있던 Blog · 영상 · 사진 · 글 · 하드웨어로 가는 길은 요청에 없다. 헤더에서 펼침 메뉴가 없어지므로 이 다섯 곳의 자리를 정해야 한다.

## 검토한 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| **A. 헤더는 Life Log · Library(바로 이동), 나머지는 Library 페이지의 탭과 바닥글 (채택)** | 요청대로다. 이미 있는 탭(ADR-0018 결정 5)을 그대로 쓰므로 페이지·주소가 바뀌지 않는다 | 영상·사진·글·하드웨어·Blog 는 헤더에서 바로 가지 못하고 Library 를 거친다 |
| B. Library 를 누르면 가고, 화살표로 펼치기도 하는 메뉴 | 헤더에서 다섯 곳으로 바로 간다 | 요청("펼침 없이")과 다르다. 한 칸에 누르는 곳이 둘이 된다 |
| C. 영상·사진·글·하드웨어·Blog 도 헤더의 맨 위 칸으로 | 모두 한 번에 간다 | 맨 위 칸이 11개가 되어 1024px 헤더에 들어가지 않는다 |

## 결정

1. **헤더: `Life Log · Library · Work with me · About | Store ▾ · Showroom`.** (`lib/nav.ts` 의 `mainNav`)
   - 순서는 Life Log 가 먼저다 (사용자 결정. ADR-0018 결정 6 의 'Life Log 가 첫 화면'과 같은 순서다). 바닥글도 Life Log · Library · Blog · 영상 · 사진 · 글 · 하드웨어 · … 순이다
   - **Library** 는 펼치지 않는다. 누르면 바로 `/library/` 로 간다. 휴대폰 메뉴(☰)에서도 칸 하나다
   - **Life Log** 는 맨 위 칸이다 (`/log/`). 메뉴의 맨 앞이다
   - 펼침 메뉴는 Store ▾ 하나만 남는다. 구분선 뒤(Store ▾ · Showroom)는 그대로다
2. **'Story' 묶음의 이름을 'Library' 로 바꾼다.** 묶음: Library · Blog · 영상 · 사진 · 글 · 하드웨어 (`libraryNav`, Life Log 는 빠진다).
   - 묶음의 페이지(`/library/…`, `/story/…`)에 있으면 헤더의 'Library' 가 켜진다. Life Log 에서는 켜지지 않는다
   - 현재 위치는 `Library › 영상`, `Library › 영상 › 제목`, `Library › 작품` 이다 (전: `Story › 영상`, `Story › Library › 작품`). 맨 앞 'Library' 는 `/library/` 로 가는 링크다 (`LIBRARY_CRUMB`)
   - Library 페이지 자체에는 현재 위치를 두지 않는다 (제목과 같다)
3. **Blog · 영상 · 사진 · 글 · 하드웨어로 가는 길은 Library 묶음 페이지 머리글의 탭이다** (Library · Blog ↗ · 영상 · 사진 · 글 · 하드웨어, ADR-0018 결정 5 의 탭에서 Life Log 만 뺀 것). 바닥글에도 풀어서 둔다.
4. **Life Log 페이지에는 묶음의 현재 위치·탭을 두지 않는다** (맨 위 칸의 페이지다. Work with me · About 과 같다).
5. **주소와 페이지 내용은 그대로다.** `/story/video/` 등의 주소, 'Story 영상'·'Story 글' 이라는 기능 이름(API `app/story/`, ADR-0021·0024)은 바꾸지 않는다. ADR-0018 결정 2(Blog)·3(유형별 페이지)·4(Library 목록)도 그대로다.

## 결과

- **좋아지는 점**: Library 와 Life Log 가 헤더에서 한 번에 간다 (ADR-0018 의 '한 번 더 눌러야 간다'가 풀린다). 펼침 메뉴가 Store ▾ 하나로 줄었다.
- **감수할 점**
  - 영상·사진·글·하드웨어·Blog 는 헤더에서 바로 가지 못한다. Library 를 누른 뒤 머리글의 탭으로 가거나 바닥글에서 간다 (홈 '다루는 작품'의 유형 줄, Life Log 의 기록에서도 이어진다)
  - 메뉴 이름은 'Library' 인데 주소는 `/story/…` 로 남는다 (주소를 바꾸면 공유한 링크가 끊긴다)
  - Library 목록에는 앱·서비스·영상만 있고(ADR-0015·0026) 사진·글·하드웨어는 없는데, 현재 위치는 `Library › 사진` 으로 읽힌다 (여기서 'Library' 는 묶음 이름이다)
  - 맨 위 칸이 5개에서 6개로 늘었다 (ADR-0018 전과 같은 수다)

## 재검토 조건

- 영상·사진·글·하드웨어를 헤더에서 바로 가고 싶어지면 (선택지 B·C)
- 묶음 이름과 주소(`/story/…`)가 다른 것이 헷갈리면
