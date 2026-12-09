import type { MetadataRoute } from "next";

import { absoluteUrl, SITE_INDEXABLE } from "@/lib/site-url";

export const dynamic = "force-static";

/**
 * robots.txt. 출시 전(SITE_INDEXABLE = false)에는 모든 검색엔진의 색인을 막는다.
 * 출시할 때 lib/site-url.ts 의 SITE_INDEXABLE 하나만 바꾸면 여기와 페이지의 robots 메타가 함께 풀린다 (TODO(launch)).
 * 계정·관리 화면은 풀린 뒤에도 막아 둔다 (내용이 로그인한 사람마다 다르다).
 */
export default function robots(): MetadataRoute.Robots {
  if (!SITE_INDEXABLE) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/account/", "/settings/", "/login/", "/signup/", "/store/manage/", "/store/mine/", "/showroom/mine/"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
