"use client";

/*
 * 설정 > 사용자 현황의 대시보드 부품 (운영자). 값은 /api/site/admin/stats 의 개수와 trends (개수만, 회원 정보 없음).
 * 배치는 2026-11-28 사용자가 준 참고 그림(KPI 대시보드)을 따른다: 왼쪽에 큰 숫자 칸(KpiTile·RingTile), 오른쪽에 제목이 가운데인 차트 카드(ChartCard).
 *
 * 규칙 (dataviz 지침): 한 줄짜리 값은 강조색 하나, 비율(링·게이지)은 강조색 + 같은 색의 옅은 바탕, 상태는 상태 색(--color-chart-*) + 이름·개수·비율을 함께,
 * 늘어남·줄어듦은 파랑·주황(--color-chart-up/down) + 부호 붙은 숫자. 막대는 24px 이하·끝만 4px 둥글게·0 선 쪽은 각지게, 조각 사이 2px 틈, 격자는 1px 실선,
 * 글자는 글자 토큰만 쓴다 (증감 글자만 늘면 강조색). 위치·크기는 SVG 속성과 클래스로만 정한다 (CSP 가 style 속성을 막는다).
 * 마우스·키보드 모두 같은 툴팁을 보이고, 시간 차트는 표로도 볼 수 있다.
 */
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { arcPath, columnPath, dayLabel, divergingPath, donutAngles, percent, polar, runningSum, shortDay, ticks, weeklyChanges } from "@/lib/chart";
import type { SiteTrends } from "@/lib/site";

import { cx } from "../ui";

const n = (v: number) => v.toLocaleString("ko-KR");
/** 부호 붙은 개수: +3, −2, 0 */
const signed = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `−${n(-v)}` : "0");

/** 요소의 폭 (SVG 를 그 폭에 맞춰 그린다) */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 막대 차트의 마우스·키보드 고르기: 칸(slot) 하나가 막대 하나 */
function useActiveSlot(count: number, slot: number, left: number) {
  const [active, setActive] = useState<number | null>(null);
  const clamp = (i: number) => Math.min(count - 1, Math.max(0, i));
  const handlers = {
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => setActive(clamp(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / slot))),
    onPointerLeave: () => setActive(null),
    onFocus: () => setActive((i) => i ?? count - 1),
    onBlur: () => setActive(null),
    onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === "Home") setActive(0);
      else if (e.key === "End") setActive(count - 1);
      else if (step) setActive((i) => clamp((i ?? count - 1) + step));
      else return;
      e.preventDefault();
    },
  };
  return [active, handlers] as const;
}

const svgFocus = "block touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent";

// ── 카드 ──

/** 차트 카드: 제목(가운데) · 한 줄 설명 · 내용. 오른쪽 차트 칸이 모두 이것을 쓴다 */
export function ChartCard({ title, note, className, children }: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cx("flex min-w-0 flex-col rounded-card border border-line bg-surface p-4 sm:p-5", className)}>
      <div className="text-center">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        {note && <p className="mt-0.5 text-xs text-fg-subtle">{note}</p>}
      </div>
      <div className="mt-4 flex flex-1 flex-col justify-center">{children}</div>
    </div>
  );
}

const tileClass = "flex flex-col items-center justify-center rounded-card border border-line bg-surface px-3 py-4 text-center";

/** 증감 한 줄: 늘면 강조색 ▲, 줄면 흐린 글자 ▼ (줄어든 것이 오류는 아니라 danger 를 쓰지 않는다) */
function DeltaLine({ value, label }: { value: number; label: string }) {
  const Icon = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-1 text-xs">
      <span className={cx("inline-flex items-center gap-0.5 font-semibold", value > 0 ? "text-accent" : "text-fg-muted")}>
        <Icon aria-hidden="true" className="size-3.5" />
        {signed(value)}명
      </span>
      <span className="text-fg-subtle">{label}</span>
    </span>
  );
}

/** KPI 칸: 큰 숫자 · 이름 · (증감) · (덧붙임). <dl> 안에 둔다. 읽는 순서는 이름 → 값 (보이는 순서는 값이 위) */
export function KpiTile({ label, value, unit, delta, note }: { label: string; value: number; unit?: string; delta?: { value: number; label: string } | null; note?: string }) {
  return (
    <div className={tileClass}>
      <dt className="order-2 mt-1 text-sm font-medium text-fg-muted">{label}</dt>
      <dd className="order-1 text-4xl font-semibold tracking-tight text-fg">
        {n(value)}
        {unit && <span className="ml-0.5 text-base font-medium text-fg-subtle">{unit}</span>}
      </dd>
      {delta && (
        <dd className="order-3 mt-1.5">
          <DeltaLine {...delta} />
        </dd>
      )}
      {note && <dd className="order-4 mt-1 text-xs text-fg-subtle">{note}</dd>}
    </div>
  );
}

/** 비율 링 KPI 칸 (참고 그림의 '목표 달성률' 자리): 링 안에 %, 아래에 이름과 '부분 / 전체' */
export function RingTile({ label, part, total, unit }: { label: string; part: number; total: number; unit: string }) {
  const p = percent(part, total);
  const R = 38;
  const C = 2 * Math.PI * R;
  return (
    <div className={tileClass}>
      <dt className="order-2 mt-2 text-sm font-medium text-fg-muted">{label}</dt>
      <dd className="order-1">
        <svg viewBox="0 0 96 96" className="size-24" role="img" aria-label={`${p}% (${n(total)}${unit} 중 ${n(part)}${unit})`}>
          <circle cx={48} cy={48} r={R} fill="none" strokeWidth={10} className="stroke-accent/20" />
          {p > 0 && <circle cx={48} cy={48} r={R} fill="none" strokeWidth={10} strokeDasharray={`${(C * p) / 100} ${C}`} transform="rotate(-90 48 48)" className="stroke-accent" />}
          <text x={48} y={48} dy="0.35em" textAnchor="middle" className="fill-fg text-xl font-semibold">
            {p}%
          </text>
        </svg>
      </dd>
      <dd className="order-3 mt-0.5 text-xs text-fg-subtle">
        {n(total)}
        {unit} 중 {n(part)}
        {unit}
      </dd>
    </div>
  );
}

// ── 기간 고르기 (대시보드 위 한 줄) ──

export const RANGES = [30, 90] as const;
export type Range = (typeof RANGES)[number];

export function RangePicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div role="group" aria-label="가입 추이 기간" className="inline-flex rounded-full border border-line bg-surface p-0.5">
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={value === r}
          onClick={() => onChange(r)}
          className={cx("h-8 rounded-full px-3 text-xs font-medium transition-colors", value === r ? "bg-raised text-fg" : "text-fg-subtle hover:text-fg")}
        >
          최근 {r}일
        </button>
      ))}
    </div>
  );
}

// ── 가입 추이: 하루에 한 막대 (참고 그림의 넓은 '실적 대 목표' 자리) ──

export function SignupChart({ trends, range }: { trends: SiteTrends; range: Range }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tableId = useId();
  const all = trends.signups;
  const data = all.slice(-range);
  // 누적: 기간 앞의 회원 + 그날까지 가입
  const start = trends.members_before + all.slice(0, all.length - data.length).reduce((a, d) => a + d.count, 0);
  const cumulative = runningSum(
    data.map((d) => d.count),
    start,
  );
  const total = data.reduce((a, d) => a + d.count, 0);
  const peak = data.reduce((best, d, i) => (d.count > data[best]!.count ? i : best), 0);
  const yTicks = ticks(Math.max(...data.map((d) => d.count), 0));
  const yMax = yTicks[yTicks.length - 1] || 1;

  const H = 220;
  const m = { top: 20, right: 8, bottom: 26, left: 34 };
  const W = Math.max(width, 280);
  const innerW = W - m.left - m.right;
  const innerH = H - m.top - m.bottom;
  const slot = innerW / data.length;
  const barW = Math.min(24, Math.max(1.5, slot - 2));
  const y = (v: number) => m.top + innerH - (v / yMax) * innerH;
  const [active, handlers] = useActiveSlot(data.length, slot, m.left);
  const xLabels = [0, Math.floor((data.length - 1) / 2), data.length - 1];
  const a = active === null ? null : data[active];
  const summary = `최근 ${range}일 동안 새 회원 ${n(total)}명${total ? `, 가장 많은 날은 ${dayLabel(data[peak]!.date)} ${n(data[peak]!.count)}명` : ""}. 지금 회원 ${n(cumulative[cumulative.length - 1] ?? 0)}명`;

  return (
    <div className="space-y-3">
      <p className="text-center text-xs text-fg-subtle">
        새 회원 {n(total)}명 · 하루 평균 {(total / range).toFixed(1)}명{total > 0 && ` · 가장 많은 날 ${dayLabel(data[peak]!.date)} (${n(data[peak]!.count)}명)`}
      </p>
      <div ref={ref} className="w-full">
        {width > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${summary}. 화살표 키로 날짜를 옮겨 볼 수 있고, 아래 '표로 보기'에 모든 값이 있습니다.`} tabIndex={0} {...handlers} className={svgFocus}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} shapeRendering="crispEdges" />
                <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle text-[11px] tabular-nums">
                  {n(t)}
                </text>
              </g>
            ))}
            {active !== null && <rect x={m.left + active * slot} y={m.top} width={slot} height={innerH} className="fill-fg/5" />}
            {data.map((d, i) => {
              if (!d.count) return null;
              const h = Math.max(2, innerH - (y(d.count) - m.top));
              return (
                <path key={d.date} d={columnPath(m.left + i * slot + (slot - barW) / 2, m.top + innerH - h, barW, h)} className={i === active ? "fill-accent-hover" : "fill-accent"} />
              );
            })}
            {/* 가장 많은 날만 막대 위에 값 (나머지는 축·툴팁·표) */}
            {total > 0 && active === null && (
              <text x={m.left + peak * slot + slot / 2} y={y(data[peak]!.count) - 6} textAnchor="middle" className="fill-fg-muted text-[11px] font-semibold tabular-nums">
                {n(data[peak]!.count)}
              </text>
            )}
            {xLabels.map((i, k) => (
              <text key={i} x={m.left + i * slot + slot / 2} y={H - 6} textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"} className="fill-fg-subtle text-[11px]">
                {dayLabel(data[i]!.date)}
              </text>
            ))}
            {a && active !== null && (
              <Tooltip
                x={Math.min(W - m.right - 156, Math.max(m.left, m.left + active * slot + slot / 2 - 78))}
                y={Math.max(m.top, Math.min(y(a.count) - 54, m.top + innerH - 48))}
                value={`${n(a.count)}명`}
                label={`${dayLabel(a.date)} 가입 · 누적 ${n(cumulative[active]!)}명`}
              />
            )}
          </svg>
        )}
      </div>
      <TableView id={tableId} head={[`날짜 (${trends.timezone === "Asia/Seoul" ? "한국 시간" : trends.timezone})`, "새 회원", "누적"]}>
        {data
          .map((d, i) => ({ ...d, cum: cumulative[i]! }))
          .reverse()
          .map((d) => (
            <tr key={d.date}>
              <td className="px-3 py-1.5">{d.date}</td>
              <td className="px-3 py-1.5 text-right">{n(d.count)}</td>
              <td className="px-3 py-1.5 text-right text-fg-muted">{n(d.cum)}</td>
            </tr>
          ))}
      </TableView>
    </div>
  );
}

/** SVG 안의 툴팁: 값이 먼저(굵게), 이름이 뒤 */
function Tooltip({ x, y, value, label, width = 156 }: { x: number; y: number; value: string; label: string; width?: number }) {
  return (
    <g transform={`translate(${x},${y})`} pointerEvents="none">
      <rect width={width} height={46} rx={8} className="fill-raised stroke-line-strong" strokeWidth={1} />
      <text x={10} y={19} className="fill-fg text-[13px] font-semibold tabular-nums">
        {value}
      </text>
      <text x={10} y={36} className="fill-fg-muted text-[11px]">
        {label}
      </text>
    </g>
  );
}

/** '표로 보기': 차트의 모든 값 (색·마우스 없이 읽는 길) */
function TableView({ id, head, children }: { id: string; head: string[]; children: ReactNode }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-fg-subtle hover:text-fg" aria-controls={id}>
        표로 보기
      </summary>
      <div id={id} className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-line">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-raised text-fg-muted">
            <tr>
              {head.map((h, i) => (
                <th key={h} className={cx("px-3 py-2 font-medium", i > 0 && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums text-fg">{children}</tbody>
        </table>
      </div>
    </details>
  );
}

// ── 주별 가입 증감: 0 선 위아래로 자라는 막대 (참고 그림의 '성장률' 자리) ──

const WEEKS = 11;

export function WeeklyChange({ trends }: { trends: SiteTrends }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tableId = useId();
  const weeks = weeklyChanges(trends.signups, WEEKS);
  const H = 200;
  const m = { top: 20, right: 8, bottom: 42, left: 8 }; // 아래: 음수 값 글자 + 날짜
  const W = Math.max(width, 260);
  const slot = (W - m.left - m.right) / Math.max(weeks.length, 1);
  const barW = Math.min(24, slot * 0.6);
  // 세로 범위: 0 과 가장 큰·작은 증감을 덮는다 (모두 0 이면 −1~1 로 0 선을 가운데에)
  const lo = Math.min(0, ...weeks.map((w) => w.diff));
  const hi = Math.max(0, ...weeks.map((w) => w.diff));
  const [top, bottom] = hi === lo ? [1, -1] : [hi, lo];
  const plotH = H - m.top - m.bottom;
  const y = (v: number) => m.top + ((top - v) / (top - bottom)) * plotH;
  const base = y(0);
  const [active, handlers] = useActiveSlot(weeks.length, slot, m.left);
  // 칸이 좁으면 날짜를 하나 걸러 쓴다 (가장 최근 주는 늘 쓴다)
  const every = slot < 44 ? 2 : 1;
  const a = active === null ? null : weeks[active];
  const ups = weeks.filter((w) => w.diff > 0).length;
  const downs = weeks.filter((w) => w.diff < 0).length;

  if (weeks.length === 0) return <p className="text-center text-sm text-fg-subtle">아직 없습니다.</p>;
  const last = weeks[weeks.length - 1]!;
  const summary = `최근 ${weeks.length}주의 앞 주 대비 가입 증감. 늘어난 주 ${ups}번, 줄어든 주 ${downs}번. 가장 최근 주(${shortDay(last.start)}~${shortDay(last.end)}) ${n(last.count)}명, 앞 주보다 ${signed(last.diff)}명`;

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs" aria-label="범례">
        <li className="flex items-center gap-1.5">
          <Swatch className="fill-chart-up" />
          <span className="text-fg-muted">늘어남</span>
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch className="fill-chart-down" />
          <span className="text-fg-muted">줄어듦</span>
        </li>
      </ul>
      <div ref={ref} className="w-full">
        {width > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${summary}. 화살표 키로 주를 옮겨 볼 수 있고, 아래 '표로 보기'에 모든 값이 있습니다.`} tabIndex={0} {...handlers} className={svgFocus}>
            {active !== null && <rect x={m.left + active * slot} y={m.top - 16} width={slot} height={plotH + 32} className="fill-fg/5" />}
            <line x1={m.left} x2={W - m.right} y1={base} y2={base} className="stroke-line-strong" strokeWidth={1} shapeRendering="crispEdges" />
            {weeks.map((w, i) => {
              const cx0 = m.left + i * slot + slot / 2;
              const h = w.diff === 0 ? 0 : Math.max(2, Math.abs(y(w.diff) - base)) * Math.sign(w.diff);
              return (
                <g key={w.end}>
                  {h !== 0 && <path d={divergingPath(cx0 - barW / 2, base, barW, h)} className={w.diff > 0 ? "fill-chart-up" : "fill-chart-down"} />}
                  <text x={cx0} y={h >= 0 ? base - h - 6 : base - h + 14} textAnchor="middle" className="fill-fg-muted text-[11px] font-semibold tabular-nums">
                    {signed(w.diff)}
                  </text>
                  {((weeks.length - 1 - i) % every === 0 || i === active) && (
                    <text x={cx0} y={H - 6} textAnchor="middle" className={cx("text-[11px] tabular-nums", i === active ? "fill-fg" : "fill-fg-subtle")}>
                      {shortDay(w.end)}
                    </text>
                  )}
                </g>
              );
            })}
            {/* 툴팁은 고른 막대의 옆(가운데 쪽)에 둔다: 막대와 값 글자를 가리지 않게 */}
            {a && active !== null && (
              <Tooltip
                width={184}
                x={(() => {
                  const c = m.left + active * slot + slot / 2;
                  const x = c < W / 2 ? c + slot / 2 + 4 : c - slot / 2 - 4 - 184;
                  return Math.min(W - m.right - 184, Math.max(m.left, x));
                })()}
                y={2}
                value={`${n(a.count)}명 (${signed(a.diff)})`}
                label={`${shortDay(a.start)}~${shortDay(a.end)} 가입 · 앞 주 ${n(a.previous)}명`}
              />
            )}
          </svg>
        )}
      </div>
      <p className="text-center text-xs text-fg-subtle">막대 아래 날짜는 그 주의 마지막 날 (7일씩, 한국 시간)</p>
      <TableView id={tableId} head={["주 (한국 시간)", "가입", "앞 주", "증감"]}>
        {[...weeks].reverse().map((w) => (
          <tr key={w.end}>
            <td className="px-3 py-1.5">
              {w.start} ~ {w.end}
            </td>
            <td className="px-3 py-1.5 text-right">{n(w.count)}</td>
            <td className="px-3 py-1.5 text-right text-fg-muted">{n(w.previous)}</td>
            <td className="px-3 py-1.5 text-right">{signed(w.diff)}</td>
          </tr>
        ))}
      </TableView>
    </div>
  );
}

function Swatch({ className }: { className: string }) {
  return (
    <svg className="size-2.5 shrink-0" aria-hidden="true">
      <rect width={10} height={10} rx={2} className={className} />
    </svg>
  );
}

// ── 가로 막대 목록 (값은 막대 끝 칸에 글자로, 참고 그림의 '지역별' 자리) ──

export function BarRows({ rows, unit }: { rows: { key: string; label: string; value: number }[]; unit: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (rows.length === 0) return <p className="text-center text-sm text-fg-subtle">아직 없습니다.</p>;
  return (
    <ul className="@container space-y-3">
      {rows.map((r) => {
        const pct = max ? (r.value / max) * 100 : 0;
        return (
          // 넓은 칸: 이름 | 막대 | 값. 좁은 칸(휴대폰): 이름 · 값 한 줄, 막대는 그 아래 (막대가 이름 칸에 눌려 짧아지지 않게)
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm @sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto]">
            <span className="truncate text-fg-muted" title={r.label}>
              {r.label}
            </span>
            {/* 끝만 둥글게: 둥근 왼쪽 모서리를 SVG 밖(x=-4)으로 밀어 바닥(왼쪽)이 각지게 보인다. 바탕 막대는 두지 않는다 (가장 큰 값 기준이라 '한도'가 아니다) */}
            <svg className="order-3 col-span-2 h-3.5 w-full @sm:order-none @sm:col-span-1" aria-hidden="true">
              {r.value > 0 && <rect x={-4} y={0} height={14} width={`${Math.max(pct, 1)}%`} rx={4} className="fill-accent" />}
            </svg>
            <span className="min-w-[3.5rem] text-right font-semibold tabular-nums text-fg">
              {n(r.value)}
              <span className="ml-0.5 text-xs font-normal text-fg-subtle">{unit}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ── 반원 게이지: 한 비율 (참고 그림의 '재고 일수' 자리) ──

export function Gauge({ part, total, label, unit, note }: { part: number; total: number; label: string; unit: string; note?: string }) {
  const p = percent(part, total);
  const cx0 = 100;
  const cy0 = 100;
  const r = 74;
  const w = 20;
  const angle = -90 + (180 * p) / 100;
  const [nx, ny] = polar(cx0, cy0, r - w / 2 - 8, angle);
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 138" className="w-full max-w-[13rem]" role="img" aria-label={`${label} ${p}% (${n(total)}${unit} 중 ${n(part)}${unit})`}>
        <path d={arcPath(cx0, cy0, r, -90, 90)} fill="none" strokeWidth={w} className="stroke-accent/20" />
        {p > 0 && <path d={arcPath(cx0, cy0, r, -90, angle)} fill="none" strokeWidth={w} className="stroke-accent" />}
        <line x1={cx0} y1={cy0} x2={nx} y2={ny} strokeWidth={3} strokeLinecap="round" className="stroke-fg" />
        <circle cx={cx0} cy={cy0} r={7} className="fill-fg stroke-surface" strokeWidth={2} />
        <text x={cx0 - r} y={cy0 + 20} textAnchor="middle" className="fill-fg-subtle text-[11px] tabular-nums">
          0
        </text>
        <text x={cx0 + r} y={cy0 + 20} textAnchor="middle" className="fill-fg-subtle text-[11px] tabular-nums">
          100%
        </text>
        <text x={cx0} y={cy0 + 32} textAnchor="middle" className="fill-fg text-2xl font-semibold">
          {p}%
        </text>
      </svg>
      <dl className="mt-2 space-y-0.5 text-center text-xs">
        <div className="flex justify-center gap-1.5">
          <dt className="text-fg-muted">{label}</dt>
          <dd className="font-semibold tabular-nums text-fg">
            {n(part)}
            {unit}
          </dd>
        </div>
        <div className="flex justify-center gap-1.5">
          <dt className="text-fg-muted">전체 회원</dt>
          <dd className="font-semibold tabular-nums text-fg">
            {n(total)}
            {unit}
          </dd>
        </div>
      </dl>
      {note && <p className="mt-1.5 text-center text-xs text-fg-subtle">{note}</p>}
    </div>
  );
}

// ── 상태 도넛: 한 전체를 상태별로 (참고 그림의 '채널별' 자리). 범례에 이름·개수·비율을 늘 함께 ──

const TONE_STROKE = { good: "stroke-chart-good", warn: "stroke-chart-warn", bad: "stroke-chart-bad", neutral: "stroke-chart-neutral" } as const;
const TONE_FILL = { good: "fill-chart-good", warn: "fill-chart-warn", bad: "fill-chart-bad", neutral: "fill-chart-neutral" } as const;
export type Tone = keyof typeof TONE_STROKE;

export function Donut({ label, parts, unit }: { label: string; parts: { key: string; label: string; value: number; tone: Tone }[]; unit: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 50;
  const W = 18;
  // 조각 사이 2px 틈 (반지름 50 에서 약 2.3°)
  const angles = donutAngles(
    parts.map((p) => p.value),
    (2 / R) * (180 / Math.PI),
  );
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
      <svg viewBox="0 0 128 128" className="size-32 shrink-0" role="img" aria-label={`${label}: 모두 ${n(total)}${unit}. ${parts.map((p) => `${p.label} ${n(p.value)}${unit} (${percent(p.value, total)}%)`).join(", ")}`}>
        {/* 바탕 고리는 비었을 때만 (조각 사이 틈은 카드 바탕색이어야 한다) */}
        {total === 0 && <circle cx={64} cy={64} r={R} fill="none" strokeWidth={W} className="stroke-raised" />}
        {parts.map((p, i) => {
          const a = angles[i];
          if (!a) return null;
          const tip = `${p.label} ${n(p.value)}${unit} (${percent(p.value, total)}%)`;
          return a.to - a.from >= 359.9 ? (
            <circle key={p.key} cx={64} cy={64} r={R} fill="none" strokeWidth={W} className={TONE_STROKE[p.tone]}>
              <title>{tip}</title>
            </circle>
          ) : (
            <path key={p.key} d={arcPath(64, 64, R, a.from, a.to)} fill="none" strokeWidth={W} className={TONE_STROKE[p.tone]}>
              <title>{tip}</title>
            </path>
          );
        })}
        <text x={64} y={60} textAnchor="middle" className="fill-fg text-2xl font-semibold">
          {n(total)}
        </text>
        <text x={64} y={78} textAnchor="middle" className="fill-fg-subtle text-[11px]">
          모두
        </text>
      </svg>
      <ul className="min-w-0 space-y-1.5 text-xs">
        {parts.map((p) => (
          <li key={p.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2">
            <Swatch className={TONE_FILL[p.tone]} />
            <span className="text-fg-muted">{p.label}</span>
            <span className="text-right font-semibold tabular-nums text-fg">{n(p.value)}</span>
            <span className="w-9 text-right tabular-nums text-fg-subtle">{percent(p.value, total)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
