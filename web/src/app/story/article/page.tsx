import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";

import { AssetGrid } from "@/components/asset-card";
import { StoryHeader } from "@/components/story-header";
import { PostBrowser } from "@/components/story/post-browser";
import { PostAdminButtons } from "@/components/story/post-ui";
import { Container, ExternalButton } from "@/components/ui";
import { getAssets, getProfile, toSummary } from "@/lib/content";
import { TYPE_LABELS } from "@/lib/labels";
import { STORY_KINDS, storyHref } from "@/lib/story";

/**
 * Story › 글 (/story/article/, ADR-0018 · ADR-0024).
 * 목록은 운영자가 사이트 화면에서 쓰는 손글씨 글이라 빌드된 HTML 에 없고 브라우저가 /api/story/posts 에서 읽는다 (Story 영상과 같은 예외).
 * 운영자에게는 '글 쓰기'·'내 손글씨'와 비공개 글이 보인다. 블로그 글을 요약한 작품 파일(content/assets, type: article)이 있으면 아래에 따로 보인다.
 */
const kind = STORY_KINDS.find((k) => k.slug === "article")!;

export const metadata: Metadata = {
  title: TYPE_LABELS.article,
  description: kind.description,
};

export default function StoryArticlePage() {
  const assets = getAssets()
    .filter((a) => a.type === "article")
    .map(toSummary);
  // 글은 바깥 블로그로도 이어 준다 (블로그 = Library 묶음의 Blog 탭)
  const blog = getProfile().blog;

  return (
    <>
      <StoryHeader
        current={storyHref(kind)}
        title={TYPE_LABELS.article}
        description={kind.description}
        actions={
          <>
            <PostAdminButtons />
            {blog && (
              <ExternalButton href={blog} variant="secondary">
                Blog 전체 보기
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </ExternalButton>
            )}
          </>
        }
      />
      <Container className="space-y-14 py-12">
        <div>
          <PostBrowser />
          <noscript>
            <p className="text-sm text-fg-muted">글 목록은 JavaScript를 켜야 보입니다.</p>
          </noscript>
        </div>
        {assets.length > 0 && (
          <section aria-labelledby="article-assets">
            <h2 id="article-assets" className="mb-5 text-lg font-semibold text-fg">
              블로그 글
            </h2>
            <AssetGrid assets={assets} />
          </section>
        )}
      </Container>
    </>
  );
}
