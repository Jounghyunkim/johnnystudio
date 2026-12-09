import type { MetadataRoute } from "next";

import { absoluteUrl, SITE_INDEXABLE } from "@/lib/site-url";

export const dynamic = "force-static";

/**
 * robots.txt. lib/site-url.ts 의 SITE_INDEXABLE 한 값으로 여기와 페이지의 robots 메타가 함께 바뀐다.
 * false 면 모든 검색엔진의 색인을 막는다.
 * 공개한 뒤에는 /api/ 만 막는다. 로그인·가입·계정·관리 화면은 여기서 막지 않는다:
 * 막으면 검색엔진이 그 화면의 noindex 를 읽지 못해 주소만 검색에 남는다. 그 화면들은 각 페이지 metadata 의 robots 로 뺀다.
 */
export default function robots(): MetadataRoute.Robots {
  if (!SITE_INDEXABLE) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: "/api/" }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
