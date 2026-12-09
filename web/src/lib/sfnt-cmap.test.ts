import { describe, expect, it } from "vitest";

import { HAND_PUNCT, HANGUL_COUNT, HANGUL_FIRST, HANGUL_LAST, coverageOf, coverageText, fontFormatOf, missingChars, readCmap } from "./sfnt-cmap";

/** 시험용 글꼴 파일: 표가 cmap 하나뿐인 sfnt (실제 글꼴이 아니다. 글자 범위 읽기만 본다) */
function sfnt(subtable: Uint8Array, { tag = 0x00010000, platform = 3, encoding = 1 } = {}): ArrayBuffer {
  const cmapAt = 12 + 16;
  const cmapLength = 4 + 8 + subtable.length;
  const bytes = new Uint8Array(cmapAt + cmapLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, tag);
  view.setUint16(4, 1); // 표 1개
  view.setUint32(12, 0x636d6170); // 'cmap'
  view.setUint32(20, cmapAt);
  view.setUint32(24, cmapLength);
  view.setUint16(cmapAt + 2, 1); // 인코딩 1개
  view.setUint16(cmapAt + 4, platform);
  view.setUint16(cmapAt + 6, encoding);
  view.setUint32(cmapAt + 8, 12);
  bytes.set(subtable, cmapAt + 12);
  return bytes.buffer;
}

/** cmap format 4: [시작, 끝, idDelta] 구간들 (끝에 0xFFFF 구간이 붙는다) */
function format4(segments: readonly (readonly [number, number, number])[]): Uint8Array {
  const all = [...segments, [0xffff, 0xffff, 1] as const];
  const n = all.length;
  const bytes = new Uint8Array(16 + n * 8);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 4);
  view.setUint16(2, bytes.length);
  view.setUint16(6, n * 2);
  all.forEach(([start, end, delta], i) => {
    view.setUint16(14 + i * 2, end);
    view.setUint16(16 + n * 2 + i * 2, start);
    view.setUint16(16 + n * 4 + i * 2, delta & 0xffff);
  });
  return bytes;
}

/** cmap format 12: [시작, 끝, 첫 글리프] 묶음들 */
function format12(groups: readonly (readonly [number, number, number])[]): Uint8Array {
  const bytes = new Uint8Array(16 + groups.length * 12);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 12);
  view.setUint32(4, bytes.length);
  view.setUint32(12, groups.length);
  groups.forEach(([start, end, glyph], i) => {
    view.setUint32(16 + i * 12, start);
    view.setUint32(20 + i * 12, end);
    view.setUint32(24 + i * 12, glyph);
  });
  return bytes;
}

const head = (...bytes: number[]) => new Uint8Array(bytes).buffer;

describe("fontFormatOf: API(story.posts.sniff_font)와 같은 규칙", () => {
  it("TTF · OTF · WOFF2 를 알아본다", () => {
    expect(fontFormatOf(head(0, 1, 0, 0))).toBe("ttf");
    expect(fontFormatOf(head(0x74, 0x72, 0x75, 0x65))).toBe("ttf"); // 'true'
    expect(fontFormatOf(head(0x4f, 0x54, 0x54, 0x4f))).toBe("otf"); // 'OTTO'
    expect(fontFormatOf(head(0x77, 0x4f, 0x46, 0x32))).toBe("woff2"); // 'wOF2'
  });

  it("글꼴 모음(ttcf)·WOFF 1·다른 파일·짧은 파일은 받지 않는다", () => {
    expect(fontFormatOf(head(0x74, 0x74, 0x63, 0x66))).toBeNull(); // 'ttcf'
    expect(fontFormatOf(head(0x77, 0x4f, 0x46, 0x46))).toBeNull(); // 'wOFF'
    expect(fontFormatOf(head(0x89, 0x50, 0x4e, 0x47))).toBeNull(); // PNG
    expect(fontFormatOf(head(0x50, 0x4b, 3, 4))).toBeNull(); // zip
    expect(fontFormatOf(head(0, 1, 0))).toBeNull();
    expect(fontFormatOf(new ArrayBuffer(0))).toBeNull();
  });
});

describe("readCmap", () => {
  it("format 4: 구간 안의 글자를 읽는다 (글리프 0 은 없는 글자)", () => {
    // 한글 전체(글리프 1 ~), 숫자(글리프 20000 ~), 'A'(delta 로 글리프 0 이 되어 없는 글자)
    const cmap = readCmap(sfnt(format4([
      [0x30, 0x39, 20000 - 0x30],
      [0x41, 0x41, -0x41],
      [HANGUL_FIRST, HANGUL_LAST, 1 - HANGUL_FIRST],
    ])));
    expect(cmap).not.toBeNull();
    expect(cmap!.has("가".codePointAt(0)!)).toBe(true);
    expect(cmap!.has("힣".codePointAt(0)!)).toBe(true);
    expect(cmap!.has("7".codePointAt(0)!)).toBe(true);
    expect(cmap!.has("A".codePointAt(0)!)).toBe(false);
    expect(cmap!.has("B".codePointAt(0)!)).toBe(false);
    expect(cmap!.has(0xffff)).toBe(false);
    expect(cmap!.size).toBe(HANGUL_COUNT + 10);
  });

  it("format 12: BMP 밖의 글자도 읽는다", () => {
    const cmap = readCmap(sfnt(format12([
      [0x61, 0x7a, 5],
      [0x1f600, 0x1f602, 100],
    ]), { tag: 0x4f54544f, encoding: 10 }));
    expect(cmap!.has("a".codePointAt(0)!)).toBe(true);
    expect(cmap!.has(0x1f601)).toBe(true);
    expect(cmap!.size).toBe(26 + 3);
  });

  it("유니코드 표가 아니면 읽지 않는다 (기호 글꼴 등)", () => {
    expect(readCmap(sfnt(format4([[0x41, 0x5a, 1]]), { platform: 3, encoding: 0 }))).toBeNull();
    expect(readCmap(sfnt(format4([[0x41, 0x5a, 1]]), { platform: 1, encoding: 0 }))).toBeNull();
    expect(readCmap(sfnt(format4([[0x41, 0x5a, 1]]), { platform: 0, encoding: 3 }))).not.toBeNull();
  });

  it("WOFF2·글꼴이 아닌 파일은 null", () => {
    expect(readCmap(head(0x77, 0x4f, 0x46, 0x32, 0, 0, 0, 0))).toBeNull();
    expect(readCmap(head(1, 2, 3, 4, 5, 6))).toBeNull();
  });

  it("깨진 파일: 던지지 않고 null (길이를 벗어난 읽기)", () => {
    const whole = new Uint8Array(sfnt(format4([[HANGUL_FIRST, HANGUL_LAST, 1]])));
    for (const cut of [4, 11, 20, 30, 45, whole.length - 3]) {
      expect(readCmap(whole.slice(0, cut).buffer)).toBeNull();
    }
    // 표의 위치가 파일 밖
    const far = new Uint8Array(whole);
    new DataView(far.buffer).setUint32(20, 0xfffffff0);
    expect(readCmap(far.buffer)).toBeNull();
    // cmap 표가 없다
    const none = new Uint8Array(whole);
    new DataView(none.buffer).setUint32(12, 0x676c7966); // 'glyf'
    expect(readCmap(none.buffer)).toBeNull();
  });

  it("범위를 터무니없이 크게 꾸민 파일에서도 끝난다", () => {
    const cmap = readCmap(sfnt(format12(Array.from({ length: 50 }, () => [0, 0xffffffff, 1] as const)), { encoding: 10 }));
    expect(cmap).not.toBeNull();
    expect(cmap!.size).toBeLessThanOrEqual(300_000);
  });
});

describe("coverageOf · coverageText", () => {
  it("한글·영문·숫자·문장부호 수를 센다", () => {
    const chars = new Set<number>();
    for (const ch of "가나다ABCabc012.,!?") chars.add(ch.codePointAt(0)!);
    const c = coverageOf(chars);
    expect(c).toEqual({ hangul: 3, latin: 6, digits: 3, punct: 4, chars: 16 });
    expect(coverageText(c)).toBe(`한글 11,172자 중 3자 · 영문 6/52 · 숫자 3/10 · 문장부호 4/${Array.from(HAND_PUNCT).length}`);
  });

  it("API 의 CoverageIn 한도 안이다 (문장부호 64)", () => {
    expect(Array.from(HAND_PUNCT).length).toBeLessThanOrEqual(64);
    expect(new Set(HAND_PUNCT).size).toBe(Array.from(HAND_PUNCT).length);
    expect(HANGUL_COUNT).toBe(11172);
  });
});

describe("missingChars", () => {
  const cmap = new Set(Array.from("안녕하세요.", (c) => c.codePointAt(0)!));

  it("서체에 없는 글자를 처음 나온 순서로, 한 번씩만 (공백·줄바꿈 제외)", () => {
    expect(missingChars("안녕하세요.", cmap)).toEqual([]);
    expect(missingChars("안녕! Hi 하세요!\n뷁 H", cmap)).toEqual(["!", "H", "i", "뷁"]);
  });

  it("풀어 쓴 자모(NFD)는 합쳐서 본다", () => {
    expect(missingChars("안녕".normalize("NFD"), cmap)).toEqual([]);
  });

  it("limit 개까지만", () => {
    expect(missingChars("abcdefghij", cmap, 3)).toEqual(["a", "b", "c"]);
  });
});
