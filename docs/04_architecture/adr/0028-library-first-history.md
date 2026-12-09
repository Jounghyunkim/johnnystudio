# ADR-0028: 헤더를 Library · History 순으로 되돌리고, 'Life Log' 의 화면 이름을 'History' 로 바꾼다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현"). 결정 4 의 '주소는 `/log/` 그대로'는 [ADR-0030](0030-history-url.md) 이 대체: `/history/`. 결정 2 의 화면 이름 'History' 는 [ADR-0032](0032-mystory-store-direct.md) 가 바꾼다: 'myStory'
- **날짜**: 2026-12-05
- **관련**: [ADR-0027](0027-library-life-log-top-menu.md) (헤더: Life Log · Library → 이 ADR 이 결정 1 의 순서와 이름을 바꾼다),
  [ADR-0022](0022-life-log-official-apps.md)·[ADR-0025](0025-life-log-parent-nodes.md) (Life Log 기능: 그대로다)

## 맥락

- 사용자 요청 (2026-12-05): "우선 기존과 같이 Library를 최우선에 그리고 Life Log 순서로 하고 Life Log를 History로 변경"
- 같은 날 앞서 헤더를 `Life Log · Library · …` 로 정했다 (ADR-0027 결정 1). 그 전(2026-11-24~)에는 `Library · Life Log · …` 였다. 이번 요청은 그 순서로 되돌린다.
- 사이트 검토 리포트(2026-12-05)는 "같은 작품이 세 곳에 나온다", "주소가 메뉴 이름과 다르다(`/log/`, `/story/…`)"를 짚었다. 주소 이름 정리는 출시 전 작업으로 따로 다룬다 (아래 결정 4).
- 'Life Log' 는 메뉴 이름이면서 다섯 원칙 중 하나의 이름(`Digital Twin & Life Log`)이고, 코드·API·콘텐츠 파일의 이름(`lib/life-log.ts`, `/api/lifelog/`, `content/lifelog.yaml`)이기도 하다. 요청은 어디까지 바꿀지 정하지 않았다.

## 검토한 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| **A. 화면에 보이는 이름만 History 로 (채택)** | 요청대로다. 주소·API·DB·파일이 그대로라 끊기는 링크와 옮길 데이터가 없다 | 화면은 History, 주소는 `/log/`, 코드는 `life-log` 로 이름이 셋이다 |
| B. 주소도 `/history/` 로 바꾼다 | 메뉴 이름과 주소가 같아진다 | `/log/` 를 넘겨 주는 페이지가 필요하다. `/story/…` 등 다른 주소와 한 번에 정리하는 편이 낫다 (검색 차단을 풀기 전에) |
| C. 코드·API·콘텐츠 파일 이름까지 바꾼다 | 이름이 하나다 | API 경로·DB 표(`lifelog_links`)·ADR 3건의 용어가 함께 바뀐다. 방문자에게 보이는 차이는 없다 |

## 결정

1. **헤더: `Library · History · Work with me · About | Store ▾ · Showroom`.** (`lib/nav.ts` 의 `mainNav`)
   - Library 가 맨 앞이다. 바닥글은 Library · Blog · 영상 · 사진 · 글 · 하드웨어 · History · Work with me · … 순이다 (Library 묶음을 풀어 놓은 뒤에 History)
   - Library 가 펼치지 않고 바로 `/library/` 로 가는 것, 구분선 뒤의 Store ▾ · Showroom 은 ADR-0027 그대로다
2. **'Life Log' 의 화면 이름은 'History' 다.** 메뉴, 페이지 제목(`<title>`·머리글), 홈의 '최근 기록' 안내와 버튼, 영상·사진·글·하드웨어의 빈 화면 안내, About 의 Phase 1 설명, 운영자에게 보이는 안내 문구, JohnnyStudio 작품 소개 글.
   - 이름은 `lib/nav.ts` 의 `HISTORY_NAV` 에 둔다 (메뉴와 페이지 제목이 같은 값을 쓴다)
3. **바꾸지 않는 것**
   - 원칙의 이름 `Digital Twin & Life Log` (`content/profile.yaml`, PHILOSOPHY). History 페이지 머리글의 작은 글씨로도 그대로 보인다
   - About 의 Phase 4 이름 '자동 Life Log와 JohnnyBot' (ideation §6 의 단계 이름)
   - 코드·API·콘텐츠 파일의 이름: `lib/life-log.ts`, `components/life-log-*.tsx`, `/api/lifelog/`, `content/lifelog.yaml`, DB 의 `lifelog_links`
   - 문서와 ADR 에서 기능을 가리키는 말 'Life Log' (ADR-0022·0025 등). "History(화면 이름) = Life Log(기능 이름)" 이다
4. **주소는 `/log/` 그대로 둔다.** 메뉴 이름과 주소를 맞추는 일(`/log/` → `/history/`, `/story/…` 등)은 출시 전 '주소 이름 정리'에서 한 번에 정하고 새 ADR 로 남긴다.

## 결과

- **좋아지는 점**: 방문자가 가장 먼저 찾는 작품 목록(Library)이 메뉴 맨 앞이다. 'History' 는 처음 온 사람도 뜻을 바로 안다.
- **감수할 점**
  - 화면 이름(History)과 주소(`/log/`), 코드·문서의 기능 이름(Life Log)이 다르다. 결정 4 를 하기 전까지 남는다
  - 화면에 'Life Log' 가 두 군데 남는다 (원칙 이름, Phase 4 이름). 메뉴 이름이 아니라 개념의 이름이다
  - 같은 날 헤더 순서를 두 번 바꿨다 (ADR-0027 → 이 ADR)

## 재검토 조건

- 출시 전 주소 이름을 정리할 때 (결정 4)
- 원칙·Phase 이름의 'Life Log' 와 메뉴의 'History' 가 함께 보이는 것이 헷갈리면
