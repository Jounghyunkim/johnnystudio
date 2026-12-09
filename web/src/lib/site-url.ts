/**
 * 사이트의 공개 주소와 검색 공개 여부. 공유 미리보기(Open Graph)·canonical·sitemap.xml·robots.txt 가 함께 쓴다.
 * 값(문자열)만 있는 파일이라 서버·클라이언트 어디서나 가져다 쓸 수 있다.
 */

/** 방문자가 쓰는 주소 (끝에 / 없음). 도메인을 바꾸면 여기와 deploy/README.md 의 DOMAIN 을 함께 고친다 */
export const SITE_URL = "https://johnnystudio.net";

/**
 * 검색엔진에 공개하는가. 2026-12-08 에 공개하기로 했다 (main 의 5d7164d).
 * false 로 되돌리면 robots.txt 는 모든 색인을 막고(Disallow: /), 모든 페이지에 noindex 가 붙는다.
 */
export const SITE_INDEXABLE = true;

/**
 * Google Search Console 소유권 확인 값 (2026-12-08 등록).
 * https://johnnystudio.net/ 속성과 johnnystudio.net 도메인 속성의 확인 토큰이 같다.
 * DNS 로 확인하려면 johnnystudio.net 의 TXT 레코드에 `google-site-verification=<이 값>` 을 넣는다.
 */
export const GOOGLE_SITE_VERIFICATION = "Jh980sppg73xxViQ-LMpG1BFQFMeWEwafXaHcb8l7os";

/** 공유 미리보기의 기본 그림 (1200×630, web/public/og.png. scripts/make_og_image.py 가 만든다) */
export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "JohnnyStudio" } as const;

/** 사이트 안 주소("/library/")를 공개 주소로 */
export const absoluteUrl = (path: string): string => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
