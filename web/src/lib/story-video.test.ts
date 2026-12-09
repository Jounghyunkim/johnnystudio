import { describe, expect, it } from "vitest";

import { fileStem, formatDuration, parseVideoCode, parseYoutubeId, plainExcerpt, thumbnailSrc, todayLocal } from "./story-video";

const YT = "dQw4w9WgXcQ";

describe("parseYoutubeId: API(story.service.youtube_id)와 같은 규칙", () => {
  it.each([
    YT,
    `https://www.youtube.com/watch?v=${YT}`,
    `https://youtube.com/watch?feature=share&v=${YT}&t=10`,
    `http://m.youtube.com/watch?v=${YT}`,
    `https://youtu.be/${YT}?si=abc`,
    `youtu.be/${YT}`,
    `https://www.youtube.com/shorts/${YT}`,
    `https://www.youtube.com/embed/${YT}?rel=0`,
    `https://www.youtube-nocookie.com/embed/${YT}`,
    `https://www.youtube.com/live/${YT}?feature=share`,
    `  https://music.youtube.com/watch?v=${YT}  `,
  ])("읽는다: %s", (raw) => {
    expect(parseYoutubeId(raw)).toBe(YT);
  });

  it.each([
    "",
    "abc",
    `https://evil.example/watch?v=${YT}`,
    `https://youtube.com.evil.example/watch?v=${YT}`,
    "https://www.youtube.com/watch?v=short",
    `https://www.youtube.com/channel/${YT}`,
    `javascript:alert(1)//${YT}`,
    `ftp://youtu.be/${YT}`,
  ])("받지 않는다: %s", (raw) => {
    expect(parseYoutubeId(raw)).toBeNull();
  });
});

describe("표시", () => {
  it("영상 길이", () => {
    expect(formatDuration(null)).toBe("");
    expect(formatDuration(0)).toBe("");
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(125)).toBe("2:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(59.6)).toBe("1:00");
  });

  it("설명의 앞부분은 Markdown 기호를 뺀 글자만", () => {
    expect(plainExcerpt("## 소개\n\n**굵게** 쓴 [링크](https://example.com)와 `코드`\n- 목록")).toBe("굵게 쓴 링크와 코드 목록");
    // 제목 줄과 본문이 아닌 구역(목차·링크·영상 정보)은 요약에 넣지 않는다 (2026-12-05)
    const facts = "## 영상 정보\n\n- **채널**: [채널](<https://www.youtube.com/@x>)\n- **YouTube 게시일**: 2022-12-30\n- **길이**: 1:56";
    expect(plainExcerpt(facts)).toBe("");
    expect(plainExcerpt(`## 소개\n\n근접센서를 이용한 화면잠금\n\n## 링크\n\n- <https://example.com>\n\n${facts}`)).toBe("근접센서를 이용한 화면잠금");
    expect(plainExcerpt(`머리말\n\n## 목차\n\n- **0:00** 시작\n\n### 덧붙임\n\n목차 안\n\n## 만든 과정\n\n본문`)).toBe("머리말 본문");
    expect(plainExcerpt("가".repeat(200), 10)).toBe(`${"가".repeat(9)}…`);
    expect(plainExcerpt("```\nconst x = 1\n```\n본문")).toBe("본문");
  });

  it("썸네일: 올린 그림 → YouTube → 없음", () => {
    const base = { code: "Ab12Cd34", youtube_id: null, has_thumbnail: false, updated_at: "2026-12-01T00:00:00+00:00" };
    expect(thumbnailSrc(base)).toBeNull();
    expect(thumbnailSrc({ ...base, youtube_id: YT })).toBe(`https://i.ytimg.com/vi/${YT}/hqdefault.jpg`);
    expect(thumbnailSrc({ ...base, youtube_id: YT, has_thumbnail: true })).toBe(
      "/api/story/videos/Ab12Cd34/thumbnail?v=2026-12-01T00%3A00%3A00%2B00%3A00",
    );
  });

  it("주소의 영상 코드, 파일 이름, 오늘", () => {
    expect(parseVideoCode("Ab12Cd34")).toBe("Ab12Cd34");
    expect(parseVideoCode("../x")).toBeNull();
    expect(parseVideoCode(null)).toBeNull();
    expect(fileStem("여행 영상.final.mp4")).toBe("여행 영상.final");
    expect(todayLocal(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
