import { Upload } from "lucide-react";
import type { Metadata } from "next";

import { ReviewLink } from "@/components/store/review-link";
import { StoreBrowser } from "@/components/store/store-browser";
import { StoreHeader, StoreNote } from "@/components/store/store-header";
import { ButtonLink, Container } from "@/components/ui";
import { getLibrarySlugs, getOfficialStoreApps } from "@/lib/content";

export const metadata: Metadata = {
  title: "Store",
  description:
    "JohnnyStudio의 앱과 회원들이 직접 만든 Windows·Android·Mac·Linux 앱을 한곳에서 내려받는 곳. 회원 앱은 운영자가 검토해 승인한 것만 공개하고, 바이러스 검사 결과를 앱 화면에 그대로 표시합니다.",
};

/**
 * Store ▾ 의 '전체 앱' (ADR-0012, 플랫폼별 하위 메뉴는 ADR-0020: /store/<플랫폼>/).
 * DB 의 앱(운영자 계정이 올린 공식 앱 + 회원 앱, 브라우저에서 API 로 읽는다) + Store 로 옮기지 않은 Library 의 앱(공식, 빌드된 HTML).
 * Library 의 데스크톱 앱을 누르면 오는 Store 앱 화면과 즐겨찾기를 맞추려고 코드 → slug 표를 넘긴다 (ADR-0015).
 */
export default function StorePage() {
  return (
    <>
      <StoreHeader
        current="/store/"
        title="Store"
        description="JohnnyStudio가 만든 앱과 회원들이 직접 만든 Windows·Android·Mac·Linux 앱을 한곳에서 내려받아 써 봅니다. 회원 앱은 운영자가 검토해 승인한 것만 공개하고, 바이러스 검사 결과를 앱 화면에 그대로 표시합니다."
        actions={
          <>
            <ButtonLink href="/store/new/" variant="secondary">
              <Upload aria-hidden="true" className="size-4" />앱 올리기
            </ButtonLink>
            <ReviewLink />
          </>
        }
      >
        <StoreNote />
      </StoreHeader>
      <Container className="py-12">
        <StoreBrowser official={getOfficialStoreApps()} librarySlugs={getLibrarySlugs().store} />
        <noscript>
          <p className="mt-6 text-sm text-fg-muted">회원이 올린 앱은 JavaScript를 켜야 보입니다.</p>
        </noscript>
      </Container>
    </>
  );
}
