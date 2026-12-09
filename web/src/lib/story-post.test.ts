import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  FONT_ACCEPT,
  JITTER_LABELS,
  PAPER_LABELS,
  SIZE_LABELS,
  type StoryFont,
  type StoryPost,
  countPublishedPosts,
  handDraft,
  handedPostDraft,
  parsePostCode,
  postEditHref,
  postHref,
  postKey,
  usableFonts,
} from "./story-post";

const api = (file: string) => readFileSync(path.resolve(__dirname, "../../../api/app/story", file), "utf8");

describe("API(story.models · story.posts)와 같은 값", () => {
  const models = api("models.py");
  const tuple = (keys: string[]) => `(${keys.map((k) => `"${k}"`).join(", ")})`;

  it("종이 · 글자 크기 · 흔들림 세기", () => {
    expect(models).toContain(`PAPERS = ${tuple(Object.keys(PAPER_LABELS))}`);
    expect(models).toContain(`TEXT_SIZES = ${tuple(Object.keys(SIZE_LABELS))}`);
    expect(models).toContain(`JITTER_MAX = ${JITTER_LABELS.length - 1} `);
  });

  it("받는 글꼴 형식", () => {
    const formats = /FONT_FORMATS = \(([^)]*)\)/.exec(models)?.[1]?.match(/\w+/g) ?? [];
    expect(formats).toEqual(["ttf", "otf", "woff2"]);
    for (const f of formats) expect(FONT_ACCEPT.split(",")).toContain(`.${f}`);
  });
});

describe("주소와 코드", () => {
  it("글 화면·고치기 주소", () => {
    expect(postHref("Ab12Cd34")).toBe("/story/article/read/?p=Ab12Cd34");
    expect(postEditHref("Ab12Cd34")).toBe("/story/article/edit/?p=Ab12Cd34");
    expect(postKey("Ab12")).toBe("story:post:Ab12");
  });

  it("parsePostCode: 영문·숫자 4 ~ 12자만", () => {
    expect(parsePostCode("Ab12Cd34")).toBe("Ab12Cd34");
    for (const bad of [null, undefined, "", "abc", "a".repeat(13), "ab/cd", "../x1", "한글코드", "ab cd"]) expect(parsePostCode(bad)).toBeNull();
  });
});

describe("목록 도우미", () => {
  const post = (published?: boolean) => ({ published }) as StoryPost;
  const font = (code: string, url: string | null) => ({ code, url }) as StoryFont;

  it("countPublishedPosts: 비공개만 뺀다 (방문자 목록에는 published 가 없다)", () => {
    expect(countPublishedPosts([post(true), post(false), post(undefined)])).toBe(2);
  });

  it("usableFonts: 글꼴 파일이 있는 서체만, 순서 그대로", () => {
    expect(usableFonts([font("a", null), font("b", "/api/story/fonts/b/file?k=1"), font("c", "/x")]).map((f) => f.code)).toEqual(["b", "c"]);
  });

  it("변환해 본 글 넘기기: 넘기고, 비운다", () => {
    expect(handedPostDraft()).toBeNull();
    const draft = { body: "글", font: "Ab12", paper: "lined", text_size: "m", jitter: 1 } as const;
    handDraft(draft);
    expect(handedPostDraft()).toEqual(draft);
    handDraft(null);
    expect(handedPostDraft()).toBeNull();
  });
});
