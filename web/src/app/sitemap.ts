import type { MetadataRoute } from "next";

import { getAssets, toSummary } from "@/lib/content";
import { HISTORY_NAV } from "@/lib/nav";
import { absoluteUrl } from "@/lib/site-url";
import { STORE_PLATFORMS, storePlatformHref } from "@/lib/store-platforms";
import { STORY_KINDS, storyHref } from "@/lib/story";

export const dynamic = "force-static";

/**
 * sitemap.xml: 검색엔진에 알릴 공개 페이지. 빌드할 때 한 번 만든다 (정적 내보내기).
 * 계정·관리·글쓰기 화면과, 넘겨 주기만 하는 옛 주소(/log/, Store·Showroom 으로 옮긴 /library/<slug>/)는 넣지 않는다.
 * 검색 차단을 풀기 전에는 robots.txt 가 이 파일을 알리지 않는다 (app/robots.ts).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    "/",
    "/library/",
    HISTORY_NAV.href,
    "/work/",
    "/about/",
    ...STORY_KINDS.map(storyHref),
    "/store/",
    ...STORE_PLATFORMS.map((p) => storePlatformHref(p.slug)),
    "/store/guide/",
    "/store/terms/",
    "/showroom/",
    "/privacy/",
  ];
  // 설명 페이지가 남아 있는 작품 (Store·Showroom 으로 옮기지 않은 것)
  const assets = getAssets()
    .map(toSummary)
    .filter((a) => !a.storeApp && !a.showroomService)
    .map((a) => a.href);
  return [...new Set([...pages, ...assets])].map((path) => ({ url: absoluteUrl(path) }));
}
