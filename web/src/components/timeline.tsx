import { GitBranch } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { formatDate, yearOf } from "@/lib/format";
import { LOG_KIND_LABELS, TYPE_LABELS } from "@/lib/labels";
import { type TimelineRow, laneCount } from "@/lib/timeline-graph";
import { TYPE_STYLE } from "@/lib/type-style";

import { DraftBadge } from "./badges";
import { cx } from "./ui";

/*
 * 칸(lane)마다의 가로 위치와 글이 시작하는 자리 (ADR-0022, lib/timeline-graph.ts).
 * 0 = 본줄(예전 세로줄 자리), 1~ = 브랜치, 1rem 간격. style= 은 CSP 로 못 쓰므로 Tailwind 가 찾도록 글자 그대로 둔다 (MAX_LANES 만큼)
 */
const LANE_X = ["left-1.5", "left-5.5", "left-9.5", "left-13.5"] as const;
/** 갈라진 곳의 점으로 휘어 드는 선의 너비 (갈라진 곳의 칸 → 브랜치의 칸, 칸 차이만큼) */
const FORK_W = ["w-0", "w-4", "w-8", "w-12"] as const;
/** 글이 시작하는 자리: 마지막 칸 + 2rem */
const PAD = ["pl-9.5", "pl-13.5", "pl-17.5", "pl-21.5"] as const;

function dotClass(row: TimelineRow): string {
  if (row.lane > 0) return "border-2 border-accent bg-canvas"; // 브랜치 점은 속이 빈 연두색
  return row.item.kind === "start" ? "bg-accent" : row.item.kind === "asset" ? "bg-fg-muted" : "bg-line-strong";
}

/** 줄 왼쪽의 그래프: 본줄 선, 지나가거나 시작·갈라지는 브랜치 선, 점. 꾸밈이라 읽지 않는다 (브랜치는 글로도 적는다) */
function Graph({ row }: { row: TimelineRow }) {
  return (
    <>
      <span aria-hidden="true" className={cx("absolute inset-y-0 w-px -translate-x-1/2 bg-line", LANE_X[0])} />
      {row.segments.map((s) =>
        s.kind === "fork" ? (
          <span
            key={`${s.lane}-fork`}
            aria-hidden="true"
            className={cx("absolute top-0 h-3 rounded-br-lg border-b border-r border-accent/60", LANE_X[s.from], FORK_W[Math.max(s.lane - s.from, 0)])}
          />
        ) : (
          <span
            key={`${s.lane}-${s.kind}`}
            aria-hidden="true"
            className={cx("absolute bottom-0 w-px -translate-x-1/2 bg-accent/60", s.kind === "full" ? "top-0" : "top-3", LANE_X[s.lane])}
          />
        ),
      )}
      <span aria-hidden="true" className={cx("absolute top-1.5 size-3 -translate-x-1/2 rounded-full ring-4 ring-canvas", LANE_X[row.lane], dotClass(row))} />
    </>
  );
}

/** 줄마다 덧붙이는 것 (운영자의 '부모 노드' 버튼, components/life-log-parent.tsx) */
type RowActions = (row: TimelineRow) => ReactNode;

function Item({ row, lanes, actions }: { row: TimelineRow; lanes: number; actions?: RowActions }) {
  const { item } = row;
  const parent = row.branchParent;
  const Icon = item.assetType ? TYPE_STYLE[item.assetType].icon : null;
  return (
    <li className={cx("relative pb-8 last:pb-0", PAD[lanes - 1])}>
      <Graph row={row} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
        <time dateTime={item.date} className="tabular-nums">
          {formatDate(item.date)}
        </time>
        <span>{LOG_KIND_LABELS[item.kind]}</span>
        {item.assetType && Icon && (
          <span className={cx("inline-flex items-center gap-1", TYPE_STYLE[item.assetType].ink)}>
            <Icon aria-hidden="true" className="size-3.5" />
            {TYPE_LABELS[item.assetType]}
          </span>
        )}
        {parent ? (
          // 운영자가 고른 부모 (ADR-0025). 부모의 제목을 그대로 적고, 갈 곳이 있으면 잇는다
          <span className="inline-flex min-w-0 items-start gap-1 text-accent">
            <GitBranch aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 break-words">
              {parent.href ? (
                <Link href={parent.href} className="underline-offset-2 hover:underline">
                  {parent.title}
                </Link>
              ) : (
                parent.title
              )}
              에서 갈라진 브랜치
            </span>
          </span>
        ) : (
          row.branchFrom && (
            <span className="inline-flex items-center gap-1 text-accent">
              <GitBranch aria-hidden="true" className="size-3.5" />
              {TYPE_LABELS[row.branchFrom]}에서 갈라진 브랜치
            </span>
          )
        )}
        {item.draft && <DraftBadge />}
        {actions?.(row)}
      </div>
      <h3 className="mt-1.5 font-semibold text-fg">
        {item.href ? (
          <Link href={item.href} className="hover:text-accent">
            {item.title}
          </Link>
        ) : (
          item.title
        )}
      </h3>
      {item.description && <p className="mt-1 text-sm leading-relaxed text-fg-muted">{item.description}</p>}
    </li>
  );
}

/**
 * Life Log 타임라인. rows 는 lib/timeline-graph.ts 의 arrangeTimeline 이 정한 줄 (최신순, 본줄·브랜치 칸).
 * byYear 면 연도별로 묶는다 (브랜치 선은 연도 사이에서 끊겨 보인다).
 * 브랜치 줄에는 "웹 서비스에서 갈라진 브랜치"(유형 브랜치)나 "<부모 제목>에서 갈라진 브랜치"(고른 부모, ADR-0025)를 글로도 적는다
 */
export function Timeline({ rows, byYear = false, actions }: { rows: readonly TimelineRow[]; byYear?: boolean; actions?: RowActions }) {
  const lanes = laneCount(rows);
  if (!byYear) {
    return (
      <ol>
        {rows.map((row, i) => (
          <Item key={`${row.item.date}-${i}`} row={row} lanes={lanes} actions={actions} />
        ))}
      </ol>
    );
  }
  const years = [...new Set(rows.map((r) => yearOf(r.item.date)))];
  return (
    <div className="space-y-14">
      {years.map((year) => (
        <section key={year} aria-labelledby={`year-${year}`} className="grid gap-6 sm:grid-cols-[8rem_1fr]">
          <h2 id={`year-${year}`} className="text-2xl font-bold tabular-nums text-fg sm:sticky sm:top-24 sm:self-start">
            {year}
          </h2>
          <ol>
            {rows
              .filter((r) => yearOf(r.item.date) === year)
              .map((row, i) => (
                <Item key={`${row.item.date}-${i}`} row={row} lanes={lanes} actions={actions} />
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
