"use client";

import { Film, LoaderCircle, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useSession } from "@/lib/auth";
import { type StoreMe, loadRemote, storeApi, useRemote } from "@/lib/store";
import { type StoryVideo, VIDEO_NEW_HREF, formatDuration, storyApi, thumbnailSrc } from "@/lib/story-video";

import { dialogClass } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";

/*
 * Story 영상 화면 공통 조각 (ADR-0021). 운영자 여부는 로그인한 사람에게만 /api/store/me 가 알려 준다 (빌드된 HTML 에는 없다).
 * 숨기는 것은 편의일 뿐이고, 넣고 고치는 권한은 API 가 판단한다.
 */

/** 운영자인가: 모르는 동안(로그인 확인·불러오는 중)은 "loading" */
export function useOperator(): "loading" | "signed-out" | boolean {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const me = useRemote<StoreMe>(signedIn ? "me" : null);
  useEffect(() => {
    if (signedIn) void loadRemote("me", storeApi.me);
  }, [signedIn]);
  if (session.status === "loading") return "loading";
  if (session.status !== "signed-in") return "signed-out";
  if (!me || me.status === "loading") return "loading";
  return me.status === "ready" && me.data.admin;
}

/** 목록 머리글과 영상 화면 오른쪽 위의 '영상 넣기' (운영자에게만) */
export function VideoAddButton({ size, className }: { size?: "md" | "sm"; className?: string }) {
  if (useOperator() !== true) return null;
  return (
    <ButtonLink href={VIDEO_NEW_HREF} size={size} className={className}>
      <Plus aria-hidden="true" className="size-4" />
      영상 넣기
    </ButtonLink>
  );
}

/** 16:9 썸네일. 그림이 없으면 필름 모양, 길이를 알면 오른쪽 아래에 (그림 위의 작은 글자는 바탕 토큰을 반쯤 비치게 깔아 두 테마에서 읽힌다) */
export function VideoThumb({ video, className }: { video: StoryVideo; className?: string }) {
  const src = thumbnailSrc(video);
  const duration = formatDuration(video.duration);
  return (
    <div className={cx("relative aspect-video overflow-hidden bg-raised", className)}>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center text-fg-subtle">
          <Film aria-hidden="true" className="size-10" />
        </span>
      )}
      {duration && (
        <span className="absolute right-2 bottom-2 rounded-md bg-canvas/85 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-fg">
          <span className="sr-only">길이 </span>
          {duration}
        </span>
      )}
      {video.source === "youtube" && (
        <span className="absolute top-2 left-2 rounded-md bg-canvas/85 px-1.5 py-0.5 text-xs font-semibold text-fg">YouTube</span>
      )}
    </div>
  );
}

/** 영상 지우기 (운영자). 끝나면 onDone 으로 화면을 옮긴다 */
export function VideoDeleteDialog({ video, onDone, onClose }: { video: Pick<StoryVideo, "code" | "title" | "source">; onDone: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    const r = await storyApi.remove(video.code);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    ref.current?.close();
    onDone();
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="video-delete-title" className={dialogClass}>
      <h2 id="video-delete-title" className="text-lg font-semibold">
        영상을 지울까요?
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        <strong className="font-semibold text-fg">{video.title}</strong>
        {video.source === "file"
          ? "의 영상 파일·썸네일·설명이 바로 지워지고 되돌릴 수 없습니다."
          : "의 설명·썸네일이 바로 지워지고 되돌릴 수 없습니다. YouTube 의 영상은 그대로입니다."}{" "}
        잠시 내리기만 하려면 &lsquo;비공개로&rsquo;를 쓰세요.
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

/** 올리는 진행 막대 (10% 단위 폭: 인라인 스타일을 쓰지 않는다) */
const PROGRESS = ["w-0", "w-1/10", "w-2/10", "w-3/10", "w-4/10", "w-5/10", "w-6/10", "w-7/10", "w-8/10", "w-9/10", "w-full"];

export function ProgressBar({ ratio, label }: { ratio: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-raised">
        <progress value={pct} max={100} aria-label={label} className="sr-only">
          {pct}%
        </progress>
        <div aria-hidden="true" className={cx("h-full rounded-full bg-accent transition-[width]", PROGRESS[Math.min(10, Math.floor(pct / 10))])} />
      </div>
      <p className="mt-1.5 text-xs tabular-nums text-fg-subtle">{pct}%</p>
    </div>
  );
}
