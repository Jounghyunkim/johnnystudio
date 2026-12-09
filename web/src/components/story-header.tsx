import type { ComponentProps } from "react";

import { getEmptyStoryKinds, getProfile } from "@/lib/content";
import { LIBRARY_CRUMB, libraryNav } from "@/lib/nav";

import { StoryTabs } from "./story-tabs";
import { Breadcrumb, PageHeader } from "./ui";

/**
 * Library 묶음 페이지(Library · 영상 · 사진 · 글 · 하드웨어)의 머리글 (2026-11-28 사용자 요청, ADR-0018 결정 5. 묶음 이름은 2026-12-05 에 Story → Library, ADR-0027).
 * 제목 위에 현재 위치(Library › 영상), 아래 가로줄에 탭을 붙여 묶음의 다른 페이지로 바로 간다.
 * 헤더의 'Library' 는 펼치지 않으므로 Blog · 영상 · 사진 · 글 · 하드웨어로 가는 길은 이 탭이다. Library 페이지 자체는 현재 위치를 두지 않는다 (제목과 같다).
 * current: 이 페이지의 메뉴 주소 (lib/nav.ts 의 libraryNav 항목 중 하나)
 */
export function StoryHeader({
  current,
  ...header
}: { current: string } & Omit<ComponentProps<typeof PageHeader>, "location" | "tabs">) {
  const group = libraryNav(getProfile().blog, getEmptyStoryKinds());
  const here = group.items.find((i) => i.href === current);
  if (!here) throw new Error(`Library 메뉴에 없는 주소: ${current}`);
  return (
    <PageHeader
      {...header}
      location={current === group.href ? undefined : <Breadcrumb items={[LIBRARY_CRUMB, { label: here.label }]} />}
      tabs={<StoryTabs group={group} current={current} />}
    />
  );
}
