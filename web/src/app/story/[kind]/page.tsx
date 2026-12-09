import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AssetGrid } from "@/components/asset-card";
import { StoryHeader } from "@/components/story-header";
import { ButtonLink, Container, cx } from "@/components/ui";
import { getAssets, toSummary } from "@/lib/content";
import { TYPE_LABELS } from "@/lib/labels";
import { HISTORY_NAV } from "@/lib/nav";
import { STORY_KINDS_FROM_ASSETS, storyHref, type StoryKind } from "@/lib/story";
import { TYPE_STYLE } from "@/lib/type-style";

/**
 * 유형별 Story 페이지: 사진·하드웨어 (ADR-0018).
 * 작품 파일(content/assets)에서 그 유형만 골라 빌드된 HTML 에 넣는다. 카드를 누르면 그 작품의 Library 상세(설명 페이지)로 간다.
 * 머리글: 현재 위치(Library › 사진)와 Library 묶음의 탭 (StoryHeader, ADR-0027)
 * 영상은 운영자가 사이트 화면에서 넣는 Story 영상이라 app/story/video/ 가, 글은 손글씨 글이라 app/story/article/ 가 따로 그린다 (ADR-0021 · ADR-0024)
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return STORY_KINDS_FROM_ASSETS.map((k) => ({ kind: k.slug }));
}

type Props = { params: Promise<{ kind: string }> };

const kindOf = (slug: string): StoryKind | undefined => STORY_KINDS_FROM_ASSETS.find((k) => k.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const kind = kindOf((await params).kind);
  if (!kind) return {};
  return { title: TYPE_LABELS[kind.type], description: kind.description };
}

export default async function StoryKindPage({ params }: Props) {
  const kind = kindOf((await params).kind);
  if (!kind) notFound();
  const label = TYPE_LABELS[kind.type];
  const assets = getAssets()
    .filter((a) => a.type === kind.type)
    .map(toSummary);
  const Icon = TYPE_STYLE[kind.type].icon;

  return (
    <>
      <StoryHeader current={storyHref(kind)} title={label} description={kind.description} />
      <Container className="py-12">
        {assets.length > 0 ? (
          <AssetGrid assets={assets} />
        ) : (
          <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
            <Icon aria-hidden="true" className={cx("mx-auto size-8", TYPE_STYLE[kind.type].ink)} />
            <p className="mt-4 font-semibold text-fg">{label} 작품을 준비하고 있습니다</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">
              공개하면 여기에 모입니다. 그동안 Library의 앱과 웹 서비스, myStory의 기록을 둘러보세요.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/library/">Library 둘러보기</ButtonLink>
              <ButtonLink href={HISTORY_NAV.href} variant="secondary">
                {HISTORY_NAV.label}
              </ButtonLink>
            </div>
          </div>
        )}
      </Container>
    </>
  );
}
