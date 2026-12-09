"use client";

import { ImageDown, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useState } from "react";

import { useHandFont } from "@/lib/handwriting-font";
import { randomSeed } from "@/lib/handwriting-jitter";
import { missingChars } from "@/lib/sfnt-cmap";
import { clearRemote, loadRemote, setRemote, useRemote } from "@/lib/store";
import {
  HANDWRITING_HREF,
  POST_LIST_HREF,
  POST_LIST_KEY,
  type StoryPost,
  handDraft,
  handedPostDraft,
  parsePostCode,
  postApi,
  postHref,
  postKey,
  usableFonts,
} from "@/lib/story-post";
import { todayLocal } from "@/lib/story-video";
import { useLocationSearch } from "@/lib/use-location-search";

import { Field } from "../showroom/showroom-submit";
import { ErrorBox, Loading, inputClass, panelClass } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";
import { HandImage } from "./hand-image";
import { HandText } from "./hand-text";
import { StyleFields, type StyleValue, type WritingData, WriterGate, handStyleOf } from "./post-ui";

/** 글에 쓸 서체가 없을 때: 먼저 글꼴 파일을 올린다 */
export function NoFont() {
  return (
    <div className={panelClass}>
      <p className="font-semibold text-fg">먼저 손글씨 글꼴 파일을 올려 주세요</p>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">글은 올려 둔 손글씨 서체로 보입니다. &lsquo;내 손글씨&rsquo;에서 글꼴 파일(TTF · OTF · WOFF2)을 올리면 글을 쓸 수 있습니다.</p>
      <div className="mt-6">
        <ButtonLink href={HANDWRITING_HREF}>내 손글씨로 가기</ButtonLink>
      </div>
    </div>
  );
}

/** 글 쓰기·고치기 양식. 쓰는 동안 아래에 손글씨로 바로 보인다 (서버를 거치지 않는다) */
function PostForm({ meta, fonts: all, post }: WritingData & { post?: StoryPost }) {
  const router = useRouter();
  const ids = { title: useId(), body: useId(), date: useId() };
  const fonts = usableFonts(all);
  // 변환 스튜디오에서 넘겨받은 글 (새 글일 때만). 그린 뒤 비운다
  const [draft] = useState(() => (post ? null : handedPostDraft()));
  useEffect(() => {
    handDraft(null);
  }, []);

  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? draft?.body ?? "");
  const [date, setDate] = useState(post?.date ?? todayLocal());
  const [published, setPublished] = useState(post ? post.published !== false : true);
  const [style, setStyle] = useState<StyleValue>(() => {
    const wanted = post?.font?.code ?? draft?.font;
    return {
      font: fonts.find((f) => f.code === wanted)?.code ?? fonts[0]?.code ?? "",
      paper: post?.paper ?? draft?.paper ?? "lined",
      text_size: post?.text_size ?? draft?.text_size ?? "m",
      jitter: post?.jitter ?? draft?.jitter ?? 1,
      seed: post?.seed ?? randomSeed(),
    };
  });
  const [imaging, setImaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const styleOf = handStyleOf(style, fonts);
  const hand = useHandFont(styleOf.font);
  const missing = hand?.cmap ? missingChars(body, hand.cmap) : [];

  if (fonts.length === 0) return <NoFont />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError("제목을 입력해 주세요.");
    if (!body.trim()) return setError("본문을 입력해 주세요.");
    setBusy(true);
    const fields = { title, body, date, published, ...style };
    const r = post ? await postApi.edit(post.code, fields) : await postApi.create(fields);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setRemote(postKey(r.data.code), r.data);
    clearRemote(POST_LIST_KEY);
    router.push(postHref(r.data.code));
  }

  return (
    <form onSubmit={submit} className="space-y-8">
      <Field id={ids.title} label="제목">
        <input id={ids.title} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={meta.title_max} required className={cx(inputClass, "h-12")} />
      </Field>

      <div>
        <label htmlFor={ids.body} className="block text-sm font-semibold text-fg">
          본문
        </label>
        <textarea
          id={ids.body}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={meta.body_max}
          rows={10}
          required
          className={cx(inputClass, "mt-2 py-3 leading-relaxed")}
          placeholder="손글씨로 보일 글을 쓰세요. 줄바꿈은 그대로 보입니다."
        />
        <p className="mt-1 flex justify-between gap-3 text-xs text-fg-subtle">
          <span>글자만 씁니다 (서식 없음). 줄바꿈과 빈 줄은 그대로 보입니다</span>
          <span className="tabular-nums">
            {body.length.toLocaleString()}/{meta.body_max.toLocaleString()}
          </span>
        </p>
        {missing.length > 0 && (
          <p role="status" className="mt-2 text-sm leading-relaxed text-fg-muted">
            이 서체에 없는 글자가 있습니다 (그 글자는 보통 글씨로 보입니다): <span className="font-semibold text-fg">{missing.join(" ")}</span>
          </p>
        )}
      </div>

      <StyleFields meta={meta} fonts={fonts} value={style} onChange={(patch) => setStyle((s) => ({ ...s, ...patch }))} />

      <section aria-label="미리 보기" className="space-y-3">
        <p className="text-sm font-semibold text-fg">미리 보기</p>
        {body.trim() ? <HandText text={body} styleOf={styleOf} hand={hand} /> : <p className="rounded-card border border-dashed border-line-strong px-5 py-8 text-center text-sm text-fg-subtle">본문을 쓰면 여기에 손글씨로 보입니다.</p>}
        {body.trim() && (
          <button type="button" aria-expanded={imaging} onClick={() => setImaging(!imaging)} className={buttonClass("ghost", "sm")}>
            <ImageDown aria-hidden="true" className="size-4" />
            이미지로 저장
          </button>
        )}
        {imaging && body.trim() && (
          <div className={panelClass}>
            <HandImage text={body} title={title} styleOf={styleOf} hand={hand} />
          </div>
        )}
      </section>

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
          <p className="mt-1 text-xs text-fg-subtle">끄면 운영자에게만 보입니다 (비공개). 공개한 글의 손글씨 글꼴 파일은 누구나 내려받을 수 있습니다</p>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <button type="submit" disabled={busy} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {busy ? "저장하는 중" : post ? "저장" : "글 올리기"}
        </button>
        <ButtonLink href={post ? postHref(post.code) : POST_LIST_HREF} variant="ghost">
          {post ? "글 화면으로" : "취소"}
        </ButtonLink>
      </div>
    </form>
  );
}

/** /story/article/new/ */
export function PostNew() {
  return <WriterGate next="/story/article/new/">{(data) => <PostForm {...data} />}</WriterGate>;
}

/** /story/article/edit/?p=코드 */
export function PostEdit() {
  const [search] = useLocationSearch();
  const code = parsePostCode(new URLSearchParams(search).get("p"));
  return <WriterGate next={`/story/article/edit/${search}`}>{(data) => (code ? <EditLoader code={code} data={data} /> : <NotFound />)}</WriterGate>;
}

function EditLoader({ code, data }: { code: string; data: WritingData }) {
  const key = postKey(code);
  const remote = useRemote<StoryPost>(key);
  useEffect(() => {
    void loadRemote(key, () => postApi.post(code));
  }, [key, code]);
  if (!remote || remote.status === "loading") return <Loading />;
  if (remote.status === "error") return remote.error.status === 404 ? <NotFound /> : <ErrorBox error={remote.error} />;
  // 목록에서 온 값에는 본문이 없다 (앞부분만). 본문까지 받은 뒤에 양식을 채운다
  if (remote.data.body === undefined) return <Loading />;
  return <PostForm key={code} {...data} post={remote.data} />;
}

function NotFound() {
  return (
    <div className={panelClass}>
      <p className="font-semibold text-fg">글을 찾을 수 없습니다</p>
      <p className="mt-2 text-sm text-fg-muted">
        <Link href={POST_LIST_HREF} className="underline underline-offset-4">
          글 목록으로
        </Link>
      </p>
    </div>
  );
}
