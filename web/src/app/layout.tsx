import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
// 각진 글꼴 (랜딩 히어로의 이름만, --font-display). 라틴 글자만 있다. 쓰는 곳이 있는 화면에서만 내려받는다 (unicode-range)
import "@fontsource-variable/oxanium";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getProfile } from "@/lib/content";
import { GOOGLE_SITE_VERIFICATION, OG_IMAGE, SITE_INDEXABLE, SITE_URL } from "@/lib/site-url";
import { THEME_SCRIPT } from "@/lib/theme-script";

const profile = getProfile();

export const metadata: Metadata = {
  // 공유 미리보기·canonical 의 주소를 공개 주소로 만든다 (lib/site-url.ts)
  metadataBase: new URL(SITE_URL),
  title: { default: profile.name, template: `%s · ${profile.name}` },
  description: profile.intro,
  // 페이지마다 자기 주소가 canonical 이 된다 ("./" 는 그 페이지의 경로로 풀린다)
  alternates: { canonical: "./" },
  // 공유 미리보기 (메신저·SNS 에 링크를 붙였을 때의 제목·설명·그림). 제목·설명은 Next 가 페이지의 title·description 으로 채운다.
  // 페이지가 openGraph 를 따로 정하면 이 값이 통째로 바뀌므로(얕게 합친다) 그 페이지는 siteName·images 를 다시 적는다
  openGraph: { type: "website", siteName: profile.name, locale: "ko_KR", url: "./", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", images: [OG_IMAGE.url] },
  // 검색 공개는 lib/site-url.ts 의 SITE_INDEXABLE 한 값이다 (2026-12-08 부터 true). 올리지 않을 화면(로그인·계정·관리)은 각 페이지의 robots 가 noindex 로 덮어쓴다
  robots: SITE_INDEXABLE ? { index: true, follow: true } : { index: false, follow: false },
  // Google Search Console 소유권 확인 (lib/site-url.ts)
  verification: { google: GOOGLE_SITE_VERIFICATION },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // data-theme 은 아래 인라인 스크립트가 그리기 전에 붙인다. 서버 HTML 에는 없으므로 이 속성의 차이는 경고하지 않는다
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* 저장된 테마를 그리기 전에 적용한다 (밝은 테마를 고른 사람에게 어두운 화면이 번쩍이지 않게). CSP 는 해시로 허용 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
        >
          본문으로 건너뛰기
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
