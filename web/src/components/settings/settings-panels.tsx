"use client";

/*
 * 설정 화면(/settings/)의 칸 셋 ('계정 설정'은 account-panel.tsx, 메뉴·틀은 settings-shell.tsx). 칸의 제목·차례는 app/settings/page.tsx 에 있고, 내용은 브라우저에서 그린다
 * (로그인 상태·이 브라우저의 저장 값·운영자 현황은 빌드할 때 알 수 없다). 불러오기는 틀이 한 번만 한다 (viewer.ts).
 *   UsersPanel     사용자 현황 (운영자만): 전체 현황 대시보드(개수만, /api/site/admin/stats). 부품은 admin-charts.tsx. 회원 한 명씩은 member-list.tsx(회원 목록)
 *   AppPanel       앱 설정: 화면 테마, 로그인 이메일 기억, 운영자에게는 운영 설정(읽기 전용)
 *   GeneralPanel   일반 설정: 브라우저 캐시 지우기, 이 브라우저에 저장된 값 지우기
 */
import { ClipboardCheck, LoaderCircle, RefreshCw, Trash2, UsersRound } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { useBrowserBookmarkCount, useIsClient } from "@/lib/bookmarks";
import { periodChange } from "@/lib/chart";
import { formatBytes } from "@/lib/format";
import { forgetRememberedEmail, useRememberedEmail } from "@/lib/remember-email";
import { SERVICE_STATUS_LABELS } from "@/lib/showroom";
import { type SiteStats, type StoredEntry, clearBrowserCache, removeStored, siteApi, useStoredEntries } from "@/lib/site";
import { APP_STATUS_LABELS, loadRemote, localDate } from "@/lib/store";
import { useTheme } from "@/lib/theme";

import { ErrorBox, Loading, dialogClass, panelClass } from "../store/store-ui";
import { ThemeChoice } from "../theme-toggle";
import { BarRows, ChartCard, Donut, Gauge, KpiTile, type Range, RangePicker, RingTile, SignupChart, WeeklyChange } from "./admin-charts";
import { ButtonLink, buttonClass, cx } from "../ui";
import { STATS_KEY, useViewer } from "./viewer";

const MB = 1024 * 1024;

/** 이름 · 값 줄 목록 ('계정 설정'의 내 계정 카드도 쓴다) */
export function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-sm text-fg-subtle">{label}</dt>
          <dd className="min-w-0 break-words text-sm text-fg">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ── 사용자 현황 ──
// 배치 (2026-11-28 사용자가 준 참고 그림, KPI 대시보드): 맨 위 한 줄에 기간 고르기·새로 읽기·검토 화면,
// 넓은 화면(xl)은 왼쪽 세로 한 줄에 KPI 칸 여섯, 오른쪽 세 칸 격자에 차트 카드. 좁아지면 KPI 칸이 위에 2~3칸씩, 차트는 2칸·1칸으로.

function AdminStats() {
  const { stats } = useViewer();
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<Range>(30);
  const reload = async () => {
    setBusy(true);
    await loadRemote(STATS_KEY, siteApi.stats);
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* 기간은 가입 추이에만 걸린다 (나머지는 '지금 기준') */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <RangePicker value={range} onChange={setRange} />
          <span className="text-xs text-fg-subtle">가입 추이 기간 · 날짜는 한국 시간</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reload} disabled={busy} className={cx(buttonClass("ghost", "sm"), "disabled:opacity-60")}>
            <RefreshCw aria-hidden="true" className={cx("size-4", busy && "animate-spin")} />
            새로 읽기
          </button>
          {/* 같은 화면의 다른 메뉴: <a> 로 #조각만 바꾼다 (hashchange 로 메뉴가 바뀐다, settings-shell.tsx) */}
          <a href="#members" className={buttonClass("ghost", "sm")}>
            <UsersRound aria-hidden="true" className="size-4" />
            회원 목록
          </a>
          <ButtonLink href="/store/manage/" variant="ghost" size="sm">
            <ClipboardCheck aria-hidden="true" className="size-4" />
            검토 화면
          </ButtonLink>
        </div>
      </div>
      {!stats || stats.status === "loading" ? (
        <Loading />
      ) : stats.status === "error" ? (
        <ErrorBox error={stats.error} title="현황을 불러오지 못했습니다" />
      ) : (
        <AdminStatsBody s={stats.data} range={range} busy={busy} />
      )}
    </div>
  );
}

const RECENCY_LABELS = { today: "오늘", week: "1~6일 전", month: "7~29일 전", older: "30일 이상 전" } as const;
const STATUS_TONES = { published: "good", pending: "warn", rejected: "bad", hidden: "neutral" } as const;

/** 상태별 개수 → 도넛 조각 (공개 · 검토 대기 · 반려 · 숨김 순서, 색은 상태 색) */
function statusParts(counts: Record<string, number>, labels: Record<string, string>) {
  return (Object.keys(STATUS_TONES) as (keyof typeof STATUS_TONES)[]).map((key) => ({ key, label: labels[key] ?? key, value: counts[key] ?? 0, tone: STATUS_TONES[key] }));
}

function AdminStatsBody({ s, range, busy }: { s: SiteStats; range: Range; busy: boolean }) {
  const u = s.users;
  const t = s.trends;
  const month = periodChange(t.signups, 30);
  const todo = s.store.releases_pending + s.store.reports_open + s.showroom.reports_open;
  const n = (v: number) => v.toLocaleString("ko-KR");
  return (
    // 새로 읽는 동안 앞의 값을 흐리게 둔다 (화면이 비었다 다시 차지 않게)
    <div aria-busy={busy} className={cx("space-y-3 transition-opacity", busy && "opacity-60")}>
      <div className="grid gap-3 xl:grid-cols-[13rem_minmax(0,1fr)]">
        {/* 넓은 화면에서는 KPI 칸이 차트 칸보다 짧아 따라 내려온다 (설정 메뉴와 같은 top-24) */}
        <dl aria-label="주요 숫자" className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3 xl:sticky xl:top-24 xl:grid-cols-1 xl:self-start">
          <KpiTile label="전체 회원" value={u.total} delta={{ value: u.new_7d, label: "최근 7일 가입" }} />
          <KpiTile label="최근 30일 가입" value={u.new_30d} delta={month.diff === null ? null : { value: month.diff, label: "앞선 30일 대비" }} />
          <RingTile label="최근 7일 로그인" part={u.login_7d} total={u.total} unit="명" />
          <KpiTile label="최근 24시간에 들른 회원" value={u.active_24h} note="로그인한 채 들른 회원" />
          <KpiTile label="Store 올리는 회원" value={s.store.publishers} note={`이용 제한 ${n(s.store.blocked)}명`} />
          <KpiTile label="처리할 일" value={todo} unit="건" note={`검토 대기 ${n(s.store.releases_pending)} · Store 신고 ${n(s.store.reports_open)} · Showroom 신고 ${n(s.showroom.reports_open)}`} />
        </dl>
        {/* dense: 2칸일 때 넓은 카드 앞의 빈 칸을 뒤의 작은 카드가 채운다 */}
        <div className="grid grid-flow-row-dense content-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <ChartCard title="가입 추이" note="하루 가입 수" className="sm:col-span-2 xl:col-span-3">
            <SignupChart trends={t} range={range} />
          </ChartCard>
          <ChartCard title="마지막 로그인" note="회원마다 가장 최근 로그인 · 지금 기준">
            <BarRows unit="명" rows={t.login_recency.map((r) => ({ key: r.key, label: RECENCY_LABELS[r.key], value: r.count }))} />
          </ChartCard>
          <ChartCard title="Store 앱 상태" note="회원 앱 (모든 플랫폼) · 지금 기준">
            <Donut label="Store 앱 상태" unit="개" parts={statusParts(s.store.apps, APP_STATUS_LABELS)} />
          </ChartCard>
          <ChartCard title="로그인 유지" note="로그인이 살아 있는 회원">
            <Gauge label="로그인 유지" part={u.signed_in} total={u.total} unit="명" note="기기가 여럿이면 한 번만 셉니다" />
          </ChartCard>
          <ChartCard title="주별 가입 증감" note="앞 주 대비 · 최근 11주" className="sm:col-span-2">
            <WeeklyChange trends={t} />
          </ChartCard>
          <ChartCard title="비밀번호를 정한 회원" note="나머지는 메일 링크로만 로그인">
            <Gauge label="비밀번호를 정한 회원" part={u.with_password} total={u.total} unit="명" />
          </ChartCard>
          <ChartCard title="내려받기가 많은 앱" note="공개된 앱 · 지금까지" className="sm:col-span-2">
            <BarRows unit="번" rows={t.top_downloads.map((a) => ({ key: a.code, label: a.name, value: a.count }))} />
          </ChartCard>
          <ChartCard title="Showroom 서비스 상태" note="회원 웹 서비스 · 지금 기준" className="sm:col-span-2 xl:col-span-1">
            <Donut label="Showroom 서비스 상태" unit="개" parts={statusParts(s.showroom.services, SERVICE_STATUS_LABELS)} />
          </ChartCard>
        </div>
      </div>
      <p className="text-xs text-fg-subtle">
        이 대시보드는 개수만 보여 줍니다. 회원 한 명씩(이메일·로그인·올린 앱)은{" "}
        <a href="#members" className="text-fg-muted underline underline-offset-4 hover:text-fg">
          회원 목록
        </a>
        에서 봅니다. {localDate(s.generated_at, true)} 기준.
      </p>
    </div>
  );
}

/** '사용자 현황' 칸: 운영자 전체 현황. 틀(settings-shell.tsx)이 운영자에게만 이 칸을 보인다. 내 계정 카드는 '계정 설정'으로 옮겼다 (2026-11-28) */
export function UsersPanel() {
  return useViewer().admin ? <AdminStats /> : null;
}

// ── 앱 설정 ──

function ServerSettings({ s }: { s: SiteStats["server"] }) {
  return (
    <div className={panelClass}>
      <h3 className="text-base font-semibold text-fg">
        운영 설정 <span className="text-sm font-normal text-fg-subtle">(운영자에게만 보입니다, 읽기 전용)</span>
      </h3>
      <div className="mt-4">
        <Rows
          rows={[
            ["실행 환경", s.env === "production" ? "운영 (production)" : `개발 (${s.env})`],
            ["사이트 주소", <span key="url" className="font-mono">{s.site_url}</span>],
            ["회원 DB", s.database],
            ["로그인 메일", s.mail_backend === "smtp" ? "SMTP 로 보냅니다" : "보내지 않고 API 터미널에 찍습니다 (개발용)"],
            ["로그인 유지", `${s.session_days}일`],
            ["운영자", `${s.admins}명`],
            ["새 앱·서비스 받기", s.uploads_open ? "받는 중" : "멈춤 (이미 공개된 것은 그대로)"],
            ["바이러스 검사", `${s.scanner ? "ClamAV 있음" : "ClamAV 없음 (검사하지 않음)"} · ${s.scan_required ? "탐지 없음이어야 승인" : "검사 없이도 승인할 수 있음"}`],
            ["올리기 한도", `파일 하나 ${formatBytes(s.file_max_mb * MB)} · 회원당 합계 ${formatBytes(s.user_quota_mb * MB)} · 24시간에 ${s.daily_uploads}번 (운영자는 합계·횟수 한도 없음)`],
            ["이용약관 판", <span key="terms" className="font-mono">{s.terms_version}</span>],
          ]}
        />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-fg-subtle">
        이 값은 서버의 환경 변수에서 정합니다 (운영 <code className="font-mono">/opt/johnnystudio/api.env</code>, 개발 <code className="font-mono">api/.env.local</code>). 바꾸려면 그 파일을 고치고 API 를 다시 시작합니다.
      </p>
    </div>
  );
}

export function AppPanel() {
  const isClient = useIsClient();
  const { theme } = useTheme();
  const remembered = useRememberedEmail();
  const { admin, stats } = useViewer();
  if (!isClient) return <Loading />;
  return (
    <div className="space-y-5">
      <div className={panelClass}>
        <Rows
          rows={[
            [
              "화면 테마",
              <div key="theme" className="space-y-2">
                <ThemeChoice />
                <p className="text-xs text-fg-subtle">지금 {theme === "dark" ? "어두운" : "밝은"} 테마입니다. 고른 값은 이 브라우저에만 저장합니다.</p>
              </div>,
            ],
            [
              "로그인 이메일 기억",
              remembered ? (
                <div key="email" className="flex flex-wrap items-center gap-3">
                  <span className="break-all">{remembered}</span>
                  <button type="button" onClick={() => forgetRememberedEmail(remembered)} className={buttonClass("ghost", "sm")}>
                    잊기
                  </button>
                </div>
              ) : (
                <span key="email" className="text-fg-muted">
                  기억한 이메일이 없습니다. 로그인 화면에서 &lsquo;아이디(이메일) 기억하기&rsquo;를 고르면 이 브라우저에 저장합니다.
                </span>
              ),
            ],
          ]}
        />
      </div>
      {admin && stats?.status === "ready" && <ServerSettings s={stats.data.server} />}
    </div>
  );
}

// ── 일반 설정 ──

function CacheBox() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secure = window.isSecureContext;

  async function run() {
    setBusy(true);
    setError(null);
    const r = await clearBrowserCache();
    if (!r.ok) {
      setBusy(false);
      return setError(r.message);
    }
    window.location.reload();
  }

  return (
    <div className={panelClass}>
      <h3 className="text-base font-semibold text-fg">캐시 지우기</h3>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        이 브라우저에 남은 JohnnyStudio의 그림·스크립트 사본을 지우고 화면을 새로 불러옵니다. 로그인·즐겨찾기·테마는 그대로입니다.
      </p>
      {!secure && (
        <p className="mt-2 text-xs text-fg-subtle">
          지금 주소는 HTTPS 가 아니라서 브라우저가 캐시 지우기를 따르지 않을 수 있습니다. 그때는 Ctrl+Shift+R(맥은 ⌘+Shift+R)로 강력 새로 고침하세요.
        </p>
      )}
      <div className="mt-4">
        <button type="button" onClick={run} disabled={busy} className={cx(buttonClass("secondary", "sm"), "disabled:opacity-60")}>
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4" />}
          캐시 지우고 새로 고침
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error} 강력 새로 고침(Ctrl+Shift+R)으로 대신할 수 있습니다.
        </p>
      )}
    </div>
  );
}

const THEME_NAMES: Record<string, string> = { dark: "어둡게", light: "밝게", system: "시스템 설정 따르기" };

function useEntryText() {
  const browserBookmarks = useBrowserBookmarkCount();
  const remembered = useRememberedEmail();
  const { pref } = useTheme();
  return (e: StoredEntry): { title: string; detail: ReactNode } => {
    // 로그인하면 계정으로 옮기고 지우므로, 여기 남은 것은 로그인하지 않고 넣은 즐겨찾기다
    if (e.kind === "bookmarks") return { title: "즐겨찾기 (로그인 전, My Studio)", detail: `${browserBookmarks}개. 지우면 되돌릴 수 없습니다.` };
    if (e.kind === "remembered-email") return { title: "기억한 로그인 이메일", detail: remembered || "(형식이 맞지 않는 값)" };
    if (e.kind === "theme") return { title: "화면 테마 선택", detail: `${THEME_NAMES[pref] ?? pref}. 지우면 기본값(어둡게)으로 돌아갑니다.` };
    return { title: "그 밖의 값", detail: <span className="font-mono">{`${e.key} · ${formatBytes(e.bytes)}`}</span> };
  };
}

function ConfirmRemove({ titles, onConfirm, onClose }: { titles: string[]; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="stored-remove-title" className={dialogClass}>
      <h2 id="stored-remove-title" className="text-lg font-semibold">
        이 브라우저에서 지울까요?
      </h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-fg">
        {titles.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">바로 지워지고 되돌릴 수 없습니다. 다른 브라우저·기기에 저장된 값은 그대로입니다.</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus onClick={() => ref.current?.close()} className={buttonClass("secondary")}>
          취소
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            ref.current?.close();
          }}
          className={cx(buttonClass("primary"), "bg-danger text-danger-ink hover:bg-danger/90")}
        >
          지우기
        </button>
      </div>
    </dialog>
  );
}

function StoredBox() {
  const entries = useStoredEntries();
  const text = useEntryText();
  const [picked, setPicked] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // 다른 탭에서 지워진 키는 고른 목록에서 뺀다 (상태를 따로 고치지 않고 그릴 때 거른다)
  const chosen = picked.filter((k) => entries.some((e) => e.key === k));
  const all = entries.length > 0 && chosen.length === entries.length;
  const toggle = (key: string) => {
    setDone(null);
    setPicked(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  };

  return (
    <div className={panelClass}>
      <h3 className="text-base font-semibold text-fg">이 브라우저에 저장된 값</h3>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">JohnnyStudio는 아래 값만 이 브라우저(localStorage)에 둡니다. 서버로 보내지 않습니다.</p>
      {entries.length === 0 ? (
        <p className="mt-4 text-sm text-fg-subtle">저장된 값이 없습니다.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {entries.map((e) => {
            const t = text(e);
            return (
              <li key={e.key}>
                <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-raised">
                  <input type="checkbox" checked={chosen.includes(e.key)} onChange={() => toggle(e.key)} className="mt-0.5 size-4 shrink-0 accent-accent" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-fg">{t.title}</span>
                    <span className="mt-0.5 block break-all text-xs text-fg-subtle">{t.detail}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {entries.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setPicked(all ? [] : entries.map((e) => e.key));
            }}
            className={buttonClass("ghost", "sm")}
          >
            {all ? "모두 풀기" : "모두 고르기"}
          </button>
          <button type="button" disabled={chosen.length === 0} onClick={() => setAsking(true)} className={cx(buttonClass("danger", "sm"), "disabled:opacity-50")}>
            <Trash2 aria-hidden="true" className="size-4" />
            고른 값 지우기{chosen.length > 0 && ` (${chosen.length})`}
          </button>
        </div>
      )}
      {done && (
        <p role="status" className="mt-3 text-sm text-fg-muted">
          {done}
        </p>
      )}
      <p className="mt-4 text-xs text-fg-subtle">로그인 상태(쿠키)는 여기서 지우지 않습니다. 로그아웃은 계정 화면에서 합니다.</p>
      {asking && (
        <ConfirmRemove
          titles={entries.filter((e) => chosen.includes(e.key)).map((e) => text(e).title + (e.kind === "other" ? ` (${e.key})` : ""))}
          onConfirm={() => {
            const n = removeStored(chosen);
            setPicked([]);
            setDone(`${n}개를 지웠습니다.`);
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}

export function GeneralPanel() {
  const isClient = useIsClient();
  if (!isClient) return <Loading />;
  return (
    <div className="space-y-5">
      <CacheBox />
      <StoredBox />
    </div>
  );
}
