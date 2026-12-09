/** 표시용 형식 변환 */

/** "2025-12-19" → "2025. 12. 19." · "2025-12" → "2025. 12." · "2025" → "2025" */
export function formatDate(date: string | undefined): string {
  if (!date) return "";
  const [y, m, d] = date.split("-");
  if (d) return `${y}. ${Number(m)}. ${Number(d)}.`;
  if (m) return `${y}. ${Number(m)}.`;
  return y ?? "";
}

/** 이 브라우저의 오늘 (YYYY-MM-DD). 날짜 칸의 처음 값 (영상·글·앱·서비스) */
export function todayLocal(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** 게시물 날짜 칸의 가장 이른 날 (API 의 store.service.DATE_MIN 과 같다) */
export const POST_DATE_MIN = "1970-01-01";

/** "2026-12-07" 모양의 날짜인가 (API 가 주는 게시물의 날짜. 예전 응답에는 없다) */
export function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function yearOf(date: string): string {
  return date.slice(0, 4);
}

/** 1536 → "1.5 KB" (1024 단위) */
export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const digits = value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[i]}`;
}

/** 외부 주소에서 호스트만: "https://arkurator.net/about" → "arkurator.net" */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
