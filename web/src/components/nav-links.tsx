"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

import { isGroup, isGroupActive, isItemActive, mainNav, NAV_MEMBER, type NavEntry, type NavItem } from "@/lib/nav";

import { cx } from "./ui";

/** 메뉴(<details>: 모바일 메뉴)에 들어 있으면 이동할 때 메뉴를 닫는다 */
function closeMenu(e: MouseEvent<HTMLAnchorElement>) {
  e.currentTarget.closest("details")?.removeAttribute("open");
}

const itemClass = (active: boolean, vertical: boolean) =>
  cx(
    "flex items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
    active ? "bg-raised text-fg" : "text-fg-muted hover:text-fg",
    vertical && "rounded-lg",
  );

/** active: 켜짐을 밖에서 정할 때 (묶음 Library 는 /story/… 에서도, Store 는 /store/windows/ 에서도 켜진다). 없으면 항목의 주소로 정한다 */
function Item({ item, pathname, vertical, active: forced }: { item: NavItem; pathname: string; vertical: boolean; active?: boolean }) {
  if (item.external) {
    return (
      <li>
        <a href={item.href} target="_blank" rel="noopener noreferrer" onClick={closeMenu} className={itemClass(false, vertical)}>
          {item.label}
          <ArrowUpRight aria-hidden="true" className="size-3.5 text-fg-subtle" />
          <span className="sr-only">(새 탭에서 열림)</span>
        </a>
      </li>
    );
  }
  const active = forced ?? isItemActive(pathname, item);
  // 묶음 아래의 다른 페이지(/story/video/ 등)에서 켜진 것이면 '이 페이지'가 아니라 '이 묶음 안'이다
  const here = isItemActive(pathname, item);
  return (
    <li>
      <Link href={item.href} onClick={closeMenu} aria-current={active ? (here ? "page" : "true") : undefined} className={itemClass(active, vertical)}>
        {item.label}
      </Link>
    </li>
  );
}

/** 메뉴 칸 하나. 묶음(Library·Store)은 펼치지 않고 묶음 주소로 바로 가는 칸 하나다 (안의 항목은 그 페이지 머리글의 탭, ADR-0032) */
function Entry({ entry, pathname, vertical }: { entry: NavEntry; pathname: string; vertical: boolean }) {
  if (!isGroup(entry)) return <Item item={entry} pathname={pathname} vertical={vertical} />;
  return <Item item={{ href: entry.href, label: entry.label }} pathname={pathname} vertical={vertical} active={isGroupActive(pathname, entry)} />;
}

/** 주 메뉴: Library · myStory · Work with me · About | Store · Showroom. blog: Library 묶음의 Blog 주소 (profile.yaml. 메뉴가 켜지는 주소를 정할 때만 쓴다) */
export function NavLinks({ vertical = false, blog }: { vertical?: boolean; blog?: string }) {
  const pathname = usePathname() ?? "/";
  return (
    <ul className={cx("flex", vertical ? "flex-col gap-1" : "items-center gap-1")}>
      {mainNav(blog).map((entry) => (
        <Entry key={entry.label} entry={entry} pathname={pathname} vertical={vertical} />
      ))}
      {/* 구분선: 여기서부터는 회원이 함께 올리는 곳이다. 읽지 않는 꾸밈이다 */}
      {vertical ? (
        <li aria-hidden="true" className="mx-3.5 my-1 border-t border-line" />
      ) : (
        <li aria-hidden="true" className="select-none px-1 text-sm text-line-strong">
          |
        </li>
      )}
      {NAV_MEMBER.map((entry) => (
        <Entry key={entry.label} entry={entry} pathname={pathname} vertical={vertical} />
      ))}
    </ul>
  );
}
