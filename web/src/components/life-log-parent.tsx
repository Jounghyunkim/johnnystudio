"use client";

/*
 * Life Log 의 부모 노드 고르기 (운영자, ADR-0025).
 * 2026-12-04 사용자 요청: "각 항목에 부모 노드를 지정할 수 있는 기능 … default는 root노드".
 * - 기록마다 '부모 노드' 버튼 → 대화상자에서 "어느 기록에서 갈라졌나"를 고른다. '없음'이 루트(본줄)다
 * - 고를 수 있는 기록은 같은 날이거나 더 이른 기록이다 (갈라진 곳은 아래에 있어야 한다). 자기에서 갈라진 기록은 뺀다 (lib/life-log.ts 의 parentChoices)
 * - 버튼을 숨기는 것은 편의이고 권한은 API 가 판단한다 (POST /api/lifelog/links)
 */
import { GitBranch, LoaderCircle, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { formatDate } from "@/lib/format";
import { LOG_KIND_LABELS, TYPE_LABELS } from "@/lib/labels";
import { LIFE_LOG_LINKS_KEY, lifeLogApi, parentChoices } from "@/lib/life-log";
import { setRemote } from "@/lib/store";
import type { TimelineItem } from "@/lib/types";

import { dialogClass, inputClass } from "./store/store-ui";
import { buttonClass, cx } from "./ui";

/** 줄의 '부모 노드' 버튼. 이름표가 없는 기록에는 그리지 않는다 */
export function ParentButton({ item, onEdit }: { item: TimelineItem; onEdit: (item: TimelineItem) => void }) {
  if (!item.id) return null;
  return (
    <button
      type="button"
      onClick={() => onEdit(item)}
      className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-fg-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
    >
      <GitBranch aria-hidden="true" className="size-3.5" />
      부모 노드
      <span className="sr-only">: {item.title}</span>
    </button>
  );
}

const meta = (it: TimelineItem) => [formatDate(it.date), it.assetType ? TYPE_LABELS[it.assetType] : LOG_KIND_LABELS[it.kind]].join(" · ");

/** items: Life Log 의 모든 줄 (최신순, parent 가 달려 있다). 저장하면 불러 둔 관계를 바꿔 Life Log 가 바로 다시 그려진다 */
export function ParentDialog({ item, items, onClose }: { item: TimelineItem; items: readonly TimelineItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const searchId = useId();
  const group = useId();
  const [picked, setPicked] = useState<string | null>(item.parent ?? null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const choices = useMemo(() => parentChoices(items, item), [items, item]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // 고른 기록은 검색어와 맞지 않아도 남긴다 (무엇을 골랐는지 보이게)
    return needle ? choices.filter((c) => c.id === picked || c.title.toLowerCase().includes(needle)) : choices;
  }, [choices, q, picked]);
  // 저장된 부모가 지금은 고를 수 없는 기록(지웠거나 비공개, 날짜가 더 나중)이면 알린다
  const stale = Boolean(item.parent && !choices.some((c) => c.id === item.parent));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!item.id) return;
    setBusy(true);
    setError(null);
    const r = await lifeLogApi.setParent(item.id, picked);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setRemote(LIFE_LOG_LINKS_KEY, r.data);
    ref.current?.close();
  }

  const optionClass = (on: boolean) =>
    cx("flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors", on ? "border-accent bg-accent/10" : "border-line hover:border-line-strong");

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={titleId} className={dialogClass}>
      <form onSubmit={save}>
        <h2 id={titleId} className="text-lg font-semibold">
          부모 노드 고르기
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          <strong className="font-semibold break-words text-fg">{item.title}</strong> 기록이 어느 기록에서 갈라졌는지 고릅니다. 같은 부모를 고른 기록들은 그 부모에서 갈라진 브랜치
          하나에 시간순으로 놓입니다. 고르지 않으면 본줄에 시간순으로 놓입니다.
        </p>
        {stale && (
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">
            전에 고른 부모가 지금 Life Log 에 없거나 이 기록보다 나중 날짜라서 본줄에 그려지고 있습니다. 다시 고르거나 &lsquo;없음&rsquo;으로 저장해 주세요.
          </p>
        )}
        <div className="relative mt-4">
          <label htmlFor={searchId} className="sr-only">
            부모로 고를 기록 찾기
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          <input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목으로 찾기" className={cx(inputClass, "h-11 pl-11 text-sm")} />
        </div>
        <fieldset className="mt-3">
          <legend className="sr-only">부모 노드</legend>
          <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
            <li>
              <label className={optionClass(picked === null)}>
                <input type="radio" name={group} checked={picked === null} onChange={() => setPicked(null)} className="mt-1 accent-accent" />
                <span>
                  <span className="block font-semibold text-fg">없음 (루트)</span>
                  <span className="block text-xs text-fg-subtle">본줄에 시간순으로 놓입니다</span>
                </span>
              </label>
            </li>
            {shown.map((c) => (
              <li key={c.id}>
                <label className={optionClass(picked === c.id)}>
                  <input type="radio" name={group} checked={picked === c.id} onChange={() => setPicked(c.id ?? null)} className="mt-1 accent-accent" />
                  <span className="min-w-0">
                    <span className="block font-semibold break-words text-fg">{c.title}</span>
                    <span className="block text-xs tabular-nums text-fg-subtle">{meta(c)}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="mt-2 text-xs text-fg-subtle">
            {choices.length === 0
              ? "이 기록보다 이른 기록이 없어 부모로 고를 기록이 없습니다."
              : shown.length === 0
                ? "찾는 기록이 없습니다."
                : "이 기록과 같은 날이거나 더 이른 기록만 고를 수 있습니다."}
          </p>
        </fieldset>
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => ref.current?.close()} className={buttonClass("secondary")}>
            취소
          </button>
          <button type="submit" disabled={busy} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
            {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            저장
          </button>
        </div>
      </form>
    </dialog>
  );
}
