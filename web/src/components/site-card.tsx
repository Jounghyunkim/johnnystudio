import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { UGC_REL } from "@/lib/showroom";
import { TYPE_STYLE } from "@/lib/type-style";

import { cx } from "./ui";

/**
 * 웹 서비스 카드: 사이트 화면을 크게 보여 준다 (2026-11-28 사용자 요청 "Library 의 웹 서비스는 각 사이트를 크게", "Showroom 도 크게 캡처 화면으로").
 * Library 의 '웹 서비스' 칸과 Showroom 목록이 함께 쓴다. 넓은 화면에서도 한 줄에 두 장(SiteGrid).
 *
 * - 화면 그림(shot)은 소개 자료 그림 모음의 첫 장이다 (lib/showroom.ts 의 serviceShot). 없으면 그 자리에 아이콘을 크게 그린다
 * - 카드 전체가 설명 화면(Showroom 서비스 화면) 링크이고, '열기'·☆ 같은 버튼은 그 위에서 따로 눌린다 (z-10)
 */
export function SiteCard({
  name,
  href,
  host,
  summary,
  shot,
  icon,
  badge,
  meta,
  open,
  actions,
}: {
  name: string;
  href: string;
  host: string;
  summary?: string;
  shot?: { src: string; alt: string };
  /** 아이콘 주소 */
  icon?: string;
  /** 이름 옆 (공식 표시 등) */
  badge?: ReactNode;
  /** 이름 아래 한 줄 (올린 사람·분류, 상태·날짜) */
  meta?: ReactNode;
  /** 사이트를 새 탭에서 연다. ugc: 회원이 준 주소 (검색엔진에 추천하지 않는다) */
  open?: { href: string; label: string; ugc: boolean };
  /** 열기 옆 버튼 (즐겨찾기, 개발 서버의 지우기) */
  actions?: ReactNode;
}) {
  const style = TYPE_STYLE["web-app"];
  const Fallback = style.icon;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-line-strong hover:bg-raised has-[.card-link:focus-visible]:outline-2 has-[.card-link:focus-visible]:outline-offset-2 has-[.card-link:focus-visible]:outline-accent">
      <div className="relative aspect-video overflow-hidden border-b border-line bg-canvas">
        {shot ? (
          // 그림 모음은 1600×900 이 많다. 비율이 달라도 위쪽(사이트 머리)이 보이게 자른다
          <img
            src={shot.src}
            alt={shot.alt}
            width={1600}
            height={900}
            loading="lazy"
            decoding="async"
            className="size-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <div aria-hidden="true" className="flex size-full items-center justify-center">
            <div className={cx("absolute inset-0 bg-gradient-to-br", style.placeholder)} />
            {icon ? (
              <img src={icon} alt="" width={256} height={256} className="relative size-24 rounded-3xl object-contain sm:size-28" />
            ) : (
              <Fallback strokeWidth={1.25} className={cx("relative size-16 opacity-80", style.ink)} />
            )}
          </div>
        )}
      </div>
      <div className="flex flex-1 gap-4 p-5 sm:p-6">
        {/* 화면 그림이 있을 때만 이름 옆에 작은 아이콘 (없으면 위에 이미 크게 있다) */}
        {shot && icon && <img src={icon} alt="" width={256} height={256} className="size-12 shrink-0 rounded-xl bg-raised object-contain" />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="flex min-w-0 items-center gap-2 text-lg font-semibold leading-snug text-fg">
            <Link href={href} className="card-link truncate outline-none after:absolute after:inset-0 after:content-['']">
              {name}
            </Link>
            {badge}
          </h3>
          {meta && <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">{meta}</div>}
          {summary && <p className="line-clamp-2 text-sm leading-relaxed text-fg-muted">{summary}</p>}
          <div className="mt-auto flex items-center justify-between gap-2 pt-2">
            <p className="min-w-0 truncate font-mono text-xs text-fg-subtle">{host}</p>
            <div className="relative z-10 flex shrink-0 items-center gap-0.5">
              {open && (
                <a
                  href={open.href}
                  target="_blank"
                  rel={open.ugc ? UGC_REL : "noopener noreferrer"}
                  className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent/10 light:hover:text-accent-hover"
                >
                  {open.label}
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                  <span className="sr-only">: {name} (새 탭에서 열림)</span>
                </a>
              )}
              {actions}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/** 웹 서비스 카드 목록: 휴대폰 한 장, 768px 부터 두 장 */
export function SiteGrid({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">{children}</ul>;
}

/** 주소의 호스트 (잘못된 주소면 빈 글자) */
export function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
