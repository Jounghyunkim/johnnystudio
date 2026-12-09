"use client";

/*
 * 설정 > 회원 목록 (운영자만, 2026-11-28 사용자 요청 "회원에 대해서도 자세히 표시해 줘". 사용자 현황 대시보드는 개수만 보인다).
 * - 목록: GET /api/site/admin/users (50명씩). 찾기(이메일·표시 이름 일부)·정렬·쪽 넘기기는 서버가 한다
 * - 이메일을 누르면 자세히(<dialog>): GET /api/site/admin/users/{id}. 계정·Store 게시자·로그인한 기기·올린 앱과 서비스
 * - 이 칸(#members)을 열 때 불러온다. 다른 메뉴만 보는 운영자의 브라우저는 회원 이메일을 받지 않는다
 * - 읽기만 한다. 이용 제한·풀기는 Store 검토 화면(/store/manage/)에서 한다
 * - '몇 분 전'은 서버가 응답을 만든 시각(generated_at) 기준이다 (그릴 때 Date.now() 를 읽지 않는다)
 */
import { Check, ChevronLeft, ChevronRight, ClipboardCheck, ExternalLink, RefreshCw, Search, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { appHref, serviceHref } from "@/lib/hrefs";
import { SERVICE_STATUS_LABELS } from "@/lib/showroom";
import { MEMBER_SORTS, type MemberDetail, type MemberPage, type MemberQuery, type MemberSort, type MemberSummary, memberSearch, siteApi, sinceText } from "@/lib/site";
import { APP_STATUS_LABELS, loadRemote, localDate, useRemote } from "@/lib/store";
import { useLocationHash } from "@/lib/use-location-search";

import { ErrorBox, Loading, Pill, dialogClass, inputClass, panelClass, statusTone } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";
import { Rows } from "./settings-panels";
import { useViewer } from "./viewer";

const n = (v: number) => v.toLocaleString("ko-KR");
const listKey = (q: MemberQuery) => `site:members${memberSearch(q)}`;
const detailKey = (id: string) => `site:member:${id}`;

function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** 지난 때: 30일 안이면 '3일 전', 그보다 오래되면 날짜. 마우스를 올리면 날짜·시각 */
function Ago({ iso, now }: { iso: string | null; now: number }) {
  if (!iso) return <span className="text-fg-subtle">—</span>;
  return (
    <time dateTime={iso} title={localDate(iso, true)}>
      {sinceText(iso, now) ?? shortDate(iso)}
    </time>
  );
}

function Badges({ m }: { m: MemberSummary }) {
  if (!m.admin && !m.blocked) return null;
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {m.admin && <Pill tone="ok">운영자</Pill>}
      {m.blocked && <Pill tone="danger">이용 제한</Pill>}
    </span>
  );
}

/** 앱·서비스 수: 전체, 그중 공개 */
function Owned({ total, published }: { total: number; published: number }) {
  if (total === 0) return <span className="text-fg-subtle">0</span>;
  return (
    <span className="whitespace-nowrap">
      {n(total)}
      {published !== total && <span className="ml-1 text-xs text-fg-subtle">(공개 {n(published)})</span>}
    </span>
  );
}

// ── 목록 ──

const th = "whitespace-nowrap px-3 py-2.5 text-left text-xs font-medium text-fg-subtle";
const td = "px-3 py-3 align-top text-sm text-fg";
const num = "text-right tabular-nums";

function MemberTable({ page, onOpen }: { page: MemberPage; onOpen: (id: string) => void }) {
  const now = Date.parse(page.generated_at);
  return (
    // 좁은 화면에서는 표만 옆으로 밀린다 (페이지는 가로로 밀리지 않는다).
    // relative: 표 제목(sr-only 는 absolute)이 이 상자를 기준으로 놓여야 상자 밖(페이지 폭)으로 새지 않는다
    <div className="relative overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[52rem] border-collapse">
        <caption className="sr-only">회원 목록. 이메일을 누르면 자세히 봅니다.</caption>
        <thead className="border-b border-line bg-raised/50">
          <tr>
            <th scope="col" className={th}>
              회원
            </th>
            <th scope="col" className={th}>
              가입
            </th>
            <th scope="col" className={th}>
              마지막 로그인
            </th>
            <th scope="col" className={cx(th, "text-right")}>
              로그인 기기
            </th>
            <th scope="col" className={cx(th, "text-center")}>
              비밀번호
            </th>
            <th scope="col" className={cx(th, "text-right")}>
              Store 앱
            </th>
            <th scope="col" className={cx(th, "text-right")}>
              Showroom
            </th>
            <th scope="col" className={cx(th, "text-right")}>
              즐겨찾기
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {page.items.map((m) => (
            <tr key={m.id} className="hover:bg-raised/40">
              <th scope="row" className={cx(td, "max-w-72 text-left font-normal")}>
                <button
                  type="button"
                  onClick={() => onOpen(m.id)}
                  className="break-all text-left font-medium text-fg underline-offset-4 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {m.email}
                </button>
                {(m.display_name || m.admin || m.blocked) && (
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {m.display_name && <span className="text-xs text-fg-muted">{m.display_name}</span>}
                    <Badges m={m} />
                  </span>
                )}
              </th>
              <td className={cx(td, "whitespace-nowrap")}>
                <time dateTime={m.created_at} title={localDate(m.created_at, true)}>
                  {shortDate(m.created_at)}
                </time>
              </td>
              <td className={cx(td, "whitespace-nowrap")}>
                <Ago iso={m.last_login_at} now={now} />
              </td>
              <td className={cx(td, num)}>
                {m.devices > 0 ? (
                  <span title={m.last_seen_at ? `마지막 사용 ${localDate(m.last_seen_at, true)}` : undefined}>{n(m.devices)}</span>
                ) : (
                  <span className="text-fg-subtle">0</span>
                )}
              </td>
              <td className={cx(td, "text-center")}>
                {m.has_password ? (
                  <>
                    <Check aria-hidden="true" className="inline size-4 text-accent" />
                    <span className="sr-only">정함</span>
                  </>
                ) : (
                  <span className="text-fg-subtle" title="메일 링크로만 로그인">
                    —<span className="sr-only">정하지 않음</span>
                  </span>
                )}
              </td>
              <td className={cx(td, num)}>
                <Owned {...m.apps} />
              </td>
              <td className={cx(td, num)}>
                <Owned {...m.services} />
              </td>
              <td className={cx(td, num)}>{m.bookmarks > 0 ? n(m.bookmarks) : <span className="text-fg-subtle">0</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MemberList() {
  const active = useLocationHash() === "members";
  const [query, setQuery] = useState<MemberQuery>({ q: "", sort: "joined", page: 1 });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useRemote<MemberPage>(listKey(query));

  useEffect(() => {
    if (active) void loadRemote(listKey(query), () => siteApi.members(query));
  }, [active, query]);

  const reload = async () => {
    setBusy(true);
    await loadRemote(listKey(query), () => siteApi.members(query));
    setBusy(false);
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    setQuery({ ...query, q: draft.trim(), page: 1 });
  };
  const clear = () => {
    setDraft("");
    setQuery({ ...query, q: "", page: 1 });
  };

  const page = list?.status === "ready" ? list.data : null;
  const pages = page ? Math.max(1, Math.ceil(page.matched / page.page_size)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form role="search" onSubmit={search} className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
          <label htmlFor="member-q" className="sr-only">
            이메일·표시 이름으로 찾기
          </label>
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              id="member-q"
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={100}
              placeholder="이메일·표시 이름 일부"
              autoComplete="off"
              className={cx(inputClass, "h-9 pl-10 text-sm")}
            />
          </div>
          <button type="submit" className={buttonClass("secondary", "sm")}>
            찾기
          </button>
          {query.q && (
            <button type="button" onClick={clear} className={buttonClass("ghost", "sm")}>
              <X aria-hidden="true" className="size-4" />
              지우기
            </button>
          )}
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="member-sort" className="text-xs text-fg-subtle">
            정렬
          </label>
          <select
            id="member-sort"
            value={query.sort}
            onChange={(e) => setQuery({ ...query, sort: e.target.value as MemberSort, page: 1 })}
            className="h-9 rounded-full border border-line-strong bg-surface px-3 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            {MEMBER_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={reload} disabled={busy} className={cx(buttonClass("ghost", "sm"), "disabled:opacity-60")}>
            <RefreshCw aria-hidden="true" className={cx("size-4", busy && "animate-spin")} />
            새로 읽기
          </button>
        </div>
      </div>

      {!list || list.status === "loading" ? (
        <Loading />
      ) : list.status === "error" ? (
        <ErrorBox error={list.error} title="회원 목록을 불러오지 못했습니다" />
      ) : (
        <div aria-busy={busy} className={cx("space-y-3 transition-opacity", busy && "opacity-60")}>
          <p role="status" className="text-sm text-fg-muted">
            {query.q ? (
              <>
                &lsquo;{query.q}&rsquo; 찾은 회원 <strong className="font-semibold text-fg">{n(list.data.matched)}명</strong> · 전체 {n(list.data.total)}명
              </>
            ) : (
              <>
                전체 회원 <strong className="font-semibold text-fg">{n(list.data.total)}명</strong>
              </>
            )}
            {pages > 1 && ` · ${n(list.data.page)} / ${n(pages)}쪽`}
          </p>
          {list.data.items.length === 0 ? (
            <p className={cx(panelClass, "text-sm text-fg-subtle")}>{query.q ? "찾는 회원이 없습니다." : "아직 회원이 없습니다."}</p>
          ) : (
            <MemberTable page={list.data} onOpen={setOpenId} />
          )}
          {pages > 1 && (
            <nav aria-label="회원 목록 쪽" className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={query.page <= 1}
                onClick={() => setQuery({ ...query, page: query.page - 1 })}
                className={cx(buttonClass("ghost", "sm"), "disabled:opacity-40")}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                앞 쪽
              </button>
              <span className="text-sm tabular-nums text-fg-muted">
                {n(query.page)} / {n(pages)}
              </span>
              <button
                type="button"
                disabled={query.page >= pages}
                onClick={() => setQuery({ ...query, page: query.page + 1 })}
                className={cx(buttonClass("ghost", "sm"), "disabled:opacity-40")}
              >
                다음 쪽
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            </nav>
          )}
          <p className="text-xs leading-relaxed text-fg-subtle">
            로그인 기기는 지금 로그인이 살아 있는 브라우저 수입니다. 비밀번호를 정하지 않은 회원은 메일 링크로만 로그인합니다. 이 화면은 보기만 하고, 이용 제한은 Store 검토 화면에서 합니다.{" "}
            {localDate(list.data.generated_at, true)} 기준.
          </p>
        </div>
      )}
      {openId && <MemberDialog id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// ── 한 명 자세히 ──

const dialogWide = cx(dialogClass.replace("max-w-lg", "max-w-2xl"), "max-h-[calc(100dvh-2rem)] overflow-y-auto");

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h3 className="text-sm font-semibold text-fg">
        {title}
        {count !== undefined && <span className="ml-1.5 font-normal text-fg-subtle">{n(count)}</span>}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const METHODS: Record<string, string> = { link: "메일 링크로 로그인", password: "비밀번호로 로그인" };

function MemberDetailBody({ d }: { d: MemberDetail }) {
  const m = d.member;
  const now = Date.parse(d.generated_at);
  const p = d.publisher;
  return (
    <div className="mt-5 space-y-5">
      <Section title="계정">
        <Rows
          rows={[
            ["가입", localDate(m.created_at, true)],
            [
              "마지막 로그인",
              <span key="login">
                {localDate(m.last_login_at, true)} <span className="text-fg-subtle">({sinceText(m.last_login_at, now) ?? shortDate(m.last_login_at)})</span>
              </span>,
            ],
            ["비밀번호", m.has_password ? `정함${d.password_changed_at ? ` · ${localDate(d.password_changed_at, true)} 바꿈` : ""}` : "정하지 않음 (메일 링크로만 로그인)"],
            ["최근 24시간 로그인 실패", d.login_failures_24h > 0 ? `${n(d.login_failures_24h)}번 (비밀번호를 틀린 횟수)` : "없음"],
            ["즐겨찾기", `${n(m.bookmarks)}개`],
            ["권한", m.admin ? "운영자 (JOHNNYSTUDIO_STORE_ADMINS)" : "회원"],
          ]}
        />
      </Section>

      <Section title="Store·Showroom 게시자">
        {p ? (
          <Rows
            rows={[
              ["표시 이름", p.display_name],
              ["Store 이용약관", p.terms_version && p.agreed_at ? `${localDate(p.agreed_at)} 동의 (${p.terms_version} 판)` : "동의하지 않음 (표시 이름만 정했습니다)"],
              [
                "이용 제한",
                p.blocked_at ? (
                  <span key="blocked" className="text-danger">
                    {localDate(p.blocked_at, true)}부터{p.blocked_reason && ` · ${p.blocked_reason}`}
                  </span>
                ) : (
                  "없음"
                ),
              ],
            ]}
          />
        ) : (
          <p className="text-sm text-fg-muted">표시 이름을 정하지 않았습니다 (Store 이용약관 동의 전).</p>
        )}
      </Section>

      <Section title="로그인한 기기" count={d.sessions.length}>
        {d.sessions.length === 0 ? (
          <p className="text-sm text-fg-muted">지금 로그인이 살아 있는 기기가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {d.sessions.map((s, i) => (
              <li key={`${s.created_at}-${i}`} className="px-4 py-3 text-sm">
                <span className="font-medium text-fg">{METHODS[s.method] ?? s.method}</span>
                <span className="text-fg-muted"> · {localDate(s.created_at, true)}</span>
                <span className="mt-0.5 block text-xs text-fg-subtle">
                  마지막 사용 {sinceText(s.last_seen_at, now) ?? localDate(s.last_seen_at, true)} · {localDate(s.expires_at)}까지 유지
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-fg-subtle">기기 이름·접속 IP 는 저장하지 않습니다. 마지막 사용은 1시간 단위로만 고칩니다.</p>
      </Section>

      <Section title="Store 앱" count={d.apps.length}>
        {d.apps.length === 0 ? (
          <p className="text-sm text-fg-muted">올린 앱이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {d.apps.map((a) => (
              <li key={a.code} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                <span className="min-w-0">
                  <Link href={appHref(a.code)} className="break-all text-sm font-medium text-fg hover:text-accent hover:underline">
                    {a.name}
                  </Link>
                  <span className="mt-0.5 block text-xs text-fg-subtle">
                    {localDate(a.created_at)} 올림{a.published_at && ` · ${localDate(a.published_at)} 공개`} · 내려받기 {n(a.downloads)}번
                  </span>
                </span>
                <Pill tone={statusTone(a.status)}>{APP_STATUS_LABELS[a.status as keyof typeof APP_STATUS_LABELS] ?? a.status}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Showroom 서비스" count={d.services.length}>
        {d.services.length === 0 ? (
          <p className="text-sm text-fg-muted">올린 서비스가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {d.services.map((s) => (
              <li key={s.code} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                <span className="min-w-0">
                  <Link href={serviceHref(s.code)} className="break-all text-sm font-medium text-fg hover:text-accent hover:underline">
                    {s.name}
                  </Link>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-fg-subtle">
                    <ExternalLink aria-hidden="true" className="size-3" />
                    <span className="break-all font-mono">{s.url}</span>
                    <span>· {localDate(s.created_at)} 올림</span>
                  </span>
                </span>
                <Pill tone={statusTone(s.status)}>{SERVICE_STATUS_LABELS[s.status as keyof typeof SERVICE_STATUS_LABELS] ?? s.status}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function MemberDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const detail = useRemote<MemberDetail>(detailKey(id));
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    void loadRemote(detailKey(id), () => siteApi.member(id));
  }, [id]);
  const m = detail?.status === "ready" ? detail.data.member : null;

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="member-title" className={dialogWide}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-fg-subtle">회원 자세히</p>
          <h2 id="member-title" className="mt-1 break-all text-lg font-semibold text-fg">
            {m ? m.email : "회원"}
          </h2>
          {m && (m.display_name || m.admin || m.blocked) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-2">
              {m.display_name && <span className="text-sm text-fg-muted">{m.display_name}</span>}
              <Badges m={m} />
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-raised hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X aria-hidden="true" className="size-4" />
          <span className="sr-only">닫기</span>
        </button>
      </div>
      {!detail || detail.status === "loading" ? (
        <div className="mt-5">
          <Loading />
        </div>
      ) : detail.status === "error" ? (
        <div className="mt-5">
          <ErrorBox error={detail.error} title="회원 정보를 불러오지 못했습니다" />
        </div>
      ) : (
        <MemberDetailBody d={detail.data} />
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {m?.blocked || (detail?.status === "ready" && detail.data.publisher) ? (
          <ButtonLink href="/store/manage/" variant="ghost" size="sm">
            <ClipboardCheck aria-hidden="true" className="size-4" />
            검토 화면 (이용 제한)
          </ButtonLink>
        ) : null}
        <button type="button" autoFocus onClick={() => ref.current?.close()} className={buttonClass("secondary", "sm")}>
          닫기
        </button>
      </div>
    </dialog>
  );
}

/** '회원 목록' 칸: 틀(settings-shell.tsx)이 운영자에게만 이 칸을 보인다 */
export function MembersPanel() {
  return useViewer().admin ? <MemberList /> : null;
}
