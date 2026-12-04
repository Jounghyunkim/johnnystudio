import Link from "next/link";
import type { ComponentProps } from "react";

import { storeNav } from "@/lib/nav";

import { StoryTabs } from "../story-tabs";
import { Breadcrumb, PageHeader } from "../ui";

/**
 * Store ▾ 목록 페이지(전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱)의 머리글 (2026-11-30 사용자 요청, ADR-0020).
 * Story 와 같은 모양: 제목 위에 현재 위치(Store › Android 앱), 아래 가로줄에 Store 탭 (탭 컴포넌트는 Story 의 것을 함께 쓴다).
 * current: 이 페이지의 메뉴 주소 (lib/nav.ts 의 storeNav 항목 중 하나)
 */
export function StoreHeader({ current, ...header }: { current: string } & Omit<ComponentProps<typeof PageHeader>, "location" | "tabs">) {
  const store = storeNav();
  const here = store.items.find((i) => i.href === current);
  if (!here) throw new Error(`Store 메뉴에 없는 주소: ${current}`);
  return (
    <PageHeader
      {...header}
      location={<Breadcrumb items={[{ label: store.label, href: current === "/store/" ? undefined : "/store/" }, { label: here.label }]} />}
      tabs={<StoryTabs group={store} current={current} />}
    />
  );
}

/** 머리글 아래 안내 (전체·플랫폼 페이지가 함께 쓴다) */
export function StoreNote() {
  return (
    <p className="mt-4 text-sm text-fg-subtle">
      &lsquo;공식&rsquo; 표시는 JohnnyStudio가 만든 앱입니다. JohnnyStudio의 앱과 웹 서비스만 모아 보려면{" "}
      <Link href="/library/" className="underline underline-offset-4 hover:text-fg">
        Library
      </Link>
      로 가세요. 앱을 올리기 전에{" "}
      <Link href="/store/terms/" className="underline underline-offset-4 hover:text-fg">
        Store 이용약관
      </Link>
      을 읽어 주세요.
    </p>
  );
}
