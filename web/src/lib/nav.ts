/**
 * 주 메뉴. 서버 컴포넌트(바닥글)와 클라이언트 컴포넌트(헤더) 양쪽에서 쓰므로 "use client" 파일에 두지 않는다.
 * ("use client" 파일에서 내보낸 값은 서버 쪽에서 실제 값이 아니라 참조로만 보인다)
 *
 * 헤더: Library · myStory · Work with me · About | Store · Showroom (2026-12-05 사용자 요청, ADR-0032).
 * 헤더에는 펼치는 메뉴가 없다: 묶음(Library·Store)은 누르면 바로 묶음 주소로 가고, 안의 항목은 그 페이지 머리글의 탭이다.
 * Library 는 /library/ 로 간다 (전에는 'Story ▾' 펼침 메뉴였다, ADR-0018·0027). 맨 앞 칸이다.
 * myStory 는 전의 'Life Log'·'History' 다 (화면 이름만 바꿨다. 코드·API 의 lifelog·life-log 이름은 그대로, ADR-0028·0032). 주소는 /history/ 다 (옛 주소 /log/ 는 넘겨 주기만, ADR-0030).
 * Library 묶음의 나머지(Blog(바깥 블로그, 새 탭) · 영상 · 사진 · 글 · 하드웨어)는 Library 페이지 머리글의 탭과 바닥글에서 간다.
 * Store 는 /store/ ('전체 앱')로 간다 (전에는 'Store ▾' 펼침 메뉴였다, ADR-0020). 탭: 전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱.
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
  /** 그 주소에서만 켜진다 (하위 주소에서는 켜지지 않는다. Store 의 '전체 앱') */
  exact?: boolean;
  /**
   * 아직 내용이 없는 곳 (사진·글·하드웨어처럼 작품이 0개인 유형). 탭과 바닥글에서 숨긴다 (2026-12-05 사이트 검토: 누르면 빈 화면이었다).
   * 그 페이지에 있을 때와 운영자에게는 탭이 보인다 (운영자는 거기서 첫 글·작품을 넣는다). 주소는 그대로 열린다
   */
  empty?: boolean;
};
/**
 * 묶음: 메뉴에서는 이름 하나로 보이고 누르면 바로 href 로 간다 (펼치지 않는다, ADR-0032). 안의 항목은 그 묶음 페이지 머리글의 탭이 된다.
 * href: 묶음 자체의 주소. 그 아래 어느 페이지에서나 묶음이 켜진다 (/store/app/ 등).
 * spread: 바닥글에 항목을 풀어서 늘어놓는다 (Library). 아니면(Store) 바닥글에도 묶음 이름 하나로 보인다
 */
export type NavGroup = { label: string; items: readonly NavItem[]; href: string; spread?: boolean };
export type NavEntry = NavItem | NavGroup;

export const isGroup = (e: NavEntry): e is NavGroup => "items" in e;

/** 현재 위치(Breadcrumb)의 맨 앞 칸: Library 묶음 (Library › 영상 › 제목). 묶음 아래 페이지들이 함께 쓴다 */
export const LIBRARY_CRUMB = { label: "Library", href: "/library/" } as const;

/** Library 묶음: Library · Blog · 영상 · 사진 · 글 · 하드웨어. 메뉴에서는 'Library' 하나로 보이고 누르면 바로 /library/ 로 간다 (ADR-0027) */
export function libraryNav(blog?: string, emptyKinds: readonly string[] = []): NavGroup {
  return {
    ...LIBRARY_CRUMB,
    spread: true,
    items: [
      { ...LIBRARY_CRUMB },
      ...(blog ? [{ href: blog, label: "Blog", external: true }] : []),
      ...STORY_KINDS.map((k) => ({ href: storyHref(k), label: TYPE_LABELS[k.type], ...(emptyKinds.includes(k.slug) && { empty: true }) })),
    ],
  };
}

/** myStory (전의 Life Log·History): 작품과 이정표의 타임라인. 화면에 보이는 이름은 여기 한곳에서 가져다 쓴다 (ADR-0028·0032. 주소는 /history/ 그대로) */
export const HISTORY_NAV = { href: "/history/", label: "myStory" } as const;

/** 구분선 앞: JohnnyStudio 의 것 */
export function mainNav(blog?: string, emptyKinds: readonly string[] = []): NavEntry[] {
  return [libraryNav(blog, emptyKinds), HISTORY_NAV, { href: "/work/", label: "Work with me" }, { href: "/about/", label: "About" }];
}

/** Store: 전체 앱과 플랫폼별 앱 (ADR-0020). 메뉴에서는 펼치지 않고 '전체 앱'(/store/)으로 간다 (ADR-0032) */
export function storeNav(): NavGroup {
  return {
    label: "Store",
    href: "/store/",
    items: [{ href: "/store/", label: "전체 앱", exact: true }, ...STORE_PLATFORMS.map((p) => ({ href: storePlatformHref(p.slug), label: p.label }))],
  };
}

/** About 오른쪽, 구분선 뒤: 회원 앱(Store)과 회원 웹 서비스(Showroom) */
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

/** 바닥글처럼 한 줄로 늘어놓을 때. Library 묶음(spread)은 풀고, Store 는 이름 하나로. 내용이 없는 곳(emptyKinds)은 뺀다 */
export function flatNav(blog?: string, emptyKinds: readonly string[] = []): NavItem[] {
  const flat = (e: NavEntry): NavItem[] => (!isGroup(e) ? [e] : e.spread ? e.items.filter((i) => !i.empty) : [{ href: e.href, label: e.label }]);
  return [...mainNav(blog, emptyKinds).flatMap(flat), ...NAV_MEMBER.flatMap(flat)];
}

/** 탭에 보일 항목: 내용이 없는 곳은 그 페이지에 있을 때와 운영자에게만 보인다 */
export function visibleTabs(items: readonly NavItem[], current: string, operator: boolean): NavItem[] {
  return items.filter((i) => !i.empty || operator || i.href === current);
}
