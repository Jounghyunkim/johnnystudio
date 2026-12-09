"use client";

import { LoaderCircle, Pencil } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, type Remote, type StoreMe, setRemote, storeApi } from "@/lib/store";

import { inputClass } from "./store/store-ui";
import { buttonClass, cx } from "./ui";

/**
 * 표시 이름 보기·바꾸기 (계정 화면의 '계정 정보'와 설정 화면의 '내 계정'이 함께 쓴다, 2026-11-28 사용자 요청으로 이름을 '표시 이름' 하나로).
 * 회원 한 사람에 하나이고 Store·Showroom 의 '올린 사람'·'소개한 사람'으로 공개된다 (store_publishers, /api/store/me).
 * 가입할 때 정하고(ADR-0033), 여기서는 이름만 정하거나 바꾼다 (PATCH. 약관 동의와 따로다: 약관은 앱·서비스를 올리기 전에 PublisherForm 에서 동의한다).
 * me: useRemote<StoreMe>("me") — 불러오기(loadRemote)는 쓰는 화면이 한다
 */
export function DisplayName({ me }: { me: Remote<StoreMe> | undefined }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const ids = { name: useId(), hint: useId() };

  if (!me || me.status === "loading") return <>…</>;
  if (me.status === "error") return <span className="text-fg-muted">불러오지 못했습니다</span>;
  const data = me.data;
  const p = data.publisher;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("display_name") ?? "");
    setBusy(true);
    setError(null);
    const r = await storeApi.renamePublisher(name);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setRemote<StoreMe>("me", { ...data, publisher: r.data.publisher });
    setEditing(false);
    setSaved(true);
  }

  if (!editing) {
    // -my-2: 버튼(36px)이 줄 높이를 늘려 이름 글자가 왼쪽 이름표(dt)보다 내려가지 않게 한다
    return (
      <div className="-my-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          {p ? p.display_name : <span className="text-fg-muted">정하지 않음</span>}
          {p?.blocked && <span className="text-fg-muted"> (이용 제한 중이라 바꿀 수 없습니다)</span>}
        </span>
        {!p?.blocked && (
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setSaved(false);
              setError(null);
            }}
            aria-label={`표시 이름 ${p ? "바꾸기" : "정하기"}`}
            className={buttonClass("ghost", "sm")}
          >
            <Pencil aria-hidden="true" className="size-4" />
            {p ? "바꾸기" : "정하기"}
          </button>
        )}
        {saved && (
          <span role="status" className="basis-full text-xs text-fg-subtle">
            표시 이름을 저장했습니다. 헤더와 앱·서비스 화면에 바로 보입니다.
          </span>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor={ids.name} className="sr-only">
        표시 이름
      </label>
      <input
        id={ids.name}
        name="display_name"
        required
        minLength={DISPLAY_NAME_MIN}
        maxLength={DISPLAY_NAME_MAX}
        defaultValue={p?.display_name ?? ""}
        aria-describedby={ids.hint}
        className={cx(inputClass, "h-10 w-full max-w-xs")}
      />
      <p id={ids.hint} className="text-xs leading-relaxed text-fg-subtle">
        {DISPLAY_NAME_MIN}~{DISPLAY_NAME_MAX}자. 헤더와 계정 화면에 보이고, 앱·서비스를 올리면 &lsquo;올린 사람&rsquo;·&lsquo;소개한 사람&rsquo;으로 공개됩니다. 운영자로 오해할 수 있는 이름은 쓸 수
        없습니다.
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={cx(buttonClass("primary", "sm"), "disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          저장
        </button>
        <button type="button" onClick={() => setEditing(false)} className={buttonClass("ghost", "sm")}>
          취소
        </button>
      </div>
    </form>
  );
}
