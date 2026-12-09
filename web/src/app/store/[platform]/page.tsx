import { Upload } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReviewLink } from "@/components/store/review-link";
import { StoreBrowser } from "@/components/store/store-browser";
import { StoreHeader, StoreNote } from "@/components/store/store-header";
import { ButtonLink, Container } from "@/components/ui";
import { getLibrarySlugs, getOfficialStoreApps } from "@/lib/content";
import { STORE_PLATFORMS, storePlatformHref, storePlatformOf } from "@/lib/store-platforms";

/**
 * Store ▾ 의 플랫폼별 페이지: Windows 앱 · Android 앱 · Mac 앱 · Linux 앱 (/store/<플랫폼>/, ADR-0020).
 * 목록은 '전체 앱'과 같은 화면에서 그 플랫폼만 (API ?platform=). '앱 올리기'는 그 플랫폼을 고른 채로 연다.
 * 정적 경로(/store/app/ · /store/new/ …)가 이 동적 경로보다 먼저다. 플랫폼이 아닌 값은 404 (dynamicParams = false)
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return STORE_PLATFORMS.map((p) => ({ platform: p.slug }));
}

type Props = { params: Promise<{ platform: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = storePlatformOf((await params).platform);
  if (!p) return {};
  return { title: `${p.label} · Store`, description: p.description };
}

export default async function StorePlatformPage({ params }: Props) {
  const p = storePlatformOf((await params).platform);
  if (!p) notFound();
  return (
    <>
      <StoreHeader
        current={storePlatformHref(p.slug)}
        title={p.label}
        description={`${p.description} 회원 앱은 운영자가 검토해 승인한 것만 공개하고, 바이러스 검사 결과를 앱 화면에 그대로 표시합니다.`}
        actions={
          <>
            <ButtonLink href={`/store/new/?platform=${p.slug}`} variant="secondary">
              <Upload aria-hidden="true" className="size-4" />
              {p.label} 올리기
            </ButtonLink>
            <ReviewLink />
          </>
        }
      >
        <StoreNote />
      </StoreHeader>
      <Container className="py-12">
        <StoreBrowser
          platform={p.slug}
          official={getOfficialStoreApps().filter((a) => a.platform === p.slug)}
          librarySlugs={getLibrarySlugs().store}
        />
        <noscript>
          <p className="mt-6 text-sm text-fg-muted">회원이 올린 앱은 JavaScript를 켜야 보입니다.</p>
        </noscript>
      </Container>
    </>
  );
}
