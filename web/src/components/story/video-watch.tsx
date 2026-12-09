"use client";

import { ArrowUpRight, Camera, Eye, EyeOff, LoaderCircle, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useIsClient } from "@/lib/bookmarks";
import { formatDate } from "@/lib/format";
import { LIBRARY_CRUMB } from "@/lib/nav";
import { clearRemote, loadRemote, setRemote, useRemote } from "@/lib/store";
import {
  type StoryVideo,
  type StoryVideoList,
  VIDEO_LIST_HREF,
  VIDEO_LIST_KEY,
  formatDuration,
  parseVideoCode,
  storyApi,
  thumbnailSrc,
  videoEditHref,
  videoFileSrc,
  videoHref,
  videoKey,
} from "@/lib/story-video";
import { useLocationSearch } from "@/lib/use-location-search";

import { CopyButton } from "../copy-button";
import { SafeMarkdown } from "../listing/listing-view";
import { ErrorBox, Loading, Pill, panelClass } from "../store/store-ui";
import { Breadcrumb, ButtonLink, buttonClass, cx } from "../ui";
import { YouTubeLite } from "../viewers/youtube-lite";
import { VideoCard } from "./video-browser";
import { VideoAddButton, VideoDeleteDialog } from "./video-ui";

/** 재생 중인 장면을 그림(JPEG)으로. 같은 출처의 영상이라 캔버스가 막히지 않는다. 긴 변 1280px */
function captureFrame(video: HTMLVideoElement): Promise<Blob | null> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return Promise.resolve(null);
  const scale = Math.min(1, 1280 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
}

/** 이 사이트에 올린 영상 파일. 운영자에게는 '지금 장면을 썸네일로' (영상 길이를 서버가 못 읽었으면 재생기가 읽은 값을 알려 준다) */
function FilePlayer({ video, admin, onChange }: { video: StoryVideo; admin: boolean; onChange: (v: StoryVideo) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const reported = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const poster = thumbnailSrc(video) ?? undefined;

  async function capture() {
    const el = ref.current;
    if (!el) return;
    setBusy(true);
    setMessage(null);
    const blob = await captureFrame(el);
    if (!blob) {
      setBusy(false);
      return setMessage({ ok: false, text: "장면을 읽지 못했습니다. 영상을 조금 재생한 뒤 다시 눌러 주세요." });
    }
    const r = await storyApi.uploadThumbnail(video.code, blob);
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.message });
    onChange(r.data);
    setMessage({ ok: true, text: `${formatDuration(el.currentTime) || "0:00"} 장면을 썸네일로 정했습니다.` });
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-card border border-line bg-black">
        {/* 썸네일을 바꾸면 poster 만 바뀐다 (재생 위치는 그대로) */}
        <video
          ref={ref}
          src={videoFileSrc(video.code)}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            const seconds = e.currentTarget.duration;
            if (!admin || video.duration || reported.current || !Number.isFinite(seconds) || seconds < 1) return;
            reported.current = true;
            void storyApi.edit(video.code, { duration: Math.round(seconds) }).then((r) => r.ok && onChange(r.data));
          }}
          className="aspect-video w-full"
        >
          <a href={videoFileSrc(video.code)}>영상 파일 열기</a>
        </video>
      </div>
      {admin && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={capture} disabled={busy} className={cx(buttonClass("secondary", "sm"), "disabled:opacity-60")}>
            {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Camera aria-hidden="true" className="size-4" />}
            지금 장면을 썸네일로
          </button>
          <p role="status" className={cx("text-sm", message?.ok === false ? "text-danger" : "text-fg-subtle")}>
            {message?.text ?? "원하는 장면에서 멈추고 누르세요. 운영자에게만 보입니다."}
          </p>
        </div>
      )}
    </div>
  );
}

function AdminBar({ video, onChange }: { video: StoryVideo; onChange: (v: StoryVideo) => void }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const published = video.published !== false;

  async function toggle() {
    setBusy(true);
    setError(null);
    const r = await storyApi.edit(video.code, { published: !published });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onChange(r.data);
  }

  return (
    <div className={cx(panelClass, "space-y-3")}>
      <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span className="font-semibold text-fg">운영자</span>
        {published ? <Pill tone="ok">공개</Pill> : <Pill tone="warn">비공개 (운영자에게만 보입니다)</Pill>}
        {video.file && <span className="break-all text-fg-subtle">{video.file.name}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={videoEditHref(video.code)} variant="secondary" size="sm">
          <Pencil aria-hidden="true" className="size-4" />
          편집
        </ButtonLink>
        <button type="button" onClick={toggle} disabled={busy} className={cx(buttonClass("secondary", "sm"), "disabled:opacity-60")}>
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : published ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
          {published ? "비공개로" : "공개하기"}
        </button>
        <button type="button" onClick={() => setDeleting(true)} className={buttonClass("danger", "sm")}>
          <Trash2 aria-hidden="true" className="size-4" />
          지우기
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {deleting && (
        <VideoDeleteDialog
          video={video}
          onClose={() => setDeleting(false)}
          onDone={() => {
            clearRemote(VIDEO_LIST_KEY);
            clearRemote(videoKey(video.code));
            router.push(VIDEO_LIST_HREF);
          }}
        />
      )}
    </div>
  );
}

/** /story/video/watch/?v=코드: 영상 하나 (재생기 · 제목 · 설명 · 다른 영상) */
export function VideoWatch() {
  const [search] = useLocationSearch();
  const isClient = useIsClient();
  const code = parseVideoCode(new URLSearchParams(search).get("v"));
  const remote = useRemote<StoryVideo>(code ? videoKey(code) : null);
  const list = useRemote<StoryVideoList>(VIDEO_LIST_KEY);

  useEffect(() => {
    if (code) void loadRemote(videoKey(code), () => storyApi.video(code));
  }, [code]);
  useEffect(() => {
    void loadRemote(VIDEO_LIST_KEY, storyApi.list);
  }, []);

  // 현재 위치 줄의 오른쪽 끝에 '영상 넣기' (운영자에게만 보인다). 제목이 길어 줄이 바뀌어도 오른쪽에 둔다
  const crumbs = (title: string) => (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <Breadcrumb items={[LIBRARY_CRUMB, { label: "영상", href: VIDEO_LIST_HREF }, { label: title }]} className="min-w-0" />
      <VideoAddButton size="sm" className="ml-auto" />
    </div>
  );

  if (!isClient) return <Loading />;
  if (!code || remote?.status === "error") {
    if (remote?.status === "error" && remote.error.status !== 404) return <ErrorBox error={remote.error} />;
    return (
      <>
        {crumbs("찾을 수 없음")}
        <div className={panelClass}>
          <h1 className="text-xl font-semibold text-fg">영상을 찾을 수 없습니다</h1>
          <p className="mt-2 text-sm text-fg-muted">
            지워졌거나 아직 공개되지 않은 영상입니다.{" "}
            <Link href={VIDEO_LIST_HREF} className="underline underline-offset-4">
              영상 목록으로
            </Link>
          </p>
        </div>
      </>
    );
  }
  if (!remote || remote.status === "loading") return <Loading />;

  const v = remote.data;
  const admin = v.published !== undefined;
  const update = (next: StoryVideo) => {
    setRemote(videoKey(next.code), next);
    clearRemote(VIDEO_LIST_KEY);
    void loadRemote(VIDEO_LIST_KEY, storyApi.list);
  };
  const others = list?.status === "ready" ? list.data.videos.filter((o) => o.code !== v.code).slice(0, 6) : [];
  const duration = formatDuration(v.duration);

  return (
    <div className="space-y-8">
      {crumbs(v.title)}
      {v.source === "youtube" ? <YouTubeLite id={v.youtube_id ?? undefined} title={v.title} /> : <FilePlayer video={v} admin={admin} onChange={update} />}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">{v.title}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-subtle">
            <time dateTime={v.date}>{formatDate(v.date)}</time>
            {duration && <span>· {duration}</span>}
            {v.source === "youtube" && v.youtube_id && (
              <a href={`https://www.youtube.com/watch?v=${v.youtube_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-fg">
                · YouTube에서 보기
                <ArrowUpRight aria-hidden="true" className="size-3.5" />
                <span className="sr-only">(새 탭에서 열림)</span>
              </a>
            )}
          </p>
          {v.description ? (
            <SafeMarkdown text={v.description} className="mt-6" />
          ) : (
            <p className="mt-6 text-sm text-fg-subtle">{admin ? "아직 설명이 없습니다. '편집'에서 쓰세요." : "설명이 없습니다."}</p>
          )}
        </article>
        <aside className="space-y-4">
          {admin && <AdminBar video={v} onChange={update} />}
          <div className="flex flex-wrap gap-2">
            <CopyButton value={`${window.location.origin}${videoHref(v.code)}`} label="링크 복사" />
            <ButtonLink href={VIDEO_LIST_HREF} variant="ghost" size="sm">
              영상 목록
            </ButtonLink>
          </div>
        </aside>
      </div>

      {others.length > 0 && (
        <section aria-labelledby="other-videos" className="border-t border-line pt-8">
          <h2 id="other-videos" className="mb-5 text-lg font-semibold text-fg">
            다른 영상
          </h2>
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <VideoCard key={o.code} video={o} compact />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
