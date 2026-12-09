import type { Metadata } from "next";

import { LibraryBrowser } from "@/components/library-browser";
import { StoryHeader } from "@/components/story-header";
import { Container } from "@/components/ui";
import { OfficialSnapshotProvider } from "@/components/use-official-assets";
import { getAssets, getOfficialSnapshot, toSummary } from "@/lib/content";
import { isStoryType } from "@/lib/story";

export const metadata: Metadata = {
  title: "Library",
  description: "JohnnyStudio가 Store와 Showroom에 올린 앱과 웹 서비스, 그리고 영상을 한곳에서 찾습니다.",
};

export default function LibraryPage() {
  // 사진·글·하드웨어는 유형별 페이지(/story/<유형>/, 머리글의 탭)에 모은다 (ADR-0018). Library 는 앱·서비스 (ADR-0015)와 영상 (ADR-0026).
  // 영상은 Story 영상 목록에서 더한다 (use-official-assets.ts). 작품 파일로 만든 영상이 있으면 그것도 함께 보인다.
  // 빌드할 때 읽어 둔 공개 목록(ADR-0031)을 함께 넘겨서 HTML 에 처음부터 공식 앱·서비스·영상 카드가 들어 있다
  const assets = getAssets()
    .filter((a) => !isStoryType(a.type) || a.type === "video")
    .map(toSummary);
  return (
    <>
      <StoryHeader
        current="/library/"
        eyebrow="Unified Asset Library"
        title="Library"
        description="JohnnyStudio가 Store와 Showroom에 올린 앱과 웹 서비스, 그리고 영상을 한자리에 모았습니다. 누르면 Store·Showroom의 소개나 영상 보기로 갑니다."
      />
      <Container className="py-12">
        <OfficialSnapshotProvider snapshot={getOfficialSnapshot()}>
          <LibraryBrowser assets={assets} />
        </OfficialSnapshotProvider>
      </Container>
    </>
  );
}
