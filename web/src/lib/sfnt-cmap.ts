/**
 * 글꼴 파일(TTF·OTF)의 cmap 표에서 '어떤 글자가 들어 있는가'를 읽는다 (Story 글의 손글씨 서체, ADR-0024).
 *
 * - 서버는 글꼴을 풀지 않는다. 운영자의 브라우저가 올리기 전에 읽어 글자 범위를 보이고, 글을 쓸 때 서체에 없는 글자를 알린다.
 * - 새 의존성 없이 필요한 표만 읽는다: cmap 의 format 4(BMP)와 format 12(전체 유니코드).
 * - WOFF2 는 표가 압축돼 있어 읽지 않는다 (null). 그때는 글자 범위를 모르는 채로 쓴다.
 * - 깨진 파일에서 멈추거나 넘치지 않게 모든 읽기는 길이 안에서만 하고(DataView 가 범위를 벗어나면 던진다), 도는 횟수에 한도를 둔다.
 */

export type FontFormat = "ttf" | "otf" | "woff2";

/** 글꼴에 들어 있는 글자 수 요약 (API 의 CoverageIn 과 같은 모양) */
export type Coverage = { hangul: number; latin: number; digits: number; punct: number; chars: number };

export const HANGUL_FIRST = 0xac00;
export const HANGUL_LAST = 0xd7a3;
export const HANGUL_COUNT = HANGUL_LAST - HANGUL_FIRST + 1; // 11,172
/** 글에 자주 쓰는 문장부호 (서체에 있는지 세어 보인다) */
export const HAND_PUNCT = ".,!?~\"'()-:;/&%+=…·“”‘’";

const MAX_CHARS = 300_000;
const MAX_GROUPS = 100_000;
/** 표 하나를 읽으며 도는 횟수의 한도 (범위가 겹치게 꾸민 파일에서 오래 돌지 않게). 유니코드 전체(약 111만)보다 조금 크다 */
const MAX_STEPS = 1_500_000;

/** 파일의 앞 4바이트로 본 형식. API 의 sniff_font 와 같은 규칙 (글꼴 모음 ttcf·WOFF 1 은 받지 않는다) */
export function fontFormatOf(buffer: ArrayBuffer): FontFormat | null {
  if (buffer.byteLength < 4) return null;
  const tag = new DataView(buffer).getUint32(0);
  if (tag === 0x00010000 || tag === 0x74727565) return "ttf"; // 'true'
  if (tag === 0x4f54544f) return "otf"; // 'OTTO'
  if (tag === 0x774f4632) return "woff2"; // 'wOF2'
  return null;
}

function findTable(view: DataView, tag: number): number | null {
  const count = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    if (view.getUint32(record) === tag) return view.getUint32(record + 8);
  }
  return null;
}

function readFormat4(view: DataView, at: number, out: Set<number>): void {
  const segCount = view.getUint16(at + 6) >> 1;
  const ends = at + 14;
  const starts = ends + segCount * 2 + 2;
  const deltas = starts + segCount * 2;
  const offsets = deltas + segCount * 2;
  let steps = 0;
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(ends + i * 2);
    const start = view.getUint16(starts + i * 2);
    const delta = view.getUint16(deltas + i * 2);
    const rangeOffset = view.getUint16(offsets + i * 2);
    for (let c = start; c <= end && c < 0xffff; c++) {
      if (++steps > MAX_STEPS) return;
      let glyph: number;
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
      else {
        glyph = view.getUint16(offsets + i * 2 + rangeOffset + (c - start) * 2);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) out.add(c);
    }
  }
}

function readFormat12(view: DataView, at: number, out: Set<number>): void {
  const groups = Math.min(view.getUint32(at + 12), MAX_GROUPS);
  let steps = 0;
  for (let i = 0; i < groups; i++) {
    const g = at + 16 + i * 12;
    const start = view.getUint32(g);
    const end = Math.min(view.getUint32(g + 4), 0x10ffff);
    const glyph = view.getUint32(g + 8);
    for (let c = start; c <= end; c++) {
      if (out.size >= MAX_CHARS || ++steps > MAX_STEPS) return;
      if (glyph + (c - start) !== 0) out.add(c);
    }
  }
}

/** 글꼴에 들어 있는 글자(코드 포인트). TTF·OTF 가 아니거나 읽지 못하면 null */
export function readCmap(buffer: ArrayBuffer): Set<number> | null {
  const format = fontFormatOf(buffer);
  if (format !== "ttf" && format !== "otf") return null;
  try {
    const view = new DataView(buffer);
    const cmap = findTable(view, 0x636d6170); // 'cmap'
    if (cmap === null) return null;
    const count = view.getUint16(cmap + 2);
    // 유니코드 표만 본다: (3,10)·(0,4)·(0,6) 전체 유니코드 → (3,1)·(0,3) BMP 순으로 고른다
    let best: { rank: number; at: number; format: number } | null = null;
    for (let i = 0; i < count; i++) {
      const record = cmap + 4 + i * 8;
      const platform = view.getUint16(record);
      const encoding = view.getUint16(record + 2);
      const at = cmap + view.getUint32(record + 4);
      const subFormat = view.getUint16(at);
      const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
      if (!unicode || (subFormat !== 4 && subFormat !== 12)) continue;
      const rank = subFormat === 12 ? 2 : 1;
      if (!best || rank > best.rank) best = { rank, at, format: subFormat };
    }
    if (!best) return null;
    const out = new Set<number>();
    if (best.format === 12) readFormat12(view, best.at, out);
    else readFormat4(view, best.at, out);
    return out;
  } catch {
    return null; // 길이를 벗어난 읽기 (깨진 파일)
  }
}

const countOf = (chars: string, cmap: ReadonlySet<number>) => Array.from(chars).filter((c) => cmap.has(c.codePointAt(0) ?? 0)).length;

export function coverageOf(cmap: ReadonlySet<number>): Coverage {
  let hangul = 0;
  for (let c = HANGUL_FIRST; c <= HANGUL_LAST; c++) if (cmap.has(c)) hangul++;
  return {
    hangul,
    latin: countOf("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", cmap),
    digits: countOf("0123456789", cmap),
    punct: countOf(HAND_PUNCT, cmap),
    chars: cmap.size,
  };
}

/** 글에 있지만 서체에 없는 글자 (공백·줄바꿈 제외, 처음 나온 순서로 limit 개까지). 그 글자는 사이트 글꼴로 보인다 */
export function missingChars(text: string, cmap: ReadonlySet<number>, limit = 30): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const ch of text.normalize("NFC")) {
    if (/\s/.test(ch) || seen.has(ch)) continue;
    seen.add(ch);
    if (!cmap.has(ch.codePointAt(0) ?? 0)) {
      missing.push(ch);
      if (missing.length >= limit) break;
    }
  }
  return missing;
}

/** "한글 11,172자 중 11,172자 · 영문 52 · 숫자 10 · 문장부호 22/22" */
export function coverageText(c: Coverage): string {
  return `한글 ${HANGUL_COUNT.toLocaleString()}자 중 ${c.hangul.toLocaleString()}자 · 영문 ${c.latin}/52 · 숫자 ${c.digits}/10 · 문장부호 ${c.punct}/${Array.from(HAND_PUNCT).length}`;
}
