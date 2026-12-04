import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { FONT_PX, LINES_PER_PAGE, LINE_HEIGHT, imageFileName, layoutLines, paginate } from "./handwriting-canvas";
import { HAND_SLOTS } from "./handwriting-font";
import { JITTER_LEVELS, JITTER_SHAPES, handTokens, randomSeed, seededRandom } from "./handwriting-jitter";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");

describe("globals.css 와 같은 값 (화면의 클래스와 그림이 같은 모양이어야 한다)", () => {
  it(".hj-N = JITTER_SHAPES", () => {
    const found = Array.from(css.matchAll(/\.hj-(\d+) \{\s*--y: (-?[\d.]+);\s*--r: (-?[\d.]+);\s*--s: (-?[\d.]+);\s*\}/g), (m) => ({
      n: Number(m[1]),
      shape: { y: Number(m[2]), r: Number(m[3]), s: Number(m[4]) },
    }));
    expect(found.map((f) => f.n)).toEqual(JITTER_SHAPES.map((_, i) => i));
    expect(found.map((f) => f.shape)).toEqual(JITTER_SHAPES);
  });

  it(".hand-jitter-N = JITTER_LEVELS (0 은 클래스가 없다)", () => {
    const found = Array.from(css.matchAll(/\.hand-jitter-(\d+) \{\s*--hj-y: ([\d.]+)em;\s*--hj-r: ([\d.]+)deg;\s*--hj-s: ([\d.]+);\s*\}/g), (m) => ({
      n: Number(m[1]),
      level: { y: Number(m[2]), r: Number(m[3]), s: Number(m[4]) },
    }));
    expect(found.map((f) => f.n)).toEqual([1, 2]);
    expect(found.map((f) => f.level)).toEqual(JITTER_LEVELS.slice(1));
    expect(JITTER_LEVELS[0]).toEqual({ y: 0, r: 0, s: 0 });
  });

  it("줄 높이(--hand-lh)와 글꼴 자리 수(.font-hand-N)", () => {
    expect(css).toContain(`--hand-lh: ${LINE_HEIGHT}em;`);
    const slots = Array.from(css.matchAll(/\.font-hand-(\d+) \{\s*font-family: "JS Hand (\d+)", var\(--font-sans\);/g), (m) => [Number(m[1]), Number(m[2])]);
    expect(slots).toEqual(Array.from({ length: HAND_SLOTS }, (_, i) => [i + 1, i + 1]));
  });

  it("흔들림 값은 -1 ~ 1 이고 첫 모양은 흔들지 않는다", () => {
    expect(JITTER_SHAPES[0]).toEqual({ y: 0, r: 0, s: 0 });
    for (const shape of JITTER_SHAPES) for (const v of Object.values(shape)) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });
});

describe("API(story.models)와 같은 값", () => {
  const py = readFileSync(path.resolve(__dirname, "../../../api/app/story/models.py"), "utf8");
  it("세기 수 = JITTER_MAX + 1, 글자 크기 = TEXT_SIZES", () => {
    expect(py).toContain(`JITTER_MAX = ${JITTER_LEVELS.length - 1} `);
    expect(py).toContain(`TEXT_SIZES = (${Object.keys(FONT_PX).map((s) => `"${s}"`).join(", ")})`);
  });
});

describe("seededRandom · randomSeed", () => {
  it("같은 씨앗이면 같은 순서, 다른 씨앗이면 다른 순서 (0 이상 1 미만)", () => {
    const take = (seed: number) => {
      const r = seededRandom(seed);
      return Array.from({ length: 50 }, r);
    };
    expect(take(1234)).toEqual(take(1234));
    expect(take(1234)).not.toEqual(take(1235));
    for (const v of take(0)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("randomSeed 는 API 가 받는 범위(0 ~ 2^31-1)의 정수", () => {
    expect(randomSeed(() => 0)).toBe(0);
    expect(randomSeed(() => 0.999999999999)).toBeLessThanOrEqual(2147483647);
    expect(Number.isInteger(randomSeed())).toBe(true);
  });
});

describe("handTokens", () => {
  const textOf = (text: string) =>
    handTokens(text, 7)
      .map((t) => (t.kind === "space" ? t.text : t.chars.map((c) => c.ch).join("")))
      .join("");

  it("글자를 잃지 않는다 (공백·줄바꿈·그림 글자 포함)", () => {
    for (const text of ["", "안녕하세요", "Hello, 세상!\n\n둘째 줄  끝 ", "탭\t과 😀 이모지", "a"]) expect(textOf(text)).toBe(text);
  });

  it("한글은 끊을 수 있는 묶음, 영문 낱말·숫자는 통째(keep)", () => {
    const tokens = handTokens("오늘은 2026년 Hello!", 1);
    expect(tokens.map((t) => (t.kind === "space" ? "␣" : `${t.keep ? "K" : "W"}:${t.chars.map((c) => c.ch).join("")}`))).toEqual([
      "W:오늘은",
      "␣",
      "K:2026",
      "W:년",
      "␣",
      "K:Hello!",
    ]);
  });

  it("같은 씨앗이면 같은 흔들림, 번호는 JITTER_SHAPES 안", () => {
    const js = (seed: number) => handTokens("손글씨로 쓴 글입니다. Handwriting 2026", seed).flatMap((t) => (t.kind === "run" ? t.chars.map((c) => c.j) : []));
    expect(js(42)).toEqual(js(42));
    expect(js(42)).not.toEqual(js(43));
    for (const j of js(42)) {
      expect(Number.isInteger(j)).toBe(true);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThan(JITTER_SHAPES.length);
    }
  });
});

describe("layoutLines (그림의 줄 나누기)", () => {
  // 글자 하나의 너비: 한글 10, 그 밖 5
  const measure = (ch: string) => (/[가-힣]/.test(ch) ? 10 : 5);
  const lines = (text: string, width: number) => layoutLines(handTokens(text, 1), measure, width).map((line) => line.map((c) => c.ch).join(""));

  it("한글은 어디서나 끊는다", () => {
    expect(lines("가나다라마바사", 30)).toEqual(["가나다", "라마바", "사"]);
  });

  it("영문 낱말은 통째로 다음 줄로 넘긴다", () => {
    expect(lines("가나 hello", 40)).toEqual(["가나", "hello"]);
    expect(lines("ab cd ef", 25)).toEqual(["abcd", "ef"]); // 공백은 글자가 아니라 간격이다 (ab␣cd 가 한 줄)
  });

  it("한 줄보다 긴 낱말은 글자 단위로 끊는다", () => {
    expect(lines("abcdefghij", 20)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("줄바꿈과 빈 줄을 지키고, 줄 처음의 공백은 버린다", () => {
    expect(lines("가\n\n나", 100)).toEqual(["가", "", "나"]);
    expect(lines("", 100)).toEqual([""]);
    const placed = layoutLines(handTokens("  가 나", 1), measure, 100)[0]!;
    expect(placed.map((c) => c.x)).toEqual([0, 15]); // 가(10) + 공백(5)
  });

  it("글자는 줄 너비를 넘지 않는다", () => {
    const width = 73;
    for (const line of layoutLines(handTokens("손글씨 handwriting 글을 길게 써 본다 1234567890 가나다라마바사아자차카타파하", 9), measure, width)) {
      for (const c of line) expect(c.x + measure(c.ch)).toBeLessThanOrEqual(width);
    }
  });
});

describe("paginate · imageFileName", () => {
  it("쪽으로 나눈다 (빈 글도 한 쪽)", () => {
    const lines = Array.from({ length: LINES_PER_PAGE * 2 + 1 }, () => []);
    expect(paginate(lines).map((p) => p.length)).toEqual([LINES_PER_PAGE, LINES_PER_PAGE, 1]);
    expect(paginate([])).toEqual([[]]);
    expect(paginate([[], [], []], 2).map((p) => p.length)).toEqual([2, 1]);
  });

  it("파일 이름: 못 쓰는 글자를 빼고, 여러 쪽이면 번호를 붙인다", () => {
    expect(imageFileName("첫 글", 0, 1)).toBe("첫 글.png");
    expect(imageFileName('a/b\\c:d*e?"f<g>h|i', 0, 1)).toBe("a b c d e f g h i.png");
    expect(imageFileName("  \n ", 0, 1)).toBe("손글씨.png");
    expect(imageFileName("긴 글", 1, 3)).toBe("긴 글-2.png");
    expect(imageFileName("가".repeat(100), 0, 1)).toBe(`${"가".repeat(60)}.png`);
  });
});
