import type { Metadata } from "next";

import { LifeLogTimeline } from "@/components/life-log-timeline";
import { Container, PageHeader } from "@/components/ui";
import { OfficialSnapshotProvider } from "@/components/use-official-assets";
import { getLibrarySlugs, getOfficialSnapshot, getTimeline } from "@/lib/content";
import { HISTORY_NAV } from "@/lib/nav";

export const metadata: Metadata = {
  title: HISTORY_NAV.label,
  description: "JohnnyStudio의 작업과 이정표를 시간 순서로 모은 기록.",
};

/**
 * myStory 페이지 (전의 'Life Log'·'History'. 화면 이름만 바꿨다, ADR-0028·0032. 원칙의 이름 'Digital Twin & Life Log' 는 그대로다).
 * 헤더 맨 위 칸의 페이지다 (2026-12-05 사용자 요청, ADR-0027: 전에는 Story ▾ 아래였다). Library 묶음의 현재 위치·탭을 두지 않는다.
 * 빌드된 기록(작품 파일·content/lifelog.yaml) + 브라우저에서 Store·Showroom 에만 올린 공식 앱·서비스·Story 영상 (ADR-0022). 운영자는 줄마다 부모 노드를 고른다 (ADR-0025)
 */
export default function LogPage() {
  const items = getTimeline();
  return (
    <>
      <PageHeader
        eyebrow="Digital Twin & Life Log"
        title={HISTORY_NAV.label}
        description="무엇을 언제 시작했고, 무엇을 바꾸고 옮겨 왔는지. 작품과 이정표를 한 줄로 이었습니다."
      />
      <Container className="py-14">
        <OfficialSnapshotProvider snapshot={getOfficialSnapshot()}>
          <LifeLogTimeline items={items} linked={getLibrarySlugs()} byYear editable />
        </OfficialSnapshotProvider>
      </Container>
    </>
  );
}
