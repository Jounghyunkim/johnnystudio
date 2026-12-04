/**
 * 차트 계산 (설정 > 사용자 현황, components/settings/admin-charts.tsx). 화면 없이 시험할 수 있게 따로 둔다.
 */

/** 하루 가입 수 한 칸 (오래된 날부터, 빈 날은 0) */
export type DayCount = { date: string; count: number };

/** "2026-11-24" → "11월 24일" */
export function dayLabel(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** "2026-11-24" → "11.24" (좁은 축 이름) */
export function shortDay(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}.${d}`;
}

/** 0 부터 max 를 덮는 깔끔한 눈금 (정수, 3~5개) */
export function ticks(max: number): number[] {
  if (max <= 4) return Array.from({ length: Math.max(max, 1) + 1 }, (_, i) => i);
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/** 앞에서부터 더한 값 (누적) */
export function runningSum(values: readonly number[], start = 0): number[] {
  return values.reduce<number[]>((acc, v) => [...acc, (acc[acc.length - 1] ?? start) + v], []);
}

/** 막대: 끝만 둥글게(4px), 바닥은 각지게 */
export function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** 0 선(base)에서 위(h > 0)·아래(h < 0)로 자라는 막대: 끝만 둥글게(4px), 0 선 쪽은 각지게. h 는 픽셀 높이 */
export function divergingPath(x: number, base: number, w: number, h: number): string {
  if (h >= 0) return columnPath(x, base - h, w, h);
  const d = -h;
  const r = Math.min(4, w / 2, d);
  const end = base + d;
  return `M${x},${base}V${end - r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end - r}V${base}Z`;
}

/** 전체 중 몇 % (반올림, 0~100). 전체가 0 이면 0 */
export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

const sum = (days: readonly DayCount[]) => days.reduce((a, d) => a + d.count, 0);

/** 가장 최근 span 일의 합과 그 앞 span 일의 합. 앞 기간이 모자라면 previous·diff 는 null */
export function periodChange(days: readonly DayCount[], span: number): { current: number; previous: number | null; diff: number | null } {
  const current = sum(days.slice(-span));
  if (days.length < span * 2) return { current, previous: null, diff: null };
  const previous = sum(days.slice(-span * 2, -span));
  return { current, previous, diff: current - previous };
}

export type WeekChange = { start: string; end: string; count: number; previous: number; diff: number };

/**
 * 가장 최근 날로 끝나는 7일씩 묶은 주의 가입 수와 앞 주 대비 증감. 앞 주가 있는 주만, 오래된 주부터 weeks 개까지.
 * (90일이면 12주로 묶여 증감은 11주. 7일이 안 되는 맨 앞 날은 버린다)
 */
export function weeklyChanges(days: readonly DayCount[], weeks: number): WeekChange[] {
  const buckets: { start: string; end: string; count: number }[] = [];
  for (let end = days.length; end >= 7; end -= 7) {
    const chunk = days.slice(end - 7, end);
    buckets.unshift({ start: chunk[0]!.date, end: chunk[6]!.date, count: sum(chunk) });
  }
  return buckets
    .slice(1)
    .map((b, i) => ({ ...b, previous: buckets[i]!.count, diff: b.count - buckets[i]!.count }))
    .slice(-weeks);
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** 원 위의 점. 각도는 12시 방향에서 시계 방향으로 잰 도(°) */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [round2(cx + r * Math.sin(rad)), round2(cy - r * Math.cos(rad))];
}

/** 원호 from → to (시계 방향, 0 < to - from < 360). 선(stroke)으로 그린다 */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x0, y0] = polar(cx, cy, r, from);
  const [x1, y1] = polar(cx, cy, r, to);
  return `M${x0},${y0}A${r},${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1},${y1}`;
}

/**
 * 도넛 조각의 각도 (12시 방향부터 시계 방향). 값에 비례하고, 0 인 값은 조각이 없다(null).
 * 조각 사이에 gap 도(°)의 틈을 둔다 (조각이 하나뿐이면 틈 없이 360°)
 */
export function donutAngles(values: readonly number[], gap: number): ({ from: number; to: number } | null)[] {
  const total = values.reduce((a, v) => a + Math.max(v, 0), 0);
  const shown = values.filter((v) => v > 0).length;
  let at = 0;
  return values.map((v) => {
    if (v <= 0 || total <= 0) return null;
    const span = (v / total) * 360;
    const g = shown > 1 ? Math.min(gap, span / 2) : 0;
    const seg = { from: round2(at + g / 2), to: round2(at + span - g / 2) };
    at += span;
    return seg;
  });
}
