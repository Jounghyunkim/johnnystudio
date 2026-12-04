import type { Metadata } from "next";

import { HandwritingStudio } from "@/components/story/handwriting-studio";
import { Breadcrumb, Container, PageHeader } from "@/components/ui";
import { LIBRARY_CRUMB } from "@/lib/nav";

// 내 손글씨 (운영자): 손글씨 글꼴 파일(서체)을 올리고, 글을 손글씨 그림으로 바꿔 본다 (ADR-0024)
export const metadata: Metadata = {
  title: "내 손글씨",
  description: "손글씨 글꼴 파일을 올려 서체로 쓰고, 글을 손글씨 그림으로 바꿔 봅니다 (운영자).",
  robots: { index: false, follow: false },
};

export default function StoryHandwritingPage() {
  return (
    <>
      <PageHeader
        location={<Breadcrumb items={[LIBRARY_CRUMB, { label: "글", href: "/story/article/" }, { label: "내 손글씨" }]} />}
        title="내 손글씨"
        description="손글씨로 만든 글꼴 파일을 올리면 Story 글이 그 손글씨로 보입니다. 글을 손글씨 그림으로 바꿔 내려받을 수도 있습니다."
      />
      <Container className="max-w-5xl py-12">
        <HandwritingStudio />
        <noscript>
          <p className="text-sm text-fg-muted">JavaScript를 켜야 쓸 수 있습니다.</p>
        </noscript>
      </Container>
    </>
  );
}
