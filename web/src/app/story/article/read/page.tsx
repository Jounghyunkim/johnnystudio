import type { Metadata } from "next";

import { PostRead } from "@/components/story/post-read";
import { Container } from "@/components/ui";

// 글마다 주소는 /story/article/read/?p=<코드> 다. 이 페이지가 API 로 읽어 손글씨 글꼴로 그린다 (ADR-0024)
export const metadata: Metadata = {
  title: "글 읽기",
  description: "JohnnyStudio가 손글씨로 쓴 글.",
};

export default function StoryArticleReadPage() {
  return (
    <Container className="max-w-6xl py-10 sm:py-14">
      <PostRead />
      <noscript>
        <p className="text-sm text-fg-muted">글은 JavaScript를 켜야 보입니다.</p>
      </noscript>
    </Container>
  );
}
