import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { ButtonLink, Container } from "@/components/ui";
import { HISTORY_NAV } from "@/lib/nav";

export const metadata: Metadata = {
  title: HISTORY_NAV.label,
  // 넘겨 주기만 하는 주소는 검색엔진에 따로 올리지 않는다. 대표 주소는 새 주소다
  robots: { index: false, follow: true },
  alternates: { canonical: HISTORY_NAV.href },
};

/**
 * myStory 의 예전 주소 (/log/ → /history/, ADR-0030). 예전 링크가 깨지지 않도록 바로 넘겨 준다.
 * Next 의 redirect() 는 정적 내보내기에서 JS 로만 넘어가는 빈 페이지가 되므로 <meta http-equiv="refresh"> 와 눌러서 가는 링크를 둔다
 * (library/[slug] 의 MovedNotice 와 같은 방식. CSP 는 refresh 를 막지 않는다)
 */
export default function LogMovedPage() {
  return (
    <Container className="py-20 sm:py-28">
      <meta httpEquiv="refresh" content={`0;url=${HISTORY_NAV.href}`} />
      <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">{HISTORY_NAV.label}</h1>
      <p className="mt-4 text-fg-muted">이 페이지는 주소가 바뀌었습니다. 잠시 뒤 자동으로 넘어갑니다.</p>
      <ButtonLink href={HISTORY_NAV.href} className="mt-8">
        {HISTORY_NAV.label} 보기
        <ArrowRight aria-hidden="true" className="size-4" />
      </ButtonLink>
    </Container>
  );
}
