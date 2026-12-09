/**
 * 사이트의 공개 주소와 검색 공개 여부. 공유 미리보기(Open Graph)·canonical·sitemap.xml·robots.txt 가 함께 쓴다.
 * 값(문자열)만 있는 파일이라 서버·클라이언트 어디서나 가져다 쓸 수 있다.
 */

/** 방문자가 쓰는 주소 (끝에 / 없음). 도메인을 바꾸면 여기와 deploy/README.md 의 DOMAIN 을 함께 고친다 */
export const SITE_URL = "https://johnnystudio.net";

/**
 * 검색엔진에 공개하는가.
 * TODO(launch): 출시 빌드를 배포하고 출시 체크리스트(deploy/README.md §7)를 마친 뒤 true 로 바꾼다.
 * false 인 동안 robots.txt 는 모든 색인을 막고(Disallow: /), 모든 페이지에 noindex 가 붙는다.
 */
export const SITE_INDEXABLE = false;

/** 공유 미리보기의 기본 그림 (1200×630, web/public/og.png. scripts/make_og_image.py 가 만든다) */
export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "JohnnyStudio" } as const;

/** 사이트 안 주소("/library/")를 공개 주소로 */
export const absoluteUrl = (path: string): string => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
