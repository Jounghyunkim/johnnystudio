# ADR-0030: History 의 주소를 `/history/` 로 옮기고, 그 밖의 주소(`/story/…`·`/studio/`·`/work/`)는 그대로 둔다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현"). 구현 완료
- **날짜**: 2026-12-05
- **대체**: [ADR-0028](0028-library-first-history.md) 결정 4 ("주소는 `/log/` 그대로 둔다")
- **관련**: [ADR-0027](0027-library-life-log-top-menu.md) (묶음 이름은 Library, 주소는 `/story/…`), [ADR-0004](0004-nextjs-static-export.md) (정적 내보내기: 서버 리다이렉트가 없다)

## 맥락

- 사이트 검토 리포트(2026-12-05): 메뉴 이름과 주소가 다르다 — History 는 `/log/`, Library 의 탭(영상·사진·글·하드웨어)은 `/story/…`, My Studio 는 `/studio/`, Work with me 는 `/work/`.
- ADR-0028 결정 4 는 이 정리를 "출시 전에 한 번에" 하기로 미뤘다. 지금이 그때다: 검색 차단을 풀기 전(색인된 주소가 없다)이라 바꾸는 값이 가장 싸다.
- 정적 내보내기라 서버 리다이렉트(301)를 Next.js 로 만들 수 없다. 옛 주소를 살리려면 넘겨 주는 페이지를 두거나 nginx 규칙을 써야 한다.
- 주소마다 사정이 다르다
  - `/log/`: 화면 이름이 오늘 바뀌었다(History). 'log' 는 방문자에게 뜻이 통하지 않는다. 바깥에 퍼진 링크가 거의 없다
  - `/story/video/` 등: Story 는 2026-11-27~12-05 의 묶음 이름이었다. 주소를 `/library/video/` 로 옮기면 작품 상세 `/library/<slug>/` 와 같은 자리를 쓰게 되어 **slug 가 `video`·`photo`·`article`·`hardware`·`blog` 인 작품과 부딪힌다.** API 경로(`/api/story/`)·폴더(`/opt/johnnystudio/story`)·코드 이름과도 달라진다
  - `/studio/`·`/work/`: 메뉴 이름의 줄임이다. 뜻이 통한다

## 검토한 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| **A. `/log/` → `/history/` 만 옮긴다 (채택)** | 가장 어긋난 한 곳을 고친다. 바꾸는 범위가 작다 (페이지 하나 + 링크) | `/story/…` 는 묶음 이름(Library)과 다른 채로 남는다 |
| B. `/story/…` 도 `/library/…` 로 옮긴다 | 현재 위치 `Library › 영상` 과 주소가 같아진다 | 작품 slug 와 자리가 겹친다 (예약어 검사가 필요). 넘겨 주는 페이지 5개. ADR-0027 이 같은 이유로 주소를 그대로 뒀다 |
| C. 전부 그대로 둔다 | 할 일이 없다 | 메뉴에서 가장 눈에 띄는 칸(History)의 주소가 `/log/` 다 |

## 결정

1. **History 페이지의 주소는 `/history/` 다.** (`web/src/app/history/page.tsx`, `lib/nav.ts` 의 `HISTORY_NAV.href`. 링크는 이 값을 쓰고 주소를 직접 적지 않는다)
2. **옛 주소 `/log/` 는 넘겨 주는 페이지로 남긴다**: `<meta http-equiv="refresh">` 로 곧바로 `/history/` 로 가고, 글자 링크도 둔다. `noindex`, canonical 은 `/history/`, sitemap 에 넣지 않는다.
   - 스크립트를 쓰지 않는다 (CSP 해시가 필요 없다). nginx 규칙을 더하지 않는다 (개발 서버·미리보기·운영이 똑같이 동작한다)
3. **`/story/…` 는 그대로 둔다.** 묶음의 화면 이름은 Library, 주소·API·코드의 이름은 story 다 (ADR-0027 과 같다). 작품 slug 와 겹치지 않는 것이 이름을 맞추는 것보다 먼저다.
4. **`/studio/`·`/work/` 는 그대로 둔다.**
5. 바꾸지 않는 것: 기능 이름 'Life Log' (코드 `lib/life-log.ts`, API `/api/lifelog/`, `content/lifelog.yaml`, DB `lifelog_links`). ADR-0028 결정 3 그대로다.

## 결과

- **좋아지는 점**: 메뉴 이름(History)·페이지 제목·주소가 같다. 공유한 주소만 보고도 무엇인지 안다.
- **감수할 점**
  - 화면 이름과 다른 주소가 한 묶음 남는다 (`/story/…`)
  - 넘겨 주는 페이지가 하나 생겼다. 색인이 풀린 뒤 한동안 지켜보고, 들어오는 사람이 없으면 지운다
  - 기능 이름(Life Log)과 화면·주소 이름(History)이 다르다. 문서에서는 "History(화면·주소) = Life Log(기능)" 로 쓴다

## 재검토 조건

- 작품 slug 와 겹치지 않게 하는 장치(예약어 검사)를 두고 `/story/…` 를 옮길 만한 이유가 생기면
- `/log/` 로 들어오는 방문이 없다고 확인되면 (넘겨 주는 페이지를 지운다)
