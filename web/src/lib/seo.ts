/**
 * 검색엔진·공유를 위한 값 한곳. layout.tsx(metadata)·sitemap.ts·public/robots.txt 가 같은 주소를 쓴다.
 *
 * 사이트맵·메타태그의 주소는 반드시 정본 도메인(https://johnnystudio.net)으로 쓴다.
 * www 로 들어온 방문자도 canonical 이 정본을 가리키게 되므로, 검색엔진에는 한 주소만 쌓인다.
 */

/** 정본 주소 (끝에 / 없이) */
export const SITE_URL = "https://johnnystudio.net";

/**
 * Google Search Console 소유권 확인 값 (2026-12-08 등록).
 * https://johnnystudio.net/ 속성과 johnnystudio.net 도메인 속성의 확인 토큰이 같다.
 * DNS 로 확인하려면 johnnystudio.net 의 TXT 레코드에 `google-site-verification=<이 값>` 을 넣는다.
 */
export const GOOGLE_SITE_VERIFICATION = "Jh980sppg73xxViQ-LMpG1BFQFMeWEwafXaHcb8l7os";
