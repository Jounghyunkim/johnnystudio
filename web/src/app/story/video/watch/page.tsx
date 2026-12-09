import type { Metadata } from "next";

import { VideoWatch } from "@/components/story/video-watch";
import { Container } from "@/components/ui";

// 영상마다 주소는 /story/video/watch/?v=<코드> 다. 이 페이지가 API 로 읽어 그린다 (ADR-0021)
export const metadata: Metadata = {
  title: "영상 보기",
  description: "JohnnyStudio가 만든 영상과 설명.",
};

export default function StoryVideoWatchPage() {
  return (
    <Container className="max-w-6xl py-10 sm:py-14">
      <VideoWatch />
      <noscript>
        <p className="text-sm text-fg-muted">영상은 JavaScript를 켜야 보입니다.</p>
      </noscript>
    </Container>
  );
}
