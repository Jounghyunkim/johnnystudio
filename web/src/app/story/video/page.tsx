import type { Metadata } from "next";

import { AssetGrid } from "@/components/asset-card";
import { StoryHeader } from "@/components/story-header";
import { VideoBrowser } from "@/components/story/video-browser";
import { VideoAddButton } from "@/components/story/video-ui";
import { Container } from "@/components/ui";
import { getAssets, toSummary } from "@/lib/content";
import { TYPE_LABELS } from "@/lib/labels";
import { STORY_KINDS, storyHref } from "@/lib/story";

/**
 * Story › 영상 (/story/video/, ADR-0018 · ADR-0021).
 * 목록은 운영자가 사이트 화면에서 넣는 Story 영상이라 빌드된 HTML 에 없고 브라우저가 /api/story/videos 에서 읽는다 (ADR-0021 의 예외).
 * 운영자에게는 '영상 넣기'와 비공개 영상이 보인다. 예전처럼 작품 파일(content/assets, type: video)로 만든 영상이 있으면 아래에 따로 보인다.
 */
const kind = STORY_KINDS.find((k) => k.slug === "video")!;

export const metadata: Metadata = {
  title: TYPE_LABELS.video,
  description: kind.description,
};

export default function StoryVideoPage() {
  const assets = getAssets()
    .filter((a) => a.type === "video")
    .map(toSummary);

  return (
    <>
      <StoryHeader current={storyHref(kind)} title={TYPE_LABELS.video} description={kind.description} actions={<VideoAddButton />} />
      <Container className="space-y-14 py-12">
        <div>
          <VideoBrowser />
          <noscript>
            <p className="text-sm text-fg-muted">영상 목록은 JavaScript를 켜야 보입니다.</p>
          </noscript>
        </div>
        {assets.length > 0 && (
          <section aria-labelledby="video-assets">
            <h2 id="video-assets" className="mb-5 text-lg font-semibold text-fg">
              작품 영상
            </h2>
            <AssetGrid assets={assets} />
          </section>
        )}
      </Container>
    </>
  );
}
