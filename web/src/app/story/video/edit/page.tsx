import type { Metadata } from "next";

import { VideoEdit } from "@/components/story/video-form";
import { Breadcrumb, Container, PageHeader } from "@/components/ui";
import { LIBRARY_CRUMB } from "@/lib/nav";

// /story/video/edit/?v=<코드> (운영자)
export const metadata: Metadata = {
  title: "영상 고치기",
  description: "Story 영상의 제목·설명·날짜·공개 여부·썸네일을 고칩니다 (운영자).",
  robots: { index: false, follow: false },
};

export default function StoryVideoEditPage() {
  return (
    <>
      <PageHeader
        location={<Breadcrumb items={[LIBRARY_CRUMB, { label: "영상", href: "/story/video/" }, { label: "영상 고치기" }]} />}
        title="영상 고치기"
        description="제목·설명·날짜·공개 여부와 썸네일을 고칩니다. 올린 영상 파일은 다른 파일로 바꿀 수 있습니다."
      />
      <Container className="max-w-3xl py-12">
        <VideoEdit />
        <noscript>
          <p className="text-sm text-fg-muted">JavaScript를 켜야 고칠 수 있습니다.</p>
        </noscript>
      </Container>
    </>
  );
}
