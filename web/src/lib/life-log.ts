/**
 * Life Log = 빌드할 때 만든 기록(작품 파일·content/lifelog.yaml, content.ts 의 getTimeline)
 *          + 브라우저에서 받은 것 (ADR-0022):
 *            - 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스
 *            - 운영자가 사이트 화면에서 넣은 Story 영상 (공개한 것만)
 *
 * 2026-12-01 사용자 요청: Store 화면에서 올린 안드로이드 앱이 Life Log 에 보이지 않았다 (작품 파일이 없어서). 같은 날 "영상에 대해서도 동일하게".
 * - 빌드된 HTML 에는 작품 파일·마일스톤으로 만든 타임라인이 들어 있다 (검색엔진·JS 꺼진 환경, API 가 응답하지 않을 때)
 * - 공식 앱·서비스: Library 와 같은 공식 목록(`?official=true`)에서 작품 파일과 이어지지 않은 것을 **그 앱·서비스의 날짜**에 더한다
 *   (ADR-0034, 2026-12-07 사용자 요청 "등록하는 모든 게시물에 대해서 날짜를 입력받도록 … myStory의 시간을 좀더 올바르게"):
 *   올리거나 고칠 때 정한 날이고, 없으면 등록한 날이다. 날짜가 없는 예전 응답은 전처럼 처음 공개한 날(서울 날짜)
 *   작품 파일과 이어진 것(storeApp·showroomService)은 작품 파일의 날짜·마일스톤이 이미 있으므로 더하지 않는다.
 *   다만 Store·Showroom 화면에서 날짜를 정했으면(date_set) 그 작품 줄의 날짜를 그 값으로 바꾼다 (applyPostDates):
 *   운영 사이트에서는 작품 파일을 고칠 수 없고, 날짜를 넣는 곳은 Store·Showroom 화면이다
 * - Story 영상: 영상 화면과 같은 목록에서 공개한 영상을 영상의 날짜(운영자가 정한 날)에 더한다
 * - 받지 못한 목록(null)은 더하지 않는다
 * - 같은 작품의 앱·웹 서비스는 따로 두고, 먼저 공개한 유형을 본줄로 나머지를 브랜치로 잇는다 (lib/timeline-graph.ts, family)
 * - 부모 노드 (ADR-0025): 운영자가 Life Log 화면에서 기록마다 "어느 기록에서 갈라졌나"를 고른다. 관계는 API(/api/lifelog/links)에 있고
 *   브라우저가 받아 줄에 단다 (applyParents). 받지 못하면 모두 루트(본줄)다. 그리기는 lib/timeline-graph.ts
 *
 * React·zod 를 가져오지 않는다 (클라이언트 컴포넌트와 테스트가 함께 쓴다).
 */
import { type ApiResult, apiCall } from "./auth";
import { isDay } from "./format";
import { appHref, serviceHref } from "./hrefs";
import { storeAppType } from "./library";
import type { ServiceCard } from "./showroom";
import type { StoreCard } from "./store";
import { type StoryVideo, plainExcerpt, videoHref } from "./story-video";
import { appNodeId, assetNodeId, familyKey, serviceNodeId, videoNodeId } from "./timeline-graph";
import type { LibrarySlugs, TimelineItem } from "./types";

const SEOUL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });

/** API 의 ISO 시각(UTC) → 서울 날짜 "YYYY-MM-DD". Life Log 의 다른 날짜(작품 파일)가 한국 날짜라서 맞춘다. 읽을 수 없으면 undefined */
export function seoulDay(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  // 파이썬 isoformat 의 마이크로초(6자리)는 브라우저마다 읽는 법이 달라 밀리초까지만 남긴다
  const time = new Date(iso.replace(/(\.\d{3})\d+/, "$1"));
  if (Number.isNaN(time.getTime())) return undefined;
  const parts = new Map(SEOUL_DAY.formatToParts(time).map((p) => [p.type, p.value]));
  return `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
}

/** 앱·서비스의 날짜 (ADR-0034). 날짜가 없는 예전 응답은 처음 공개한 날(서울 날짜) */
function postDay(post: { date?: string }, at: string | null | undefined): string | undefined {
  return isDay(post.date) ? post.date : seoulDay(at);
}

/** 브라우저에서 받은 목록. 아직 받지 못한(불러오는 중·오류) 것은 null */
export type LifeLogLists = {
  apps: readonly StoreCard[] | null;
  services: readonly ServiceCard[] | null;
  videos: readonly StoryVideo[] | null;
};

/** 작품 파일과 이어지지 않은 공식 앱·서비스 → Life Log 줄. linked 는 작품 파일에 적힌 코드 (content.ts 의 getLibrarySlugs) */
export function officialTimelineItems(
  apps: readonly StoreCard[] | null,
  services: readonly ServiceCard[] | null,
  linked: LibrarySlugs,
): TimelineItem[] {
  const linkedApps = new Set(Object.keys(linked.store));
  const linkedServices = new Set(Object.keys(linked.showroom));
  const items: TimelineItem[] = [];
  // official 이 없는 예전 응답도 official=true 로 부른 목록이므로 공식으로 본다 (lib/library.ts 의 mergeOfficial 과 같다)
  for (const app of apps ?? []) {
    if (app.official === false || linkedApps.has(app.code)) continue;
    const at = app.published_at ?? app.updated_at;
    const date = postDay(app, at);
    if (!date || !at) continue;
    items.push({
      date,
      title: app.name,
      kind: "asset",
      description: app.summary || undefined,
      href: appHref(app.code),
      assetType: storeAppType(app),
      draft: false,
      id: appNodeId(app.code),
      family: familyKey(app.name),
      at,
    });
  }
  for (const svc of services ?? []) {
    if (svc.official === false || linkedServices.has(svc.code)) continue;
    const at = svc.published_at ?? svc.updated_at;
    const date = postDay(svc, at);
    if (!date || !at) continue;
    items.push({
      date,
      title: svc.name,
      kind: "asset",
      description: svc.summary || undefined,
      href: serviceHref(svc.code),
      assetType: "web-app",
      draft: false,
      id: serviceNodeId(svc.code),
      family: familyKey(svc.name),
      at,
    });
  }
  return items;
}

/**
 * 작품 파일과 이어진 공식 앱·서비스에 Store·Showroom 화면에서 날짜를 정했으면(date_set) 그 작품 줄(asset:<slug>)의 날짜를 그 값으로 바꾼다 (ADR-0034).
 * 정하지 않은 것(날짜를 받기 전에 올린 것)은 작품 파일의 날짜 그대로다: 그때의 '등록한 날'은 DB 로 옮긴 날이라 작품의 날짜가 아니다.
 * 작품을 가리키는 마일스톤(content/lifelog.yaml)은 따로 적은 사건이라 바꾸지 않는다. 바뀐 줄이 없으면 받은 목록 그대로
 */
export function applyPostDates(
  built: readonly TimelineItem[],
  apps: readonly StoreCard[] | null,
  services: readonly ServiceCard[] | null,
  linked: LibrarySlugs,
): readonly TimelineItem[] {
  const dateOf = new Map<string, string>();
  const collect = (posts: readonly (StoreCard | ServiceCard)[] | null, slugs: Record<string, string>) => {
    for (const post of posts ?? []) {
      const slug = slugs[post.code];
      if (slug && post.official !== false && post.date_set === true && isDay(post.date)) dateOf.set(assetNodeId(slug), post.date);
    }
  };
  collect(apps, linked.store);
  collect(services, linked.showroom);
  if (dateOf.size === 0) return built;
  let changed = false;
  const out = built.map((it) => {
    const date = it.id ? dateOf.get(it.id) : undefined;
    if (!date || date === it.date) return it;
    changed = true;
    return { ...it, date };
  });
  return changed ? out : built;
}

/** 공개한 Story 영상 → Life Log 줄. 날짜는 영상의 날짜(운영자가 정한 날, 영상 목록의 순서와 같다). 운영자에게 오는 비공개 영상은 뺀다 */
export function videoTimelineItems(videos: readonly StoryVideo[] | null): TimelineItem[] {
  return (videos ?? [])
    .filter((v) => v.published !== false && /^\d{4}-\d{2}-\d{2}$/.test(v.date))
    .map((v) => ({
      date: v.date,
      title: v.title,
      kind: "asset",
      description: plainExcerpt(v.description) || undefined,
      href: videoHref(v.code),
      assetType: "video",
      draft: false,
      id: videoNodeId(v.code),
      ...(v.published_at ? { at: v.published_at } : {}),
    }));
}

// ── 부모 노드 (ADR-0025) ──

/** child 기록이 parent 기록에서 갈라졌다 (값은 기록의 이름표, TimelineItem.id) */
export type LifeLogLink = { child: string; parent: string };
/** GET·POST /api/lifelog/links. admin: 보는 사람이 운영자인가 (부모를 고르는 버튼을 보일지. 권한은 API 가 판단한다) */
export type LifeLogLinks = { links: LifeLogLink[]; admin: boolean };

/** 불러 둔 관계의 키 (lib/store 의 useRemote) */
export const LIFE_LOG_LINKS_KEY = "lifelog:links";

export const lifeLogApi = {
  links: (): Promise<ApiResult<LifeLogLinks>> => apiCall("GET", "/api/lifelog/links"),
  /** parent 가 null 이면 루트(본줄)로 돌린다. 바뀐 뒤의 전체 관계가 온다 */
  setParent: (child: string, parent: string | null): Promise<ApiResult<LifeLogLinks>> => apiCall("POST", "/api/lifelog/links", { child, parent }),
};

/** 받은 관계를 줄에 단다 (parent). 관계가 없으면 받은 목록 그대로 */
export function applyParents(items: readonly TimelineItem[], links: readonly LifeLogLink[] | null | undefined): readonly TimelineItem[] {
  if (!links?.length) return items;
  const parentOf = new Map(links.map((l) => [l.child, l.parent]));
  return items.map((it) => {
    const parent = it.id ? parentOf.get(it.id) : undefined;
    return parent ? { ...it, parent } : it;
  });
}

/**
 * child 의 부모로 고를 수 있는 기록: 이름표가 있고, child 와 같은 날이거나 더 이른 기록 중 child 자신과 child 에서 갈라진 기록(고리가 된다)을 뺀 것.
 * 받은 순서 그대로 (Life Log 의 줄 순서를 주면 최신순)
 */
export function parentChoices(items: readonly TimelineItem[], child: TimelineItem): TimelineItem[] {
  if (!child.id) return [];
  const byId = new Map<string, TimelineItem>();
  for (const it of items) if (it.id && !byId.has(it.id)) byId.set(it.id, it);
  const under = (it: TimelineItem): boolean => {
    const seen = new Set<string>();
    let cur: TimelineItem | undefined = it;
    while (cur?.id && !seen.has(cur.id)) {
      if (cur.id === child.id) return true;
      seen.add(cur.id);
      cur = cur.parent ? byId.get(cur.parent) : undefined;
    }
    return false;
  };
  return items.filter((it) => it.id && byId.get(it.id) === it && it.date <= child.date && !under(it));
}

/**
 * 빌드된 타임라인에 브라우저에서 받은 줄을 더하고, Store·Showroom 에서 정한 날짜를 작품 줄에 맞추고 (ADR-0034), 부모 노드를 단다. 최신순 (날짜가 같으면 빌드된 기록이 먼저).
 * 본줄·브랜치는 lib/timeline-graph.ts 의 arrangeTimeline 이 정한다
 */
export function mergeTimeline(
  built: readonly TimelineItem[],
  lists: LifeLogLists,
  linked: LibrarySlugs,
  links?: readonly LifeLogLink[] | null,
): readonly TimelineItem[] {
  const dated = applyPostDates(built, lists.apps, lists.services, linked);
  const extra = [...officialTimelineItems(lists.apps, lists.services, linked), ...videoTimelineItems(lists.videos)];
  const all = extra.length || dated !== built ? [...dated, ...extra].sort((x, y) => y.date.localeCompare(x.date)) : built;
  return applyParents(all, links);
}
