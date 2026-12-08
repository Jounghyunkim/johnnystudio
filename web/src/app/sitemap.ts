/**
 * /sitemap.xml — 빌드할 때 한 번 만든다 (정적 내보내기, ADR-0004).
 * nginx 가 out/sitemap.xml 을 그대로 내주고, public/robots.txt 가 이 주소를 가리킨다.
 *
 * 넣는 것: 공개 화면 + 작품 상세(Store·Showroom 으로 옮기지 않은 것만 — 옮긴 작품은 그 화면이 설명 페이지다, ADR-0015).
 * 빼는 것: 초안(draft), 로그인·계정·관리 화면, ?id= 로만 열리는 Store 앱·Showroom 서비스 화면(정적 주소가 하나가 아니다).
 *
 * 새 고정 페이지를 만들면 PAGES 에 한 줄 더한다 (페이지를 지우면 빼야 한다 — 없는 주소가 사이트맵에 남으면 Search Console 이 404 로 잡는다).
 */
import type { MetadataRoute } from "next";

import { getAssets } from "@/lib/content";
import { SITE_URL } from "@/lib/seo";

type StaticPage = {
  path: string;
  priority: number;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
};

/** 화면 순서 = 사이트 메뉴 순서. priority 는 '이 사이트에서 무엇이 중요한가'의 신호일 뿐이다 */
const PAGES: StaticPage[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/library/", priority: 0.9, changeFrequency: "weekly" },
  { path: "/store/", priority: 0.9, changeFrequency: "weekly" },
  { path: "/store/terms/", priority: 0.3, changeFrequency: "yearly" },
  { path: "/showroom/", priority: 0.8, changeFrequency: "weekly" },
  { path: "/about/", priority: 0.7, changeFrequency: "monthly" },
  { path: "/work/", priority: 0.7, changeFrequency: "monthly" },
  { path: "/log/", priority: 0.6, changeFrequency: "weekly" },
  { path: "/privacy/", priority: 0.3, changeFrequency: "yearly" },
];

const abs = (path: string) => `${SITE_URL}${path}`;

// 정적 내보내기(output: export)에서는 메타데이터 라우트도 강제 정적이어야 빌드된다
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: MetadataRoute.Sitemap = PAGES.map((p) => ({
    url: abs(p.path),
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));

  const assets: MetadataRoute.Sitemap = getAssets().map((a) => ({
    url: abs(`/library/${a.slug}/`),
    lastModified: a.date,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return [...pages, ...assets];
}
