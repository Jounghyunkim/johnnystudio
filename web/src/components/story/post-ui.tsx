"use client";

import { LoaderCircle, PenLine, Plus, Shuffle } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { loginHref } from "@/lib/auth";
import { useIsClient } from "@/lib/bookmarks";
import type { Paper, TextSize } from "@/lib/handwriting-canvas";
import { randomSeed } from "@/lib/handwriting-jitter";
import { loadRemote, useRemote } from "@/lib/store";
import {
  FONT_LIST_KEY,
  HANDWRITING_HREF,
  JITTER_LABELS,
  PAPER_LABELS,
  POST_LIST_HREF,
  POST_META_KEY,
  POST_NEW_HREF,
  type PostMeta,
  SIZE_LABELS,
  type StoryFont,
  type StoryPost,
  postApi,
} from "@/lib/story-post";

import { ErrorBox, Loading, dialogClass, inputClass, panelClass } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";
import type { HandStyle } from "./hand-text";
import { useOperator } from "./video-ui";

/*
 * Story 글 화면 공통 조각 (ADR-0024). 운영자 여부는 로그인한 사람에게만 /api/store/me 가 알려 준다 (빌드된 HTML 에는 없다).
 * 숨기는 것은 편의일 뿐이고, 넣고 고치는 권한은 API 가 판단한다.
 */

/** 목록 머리글의 '글 쓰기'·'내 손글씨' (운영자에게만) */
export function PostAdminButtons() {
  if (useOperator() !== true) return null;
  return (
    <>
      <ButtonLink href={POST_NEW_HREF}>
        <Plus aria-hidden="true" className="size-4" />글 쓰기
      </ButtonLink>
      <ButtonLink href={HANDWRITING_HREF} variant="secondary">
        <PenLine aria-hidden="true" className="size-4" />내 손글씨
      </ButtonLink>
    </>
  );
}

export type WritingData = { meta: PostMeta; fonts: StoryFont[] };

/** 운영자만 쓰는 화면: 로그인 확인 → 운영자 확인 → 한도(meta)와 서체 목록 */
export function WriterGate({ next, children }: { next: string; children: (data: WritingData) => ReactNode }) {
  const isClient = useIsClient();
  const operator = useOperator();
  const meta = useRemote<PostMeta>(POST_META_KEY);
  const fonts = useRemote<{ fonts: StoryFont[] }>(operator === true ? FONT_LIST_KEY : null);
  useEffect(() => {
    void loadRemote(POST_META_KEY, postApi.meta);
  }, []);
  useEffect(() => {
    if (operator === true) void loadRemote(FONT_LIST_KEY, postApi.fonts);
  }, [operator]);

  if (!isClient || operator === "loading") return <Loading>로그인 상태를 확인하는 중입니다…</Loading>;
  if (operator === "signed-out") {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">로그인이 필요합니다</p>
        <p className="mt-2 text-sm text-fg-muted">글과 손글씨 서체는 운영자 계정으로 로그인해서 넣고 고칩니다.</p>
        <div className="mt-6">
          <ButtonLink href={loginHref(next)}>로그인</ButtonLink>
        </div>
      </div>
    );
  }
  if (!operator) {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">운영자만 글을 쓰고 고칠 수 있습니다</p>
        <p className="mt-2 text-sm text-fg-muted">
          Story 글은 JohnnyStudio가 직접 쓴 글을 모으는 곳입니다.{" "}
          <Link href={POST_LIST_HREF} className="underline underline-offset-4">
            글 목록으로
          </Link>
        </p>
      </div>
    );
  }
  if (!meta || meta.status === "loading" || !fonts || fonts.status === "loading") return <Loading />;
  if (meta.status === "error") return <ErrorBox error={meta.error} />;
  if (fonts.status === "error") return <ErrorBox error={fonts.error} title="서체 목록을 불러오지 못했습니다" />;
  return <>{children({ meta: meta.data, fonts: fonts.data.fonts })}</>;
}

/** 글 지우기 (운영자). 끝나면 onDone 으로 화면을 옮긴다 */
export function PostDeleteDialog({ post, onDone, onClose }: { post: Pick<StoryPost, "code" | "title">; onDone: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    const r = await postApi.remove(post.code);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    ref.current?.close();
    onDone();
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="post-delete-title" className={dialogClass}>
      <h2 id="post-delete-title" className="text-lg font-semibold">
        글을 지울까요?
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        <strong className="font-semibold text-fg">{post.title}</strong>이(가) 바로 지워지고 되돌릴 수 없습니다. 잠시 내리기만 하려면 &lsquo;비공개로&rsquo;를 쓰세요.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus onClick={() => ref.current?.close()} className={buttonClass("secondary")}>
          취소
        </button>
        <button type="button" disabled={busy} onClick={run} className={cx(buttonClass("primary"), "bg-danger text-danger-ink hover:bg-danger/90 disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          지우기
        </button>
      </div>
    </dialog>
  );
}

/** 여러 값 중 하나를 고르는 버튼 줄 (지금 값은 aria-pressed) */
export function Choice<T extends string | number>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="text-sm font-semibold text-fg">{label}</p>
      <div role="group" aria-label={label} className="mt-2 inline-flex flex-wrap rounded-full border border-line p-0.5 text-sm">
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={cx("rounded-full px-3.5 py-1.5 font-medium transition-colors", value === v ? "bg-raised text-fg" : "text-fg-muted hover:text-fg")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export type StyleValue = { font: string; paper: Paper; text_size: TextSize; jitter: number; seed: number };

/** 서체·종이·글자 크기·흔들림 고르기 (글 쓰기와 변환 스튜디오가 함께 쓴다) */
export function StyleFields({ meta, fonts, value, onChange }: { meta: PostMeta; fonts: readonly StoryFont[]; value: StyleValue; onChange: (patch: Partial<StyleValue>) => void }) {
  const id = useId();
  const jitters = JITTER_LABELS.slice(0, meta.jitter_max + 1).map((text, i) => [i, text] as const);
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold text-fg">
          서체
        </label>
        <select id={id} value={value.font} onChange={(e) => onChange({ font: e.target.value })} className={cx(inputClass, "mt-2 h-11")}>
          {fonts.map((f) => (
            <option key={f.code} value={f.code}>
              {f.name}
              {f.is_default ? " (기본)" : ""}
            </option>
          ))}
        </select>
      </div>
      <Choice label="종이" options={meta.papers.map((p) => [p, PAPER_LABELS[p]] as const)} value={value.paper} onChange={(paper) => onChange({ paper })} />
      <Choice label="글자 크기" options={meta.text_sizes.map((s) => [s, SIZE_LABELS[s]] as const)} value={value.text_size} onChange={(text_size) => onChange({ text_size })} />
      <div>
        <Choice label="글자 흔들림" options={jitters} value={value.jitter} onChange={(jitter) => onChange({ jitter })} />
        {value.jitter > 0 && (
          <button type="button" onClick={() => onChange({ seed: randomSeed() })} className={cx(buttonClass("ghost", "sm"), "mt-2")}>
            <Shuffle aria-hidden="true" className="size-4" />
            다시 흔들기
          </button>
        )}
      </div>
    </div>
  );
}

/** 고른 값으로 HandText·HandImage 에 줄 모양을 만든다 */
export function handStyleOf(value: StyleValue, fonts: readonly StoryFont[]): HandStyle {
  return { font: fonts.find((f) => f.code === value.font) ?? null, paper: value.paper, text_size: value.text_size, jitter: value.jitter, seed: value.seed };
}
