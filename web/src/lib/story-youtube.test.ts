import { Lexer, type Token } from "marked";
import { describe, expect, it } from "vitest";

import type { YoutubeInfo } from "./story-video";
import { clock, splitDescription, youtubeDate, youtubeFill, youtubeMarkdown } from "./story-youtube";

const info = (over: Partial<YoutubeInfo> = {}): YoutubeInfo => ({
  youtube_id: "dQw4w9WgXcQ",
  title: "겨울 바다 산책",
  description: "",
  published_at: "2026-11-20T12:00:00+09:00",
  duration: 754,
  channel: "JohnnyStudio",
  channel_url: "https://www.youtube.com/@johnny",
  tags: ["바다", "산책"],
  embeddable: true,
  complete: true,
  existing: null,
  ...over,
});

/** SafeMarkdown 과 같은 설정으로 읽은 토큰의 종류 (안쪽까지) */
function tokenTypes(markdown: string): string[] {
  const out: string[] = [];
  const walk = (tokens: Token[] | undefined) => {
    for (const t of tokens ?? []) {
      out.push(t.type);
      if ("tokens" in t) walk(t.tokens);
      if (t.type === "list") for (const item of t.items) walk(item.tokens);
    }
  };
  walk(Lexer.lex(markdown, { gfm: true, breaks: true }));
  return out;
}

const DESCRIPTION = [
  "겨울 바다를 걸으며 찍었습니다.",
  "장비는 휴대폰 하나입니다.",
  "",
  "━━━━━━━━━━",
  "00:00 시작",
  "01:30 파도 소리",
  "[1:02:03] - 돌아오는 길",
  "",
  "블로그: https://example.com/blog_post_(1).",
  "Instagram",
  "https://instagram.com/johnny",
  "자세한 글은 https://example.com/a_b 에 있습니다.",
  "",
  "#바다 #겨울",
].join("\n");

describe("splitDescription", () => {
  it("소개 글 · 목차 · 링크 · 해시태그로 나눈다", () => {
    const parts = splitDescription(DESCRIPTION);
    expect(parts.chapters).toEqual([
      { at: 0, label: "시작" },
      { at: 90, label: "파도 소리" },
      { at: 3723, label: "돌아오는 길" },
    ]);
    expect(parts.links).toEqual([
      { label: "블로그", url: "https://example.com/blog_post_(1)", group: "" },
      { label: "Instagram", url: "https://instagram.com/johnny", group: "" },
    ]);
    expect(parts.tags).toEqual(["바다", "겨울"]);
    expect(parts.body.filter(Boolean)).toEqual(["겨울 바다를 걸으며 찍었습니다.", "장비는 휴대폰 하나입니다.", "자세한 글은 https://example.com/a_b 에 있습니다."]);
  });

  it("타임스탬프가 한 줄뿐이면 목차로 보지 않는다", () => {
    const parts = splitDescription("3:30 에 만나요\n그때 봅시다");
    expect(parts.chapters).toEqual([]);
    expect(parts.body).toEqual(["3:30 에 만나요", "그때 봅시다"]);
  });

  it("제목이 뒤에 오는 목차 (시작 - 0:00)", () => {
    expect(splitDescription("시작 - 0:00\n끝 (12:05)").chapters).toEqual([
      { at: 0, label: "시작" },
      { at: 725, label: "끝" },
    ]);
  });

  it("같은 주소는 한 번만, http·https 만", () => {
    const parts = splitDescription("https://a.example/x\n\nhttps://a.example/x\nftp://a.example/y");
    expect(parts.links).toEqual([{ label: "", url: "https://a.example/x", group: "" }]);
    expect(parts.body.filter(Boolean)).toEqual(["ftp://a.example/y"]);
  });

  it("문단 바로 아래의 주소는 문단에 둔다 (문맥이 사라지지 않게)", () => {
    const parts = splitDescription("책이 나왔습니다.\n아래 주소에서 볼 수 있습니다.\nhttps://example.com/book");
    expect(parts.links).toEqual([]);
    expect(parts.body).toEqual(["책이 나왔습니다.", "아래 주소에서 볼 수 있습니다.", "https://example.com/book"]);
  });

  it("링크 여러 줄을 묶는 줄은 묶음 이름이 된다", () => {
    const parts = splitDescription("소개 글\n\n팔로우:\nFacebook: https://fb.example/a\nX: https://x.example/a\n\n듣기:\nhttps://s.example/a\nhttps://m.example/a\n\n문의: https://example.com/contact");
    expect(parts.body.filter(Boolean)).toEqual(["소개 글"]);
    expect(parts.links).toEqual([
      { label: "Facebook", url: "https://fb.example/a", group: "팔로우" },
      { label: "X", url: "https://x.example/a", group: "팔로우" },
      { label: "", url: "https://s.example/a", group: "듣기" },
      { label: "", url: "https://m.example/a", group: "듣기" },
      { label: "문의", url: "https://example.com/contact", group: "" },
    ]);
    expect(youtubeMarkdown(info({ description: "팔로우:\nFacebook: https://fb.example/a\nX: https://x.example/a", channel: "", published_at: null, duration: null, tags: [] }))).toBe(
      "## 링크\n\n- **팔로우**\n  - [Facebook](<https://fb.example/a>)\n  - [X](<https://x.example/a>)",
    );
  });
});

describe("youtubeMarkdown", () => {
  it("소개 · 목차 · 링크 · 영상 정보 순서로 짠다", () => {
    expect(youtubeMarkdown(info({ description: DESCRIPTION }))).toBe(
      [
        "## 소개",
        "",
        "겨울 바다를 걸으며 찍었습니다.",
        "장비는 휴대폰 하나입니다.",
        "",
        "자세한 글은 https://example.com/a_b 에 있습니다.",
        "",
        "## 목차",
        "",
        "- **0:00** 시작",
        "- **1:30** 파도 소리",
        "- **1:02:03** 돌아오는 길",
        "",
        "## 링크",
        "",
        "- [블로그](<https://example.com/blog_post_(1)>)",
        "- [Instagram](<https://instagram.com/johnny>)",
        "",
        "## 영상 정보",
        "",
        "- **채널**: [JohnnyStudio](<https://www.youtube.com/@johnny>)",
        `- **YouTube 게시일**: ${youtubeDate("2026-11-20T12:00:00+09:00")}`,
        "- **길이**: 12:34",
        "- **태그**: 바다 · 겨울 · 산책",
      ].join("\n"),
    );
  });

  it("설명이 없고 제목·채널만 읽었으면 영상 정보만", () => {
    const md = youtubeMarkdown(info({ description: "", published_at: null, duration: null, tags: [], channel_url: null }));
    expect(md).toBe("## 영상 정보\n\n- **채널**: JohnnyStudio");
    expect(youtubeMarkdown(info({ description: "", published_at: null, duration: null, tags: [], channel: "" }))).toBe("");
  });

  it("YouTube 글의 기호가 제목·굵게·HTML·코드·표·인용으로 읽히지 않는다", () => {
    const nasty = [
      "# 제목처럼 보이는 줄",
      "*굵게* _기울임_ `코드` ~~지움~~ **강조**",
      "<script>alert(1)</script> <b>굵게</b>",
      "> 인용처럼",
      "    들여 쓴 줄",
      "윗줄",
      "===",
      "또 윗줄",
      "---",
      "| a | b |",
      "|---|---|",
      "[이름](javascript:alert(1)) ![그림](https://evil.example/x.png)",
      "[ref]: https://evil.example",
      "```",
      "코드 블록",
      "```",
      "snake_case_name 과 끝의 역슬래시 \\",
    ].join("\n");
    const md = youtubeMarkdown(info({ description: nasty, channel: "<b>*채널*</b>", channel_url: null, tags: ["a_b", "*c*"] }));
    const [intro] = md.split("\n\n## 링크");
    const types = new Set(tokenTypes(intro!));
    // 소개에는 우리가 넣은 제목 하나와 문단뿐이다
    expect([...types].sort()).toEqual(["br", "escape", "heading", "paragraph", "space", "text"]);
    expect(tokenTypes(intro!).filter((t) => t === "heading")).toHaveLength(1);
    const all = new Set(tokenTypes(md));
    for (const bad of ["html", "em", "del", "codespan", "code", "table", "blockquote", "hr", "image", "def"]) expect(all.has(bad)).toBe(false);
    // 굵게는 영상 정보의 이름(채널·게시일·길이·태그)뿐
    expect(tokenTypes(md).filter((t) => t === "strong")).toHaveLength(4);
  });

  it("글머리 기호 줄은 목록으로 남긴다", () => {
    const md = youtubeMarkdown(info({ description: "준비물\n• 삼각대\n* 마이크\n- 조명", channel: "", published_at: null, duration: null, tags: [] }));
    expect(md).toBe("## 소개\n\n준비물\n- 삼각대\n- 마이크\n- 조명");
  });

  it("한도를 넘으면 소개 글을 줄이고 나머지 절은 남긴다", () => {
    const long = Array.from({ length: 400 }, (_, i) => `${i}번째 줄입니다 *별표*`).join("\n");
    const md = youtubeMarkdown(info({ description: `${long}\n0:00 시작\n1:00 끝` }), 1000);
    expect(md.length).toBeLessThanOrEqual(1000);
    expect(md).toContain("\n\n…\n\n## 목차");
    expect(md).toContain("## 영상 정보");
    expect(md).not.toMatch(/\\\n\n…/);
  });
});

describe("youtubeDate · clock · youtubeFill", () => {
  it("게시 시각을 이 브라우저의 날짜로", () => {
    expect(youtubeDate("2026-11-20")).toBe("2026-11-20");
    expect(youtubeDate("2026-11-20T12:00:00Z")).toMatch(/^2026-11-(20|21)$/);
    expect(youtubeDate(null)).toBeNull();
    expect(youtubeDate("어제")).toBeNull();
  });

  it("초를 시각으로", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(90)).toBe("1:30");
    expect(clock(3723)).toBe("1:02:03");
  });

  it("제목은 글자 수 한도까지", () => {
    const fill = youtubeFill(info({ title: `  ${"가".repeat(120)}😀 ` }), { title_max: 100, description_max: 10000 });
    expect(Array.from(fill.title)).toHaveLength(100);
    expect(fill.date).toBe(youtubeDate("2026-11-20T12:00:00+09:00"));
    expect(fill.description).toContain("## 영상 정보");
  });
});
