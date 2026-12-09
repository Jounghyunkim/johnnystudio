/**
 * Life Log 의 본줄·브랜치 배치 (ADR-0022 결정 9~12).
 *
 * 2026-12-01 사용자 요청: "앱과 웹 서비스는 별도로 … 웹을 먼저하고 앱이 이후에 도입되면 이것도 히스토리에 남기면 좋을 것 같습니다.
 * … 웹 서비스가 Log main branch이고 안드로이드 앱은 브랜치를 따서 비슷한 타임라인에 표시"
 *
 * - 같은 작품 = 이름이 같은 줄 (familyKey: 대소문자·괄호 속 설명·띄어쓰기 차이는 보지 않는다).
 *   작품 파일 줄과 작품을 가리키는 마일스톤은 작품 파일의 이름, Store·Showroom 줄은 그곳의 이름으로 묶는다
 * - 같은 작품에서 **가장 먼저 공개한 줄의 유형이 본줄**이다. 유형이 다른 줄(웹 서비스 → 안드로이드 앱 등)은 유형마다 브랜치 하나에 놓인다.
 *   앱과 웹 서비스는 한 줄로 합치지 않고 따로 둔다
 * - 브랜치는 그 브랜치의 첫(가장 오래된) 줄보다 아래에 있는 같은 작품의 본줄 중 가장 가까운 줄에서 갈라진다 (git 그래프처럼 최신이 위)
 * - 날짜가 같으면 브랜치 줄을 위에 둔다 (갈라진 곳은 아래에 있어야 한다)
 * - 칸(lane): 0 = 본줄. 브랜치는 1 부터, 위아래로 겹치지 않는 브랜치끼리는 칸을 함께 쓴다
 *
 * 부모 노드 (ADR-0025). 2026-12-04 사용자 요청: "각 항목에 부모 노드를 지정할 수 있는 기능 … default는 root노드로 설정되어 시간순으로 표시
 * … 여러 노드가 하나의 부모노드에서 갈라진 브랜치에 있을 때 … 시간순으로 노드들이 배치"
 *
 * - 운영자가 기록마다 부모(parent = 다른 기록의 id)를 고를 수 있다. 고르지 않은 기록은 루트(본줄)다
 * - **같은 부모를 고른 기록들은 브랜치 하나**에 시간순으로 놓이고, 그 브랜치는 부모의 줄에서 갈라진다 ("OOO에서 갈라진 브랜치")
 * - 브랜치 위의 기록도 부모가 될 수 있다: 그 기록의 칸보다 오른쪽 칸에 새 브랜치가 생긴다
 * - 고른 부모가 있는 줄은 유형 브랜치(같은 이름·다른 유형)를 따지지 않는다. 고른 부모가 먼저다
 * - 부모가 목록에 없거나 자식보다 나중 날짜면 그리지 않는다 (루트로 둔다). 같은 날이면 자식을 위에 둔다
 *
 * React·zod 를 가져오지 않는다 (빌드(content.ts)·클라이언트·관리 서버(Node)가 함께 쓴다).
 */
import type { AssetType } from "./asset-types";
import type { TimelineItem } from "./types";

/** 같은 작품인지 가리는 이름: "Pingpong League (탁구 리그 관리 시스템)" → "pingpong league". 괄호를 빼서 비면 전체 이름 */
export function familyKey(name: string): string {
  const tidy = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  return tidy(name.replace(/\([^)]*\)|\[[^\]]*\]/g, " ")) || tidy(name);
}

// ── 기록의 이름표 (부모 노드를 가리킬 때 쓴다, ADR-0025). API 의 app/lifelog.py KEY_PATTERN 과 같은 규칙 ──

export const videoNodeId = (code: string) => `video:${code}`;
export const appNodeId = (code: string) => `app:${code}`;
export const serviceNodeId = (code: string) => `service:${code}`;
export const assetNodeId = (slug: string) => `asset:${slug}`;

/** content/lifelog.yaml 의 마일스톤: 날짜와 제목(해시)으로 가린다. 날짜나 제목을 고치면 이름표가 바뀌어 그 기록의 부모·자식 관계가 풀린다 */
export function logNodeId(date: string, title: string): string {
  // FNV-1a 32비트 (UTF-16 단위). 암호가 아니라 이름표를 짧게 하려는 것이다
  let h = 0x811c9dc5;
  for (let i = 0; i < title.length; i++) h = Math.imul(h ^ title.charCodeAt(i), 0x01000193);
  return `log:${date}:${(h >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * 한 줄 안의 브랜치 선. full: 위→아래로 지나간다, down: 점→아래 (브랜치의 맨 위 줄),
 * fork: 위→갈라진 곳의 점으로 휘어 들어간다 (from = 그 점의 칸. 본줄에서 갈라졌으면 0)
 */
export type LaneSegment = { lane: number; kind: "full" | "down" } | { lane: number; kind: "fork"; from: number };

export interface TimelineRow {
  item: TimelineItem;
  /** 점이 놓인 칸. 0 = 본줄 */
  lane: number;
  /** 이 줄에 그릴 브랜치 선 (본줄 선은 늘 있다) */
  segments: LaneSegment[];
  /** 유형 브랜치 줄이면 갈라져 나온 본줄의 유형 (ADR-0022) */
  branchFrom?: AssetType;
  /** 운영자가 고른 부모에서 갈라진 줄이면 그 부모 기록 (ADR-0025) */
  branchParent?: TimelineItem;
}

/** 칸 수의 상한 (본줄 포함). 브랜치가 더 겹치면 마지막 칸을 함께 쓴다 */
export const MAX_LANES = 4;

const byDateDesc = (x: TimelineItem, y: TimelineItem) => y.date.localeCompare(x.date);

/** a(받은 순서 i)가 b(j)보다 먼저 공개됐는가 */
function earlier(a: TimelineItem, i: number, b: TimelineItem, j: number): boolean {
  if (a.date !== b.date) return a.date < b.date;
  const at = (a.at ?? "").localeCompare(b.at ?? "");
  return at !== 0 ? at < 0 : i < j;
}

/**
 * 그릴 수 있는 부모만 고른다 (ADR-0025): 목록에 있는 다른 기록이고, 자식보다 나중이 아니어야 한다 (갈라진 곳은 아래에 있어야 한다).
 * 고리(API 가 막지만 날짜가 모두 같으면 생길 수 있다)는 먼저 만난 곳에서 끊는다. 그릴 수 없는 관계의 기록은 루트로 둔다
 */
export function resolveParents(items: readonly TimelineItem[]): Map<TimelineItem, TimelineItem> {
  const byId = new Map<string, TimelineItem>();
  for (const it of items) if (it.id && !byId.has(it.id)) byId.set(it.id, it);
  const parentOf = new Map<TimelineItem, TimelineItem>();
  for (const it of items) {
    const p = it.parent ? byId.get(it.parent) : undefined;
    if (p && p !== it && p.date <= it.date) parentOf.set(it, p);
  }
  for (const it of [...parentOf.keys()]) {
    const seen = new Set<TimelineItem>();
    let cur = parentOf.get(it);
    while (cur && cur !== it && !seen.has(cur)) {
      seen.add(cur);
      cur = parentOf.get(cur);
    }
    if (cur === it) parentOf.delete(it);
  }
  return parentOf;
}

type Branch = { rows: number[]; fork: number; lane: number; depth: number; from?: AssetType; parent?: TimelineItem };

/** 최신순으로 늘어놓고 본줄·브랜치 칸을 정한다 */
export function arrangeTimeline(items: readonly TimelineItem[]): TimelineRow[] {
  const parentOf = resolveParents(items);

  // 유형 브랜치 (ADR-0022): 부모를 고르지 않은 줄만 본다.
  // 같은 작품에서 가장 먼저 공개한 줄의 유형이 본줄. 날짜가 같으면 공개 시각(at, API 에서 온 줄)이 이른 쪽,
  // 시각이 없는 줄(작품 파일·마일스톤)은 API 에서 온 줄보다 먼저 있던 것으로 본다. 그래도 같으면 먼저 받은 줄
  const first = new Map<string, { item: TimelineItem; i: number }>();
  items.forEach((item, i) => {
    if (!item.family || !item.assetType || parentOf.has(item)) return;
    const cur = first.get(item.family);
    if (!cur || earlier(item, i, cur.item, cur.i)) first.set(item.family, { item, i });
  });
  const mainType = new Map<string, AssetType>();
  for (const [family, { item }] of first) mainType.set(family, item.assetType!);
  const isTypeBranch = (it: TimelineItem) => Boolean(!parentOf.has(it) && it.family && it.assetType && mainType.get(it.family) !== it.assetType);

  // 깊이: 본줄 0, 유형 브랜치 1, 고른 부모가 있으면 부모 + 1. 같은 날에는 깊은 줄을 위에 둔다 (갈라진 곳은 아래에 있어야 한다)
  const depths = new Map<TimelineItem, number>();
  const depth = (it: TimelineItem): number => {
    const known = depths.get(it);
    if (known !== undefined) return known;
    const p = parentOf.get(it);
    const d = p ? depth(p) + 1 : isTypeBranch(it) ? 1 : 0;
    depths.set(it, d);
    return d;
  };

  const ordered = items
    .map((item, i) => ({ item, i, depth: depth(item) }))
    .sort((a, b) => byDateDesc(a.item, b.item) || b.depth - a.depth || a.i - b.i)
    .map((x) => x.item);
  const rowOf = new Map<TimelineItem, number>();
  ordered.forEach((it, r) => rowOf.set(it, r));

  // 브랜치: 같은 부모를 고른 줄끼리 하나 (부모의 줄에서 갈라진다), 같은 작품의 같은 유형끼리 하나 (그 작품의 본줄에서 갈라진다)
  const branches = new Map<string, Branch>();
  ordered.forEach((it, r) => {
    const parent = parentOf.get(it);
    if (parent) {
      const key = `parent\n${rowOf.get(parent)}`;
      const b = branches.get(key);
      if (b) b.rows.push(r);
      else branches.set(key, { rows: [r], fork: rowOf.get(parent)!, lane: 1, depth: depth(it), parent });
    } else if (isTypeBranch(it)) {
      const key = `type\n${it.family}\n${it.assetType}`;
      const b = branches.get(key);
      if (b) b.rows.push(r);
      else branches.set(key, { rows: [r], fork: -1, lane: 1, depth: 1, from: mainType.get(it.family!)! });
    }
  });
  for (const [key, b] of branches) {
    if (b.parent) continue;
    const oldest = b.rows[b.rows.length - 1]!;
    const family = ordered[oldest]!.family;
    // 그 브랜치의 첫(가장 오래된) 줄보다 아래에 있는 같은 작품의 본줄 중 가장 가까운 줄
    b.fork = ordered.findIndex((it, r) => r > oldest && it.family === family && !parentOf.has(it) && !isTypeBranch(it));
    if (b.fork < 0) branches.delete(key); // 날짜 정렬상 생기지 않지만, 갈라진 곳이 없으면 본줄에 둔다
  }

  // 칸 정하기: 얕은 브랜치부터(부모의 칸을 먼저 알아야 한다) 위에서부터, 갈라진 곳의 칸보다 오른쪽에서 겹치지 않는 가장 왼쪽 칸
  const branchOfRow = new Map<number, Branch>();
  for (const b of branches.values()) for (const r of b.rows) branchOfRow.set(r, b);
  const laneOfRow = (r: number) => branchOfRow.get(r)?.lane ?? 0;
  const taken: [number, number][][] = [];
  for (const b of [...branches.values()].sort((x, y) => x.depth - y.depth || x.rows[0]! - y.rows[0]!)) {
    const tip = b.rows[0]!;
    let lane = Math.min(laneOfRow(b.fork) + 1, MAX_LANES - 1);
    while (lane < MAX_LANES - 1 && (taken[lane] ?? []).some(([t, f]) => tip <= f && t <= b.fork)) lane += 1;
    b.lane = lane;
    (taken[lane] ??= []).push([tip, b.fork]);
  }

  return ordered.map((item, r) => {
    const segments: LaneSegment[] = [];
    for (const b of branches.values()) {
      const tip = b.rows[0]!;
      if (r === tip) segments.push({ lane: b.lane, kind: "down" });
      else if (r === b.fork) segments.push({ lane: b.lane, kind: "fork", from: laneOfRow(r) });
      else if (r > tip && r < b.fork) segments.push({ lane: b.lane, kind: "full" });
    }
    const own = branchOfRow.get(r);
    if (!own) return { item, lane: 0, segments };
    return own.parent ? { item, lane: own.lane, segments, branchParent: own.parent } : { item, lane: own.lane, segments, branchFrom: own.from };
  });
}

/** 그릴 칸 수 (본줄 포함). 글이 시작하는 자리를 정한다 */
export function laneCount(rows: readonly TimelineRow[]): number {
  let max = 0;
  for (const row of rows) {
    max = Math.max(max, row.lane);
    for (const s of row.segments) max = Math.max(max, s.lane);
  }
  return Math.min(max + 1, MAX_LANES);
}
