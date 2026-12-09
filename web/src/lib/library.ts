/**
 * Library = Store·Showroom 에서 JohnnyStudio(운영자 계정)가 올린 '공식' 앱·서비스만 모아 보는 곳 (ADR-0015, 2026-11-27 사용자 요청).
 *
 * - 빌드된 HTML 에는 작품 파일(content/assets)의 카드가 들어 있다 (검색엔진·JS 꺼진 환경, API 가 응답하지 않을 때).
 * - 브라우저에서 Store·Showroom 의 공식 목록(`?official=true`)을 받으면 그것에 맞춘다
 *   - 작품 파일과 이어진 작품(storeApp·showroomService): 이름·소개는 Store·Showroom 의 것. 날짜도 그 화면에서 정했으면 그 값 (ADR-0034). Store·Showroom 에서 내리거나 숨긴 것은 빠진다
 *   - 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스는 더한다
 *   - 한쪽 목록을 받지 못하면(null) 그쪽 작품은 작품 파일 그대로 둔다
 * - 카드를 누르면 Store 앱 화면이나 Showroom 서비스 화면으로 간다 (lib/hrefs.ts 의 assetHref)
 * - **Story 영상도 함께 보인다** (ADR-0026, 2026-12-04 사용자 요청 "Library에 영상도 포함해서 표시"): 운영자가 사이트 화면에서 넣고 공개한 영상을
 *   '영상' 칸에 더한다. 영상 화면과 같은 목록에서 받고, 카드를 누르면 영상 보기 화면으로 간다. 받지 못하면(null) 더하지 않는다
 */
import { isDay } from "./format";
import { appHref, serviceHref } from "./hrefs";
import { serviceIconSrc, serviceShot, type ServiceCard } from "./showroom";
import { iconSrc, type StoreCard } from "./store";
import { type StoryVideo, plainExcerpt, thumbnailSrc, videoHref } from "./story-video";
import type { AssetSummary } from "./types";

/** Library 가 부르는 목록 (주소 뒤에 붙는 검색 조건). 공식만, 최신순 */
export const OFFICIAL_SEARCH = "?official=true";

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : undefined);

/** Store 앱의 작품 유형: Android 앱은 '안드로이드 앱', 나머지는 '데스크톱 앱' (ADR-0020). Library 카드와 Life Log 가 같이 쓴다 */
export function storeAppType(app: Pick<StoreCard, "platform">): "android-app" | "desktop-app" {
  return app.platform === "android" ? "android-app" : "desktop-app";
}

/** Store 에만 있는 공식 앱 → Library 카드. 즐겨찾기는 Store 앱과 같은 값(`store:<코드>`). Android 앱은 '안드로이드 앱' 칸에, 나머지는 '데스크톱 앱' 칸에 (ADR-0020) */
export function storeCardSummary(app: StoreCard): AssetSummary {
  return {
    slug: `store:${app.code}`,
    href: appHref(app.code),
    bookmark: `store:${app.code}`,
    storeApp: app.code,
    title: app.name,
    type: storeAppType(app),
    summary: app.summary,
    status: "live",
    date: day(app.updated_at),
    tags: [],
    icon: app.has_icon ? iconSrc(app.code, app.updated_at) : undefined,
    featured: false,
    draft: false,
  };
}

/** 서비스 카드의 큰 화면 그림 (그림 모음의 첫 장). 없으면 빈 객체라서 작품 파일의 cover 가 그대로 남는다 */
function shotOf(svc: ServiceCard): Pick<AssetSummary, "cover" | "coverAlt"> {
  const shot = serviceShot(svc);
  return shot ? { cover: shot.src, coverAlt: shot.alt } : {};
}

/** Showroom 에만 있는 공식 서비스 → Library 카드. Showroom 서비스에는 즐겨찾기가 없다 */
export function serviceCardSummary(svc: ServiceCard): AssetSummary {
  return {
    slug: `showroom:${svc.code}`,
    href: serviceHref(svc.code),
    bookmark: null,
    showroomService: svc.code,
    title: svc.name,
    type: "web-app",
    summary: svc.summary,
    status: "live",
    date: day(svc.updated_at),
    tags: [],
    icon: svc.has_icon ? serviceIconSrc(svc.code, svc.updated_at) : undefined,
    ...shotOf(svc),
    featured: false,
    draft: false,
    quickAction: { label: "실행", href: svc.url },
  };
}

/** Story 영상 → Library 카드 ('영상' 칸). 그림은 썸네일(올린 그림 → YouTube 썸네일), 소개는 설명의 글자만. Story 영상에는 즐겨찾기가 없다 */
export function videoCardSummary(v: StoryVideo): AssetSummary {
  const cover = thumbnailSrc(v);
  return {
    slug: `video:${v.code}`,
    href: videoHref(v.code),
    bookmark: null,
    title: v.title,
    type: "video",
    summary: plainExcerpt(v.description),
    status: "live",
    date: v.date,
    tags: [],
    ...(cover ? { cover, coverAlt: `${v.title} 썸네일` } : {}),
    featured: false,
    draft: false,
  };
}

/** Store·Showroom 화면에서 정한 날짜 (ADR-0034). 정하지 않았으면 빈 객체라서 작품 파일의 날짜가 그대로 남는다 (myStory 와 같은 규칙, lib/life-log.ts 의 applyPostDates) */
function chosenDate(post: { date?: string; date_set?: boolean }): Pick<AssetSummary, "date"> {
  return post.date_set === true && isDay(post.date) ? { date: post.date } : {};
}

/**
 * 작품 파일의 카드를 Store·Showroom 의 공식 목록에 맞추고 공개한 Story 영상을 더한다.
 * apps·services 가 null 이면 그쪽은 아직 모른다 (작품 파일 그대로), videos 가 null 이면 영상을 더하지 않는다
 */
export function mergeOfficial(
  assets: readonly AssetSummary[],
  apps: readonly StoreCard[] | null,
  services: readonly ServiceCard[] | null,
  videos: readonly StoryVideo[] | null = null,
): AssetSummary[] {
  // official 이 없는 예전 응답도 Library 가 official=true 로 부른 목록이므로 공식으로 본다
  const appByCode = new Map((apps ?? []).filter((a) => a.official !== false).map((a) => [a.code, a]));
  const svcByCode = new Map((services ?? []).filter((s) => s.official !== false).map((s) => [s.code, s]));
  const linkedApps = new Set<string>();
  const linkedServices = new Set<string>();
  const out: AssetSummary[] = [];

  for (const a of assets) {
    if (a.storeApp && apps) {
      const db = appByCode.get(a.storeApp);
      if (!db) continue; // Store 에서 내렸거나 숨긴 앱
      linkedApps.add(db.code);
      out.push({ ...a, title: db.name, summary: db.summary || a.summary, ...chosenDate(db) });
    } else if (a.showroomService && services) {
      const db = svcByCode.get(a.showroomService);
      if (!db) continue;
      linkedServices.add(db.code);
      out.push({ ...a, title: db.name, summary: db.summary || a.summary, quickAction: { label: "실행", href: db.url }, ...shotOf(db), ...chosenDate(db) });
    } else {
      out.push(a);
    }
  }
  for (const app of appByCode.values()) if (!linkedApps.has(app.code)) out.push(storeCardSummary(app));
  for (const svc of svcByCode.values()) if (!linkedServices.has(svc.code)) out.push(serviceCardSummary(svc));
  // 운영자에게 오는 비공개 영상은 뺀다 (Life Log 와 같다)
  for (const v of videos ?? []) if (v.published !== false) out.push(videoCardSummary(v));
  return out;
}
