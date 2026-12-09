/**
 * 손글씨 글의 '흔들림' (Story 글, ADR-0024). 글꼴은 같은 글자가 늘 같은 모양이라, 글자마다 위치·기울기·크기를 조금씩 달리해 손으로 쓴 느낌을 낸다.
 *
 * - 화면: 글자마다 <span class="hj hj-N"> 을 준다 (N 은 아래 JITTER_SHAPES 의 순번). 인라인 스타일을 쓰지 않는다 (CSP style-src 'self').
 *   모양 값은 globals.css 의 .hj-N 과 같아야 한다 (handwriting-jitter.test.ts 가 비교한다).
 * - 그림(PNG): lib/handwriting-canvas.ts 가 같은 값으로 캔버스에 그린다.
 * - 글의 seed 로 정하므로 볼 때마다 같은 모양이다.
 */

/** 글자 하나의 흔들림: y 위아래, r 기울기, s 크기 (-1 ~ 1, 세기는 JITTER_LEVELS 가 곱한다) */
export type JitterShape = { y: number; r: number; s: number };

export const JITTER_SHAPES: readonly JitterShape[] = [
  { y: 0, r: 0, s: 0 },
  { y: -1, r: 0.5, s: 0.4 },
  { y: 0.8, r: -0.7, s: -0.6 },
  { y: -0.4, r: -1, s: 0.8 },
  { y: 0.5, r: 1, s: -0.2 },
  { y: 1, r: 0.2, s: 1 },
  { y: -0.7, r: -0.3, s: -1 },
  { y: 0.2, r: 0.8, s: 0.6 },
  { y: -0.2, r: -0.6, s: -0.4 },
  { y: 0.6, r: -0.9, s: 0.2 },
  { y: -0.9, r: 0.9, s: -0.8 },
  { y: 0.3, r: 0.3, s: 0 },
];

/** 세기별 단위: y 는 em, r 은 도, s 는 배율. 0 은 흔들지 않는다 */
export const JITTER_LEVELS: readonly { y: number; r: number; s: number }[] = [
  { y: 0, r: 0, s: 0 },
  { y: 0.03, r: 1.2, s: 0.025 },
  { y: 0.06, r: 2.4, s: 0.05 },
];

/** 씨앗 값으로 정해지는 난수 (0 이상 1 미만). 같은 seed 면 같은 순서다 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type HandChar = { ch: string; j: number };
/**
 * space: 공백·줄바꿈 (그대로 둔다)
 * run: 이어진 글자들. keep 이면 줄 끝에서 가운데를 끊지 않는다 (영문 낱말·숫자). 한글은 원고지처럼 어디서나 끊는다
 */
export type HandToken = { kind: "space"; text: string } | { kind: "run"; keep: boolean; chars: HandChar[] };

const isSpace = (ch: string) => /\s/.test(ch);
/** 한글·한자·가나: 글자마다 끊을 수 있다 */
const isWide = (ch: string) => /[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-￯]/.test(ch);

/** 글을 공백과 글자 묶음으로 나누고 글자마다 흔들림 순번을 준다 */
export function handTokens(text: string, seed: number): HandToken[] {
  const random = seededRandom(seed);
  const tokens: HandToken[] = [];
  for (const ch of text) {
    const last = tokens[tokens.length - 1];
    if (isSpace(ch)) {
      if (last?.kind === "space") last.text += ch;
      else tokens.push({ kind: "space", text: ch });
      continue;
    }
    const keep = !isWide(ch);
    const char = { ch, j: Math.floor(random() * JITTER_SHAPES.length) };
    if (last?.kind === "run" && last.keep === keep) last.chars.push(char);
    else tokens.push({ kind: "run", keep, chars: [char] });
  }
  return tokens;
}

/** 새 씨앗 값 ('다시 흔들기'). API 가 받는 범위(0 ~ 2^31-1) */
export function randomSeed(random: () => number = Math.random): number {
  return Math.floor(random() * 2147483647);
}
