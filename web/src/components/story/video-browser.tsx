"use client";

import { Film, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { useIsClient } from "@/lib/bookmarks";
import { formatDate } from "@/lib/format";
import { HISTORY_NAV } from "@/lib/nav";
import { loadRemote, useRemote } from "@/lib/store";
import { type StoryVideo, type StoryVideoList, VIDEO_LIST_KEY, VIDEO_NEW_HREF, countPublished, plainExcerpt, storyApi, videoHref } from "@/lib/story-video";

import { ErrorBox, Loading, Pill } from "../store/store-ui";
import { ButtonLink } from "../ui";
import { VideoThumb } from "./video-ui";

/** 영상 카드: 썸네일 · 제목 · 날짜 · 설명 앞부분 (누르면 영상 화면) */
export function VideoCard({ video, compact = false }: { video: StoryVideo; compact?: boolean }) {
  const excerpt = compact ? "" : plainExcerpt(video.description);
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-line-strong hover:bg-raised has-[.card-link:focus-visible]:outline-2 has-[.card-link:focus-visible]:outline-offset-2 has-[.card-link:focus-visible]:outline-accent">
      <VideoThumb video={video} className="border-b border-line" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-semibold text-fg">
          {/* 카드 전체를 누를 수 있게 링크를 카드 위로 넓힌다 (AssetCard 와 같다) */}
          <Link href={videoHref(video.code)} className="card-link outline-none after:absolute after:inset-0 after:content-['']">
            {video.title}
          </Link>
        </h3>
        {excerpt && <p className="line-clamp-2 text-sm leading-relaxed text-fg-muted">{excerpt}</p>}
        <p className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-fg-subtle">
          <time dateTime={video.date}>{formatDate(video.date)}</time>
          {video.published === false && <Pill tone="warn">비공개</Pill>}
        </p>
      </div>
    </li>
  );
}

/** /story/video/ 의 목록 (API 에서 읽는다, ADR-0021). 운영자에게는 비공개 영상도 보인다 */
export function VideoBrowser() {
  const isClient = useIsClient();
  const list = useRemote<StoryVideoList>(VIDEO_LIST_KEY);

  useEffect(() => {
    void loadRemote(VIDEO_LIST_KEY, storyApi.list);
  }, []);

  if (!isClient || !list || list.status === "loading") return <Loading />;
  if (list.status === "error") return <ErrorBox error={list.error} title="영상 목록을 불러오지 못했습니다" />;
  const { videos, admin } = list.data;

  if (videos.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
        <Film aria-hidden="true" className="mx-auto size-8 text-fg-subtle" />
        {admin ? (
          <>
            <p className="mt-4 font-semibold text-fg">아직 넣은 영상이 없습니다</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">영상 파일을 올리거나 YouTube 주소를 넣고, 영상마다 설명을 쓰세요.</p>
            <div className="mt-6 flex justify-center">
              <ButtonLink href={VIDEO_NEW_HREF}>
                <Plus aria-hidden="true" className="size-4" />첫 영상 넣기
              </ButtonLink>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 font-semibold text-fg">영상을 준비하고 있습니다</p>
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

  const shown = countPublished(videos);
  return (
    <section aria-label="영상 목록">
      <p className="mb-5 text-sm text-fg-subtle">
        영상 {videos.length}개{admin && shown !== videos.length && ` · 공개 ${shown} · 비공개 ${videos.length - shown} (비공개는 운영자에게만 보입니다)`}
      </p>
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {videos.map((v) => (
          <VideoCard key={v.code} video={v} />
        ))}
      </ul>
    </section>
  );
}
