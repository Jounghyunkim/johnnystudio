"use client";

import { NotebookPen, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { useIsClient } from "@/lib/bookmarks";
import { formatDate } from "@/lib/format";
import { HISTORY_NAV } from "@/lib/nav";
import { loadRemote, useRemote } from "@/lib/store";
import { HANDWRITING_HREF, POST_LIST_KEY, POST_NEW_HREF, type StoryPost, type StoryPostList, countPublishedPosts, postApi, postHref } from "@/lib/story-post";

import { ErrorBox, Loading, Pill } from "../store/store-ui";
import { ButtonLink } from "../ui";
import { HandText } from "./hand-text";

/** 글 카드: 손글씨로 쓴 앞부분 · 제목 · 날짜 (누르면 글 화면). 카드에서는 글자를 흔들지 않고, 종이 높이를 맞춘다 (작은 글자 4줄) */
export function PostCard({ post }: { post: StoryPost }) {
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-line-strong hover:bg-raised has-[.card-link:focus-visible]:outline-2 has-[.card-link:focus-visible]:outline-offset-2 has-[.card-link:focus-visible]:outline-accent">
      <div className="p-3 pb-0">
        <HandText text={post.excerpt} styleOf={{ font: post.font, paper: post.paper, text_size: "s", jitter: 0, seed: post.seed }} clamp="line-clamp-4" className="h-52 overflow-hidden p-5" />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-semibold text-fg">
          {/* 카드 전체를 누를 수 있게 링크를 카드 위로 넓힌다 (AssetCard 와 같다) */}
          <Link href={postHref(post.code)} className="card-link outline-none after:absolute after:inset-0 after:content-['']">
            {post.title}
          </Link>
        </h3>
        <p className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-fg-subtle">
          <time dateTime={post.date}>{formatDate(post.date)}</time>
          <span>· {post.length.toLocaleString()}자</span>
          {post.published === false && <Pill tone="warn">비공개</Pill>}
        </p>
      </div>
    </li>
  );
}

/** /story/article/ 의 글 목록 (API 에서 읽는다, ADR-0024). 운영자에게는 비공개 글도 보인다 */
export function PostBrowser() {
  const isClient = useIsClient();
  const list = useRemote<StoryPostList>(POST_LIST_KEY);

  useEffect(() => {
    void loadRemote(POST_LIST_KEY, postApi.list);
  }, []);

  if (!isClient || !list || list.status === "loading") return <Loading />;
  if (list.status === "error") return <ErrorBox error={list.error} title="글 목록을 불러오지 못했습니다" />;
  const { posts, admin } = list.data;

  if (posts.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
        <NotebookPen aria-hidden="true" className="mx-auto size-8 text-fg-subtle" />
        {admin ? (
          <>
            <p className="mt-4 font-semibold text-fg">아직 쓴 글이 없습니다</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">&lsquo;내 손글씨&rsquo;에서 손글씨 글꼴 파일을 올린 뒤 글을 쓰면, 그 손글씨로 보입니다.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href={POST_NEW_HREF}>
                <Plus aria-hidden="true" className="size-4" />첫 글 쓰기
              </ButtonLink>
              <ButtonLink href={HANDWRITING_HREF} variant="secondary">
                내 손글씨
              </ButtonLink>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 font-semibold text-fg">글을 준비하고 있습니다</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">공개하면 여기에 모입니다. 그동안 Library의 앱과 웹 서비스, myStory의 기록을 둘러보세요.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/library/">Library 둘러보기</ButtonLink>
              <ButtonLink href={HISTORY_NAV.href} variant="secondary">
                {HISTORY_NAV.label}
              </ButtonLink>
            </div>
          </>
        )}
      </div>
    );
  }

  const shown = countPublishedPosts(posts);
  return (
    <section aria-label="글 목록">
      <p className="mb-5 text-sm text-fg-subtle">
        글 {posts.length}편{admin && shown !== posts.length && ` · 공개 ${shown} · 비공개 ${posts.length - shown} (비공개는 운영자에게만 보입니다)`}
      </p>
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((p) => (
          <PostCard key={p.code} post={p} />
        ))}
      </ul>
    </section>
  );
}
