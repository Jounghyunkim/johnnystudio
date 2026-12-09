import type { Metadata } from "next";

import { PostNew } from "@/components/story/post-form";
import { Breadcrumb, Container, PageHeader } from "@/components/ui";
import { LIBRARY_CRUMB } from "@/lib/nav";

export const metadata: Metadata = {
  title: "글 쓰기",
  description: "Story 글을 씁니다. 쓴 글은 올려 둔 손글씨 서체로 보입니다 (운영자).",
  robots: { index: false, follow: false },
};

export default function StoryArticleNewPage() {
  return (
    <>
      <PageHeader
        location={<Breadcrumb items={[LIBRARY_CRUMB, { label: "글", href: "/story/article/" }, { label: "글 쓰기" }]} />}
        title="글 쓰기"
        description="글을 쓰면 올려 둔 손글씨 서체로 보입니다. 종이와 글자 크기, 글자 흔들림을 고르고 아래 미리 보기로 확인하세요."
      />
      <Container className="max-w-3xl py-12">
        <PostNew />
        <noscript>
          <p className="text-sm text-fg-muted">JavaScript를 켜야 쓸 수 있습니다.</p>
        </noscript>
      </Container>
    </>
  );
}
