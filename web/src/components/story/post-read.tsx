"use client";

import { Eye, EyeOff, ImageDown, LoaderCircle, Pencil, Trash2, Type } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useIsClient } from "@/lib/bookmarks";
import { formatDate } from "@/lib/format";
import { useHandFont } from "@/lib/handwriting-font";
import { LIBRARY_CRUMB } from "@/lib/nav";
import { clearRemote, loadRemote, setRemote, useRemote } from "@/lib/store";
import { POST_LIST_HREF, POST_LIST_KEY, type StoryPost, type StoryPostList, parsePostCode, postApi, postEditHref, postHref, postKey } from "@/lib/story-post";
import { useLocationSearch } from "@/lib/use-location-search";

import { CopyButton } from "../copy-button";
import { ErrorBox, Loading, Pill, panelClass } from "../store/store-ui";
import { Breadcrumb, ButtonLink, buttonClass, cx } from "../ui";
import { HandImage } from "./hand-image";
import { HandText } from "./hand-text";
import { PostCard } from "./post-browser";
import { PostDeleteDialog } from "./post-ui";

function AdminBar({ post, onChange }: { post: StoryPost; onChange: (p: StoryPost) => void }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const published = post.published !== false;

  async function toggle() {
    setBusy(true);
    setError(null);
    const r = await postApi.edit(post.code, { published: !published });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onChange(r.data);
  }

  return (
    <div className={cx(panelClass, "space-y-3")}>
      <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span className="font-semibold text-fg">운영자</span>
        {published ? <Pill tone="ok">공개</Pill> : <Pill tone="warn">비공개 (운영자에게만 보입니다)</Pill>}
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={postEditHref(post.code)} variant="secondary" size="sm">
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
        <PostDeleteDialog
          post={post}
          onClose={() => setDeleting(false)}
          onDone={() => {
            clearRemote(POST_LIST_KEY);
            clearRemote(postKey(post.code));
            router.push(POST_LIST_HREF);
          }}
        />
      )}
    </div>
  );
}

/** 손글씨 글 본문 + 보기 전환(보통 글씨) + 그림으로 저장 */
function PostBody({ post }: { post: StoryPost }) {
  const [plain, setPlain] = useState(false);
  const [saving, setSaving] = useState(false);
  const hand = useHandFont(post.font);
  const text = post.body ?? post.excerpt;
  const styleOf = { font: post.font, paper: post.paper, text_size: post.text_size, jitter: post.jitter, seed: post.seed };

  return (
    <div className="space-y-4">
      <HandText text={text} styleOf={styleOf} plain={plain} hand={hand} />
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={plain} onClick={() => setPlain(!plain)} className={buttonClass("secondary", "sm")}>
          <Type aria-hidden="true" className="size-4" />
          보통 글씨로 보기
        </button>
        <button type="button" aria-expanded={saving} onClick={() => setSaving(!saving)} className={buttonClass("secondary", "sm")}>
          <ImageDown aria-hidden="true" className="size-4" />
          이미지로 저장
        </button>
      </div>
      {saving && (
        <section aria-label="이미지로 저장" className={panelClass}>
          <HandImage text={text} title={post.title} styleOf={styleOf} hand={hand} />
        </section>
      )}
    </div>
  );
}

/** /story/article/read/?p=코드: 글 하나 (손글씨 본문 · 다른 글) */
export function PostRead() {
  const [search] = useLocationSearch();
  const isClient = useIsClient();
  const code = parsePostCode(new URLSearchParams(search).get("p"));
  const remote = useRemote<StoryPost>(code ? postKey(code) : null);
  const list = useRemote<StoryPostList>(POST_LIST_KEY);

  useEffect(() => {
    if (code) void loadRemote(postKey(code), () => postApi.post(code));
  }, [code]);
  useEffect(() => {
    void loadRemote(POST_LIST_KEY, postApi.list);
  }, []);

  const crumbs = (title: string) => <Breadcrumb items={[LIBRARY_CRUMB, { label: "글", href: POST_LIST_HREF }, { label: title }]} className="mb-8" />;

  if (!isClient) return <Loading />;
  if (!code || remote?.status === "error") {
    if (remote?.status === "error" && remote.error.status !== 404) return <ErrorBox error={remote.error} />;
    return (
      <>
        {crumbs("찾을 수 없음")}
        <div className={panelClass}>
          <h1 className="text-xl font-semibold text-fg">글을 찾을 수 없습니다</h1>
          <p className="mt-2 text-sm text-fg-muted">
            지워졌거나 아직 공개되지 않은 글입니다.{" "}
            <Link href={POST_LIST_HREF} className="underline underline-offset-4">
              글 목록으로
            </Link>
          </p>
        </div>
      </>
    );
  }
  if (!remote || remote.status === "loading") return <Loading />;

  const post = remote.data;
  const admin = post.published !== undefined;
  const update = (next: StoryPost) => {
    setRemote(postKey(next.code), next);
    clearRemote(POST_LIST_KEY);
    void loadRemote(POST_LIST_KEY, postApi.list);
  };
  const others = list?.status === "ready" ? list.data.posts.filter((o) => o.code !== post.code).slice(0, 3) : [];

  return (
    <div className="space-y-8">
      {crumbs(post.title)}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">{post.title}</h1>
          <p className="mt-3 mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-subtle">
            <time dateTime={post.date}>{formatDate(post.date)}</time>
            {post.font && <span>· 서체 {post.font.name}</span>}
          </p>
          {/* key: 다른 글로 옮기면 보기 전환을 처음으로 */}
          <PostBody key={post.code} post={post} />
        </article>
        <aside className="space-y-4">
          {admin && <AdminBar post={post} onChange={update} />}
          <div className="flex flex-wrap gap-2">
            <CopyButton value={`${window.location.origin}${postHref(post.code)}`} label="링크 복사" />
            <ButtonLink href={POST_LIST_HREF} variant="ghost" size="sm">
              글 목록
            </ButtonLink>
          </div>
        </aside>
      </div>

      {others.length > 0 && (
        <section aria-labelledby="other-posts" className="border-t border-line pt-8">
          <h2 id="other-posts" className="mb-5 text-lg font-semibold text-fg">
            다른 글
          </h2>
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <PostCard key={o.code} post={o} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
