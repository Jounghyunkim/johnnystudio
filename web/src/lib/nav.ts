/**
 * 주 메뉴. 서버 컴포넌트(바닥글)와 클라이언트 컴포넌트(헤더) 양쪽에서 쓰므로 "use client" 파일에 두지 않는다.
 * ("use client" 파일에서 내보낸 값은 서버 쪽에서 실제 값이 아니라 참조로만 보인다)
 *
 * 헤더: Life Log · Library · Work with me · About | Store ▾ · Showroom (2026-12-05 사용자 요청, ADR-0027. Store ▾ 는 2026-11-30, ADR-0020).
 * Library 는 펼치지 않고 누르면 바로 /library/ 로 간다 (전에는 'Story ▾' 펼침 메뉴였다, ADR-0018). Life Log 는 맨 위 칸으로 나왔다.
 * Library 묶음의 나머지(Blog(바깥 블로그, 새 탭) · 영상 · 사진 · 글 · 하드웨어)는 Library 페이지 머리글의 탭과 바닥글에서 간다.
 * Store ▾ 아래: 전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱.
 * 구분선 "|" 뒤는 회원이 함께 올리는 곳이다 (ADR-0012 결정 13).
 * Blog 주소는 content/profile.yaml 의 blog 에서 온다 (없으면 메뉴에서 뺀다).
 */
import { TYPE_LABELS } from "./labels";
import { STORE_PLATFORMS, storePlatformHref } from "./store-platforms";
import { STORY_KINDS, storyHref } from "./story";

export type NavItem = {
  href: string;
  label: string;
  /** 바깥 사이트 (새 탭) */
  external?: boolean;
  /** 그 주소에서만 켜진다 (하위 주소에서는 켜지지 않는다. Store ▾ 의 '전체 앱') */
  exact?: boolean;
};
/**
 * href: 묶음 자체의 주소. 그 아래 어느 페이지에서나 묶음이 켜진다 (/store/app/ 등).
 * direct: 메뉴에서 펼치지 않고 누르면 바로 href 로 간다 (Library). 안의 항목은 그 묶음 페이지 머리글의 탭이 되고, 바닥글에는 풀어서 늘어놓는다.
 *         direct 가 아니면(Store ▾) 메뉴에서 펼치고, 바닥글에는 묶음 이름 하나로 보인다
 */
export type NavGroup = { label: string; items: readonly NavItem[]; href: string; direct?: boolean };
export type NavEntry = NavItem | NavGroup;

export const isGroup = (e: NavEntry): e is NavGroup => "items" in e;

/** 현재 위치(Breadcrumb)의 맨 앞 칸: Library 묶음 (Library › 영상 › 제목). 묶음 아래 페이지들이 함께 쓴다 */
export const LIBRARY_CRUMB = { label: "Library", href: "/library/" } as const;

/** Library 묶음: Library · Blog · 영상 · 사진 · 글 · 하드웨어. 메뉴에서는 'Library' 하나로 보이고 누르면 바로 /library/ 로 간다 (ADR-0027) */
export function libraryNav(blog?: string): NavGroup {
  return {
    ...LIBRARY_CRUMB,
    direct: true,
    items: [
      { ...LIBRARY_CRUMB },
      ...(blog ? [{ href: blog, label: "Blog", external: true }] : []),
      ...STORY_KINDS.map((k) => ({ href: storyHref(k), label: TYPE_LABELS[k.type] })),
    ],
  };
}

/** 구분선 앞: JohnnyStudio 의 것 */
export function mainNav(blog?: string): NavEntry[] {
  return [{ href: "/log/", label: "Life Log" }, libraryNav(blog), { href: "/work/", label: "Work with me" }, { href: "/about/", label: "About" }];
}

/** Store ▾: 전체 앱과 플랫폼별 앱 (ADR-0020) */
export function storeNav(): NavGroup {
  return {
    label: "Store",
    href: "/store/",
    items: [{ href: "/store/", label: "전체 앱", exact: true }, ...STORE_PLATFORMS.map((p) => ({ href: storePlatformHref(p.slug), label: p.label }))],
  };
}

/** About 오른쪽, 구분선 뒤: 회원 앱(Store ▾)과 회원 웹 서비스(Showroom) */
export const NAV_MEMBER: readonly NavEntry[] = [storeNav(), { href: "/showroom/", label: "Showroom" }];

const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

/** 현재 주소가 메뉴 항목(또는 그 하위)에 해당하는가. 바깥 주소는 켜지지 않는다. exact 면 그 주소에서만 */
export function isActive(pathname: string, href: string, exact = false): boolean {
  if (!href.startsWith("/")) return false;
  const p = trim(pathname);
  const h = trim(href);
  return p === h || (!exact && p.startsWith(`${h}/`));
}

/** 메뉴 항목이 켜졌는가 (항목의 exact 를 따른다) */
export const isItemActive = (pathname: string, item: NavItem) => isActive(pathname, item.href, item.exact);

/** 묶음(Library·Store)이 켜졌는가: 묶음 주소 아래이거나, 안의 항목 중 하나가 현재 주소 (Library 는 /story/… 에서도 켜진다) */
export function isGroupActive(pathname: string, group: NavGroup): boolean {
  return isActive(pathname, group.href) || group.items.some((i) => isItemActive(pathname, i));
}

/** 바닥글처럼 한 줄로 늘어놓을 때. 메뉴에서 펼치지 않는 묶음(Library)은 풀고, 펼치는 묶음(Store)은 이름 하나로 */
export function flatNav(blog?: string): NavItem[] {
  const flat = (e: NavEntry): NavItem[] => (!isGroup(e) ? [e] : e.direct ? [...e.items] : [{ href: e.href, label: e.label }]);
  return [...mainNav(blog).flatMap(flat), ...NAV_MEMBER.flatMap(flat)];
}
