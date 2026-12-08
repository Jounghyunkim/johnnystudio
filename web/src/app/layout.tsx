import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getProfile } from "@/lib/content";
import { GOOGLE_SITE_VERIFICATION, SITE_URL } from "@/lib/seo";
import { THEME_SCRIPT } from "@/lib/theme-script";

const profile = getProfile();

export const metadata: Metadata = {
  // canonical·OG 의 상대 주소를 정본 도메인의 절대 주소로 만든다 (lib/seo.ts)
  metadataBase: new URL(SITE_URL),
  title: { default: profile.name, template: `%s · ${profile.name}` },
  description: profile.intro,
  // 페이지마다 자기 주소를 canonical 로 갖는다. www·http 로 들어온 방문도 정본 한 주소로 모인다
  alternates: { canonical: "./" },
  // og:title·og:description 은 페이지의 title·description 을 그대로 쓴다 (여기서 덮어쓰지 않는다)
  openGraph: { type: "website", siteName: profile.name, locale: "ko_KR", url: "./" },
  twitter: { card: "summary_large_image" },
  // 검색에 올린다. 올리지 않을 화면(로그인·계정·관리·내 보관함)은 각 페이지의 robots 가 noindex 로 덮어쓴다
  robots: { index: true, follow: true },
  // Google Search Console 소유권 확인 (app/sitemap.ts·public/robots.txt 와 같은 사이트 기준)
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
