/**
 * Markdown 이 굵게로 읽지 못한 **…** 를 찾아 준다 (components/listing/listing-view.tsx 의 SafeMarkdown 이 글자 토큰에 쓴다).
 *
 * CommonMark 는 닫는 ** 의 앞이 문장 부호이고 뒤가 글자면 굵게로 보지 않는다. 한국어는 조사를 붙여 쓰므로 자주 걸린다:
 *   "**4족 보행 로봇(JohnnyBot)**의 조립 과정"  →  별표가 그대로 보였다 (2026-12-05 사이트 검토)
 * marked 가 글자로 남긴 토큰에서만 찾는다. 이미 굵게·코드·이스케이프(\*)로 읽힌 것은 다른 토큰이라 여기에 오지 않는다.
 * 안쪽은 별표·줄바꿈이 없고 양 끝이 공백이 아닌 글자여야 한다 ("2 ** 3 ** 4" 같은 식은 그대로 둔다).
 */
const LOOSE_STRONG = /\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g;

export type LoosePart = { text: string; strong: boolean };

export function splitLooseStrong(text: string): LoosePart[] {
  const parts: LoosePart[] = [];
  let at = 0;
  for (const m of text.matchAll(LOOSE_STRONG)) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index), strong: false });
    parts.push({ text: m[1]!, strong: true });
    at = m.index + m[0].length;
  }
  if (at < text.length || parts.length === 0) parts.push({ text: text.slice(at), strong: false });
  return parts;
}
