# ADR-0026: Library 에 Story 영상도 보인다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현")
- **날짜**: 2026-12-04
- **관련**: [ADR-0015](0015-library-as-official-view.md) (Library = Store·Showroom 의 공식 앱·서비스. 이 ADR 이 영상을 더한다),
  [ADR-0018](0018-story-menu.md) 결정 3 (영상·사진·글·하드웨어는 Story 의 유형별 페이지에. 영상만 Library 에도 보이게 바꾼다),
  [ADR-0021](0021-story-videos-in-api.md) (Story 영상은 API·DB), [ADR-0022](0022-life-log-official-apps.md) (Life Log 가 같은 목록을 받는다)

## 맥락

- 사용자 요청 (2026-12-04): "그리고 Library에 영상도 포함해서 표시되록 수정해 주세요."
- Library 는 앱·서비스만 보였다 (ADR-0015·0018). 영상은 `/story/video/` 에만 있었고, 홈 '다루는 작품'의 영상 줄은 `/api/story/count` 를 따로 더했다.
  그래서 홈의 '공개 작품' 합계와 Library 의 개수에는 영상이 없었다.

## 결정

1. **Library 에 공개한 Story 영상을 '영상' 칸으로 더한다** (`lib/library.ts` 의 `videoCardSummary`·`mergeOfficial`). 카드의 그림은 썸네일(올린 그림 → YouTube 썸네일), 소개는 설명의 글자만,
   누르면 영상 보기 화면(`/story/video/watch/?v=…`)이다. Story 영상에는 즐겨찾기가 없어 별을 그리지 않는다.
2. 영상 목록은 **영상 화면·Life Log 와 같은 요청·캐시**로 받는다 (`components/use-official-assets.ts` 의 `useStoryVideos`). 운영자에게 오는 비공개 영상은 뺀다. 받지 못하면 더하지 않는다.
3. **홈의 '공개 작품'·'다루는 작품' 개수도 같은 목록을 센다** (두 화면의 개수가 같아야 한다). 홈이 `/api/story/count` 를 따로 더하던 것은 뺐다 (두 번 세지 않게). 엔드포인트는 남겨 둔다.
4. 작품 파일로 만든 영상(`type: video`)이 있으면 Library 에도 보인다 (`app/library/page.tsx`). 사진·글·하드웨어는 지금처럼 Story 의 유형별 페이지에만 모은다.
5. Story › 영상 페이지는 그대로다 (운영자의 영상 넣기·비공개 영상은 그곳에서 한다). 홈 '다루는 작품'의 영상 줄은 지금처럼 Story › 영상으로 간다.

## 결과

- **좋아지는 점**: Library 에서 앱·서비스·영상을 함께 찾고 거른다 (유형 필터 '영상', 검색). 홈의 개수와 Library 의 개수가 영상까지 같다
- **감수할 점**
  - 영상 카드는 빌드된 HTML 에 없다 (브라우저가 API 에서 받는다, ADR-0021 의 예외와 같다). JS 가 꺼졌거나 API 가 멈추면 Library 에 영상이 없다
  - 영상이 많아지면 Library 의 '전체' 화면이 길어진다 (유형 칸으로 나뉘어 있고, 유형 필터로 거른다)
  - 카드의 상태 배지는 앱·서비스와 같이 '운영 중'으로 보인다

## 재검토 조건

- 영상이 아주 많아져 Library 가 느려지거나 길어지면 영상 칸을 접거나 쪽을 나눈다
- 글(Story 글)·사진도 Library 에 모으자는 요청이 오면 같은 방법으로 더한다
