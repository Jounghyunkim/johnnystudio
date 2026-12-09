"use client";

/*
 * 홈 히어로의 작품 개수: 오른쪽 '다루는 작품'(유형별 개수)과 왼쪽 '공개 작품'(합계).
 * Library 와 같은 목록(작품 파일 + Store·Showroom 공식 목록, use-official-assets.ts)을 센다 (2026-11-29 사용자 요청:
 * 전에는 빌드할 때 작품 파일만 세서, Showroom 에만 올린 공식 서비스가 빠져 Library 의 개수와 달랐다).
 * 빌드된 HTML 에는 작품 파일 기준 개수가 들어 있고, 브라우저가 공식 목록을 받으면 맞춘다.
 * 운영자가 사이트 화면에서 넣고 공개한 Story 영상도 그 목록에 들어 있다 (ADR-0026): '영상' 줄과 '공개 작품' 합계가 Library 와 같다.
 */
import Link from "next/link";

import { ASSET_TYPES, type AssetType } from "@/lib/asset-types";
import { TYPE_ACTIONS, TYPE_LABELS } from "@/lib/labels";
import { typeHref } from "@/lib/story";
import { TYPE_STYLE } from "@/lib/type-style";
import type { AssetSummary } from "@/lib/types";

import { cx } from "./ui";
import { useOfficialAssets } from "./use-official-assets";

/** 히어로 왼쪽 '공개 작품'의 숫자 */
export function OfficialCount({ assets: built }: { assets: AssetSummary[] }) {
  return <>{useOfficialAssets(built).length}</>;
}

/**
 * 히어로 오른쪽: 지금 공개된 작품이 있는 유형과 그 개수 (앱·서비스는 Library 의 유형 칸, 영상·사진·글·하드웨어는 Story 페이지로 이어진다).
 * 아직 작품이 없는 유형은 줄로 그리지 않고 맨 아래 한 줄에 '준비 중'으로 모은다
 * (2026-12-05 사이트 검토: 첫 화면의 여덟 줄 가운데 네 줄이 '준비 중'이라 빈 곳이 먼저 보였다)
 */
export function TypeBoard({ assets: built }: { assets: AssetSummary[] }) {
  const assets = useOfficialAssets(built);
  const counts = new Map<AssetType, number>();
  for (const a of assets) counts.set(a.type, (counts.get(a.type) ?? 0) + 1);
  const shown = ASSET_TYPES.filter((type) => (counts.get(type) ?? 0) > 0);
  const pending = ASSET_TYPES.filter((type) => !shown.includes(type));

  return (
    <div className="rounded-card border border-line bg-surface/80 p-2 shadow-2xl shadow-black/40 backdrop-blur-sm light:shadow-black/5">
      <p className="flex items-center justify-between px-3 pb-2 pt-3 text-xs font-semibold uppercase tracking-wider text-fg-subtle">
        <span>다루는 작품</span>
        <span className="normal-case tracking-normal">유형 {shown.length}가지</span>
      </p>
      <ul className="space-y-0.5">
        {shown.map((type) => {
          const style = TYPE_STYLE[type];
          const Icon = style.icon;
          return (
            <li key={type}>
              <Link href={typeHref(type)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-raised">
                <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-lg bg-raised", style.ink)}>
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-fg">{TYPE_LABELS[type]}</span>
                  <span className="block text-xs leading-snug text-fg-subtle">{TYPE_ACTIONS[type]}</span>
                </span>
                <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs tabular-nums text-fg">
                  {counts.get(type)}
                  <span className="sr-only">개 공개</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {pending.length > 0 && (
        <p className="border-t border-line px-3 pb-2 pt-3 text-xs leading-relaxed text-fg-subtle">
          준비 중: {pending.map((type) => TYPE_LABELS[type]).join(" · ")}
        </p>
      )}
    </div>
  );
}
