/**
 * 소개 자료 (ADR-0013): Store 앱·Showroom 서비스의 상세 소개. 클라이언트 컴포넌트에서 쓴다 (zod·fs 없음).
 *
 * - 이름·한 줄 소개·설명(Markdown 일부)·분류는 앱·서비스에 그대로 두고, 나머지를 page 로 둔다 (api/app/listing.py)
 * - 한도는 api/app/listing.py 와 같게 둔다. 바꾸면 둘 다 고친다
 * - 항목과 한도는 Microsoft Store(Partner Center) 등록 항목과 함께 쓸 수 있게 맞췄다 (lib/listing-msstore.ts 가 옮겨 적는다)
 * - 회원이 쓴 글이다. 화면은 React 가 글자로만 그린다 (components/listing/listing-view.tsx)
 * - Shorts 영상(shorts_url)은 영상 ID 로 다시 만든 주소만 저장된다. 화면은 그 ID 로 만든 재생 카드만 그린다 (shortsIdOf)
 */
import { parseYoutubeId } from "./youtube-id";

export type ListingKind = "store" | "showroom";

export type GalleryImage = { id: string; caption: string; width: number; height: number };
export type Feature = { title: string; text: string; image: string | null };
export type Faq = { q: string; a: string };
export type ListingLink = { label: string; url: string };

export type ListingPage = {
  keywords: string[];
  audience: string[];
  features: Feature[];
  steps: string[];
  /** 필요한 환경 (Microsoft Store: 추가 시스템 요구 사항 - 최소) */
  requirements: string[];
  /** 권장 환경 (Microsoft Store: 추가 시스템 요구 사항 - 권장) */
  recommended: string[];
  pricing: string;
  faq: Faq[];
  links: ListingLink[];
  gallery: GalleryImage[];
  developer: string;
  copyright: string;
  license: string;
  website: string;
  /** 웹 주소(http·https) 또는 이메일 */
  support: string;
  privacy_url: string;
  ms_store_url: string;
  /** Microsoft Store 분류 값 (meta.listing.ms_categories 의 키) */
  ms_category: string;
  /** Shorts 영상: https://www.youtube.com/shorts/<영상 ID> (없으면 ""). 상세 화면 옆 칸의 재생 카드 */
  shorts_url: string;
};

/** 괄호는 같은 칸의 Microsoft Store 한도 */
export const LISTING_LIMITS = {
  name: 80,
  summary: 160, // 짧은 설명 (1000자, 앞 270자가 보인다)
  description: 10000, // 설명 (10000자)
  notes: 1500, // 이번 버전의 새로운 기능 (1500자)
  keywords: 7, // 검색어 (7개, 30자)
  keyword: 30,
  audience: 5,
  audienceItem: 100,
  features: 20, // 제품 기능 (20개, 200자: "이름 — 설명")
  featureTitle: 40,
  featureText: 150,
  steps: 8,
  step: 200,
  requirements: 11, // 추가 시스템 요구 사항 최소·권장 (각 11개, 200자)
  requirement: 200,
  pricing: 80,
  faq: 8,
  question: 120,
  answer: 600,
  links: 5,
  linkLabel: 30,
  gallery: 10, // 스크린샷 (데스크톱 10장, 설명 200자)
  caption: 200,
  developer: 80, // 개발자 (255자)
  copyright: 200, // 저작권 및 상표 정보 (200자)
  license: 200,
  imageBytes: 5 * 1024 * 1024,
} as const;

export const GALLERY_ACCEPT = "image/png,image/jpeg,image/webp";

export function emptyPage(): ListingPage {
  return {
    keywords: [],
    audience: [],
    features: [],
    steps: [],
    requirements: [],
    recommended: [],
    pricing: "",
    faq: [],
    links: [],
    gallery: [],
    developer: "",
    copyright: "",
    license: "",
    website: "",
    support: "",
    privacy_url: "",
    ms_store_url: "",
    ms_category: "",
    shorts_url: "",
  };
}

/** 예전 응답처럼 빠진 칸이 있어도 모양을 맞춘다 */
export function pageOf(raw: Partial<ListingPage> | null | undefined): ListingPage {
  return { ...emptyPage(), ...(raw ?? {}) };
}

/** Microsoft Store 앱 주소 (https://apps.microsoft.com/detail/<12자>) */
export function isMsStoreUrl(raw: string): boolean {
  return /^https:\/\/apps\.microsoft\.com\/detail\/[0-9A-Za-z]{12}\/?(\?hl=[A-Za-z-]{2,10})?$/.test(raw.trim());
}

/** Shorts 영상의 영상 ID (YouTube 주소가 아니면 null: 카드를 그리지 않는다). 편집 화면은 넣은 주소가 맞는지 이것으로 본다 */
export const shortsIdOf = (raw: string | null | undefined): string | null => (raw?.trim() ? parseYoutubeId(raw) : null);

/** 지원 연락처가 이메일인가 (아니면 웹 주소) */
export const isEmail = (s: string) => s.includes("@") && !s.includes("/");

/** 소개 자료에 보여 줄 것이 있는가 (그림·가격 포함) */
export function hasListing(page: ListingPage | null | undefined): boolean {
  if (!page) return false;
  return Boolean(
    page.keywords.length ||
      page.audience.length ||
      page.features.length ||
      page.steps.length ||
      page.requirements.length ||
      page.recommended.length ||
      page.pricing ||
      page.developer ||
      page.website ||
      page.support ||
      page.privacy_url ||
      page.ms_store_url ||
      page.shorts_url ||
      page.faq.length ||
      page.links.length ||
      page.gallery.length,
  );
}

const enc = encodeURIComponent;
/** 소개 꾸미기 화면 */
export const listingEditHref = (code: string, kind: ListingKind = "store") => (kind === "store" ? `/store/listing/?app=${enc(code)}` : `/showroom/listing/?id=${enc(code)}`);
export const galleryImageSrc = (kind: ListingKind, code: string, id: string) =>
  kind === "store" ? `/api/store/apps/${enc(code)}/gallery/${enc(id)}` : `/api/showroom/services/${enc(code)}/gallery/${enc(id)}`;

/**
 * 회원이 준 바깥 주소의 호스트 (아니면 null). 회원이 준 링크는 이 검사를 지난 주소만 링크로 만든다.
 * http·https, 아이디 없음, 호스트는 점이 있는 도메인이나 공인 IP 주소. localhost 와 집 안·사내 IP 는 받지 않는다 (방문자의 공유기를 가리킨다).
 * 서버 규칙(api/app/showroom/service.py 의 clean_url, ADR-0019)과 같게 둔다. IP 의 다른 표기(0x7f.1 같은)는 브라우저의 URL 이 바로잡아 준다.
 */
export function publicWebHost(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost")) return null;
  if (host.startsWith("[")) return /^\[[23][0-9a-f]{0,3}:/.test(host) ? host : null; // IPv6 는 공인 주소(2000::/3)만
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (v4) return isPublicIpv4(Number(v4[1]), Number(v4[2])) ? host : null;
  const labels = host.replace(/\.$/, "").split(".");
  const last = labels[labels.length - 1] ?? "";
  return labels.length >= 2 && !/^\d+$/.test(last) ? host : null;
}

/** 공인 IPv4 인가 (앞 두 칸으로 가린다: 0·10·127·169.254·172.16~31·192.168·100.64~127·224 이상은 아니다) */
function isPublicIpv4(a: number, b: number): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if ((a === 169 && b === 254) || (a === 192 && b === 168)) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  return !(a === 100 && b >= 64 && b <= 127);
}

/** 한 줄에 하나(또는 쉼표)로 쓴 목록 → 배열. 빈 줄과 같은 값은 뺀다 */
export function splitLines(text: string, commas = false): string[] {
  const parts = text.split(commas ? /[\n,，、]/ : /\n/).map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim());
  const seen = new Set<string>();
  return parts.filter((p) => {
    const key = p.toLowerCase();
    if (!p || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 글자 수 (화면의 '120 / 160' 과 서버 검사는 같은 기준: 코드 포인트) */
export const charCount = (s: string) => Array.from(s).length;
