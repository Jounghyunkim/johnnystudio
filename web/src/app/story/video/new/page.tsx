import type { Metadata } from "next";

import { VideoNew } from "@/components/story/video-form";
import { Breadcrumb, Container, PageHeader } from "@/components/ui";
import { LIBRARY_CRUMB } from "@/lib/nav";

export const metadata: Metadata = {
  title: "영상 넣기",
  description: "Story 영상에 영상 파일을 올리거나 YouTube 주소를 넣고 설명을 씁니다 (운영자).",
  robots: { index: false, follow: false },
};

export default function StoryVideoNewPage() {
  return (
    <>
      <PageHeader
        location={<Breadcrumb items={[LIBRARY_CRUMB, { label: "영상", href: "/story/video/" }, { label: "영상 넣기" }]} />}
        title="영상 넣기"
        description="영상 파일을 올리거나 YouTube 주소를 넣고, 어떤 영상인지 설명을 쓰세요. 파일은 고르는 즉시 올라가므로 그동안 제목과 설명을 쓰면 됩니다."
      />
      <Container className="max-w-3xl py-12">
        <VideoNew />
      </Container>
    </>
  );
}
