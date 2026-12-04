import type { Metadata } from "next";

import { PostEdit } from "@/components/story/post-form";
import { Breadcrumb, Container, PageHeader } from "@/components/ui";
import { LIBRARY_CRUMB } from "@/lib/nav";

// /story/article/edit/?p=<코드> (운영자)
export const metadata: Metadata = {
  title: "글 고치기",
  description: "Story 글의 제목·본문·서체·종이·공개 여부를 고칩니다 (운영자).",
  robots: { index: false, follow: false },
};

export default function StoryArticleEditPage() {
  return (
    <>
      <PageHeader
        location={<Breadcrumb items={[LIBRARY_CRUMB, { label: "글", href: "/story/article/" }, { label: "글 고치기" }]} />}
        title="글 고치기"
        description="제목·본문·날짜·공개 여부와 서체·종이·글자 크기·흔들림을 고칩니다."
      />
      <Container className="max-w-3xl py-12">
        <PostEdit />
        <noscript>
          <p className="text-sm text-fg-muted">JavaScript를 켜야 고칠 수 있습니다.</p>
        </noscript>
      </Container>
    </>
  );
}
