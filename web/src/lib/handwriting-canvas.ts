/**
 * 손글씨 글을 그림(PNG)으로: 브라우저 캔버스에 불러 둔 손글씨 글꼴로 글자를 하나씩 그린다 (Story 글의 '이미지로 저장', ADR-0024).
 *
 * - 서버에서 그림을 만들지 않는다 (새 의존성·작업 큐가 없다). 글꼴은 lib/handwriting-font.ts 가 이미 불러 둔 것이다.
 * - 줄 나누기(layoutLines)는 글자 너비를 재는 함수만 받는 순수 함수라 테스트할 수 있다.
 * - 캔버스는 브라우저마다 크기 한도가 있어(iOS 는 넓이 약 1,670만 화소) 긴 글은 쪽으로 나눈다.
 * - 색은 globals.css 의 종이 토큰(--color-paper…)을 읽는다 (여기에 색을 쓰지 않는다).
 */
import { type HandToken, JITTER_LEVELS, JITTER_SHAPES, handTokens } from "./handwriting-jitter";

export type Paper = "plain" | "lined" | "letter";
export type TextSize = "s" | "m" | "l";

/** 그림 한 쪽의 치수 (CSS 화소. 캔버스는 SCALE 배로 그린다) */
export const PAGE_WIDTH = 1080;
export const PAGE_PADDING = 84;
export const LINES_PER_PAGE = 18;
export const SCALE = 2;
/** 줄 높이 = 글자 크기 × 이 값. globals.css 의 .hand-body 의 --hand-lh 와 같다 */
export const LINE_HEIGHT = 1.9;
export const FONT_PX: Record<TextSize, number> = { s: 34, m: 42, l: 52 };

export type PlacedChar = { ch: string; x: number; j: number };
export type HandLine = PlacedChar[];

/**
 * 글을 줄로 나눈다. measure: 글자 하나의 너비. 한글은 어디서나 끊고, 영문 낱말·숫자(keep)는 통째로 다음 줄로 넘긴다
 * (한 줄보다 긴 낱말은 글자 단위로 끊는다). 줄 처음의 공백은 버린다. 빈 줄은 빈 배열이다.
 */
export function layoutLines(tokens: readonly HandToken[], measure: (ch: string) => number, maxWidth: number): HandLine[] {
  let line: HandLine = [];
  const lines: HandLine[] = [line];
  let x = 0;
  const newLine = () => {
    line = [];
    lines.push(line);
    x = 0;
  };
  const put = (ch: string, j: number) => {
    const w = measure(ch);
    if (x > 0 && x + w > maxWidth) newLine();
    line.push({ ch, x, j });
    x += w;
  };
  for (const token of tokens) {
    if (token.kind === "space") {
      for (const ch of token.text) {
        if (ch === "\n") newLine();
        else if (ch !== "\r" && x > 0) x += measure(" ") * (ch === "\t" ? 4 : 1);
      }
      continue;
    }
    if (token.keep) {
      const width = token.chars.reduce((sum, c) => sum + measure(c.ch), 0);
      if (x > 0 && x + width > maxWidth && width <= maxWidth) newLine();
    }
    for (const c of token.chars) put(c.ch, c.j);
  }
  return lines;
}

/** 줄을 쪽으로 나눈다 (빈 글이면 빈 쪽 하나) */
export function paginate(lines: readonly HandLine[], perPage = LINES_PER_PAGE): HandLine[][] {
  const pages: HandLine[][] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  return pages.length > 0 ? pages : [[]];
}

export type HandImageOptions = { text: string; family: string; paper: Paper; size: TextSize; jitter: number; seed: number };

/** 흔들림 없음 (범위를 벗어난 번호·세기가 왔을 때) */
const NO_JITTER = { y: 0, r: 0, s: 0 };
const fontOf = (o: Pick<HandImageOptions, "family" | "size">) => `${FONT_PX[o.size]}px "${o.family}", sans-serif`;

let measurer: CanvasRenderingContext2D | null = null;

/** 불러 둔 손글씨 글꼴로 줄·쪽을 나눈다 (브라우저에서만) */
export function layoutPages(o: HandImageOptions): HandLine[][] {
  measurer ??= document.createElement("canvas").getContext("2d");
  const ctx = measurer;
  if (!ctx) return [[]];
  ctx.font = fontOf(o);
  const widths = new Map<string, number>();
  const measure = (ch: string) => {
    let w = widths.get(ch);
    if (w === undefined) {
      w = ctx.measureText(ch).width;
      widths.set(ch, w);
    }
    return w;
  };
  return paginate(layoutLines(handTokens(o.text.normalize("NFC"), o.seed), measure, PAGE_WIDTH - PAGE_PADDING * 2));
}

function token(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** 한 쪽을 캔버스에 그린다. 캔버스 크기도 여기서 정한다 */
export function drawPage(canvas: HTMLCanvasElement, lines: readonly HandLine[], o: HandImageOptions): void {
  const fontPx = FONT_PX[o.size];
  const lineHeight = fontPx * LINE_HEIGHT;
  const height = PAGE_PADDING * 2 + Math.max(lines.length, 3) * lineHeight;
  canvas.width = PAGE_WIDTH * SCALE;
  canvas.height = Math.round(height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  const paper = token("--color-paper", "white");
  const ink = token("--color-paper-ink", "black");
  const rule = token("--color-paper-line", "silver");
  const edge = token("--color-paper-edge", "silver");

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, PAGE_WIDTH, height);
  if (o.paper === "letter") {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, PAGE_WIDTH - 56, height - 56);
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, PAGE_WIDTH - 72, height - 72);
  }
  if (o.paper === "lined") {
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i <= Math.max(lines.length, 3); i++) {
      const y = Math.round(PAGE_PADDING + i * lineHeight) + 0.5;
      ctx.moveTo(PAGE_PADDING - 24, y);
      ctx.lineTo(PAGE_WIDTH - PAGE_PADDING + 24, y);
    }
    ctx.stroke();
  }

  const level = JITTER_LEVELS[Math.min(Math.max(o.jitter, 0), JITTER_LEVELS.length - 1)] ?? NO_JITTER;
  ctx.fillStyle = ink;
  ctx.font = fontOf(o);
  ctx.textBaseline = "alphabetic";
  lines.forEach((line, row) => {
    // 글자의 밑선: 줄 아래에서 글자 크기의 0.42배 위 (줄노트의 줄 위에 얹힌다)
    const baseline = PAGE_PADDING + (row + 1) * lineHeight - fontPx * 0.42;
    for (const c of line) {
      const shape = JITTER_SHAPES[c.j] ?? NO_JITTER;
      const scale = 1 + shape.s * level.s;
      ctx.save();
      ctx.translate(PAGE_PADDING + c.x, baseline + shape.y * level.y * fontPx);
      ctx.rotate((shape.r * level.r * Math.PI) / 180);
      ctx.scale(scale, scale);
      ctx.fillText(c.ch, 0, 0);
      ctx.restore();
    }
  });
}

/** 내려받을 파일 이름: 제목에서 파일 이름에 못 쓰는 글자를 뺀다. 여러 쪽이면 -2, -3 … */
export function imageFileName(title: string, page: number, pages: number): string {
  const stem =
    title
      .normalize("NFC")
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || "손글씨";
  return pages > 1 ? `${stem}-${page + 1}.png` : `${stem}.png`;
}

/** 캔버스를 PNG 파일로 내려받는다 */
export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string): Promise<boolean> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      resolve(true);
    }, "image/png");
  });
}
