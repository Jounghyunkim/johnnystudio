"use client";

import { FileVideo, ImagePlus, LoaderCircle, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type DragEvent, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { loginHref } from "@/lib/auth";
import { useIsClient } from "@/lib/bookmarks";
import { formatBytes } from "@/lib/format";
import { clearRemote, loadRemote, setRemote, useRemote } from "@/lib/store";
import {
  type StoryMeta,
  type StoryUploaded,
  type StoryVideo,
  type YoutubeInfo,
  THUMBNAIL_ACCEPT,
  VIDEO_ACCEPT,
  VIDEO_LIST_HREF,
  VIDEO_LIST_KEY,
  fileStem,
  formatDuration,
  parseVideoCode,
  parseYoutubeId,
  storyApi,
  thumbnailSrc,
  todayLocal,
  videoHref,
  videoKey,
  youtubeThumbnail,
} from "@/lib/story-video";
import { youtubeDate, youtubeFill } from "@/lib/story-youtube";
import { useLocationSearch } from "@/lib/use-location-search";

import { SafeMarkdown } from "../listing/listing-view";
import { Field } from "../showroom/showroom-submit";
import { ErrorBox, Loading, inputClass, panelClass } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";
import { ProgressBar, useOperator } from "./video-ui";

type Upload =
  | { status: "idle" }
  | { status: "uploading"; name: string; ratio: number }
  | { status: "done"; data: StoryUploaded }
  | { status: "error"; message: string };

/** YouTube 에서 영상 정보를 읽는 상태 (ADR-0023). id: 어느 영상의 것인가 */
type Lookup = { status: "idle" } | { status: "loading"; id: string } | { status: "done"; id: string; info: YoutubeInfo } | { status: "error"; id: string; message: string };

/** 마지막으로 자동으로 채운 값. 칸이 비었거나 이 값 그대로일 때만 다시 채운다 (직접 쓴 글을 덮어쓰지 않는다). date null: 자동으로 바꾸지 않는다 */
type AutoFilled = { title: string; description: string; date: string | null };

/** 운영자만 넣고 고친다. 로그인 확인 → 운영자 확인 → 받는 형식(meta) */
function OperatorGate({ next, children }: { next: string; children: (meta: StoryMeta) => ReactNode }) {
  const isClient = useIsClient();
  const operator = useOperator();
  const meta = useRemote<StoryMeta>("story:meta");
  useEffect(() => {
    void loadRemote("story:meta", storyApi.meta);
  }, []);

  if (!isClient || operator === "loading") return <Loading>로그인 상태를 확인하는 중입니다…</Loading>;
  if (operator === "signed-out") {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">로그인이 필요합니다</p>
        <p className="mt-2 text-sm text-fg-muted">영상은 운영자 계정으로 로그인해서 넣고 고칩니다.</p>
        <div className="mt-6">
          <ButtonLink href={loginHref(next)}>로그인</ButtonLink>
        </div>
      </div>
    );
  }
  if (!operator) {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">운영자만 영상을 넣고 고칠 수 있습니다</p>
        <p className="mt-2 text-sm text-fg-muted">
          Story 영상은 JohnnyStudio가 직접 만든 영상을 모으는 곳입니다.{" "}
          <Link href={VIDEO_LIST_HREF} className="underline underline-offset-4">
            영상 목록으로
          </Link>
        </p>
      </div>
    );
  }
  if (!meta || meta.status === "loading") return <Loading />;
  if (meta.status === "error") return <ErrorBox error={meta.error} />;
  return <>{children(meta.data)}</>;
}

/** 영상 파일 고르기·끌어 놓기 → 바로 올린다 (그동안 제목·설명을 쓴다) */
function FileDrop({ meta, upload, onPick, onStop, current }: { meta: StoryMeta; upload: Upload; onPick: (f: File) => void; onStop: () => void; current?: StoryVideo["file"] }) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) onPick(f);
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) onPick(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cx("rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors", dragging ? "border-accent bg-accent/5" : "border-line-strong bg-surface")}
    >
      {upload.status === "uploading" ? (
        <div aria-live="polite" className="mx-auto max-w-sm">
          <p className="font-semibold text-fg">{upload.ratio < 1 ? "올리는 중" : "영상 형식을 확인하는 중"}</p>
          <p className="mt-1 mb-4 break-all text-sm text-fg-muted">{upload.name}</p>
          <ProgressBar ratio={upload.ratio} label="영상 올리기 진행률" />
          <button type="button" onClick={onStop} className={cx(buttonClass("ghost", "sm"), "mt-3")}>
            <X aria-hidden="true" className="size-4" />
            멈추기
          </button>
        </div>
      ) : (
        <>
          <FileVideo aria-hidden="true" className="mx-auto size-8 text-fg-subtle" />
          {upload.status === "done" ? (
            <p className="mt-3 font-semibold text-fg">
              {current ? "새 파일을 올렸습니다 (저장하면 바뀝니다)" : "올렸습니다"}
              <span className="mt-1 block break-all text-sm font-normal text-fg-muted">
                {upload.data.file_name} · {formatBytes(upload.data.size)}
              </span>
            </p>
          ) : current ? (
            <p className="mt-3 font-semibold text-fg">
              지금 파일
              <span className="mt-1 block break-all text-sm font-normal text-fg-muted">
                {current.name} · {formatBytes(current.size)}
              </span>
            </p>
          ) : (
            <p className="mt-3 font-semibold text-fg">영상 파일을 여기에 놓으세요</p>
          )}
          <p className="mt-1 text-sm text-fg-muted">
            {meta.extensions.join(" ")} · {formatBytes(meta.video_max_bytes)}까지. 브라우저에서 바로 재생되는 H.264(MP4)·VP9(WebM)를 권합니다
          </p>
          {upload.status === "error" && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {upload.message}
            </p>
          )}
          <label htmlFor={id} className={cx(buttonClass("secondary"), "mt-5 cursor-pointer focus-within:outline-2 focus-within:outline-accent")}>
            {upload.status === "done" || current ? "다른 파일 고르기" : "파일 고르기"}
            <input id={id} type="file" accept={VIDEO_ACCEPT} onChange={onChange} className="sr-only" />
          </label>
        </>
      )}
    </div>
  );
}

/** YouTube 주소 칸 아래: 읽는 중 · 읽은 정보(썸네일·제목·채널·게시일·길이) · 오류, 그리고 '다시 채우기' */
function YoutubeLookup({ id, lookup, ownCode, onFill }: { id: string; lookup: Lookup; ownCode?: string; onFill: () => void }) {
  const current = lookup.status !== "idle" && lookup.id === id ? lookup : null;
  const info = current?.status === "done" ? current.info : null;
  const published = info ? youtubeDate(info.published_at) : null;
  const facts = info ? [info.channel, published && `${published} 게시`, formatDuration(info.duration)].filter(Boolean) : [];
  const other = info?.existing && info.existing.code !== ownCode ? info.existing : null;
  return (
    <div className="mt-3 flex flex-wrap items-start gap-4 rounded-card border border-line bg-surface p-4">
      <img src={youtubeThumbnail(id)} alt="고른 YouTube 영상의 썸네일" width={480} height={360} className="aspect-video w-40 rounded-lg border border-line object-cover" />
      <div className="min-w-0 flex-1 basis-60 space-y-2 text-sm">
        <div aria-live="polite" className="space-y-2">
          {current?.status === "loading" && (
            <p className="flex items-center gap-2 text-fg-muted">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              YouTube에서 영상 정보를 읽는 중입니다…
            </p>
          )}
          {info && (
            <>
              <p className="font-semibold break-words text-fg">{info.title}</p>
              {facts.length > 0 && <p className="break-words text-fg-muted">{facts.join(" · ")}</p>}
              <p className="text-fg-muted">
                {info.complete
                  ? "YouTube 정보를 읽었습니다. 비어 있는 제목·설명·날짜는 이 정보로 채웁니다. 직접 써 둔 칸은 '다시 채우기'를 눌러야 바뀝니다."
                  : "YouTube 영상 페이지를 읽지 못해 제목과 채널만 읽었습니다. 설명과 날짜는 직접 써 주세요."}
              </p>
              {info.embeddable === false && <p className="text-danger">이 영상은 다른 사이트에서 재생할 수 없게 설정되어 있습니다. 이 사이트에서는 재생되지 않고 YouTube에서만 볼 수 있습니다.</p>}
              {other && (
                <p className="text-danger">
                  이미 넣은 YouTube 영상입니다:{" "}
                  <Link href={videoHref(other.code)} className="underline underline-offset-4">
                    {other.title}
                  </Link>
                </p>
              )}
            </>
          )}
          {current?.status === "error" && (
            <p role="alert" className="text-danger">
              {current.message}
            </p>
          )}
        </div>
        {current?.status !== "loading" && (
          <div>
            <button type="button" onClick={onFill} className={buttonClass("secondary", "sm")}>
              <RefreshCw aria-hidden="true" className="size-4" />
              {info ? "YouTube 정보로 다시 채우기" : current ? "다시 읽기" : "YouTube 정보로 채우기"}
            </button>
            <p className="mt-1 text-xs text-fg-subtle">누르면 제목·설명·날짜를 YouTube 정보로 바꿉니다 (저장하기 전에는 영상에 반영되지 않습니다)</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** 넣기·고치기 양식. video 가 있으면 고치기 (영상 종류는 바꾸지 않는다) */
function VideoForm({ meta, video }: { meta: StoryMeta; video?: StoryVideo }) {
  const router = useRouter();
  const ids = { title: useId(), description: useId(), date: useId(), youtube: useId(), thumb: useId() };
  // 한 번 저장하면 그 영상을 고치는 양식이 된다 (썸네일만 실패해도 다시 넣지 않게)
  const [saved, setSaved] = useState<StoryVideo | undefined>(video);
  const [source, setSource] = useState<StoryVideo["source"]>(video?.source ?? "file");
  const [youtube, setYoutube] = useState(video?.youtube_id ? `https://www.youtube.com/watch?v=${video.youtube_id}` : "");
  const [title, setTitle] = useState(video?.title ?? "");
  const [description, setDescription] = useState(video?.description ?? "");
  const [date, setDate] = useState(video?.date ?? todayLocal());
  const [published, setPublished] = useState(video?.published ?? true);
  const [upload, setUpload] = useState<Upload>({ status: "idle" });
  const [thumb, setThumb] = useState<{ file: File; preview: string } | null>(null);
  const [removeThumb, setRemoveThumb] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [lookup, setLookup] = useState<Lookup>({ status: "idle" });
  // 새 영상의 날짜 칸은 '오늘'로 시작한다: 손대지 않았으면 YouTube 게시일로 바꾼다. 고치는 영상의 날짜는 자동으로 바꾸지 않는다
  const [auto, setAuto] = useState<AutoFilled>({ title: "", description: "", date: video ? null : date });
  const lookupSeq = useRef(0);
  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const yid = parseYoutubeId(youtube);
  const uploading = upload.status === "uploading";

  // 올리는 동안 페이지를 떠나면 묻는다. 양식을 닫으면 올리기를 멈춘다 (서버는 받던 파일을 지운다)
  useEffect(() => {
    if (!uploading) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);
  useEffect(
    () => () => {
      abort.current?.abort();
      if (lookupTimer.current) clearTimeout(lookupTimer.current);
    },
    [],
  );

  /** YouTube 에서 읽은 값을 양식에 넣는다. force 가 아니면 비었거나 지난번에 자동으로 채운 그대로인 칸만 */
  function applyYoutube(info: YoutubeInfo, force: boolean) {
    const fill = youtubeFill(info, meta);
    const open = (current: string, last: string | null) => force || current.trim() === "" || current === last;
    if (fill.title) setTitle((current) => (open(current, auto.title) ? fill.title : current));
    if (fill.description) setDescription((current) => (open(current, auto.description) ? fill.description : current));
    const day = fill.date;
    if (day) setDate((current) => (force || current === auto.date ? day : current));
    setAuto({ title: fill.title, description: fill.description, date: auto.date === null ? null : (day ?? auto.date) });
    if (force) setPreview(false);
  }

  /** API 가 YouTube 에서 영상 정보를 읽어 온다 (ADR-0023). 그사이 다른 주소를 넣었으면 버린다 */
  async function readYoutube(id: string, force: boolean) {
    const seq = ++lookupSeq.current;
    setLookup({ status: "loading", id });
    const r = await storyApi.youtube(id);
    if (lookupSeq.current !== seq) return;
    if (!r.ok) return setLookup({ status: "error", id, message: r.message });
    setLookup({ status: "done", id, info: r.data });
    applyYoutube(r.data, force);
  }

  /** 주소 칸: 영상 ID 가 바뀌면 (잠깐 기다렸다가) 정보를 읽는다 */
  function changeYoutube(value: string) {
    setYoutube(value);
    const id = parseYoutubeId(value);
    if (lookup.status !== "idle" && lookup.id === id) return;
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    lookupSeq.current++; // 읽고 있던 것은 버린다
    if (!id) return setLookup({ status: "idle" });
    setLookup({ status: "loading", id });
    lookupTimer.current = setTimeout(() => void readYoutube(id, false), 400);
  }

  /** '다시 채우기': 이미 읽은 정보가 있으면 그것으로, 없으면 읽어서 제목·설명·날짜를 바꾼다 */
  function fillFromYoutube() {
    if (!yid) return;
    if (lookup.status === "done" && lookup.id === yid) applyYoutube(lookup.info, true);
    else void readYoutube(yid, true);
  }

  async function pick(file: File) {
    const name = file.name.toLowerCase();
    if (!meta.extensions.some((ext) => name.endsWith(ext))) return setUpload({ status: "error", message: `올릴 수 있는 형식은 ${meta.extensions.join(" ")} 입니다.` });
    if (file.size > meta.video_max_bytes) return setUpload({ status: "error", message: `파일이 너무 큽니다. ${formatBytes(meta.video_max_bytes)}까지 올릴 수 있습니다.` });
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    if (!title.trim()) setTitle(fileStem(file.name).slice(0, meta.title_max));
    setUpload({ status: "uploading", name: file.name, ratio: 0 });
    const r = await storyApi.upload(file, (ratio) => abort.current === ctrl && setUpload({ status: "uploading", name: file.name, ratio }), ctrl.signal);
    if (abort.current !== ctrl) return; // 다른 파일을 골랐거나 멈췄다
    abort.current = null;
    setUpload(r.ok ? { status: "done", data: r.data } : { status: "error", message: r.message });
  }

  function stop() {
    abort.current?.abort();
    abort.current = null;
    setUpload({ status: "idle" });
  }

  function pickThumb(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > meta.thumbnail_max_bytes) return setError(`썸네일 그림은 ${formatBytes(meta.thumbnail_max_bytes)}까지 올릴 수 있습니다.`);
    setError(null);
    // 미리 보기는 data: 주소로 (CSP img-src 가 blob: 을 받지 않는다)
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && setThumb({ file, preview: reader.result });
    reader.readAsDataURL(file);
    setRemoveThumb(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError("제목을 입력해 주세요.");
    if (source === "youtube" && !yid) return setError("YouTube 영상 주소를 확인해 주세요 (예: https://www.youtube.com/watch?v=… 또는 https://youtu.be/…).");
    if (source === "file" && uploading) return setError("영상 파일을 다 올린 뒤 저장해 주세요.");
    if (source === "file" && !saved && upload.status !== "done") return setError("영상 파일을 먼저 올려 주세요.");
    setBusy("저장하는 중");
    const fields = { title, description, date, published };
    const newFile = upload.status === "done" ? upload.data.upload_id : undefined;
    // YouTube 영상의 길이는 읽어 온 정보에만 있다 (이 주소의 것일 때만 보낸다)
    const seconds = source === "youtube" && lookup.status === "done" && lookup.id === yid ? lookup.info.duration : null;
    const duration = seconds ? { duration: seconds } : {};
    const r = saved
      ? await storyApi.edit(saved.code, {
          ...fields,
          ...(source === "youtube" && yid !== saved.youtube_id ? { youtube } : {}),
          ...duration,
          ...(newFile ? { upload_id: newFile } : {}),
        })
      : newFile
        ? await storyApi.create({ source: "file", upload_id: newFile, ...fields })
        : await storyApi.create({ source: "youtube", youtube, ...fields, ...duration });
    if (!r.ok) {
      setBusy(null);
      return setError(r.message);
    }
    let result = r.data;
    setSaved(result);
    if (newFile) setUpload({ status: "idle" }); // 이 업로드는 영상에 붙었다
    const failed: string[] = [];
    if (thumb) {
      setBusy("썸네일을 올리는 중");
      const t = await storyApi.uploadThumbnail(result.code, thumb.file);
      if (t.ok) result = t.data;
      else failed.push(`영상은 저장했지만 썸네일을 올리지 못했습니다: ${t.message}`);
    } else if (removeThumb && result.has_thumbnail) {
      const t = await storyApi.deleteThumbnail(result.code);
      if (t.ok) result = t.data;
      else failed.push(`영상은 저장했지만 썸네일을 지우지 못했습니다: ${t.message}`);
    }
    setRemote(videoKey(result.code), result);
    clearRemote(VIDEO_LIST_KEY);
    setBusy(null);
    setSaved(result);
    if (failed.length > 0) return setError(failed.join(" "));
    router.push(videoHref(result.code));
  }

  // 썸네일 칸: 고른 그림 → 저장된 그림 → (YouTube 영상이면) YouTube 썸네일. 주소를 넣는 즉시 보인다
  const ownThumb = saved?.has_thumbnail && !removeThumb ? thumbnailSrc(saved) : null;
  const youtubeThumb = source === "youtube" && yid ? youtubeThumbnail(yid) : null;
  const shownThumb = thumb?.preview ?? ownThumb ?? youtubeThumb;
  const usesYoutubeThumb = !thumb && !ownThumb && youtubeThumb !== null;

  return (
    <form onSubmit={submit} className="space-y-8">
      {!saved ? (
        <fieldset>
          <legend className="text-sm font-semibold text-fg">영상</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["file", "영상 파일 올리기", "이 사이트에서 재생합니다"],
                ["youtube", "YouTube 영상", "주소를 넣으면 제목·설명·날짜를 채웁니다. 재생은 누를 때만 YouTube에서 불러옵니다"],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-card border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
                  source === value ? "border-accent bg-accent/5" : "border-line-strong bg-surface hover:border-fg-subtle",
                )}
              >
                <input type="radio" name="source" value={value} checked={source === value} onChange={() => setSource(value)} className="mt-1 accent-accent" />
                <span>
                  <span className="block font-semibold text-fg">{label}</span>
                  <span className="mt-0.5 block text-sm text-fg-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-fg-muted">
          영상 종류: <span className="font-semibold text-fg">{saved.source === "file" ? "올린 영상 파일" : "YouTube"}</span> (바꾸려면 새로 넣고 이 영상을 지웁니다)
        </p>
      )}

      {source === "file" ? (
        <FileDrop meta={meta} upload={upload} onPick={pick} onStop={stop} current={saved?.file} />
      ) : (
        <Field id={ids.youtube} label="YouTube 주소" hint="watch?v= · youtu.be · shorts · live 주소를 받습니다. 주소를 넣으면 YouTube에서 제목·설명·게시일을 읽어 아래 칸을 채웁니다 (채운 뒤 고칠 수 있습니다)">
          <input
            id={ids.youtube}
            type="url"
            inputMode="url"
            value={youtube}
            onChange={(e) => changeYoutube(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            className={cx(inputClass, "h-12")}
            aria-invalid={youtube.trim() !== "" && !yid}
          />
          {youtube.trim() !== "" &&
            (yid ? (
              <YoutubeLookup id={yid} lookup={lookup} ownCode={saved?.code} onFill={fillFromYoutube} />
            ) : (
              <p className="mt-2 text-sm text-danger">YouTube 영상 주소가 아닙니다.</p>
            ))}
        </Field>
      )}

      <Field id={ids.title} label="제목">
        <input id={ids.title} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={meta.title_max} required className={cx(inputClass, "h-12")} />
      </Field>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor={ids.description} className="block text-sm font-semibold text-fg">
            설명
          </label>
          <div role="group" aria-label="설명 보기" className="inline-flex rounded-full border border-line p-0.5 text-sm">
            {[false, true].map((p) => (
              <button
                key={String(p)}
                type="button"
                aria-pressed={preview === p}
                onClick={() => setPreview(p)}
                className={cx("rounded-full px-3 py-1 font-medium transition-colors", preview === p ? "bg-raised text-fg" : "text-fg-muted hover:text-fg")}
              >
                {p ? "미리보기" : "쓰기"}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2">
          {preview ? (
            <div className={cx(panelClass, "min-h-40")}>{description.trim() ? <SafeMarkdown text={description} /> : <p className="text-sm text-fg-subtle">설명이 비어 있습니다.</p>}</div>
          ) : (
            <textarea
              id={ids.description}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={meta.description_max}
              rows={10}
              className={cx(inputClass, "py-3 leading-relaxed")}
              placeholder={"어떤 영상인지, 어떻게 만들었는지 써 주세요.\n\n## 소제목\n- 목록\n**굵게** · [링크](https://…)"}
            />
          )}
        </div>
        <p className="mt-1 flex justify-between gap-3 text-xs text-fg-subtle">
          <span>Markdown 일부(소제목·목록·굵게·링크·인용)를 씁니다. 줄바꿈은 그대로 보입니다</span>
          <span className="tabular-nums">
            {description.length.toLocaleString()}/{meta.description_max.toLocaleString()}
          </span>
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={ids.date} label="날짜" hint="목록은 이 날짜가 최근인 것부터 보입니다">
          <input id={ids.date} type="date" value={date} onChange={(e) => setDate(e.target.value)} required className={cx(inputClass, "h-12")} />
        </Field>
        <div>
          <p className="text-sm font-semibold text-fg">공개</p>
          <label className="mt-2 flex h-12 cursor-pointer items-center gap-3 text-sm text-fg">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="size-4 accent-accent" />
            모두에게 보이기
          </label>
          <p className="mt-1 text-xs text-fg-subtle">끄면 운영자에게만 보입니다 (비공개)</p>
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-fg">썸네일</p>
        <div className="mt-2 flex flex-wrap items-start gap-4">
          {shownThumb ? (
            <img src={shownThumb} alt={usesYoutubeThumb ? "YouTube 썸네일 미리 보기" : "썸네일 미리 보기"} width={320} height={180} className="aspect-video w-48 rounded-lg border border-line object-cover" />
          ) : (
            <span className="flex aspect-video w-48 items-center justify-center rounded-lg border border-dashed border-line-strong text-fg-subtle">
              <ImagePlus aria-hidden="true" className="size-6" />
            </span>
          )}
          <div className="space-y-2">
            <label htmlFor={ids.thumb} className={cx(buttonClass("secondary", "sm"), "cursor-pointer focus-within:outline-2 focus-within:outline-accent")}>
              그림 고르기
              <input id={ids.thumb} type="file" accept={THUMBNAIL_ACCEPT} onChange={pickThumb} className="sr-only" />
            </label>
            {(thumb || saved?.has_thumbnail) && !removeThumb && (
              <button
                type="button"
                onClick={() => {
                  setThumb(null);
                  setRemoveThumb(Boolean(saved?.has_thumbnail));
                }}
                className={cx(buttonClass("ghost", "sm"), "block")}
              >
                {thumb ? "고른 그림 빼기" : "썸네일 지우기"}
              </button>
            )}
            <p className="max-w-xs text-xs leading-relaxed text-fg-subtle">
              PNG·JPEG·WebP, {formatBytes(meta.thumbnail_max_bytes)}까지 (16:9 권장).{" "}
              {source === "youtube" ? (usesYoutubeThumb ? "지금은 YouTube 썸네일을 씁니다. 그림을 고르면 그것으로 바뀝니다." : "고르지 않으면 YouTube 썸네일을 씁니다.") : "고르지 않아도 저장한 뒤 영상 화면에서 '지금 장면을 썸네일로'로 정할 수 있습니다."}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <button type="submit" disabled={busy !== null || uploading} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {busy ?? (saved ? "저장" : "영상 넣기")}
        </button>
        <ButtonLink href={saved ? videoHref(saved.code) : VIDEO_LIST_HREF} variant="ghost">
          {saved ? "영상 화면으로" : "취소"}
        </ButtonLink>
      </div>
    </form>
  );
}

/** /story/video/new/ */
export function VideoNew() {
  return <OperatorGate next="/story/video/new/">{(meta) => <VideoForm meta={meta} />}</OperatorGate>;
}

/** /story/video/edit/?v=코드 */
export function VideoEdit() {
  const [search] = useLocationSearch();
  const code = parseVideoCode(new URLSearchParams(search).get("v"));
  return <OperatorGate next={`/story/video/edit/${search}`}>{(meta) => (code ? <EditLoader code={code} meta={meta} /> : <NotFound />)}</OperatorGate>;
}

function EditLoader({ code, meta }: { code: string; meta: StoryMeta }) {
  const key = videoKey(code);
  const remote = useRemote<StoryVideo>(key);
  useEffect(() => {
    void loadRemote(key, () => storyApi.video(code));
  }, [key, code]);
  if (!remote || remote.status === "loading") return <Loading />;
  if (remote.status === "error") return remote.error.status === 404 ? <NotFound /> : <ErrorBox error={remote.error} />;
  // 불러온 값으로 양식을 처음 채운다 (key: 다른 영상으로 옮기면 새로)
  return <VideoForm key={code} meta={meta} video={remote.data} />;
}

function NotFound() {
  return (
    <div className={panelClass}>
      <p className="font-semibold text-fg">영상을 찾을 수 없습니다</p>
      <p className="mt-2 text-sm text-fg-muted">
        <Link href={VIDEO_LIST_HREF} className="underline underline-offset-4">
          영상 목록으로
        </Link>
      </p>
    </div>
  );
}
