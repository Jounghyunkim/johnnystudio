"use client";

/*
 * 설정 화면(/settings/)의 틀: 왼쪽 메뉴(사이드바)와, 고른 메뉴의 칸 하나 (2026-11-28 사용자 요청. 그 전에는 위쪽 차례 + 모든 칸을 이어서 보였다).
 * - 고른 메뉴는 주소의 #조각(#account · #app · #general · #users)에 둔다. 약관·로그인 화면의 /settings/#account 링크가 그대로 그 메뉴를 연다.
 *   칸의 id 는 settings-<id> 라서 브라우저가 #조각으로 스크롤하지 않는다 (메뉴를 바꿔도 화면이 튀지 않는다). 뒤로 가기는 앞서 본 메뉴로 간다.
 *   #조각 값은 data-fragment 로 적는다: 빌드 결과 검사(scripts/check_site.py)가 /settings/#account 같은 링크를 이것으로 맞춰 본다
 * - 칸은 모두 그려 두고 고르지 않은 칸은 hidden 으로 숨긴다 (열어 둔 입력·불러온 값이 메뉴를 오가도 남는다)
 * - adminOnly 칸(사용자 현황·회원 목록)은 운영자에게만 메뉴 맨 아래에 구분선 뒤로 보인다. 운영자인지 확인하는 동안 #users·#members 로 바로 열면 '확인하는 중'을 보인다
 * - md(768px) 보다 좁으면 메뉴가 칸 위에 가로로 놓인다
 */
import { ChartColumn, Eraser, type LucideIcon, SlidersHorizontal, UserRound, UsersRound } from "lucide-react";
import type { ReactNode } from "react";

import { useLocationHash } from "@/lib/use-location-search";

import { Loading } from "../store/store-ui";
import { cx } from "../ui";
import { useLoadViewer } from "./viewer";

export type SettingsSection = { id: string; title: string; description: string; adminOnly?: boolean };

const ICONS: Record<string, LucideIcon> = { account: UserRound, app: SlidersHorizontal, general: Eraser, users: ChartColumn, members: UsersRound };

export function SettingsShell({ sections, panels }: { sections: readonly SettingsSection[]; panels: Record<string, ReactNode> }) {
  const viewer = useLoadViewer();
  const hash = useLocationHash();
  const shown = sections.filter((s) => !s.adminOnly || viewer.admin);
  const waiting = sections.some((s) => s.id === hash && s.adminOnly) && !viewer.admin && viewer.pending;
  // 모르는 #조각, 운영자가 아닌데 #users·#members 이면 첫 메뉴
  const active = waiting ? null : (shown.find((s) => s.id === hash) ?? shown[0])?.id;
  const firstAdmin = shown.find((s) => s.adminOnly)?.id;

  return (
    <div className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label="설정 메뉴" className="md:sticky md:top-24 md:self-start">
        <ul className="flex flex-wrap gap-2 md:flex-col md:gap-1">
          {shown.map((s) => {
            const Icon = ICONS[s.id];
            const current = s.id === active;
            return (
              <li key={s.id} className={cx(s.id === firstAdmin && "md:mt-2 md:border-t md:border-line md:pt-3")}>
                <a
                  href={`#${s.id}`}
                  aria-current={current ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors md:border-transparent",
                    current ? "border-line-strong bg-raised font-semibold text-fg" : "border-line text-fg-muted hover:bg-raised hover:text-fg",
                  )}
                >
                  {Icon && <Icon aria-hidden="true" className={cx("size-4 shrink-0", current ? "text-accent" : "text-fg-subtle")} />}
                  {s.title}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0">
        {waiting && <Loading>운영자인지 확인하는 중입니다…</Loading>}
        {shown.map((s) => (
          <section
            key={s.id}
            id={`settings-${s.id}`}
            data-fragment={s.id}
            aria-labelledby={`settings-${s.id}-title`}
            hidden={s.id !== active}
            className="space-y-5"
          >
            <div>
              <h2 id={`settings-${s.id}-title`} className="text-2xl font-bold tracking-tight text-fg">
                {s.title}
              </h2>
              <p className="mt-1.5 text-sm text-fg-muted">{s.description}</p>
            </div>
            {panels[s.id]}
          </section>
        ))}
      </div>
    </div>
  );
}
