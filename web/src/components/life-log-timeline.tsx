"use client";

/*
 * Life Log 타임라인과 기록 개수 (ADR-0022): 빌드된 기록(작품 파일·마일스톤)
 *   + 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스 + 공개한 Story 영상 (lib/life-log.ts).
 * 같은 작품의 앱·웹 서비스는 따로 두고, 먼저 공개한 유형을 본줄로, 나중에 더한 유형을 브랜치로 잇는다 (lib/timeline-graph.ts).
 * Life Log 페이지와 홈('최근 기록'·'기록' 개수)이 같은 것을 쓴다. 그래야 두 화면이 같은 기록을 보인다.
 * 빌드된 HTML 에는 빌드된 기록만 들어 있고, 브라우저가 목록을 받으면 더한다.
 * 공식 목록은 Library 와(use-official-assets.ts), 영상 목록은 영상 화면과(VIDEO_LIST_KEY) 같은 요청·캐시를 쓴다.
 * 운영자가 고른 부모 노드(ADR-0025, /api/lifelog/links)를 받아 "OOO에서 갈라진 브랜치"로 잇는다. Life Log 페이지에서는 운영자에게 '부모 노드' 버튼을 보인다.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { yearOf } from "@/lib/format";
import { LIFE_LOG_LINKS_KEY, type LifeLogLinks, lifeLogApi, mergeTimeline } from "@/lib/life-log";
import { loadRemote, useRemote } from "@/lib/store";
import { type TimelineRow, arrangeTimeline } from "@/lib/timeline-graph";
import type { LibrarySlugs, TimelineItem } from "@/lib/types";

import { ParentButton, ParentDialog } from "./life-log-parent";
import { Timeline } from "./timeline";
import { loadOnce, useOfficialLists, useOfficialSnapshot, useStoryVideos } from "./use-official-assets";

/** 부모 노드 관계 (ADR-0025). 받기 전(불러오는 중·오류)이면 빌드할 때의 관계(ADR-0031), 그것도 없으면 null: 모두 루트(본줄)로 그린다 */
function useLifeLogLinks(): LifeLogLinks | null {
  const snapshot = useOfficialSnapshot();
  const links = useRemote<LifeLogLinks>(LIFE_LOG_LINKS_KEY);
  useEffect(() => {
    loadOnce(LIFE_LOG_LINKS_KEY, () => loadRemote(LIFE_LOG_LINKS_KEY, lifeLogApi.links));
  }, []);
  if (links?.status === "ready") return links.data;
  return snapshot ? { links: snapshot.links, admin: false } : null;
}

function useLifeLog(built: readonly TimelineItem[], linked: LibrarySlugs): { rows: TimelineRow[]; admin: boolean } {
  const { apps, services } = useOfficialLists();
  const videos = useStoryVideos();
  const links = useLifeLogLinks();
  const rows = useMemo(
    () => arrangeTimeline(mergeTimeline(built, { apps, services, videos }, linked, links?.links)),
    [built, apps, services, videos, linked, links],
  );
  return { rows, admin: links?.admin === true };
}

/**
 * linked: 작품 파일에 적힌 Store·Showroom 코드 (content.ts 의 getLibrarySlugs). limit: 앞에서 몇 줄만 (홈의 '최근 기록').
 * editable: 운영자에게 줄마다 '부모 노드' 버튼을 보인다 (Life Log 페이지만. 홈에는 두지 않는다)
 */
export function LifeLogTimeline({
  items,
  linked,
  byYear = false,
  limit,
  editable = false,
}: {
  items: readonly TimelineItem[];
  linked: LibrarySlugs;
  byYear?: boolean;
  limit?: number;
  editable?: boolean;
}) {
  const { rows, admin } = useLifeLog(items, linked);
  // 고치는 기록의 이름표. 저장하면 줄이 새로 만들어지므로 객체가 아니라 이름표로 기억한다
  const [editing, setEditing] = useState<string | null>(null);
  const canEdit = editable && admin;
  const actions = useCallback((row: TimelineRow) => <ParentButton item={row.item} onEdit={(it) => setEditing(it.id ?? null)} />, []);
  const all = useMemo(() => rows.map((r) => r.item), [rows]);
  const target = canEdit && editing ? all.find((it) => it.id === editing) : undefined;
  return (
    <>
      <Timeline rows={limit === undefined ? rows : rows.slice(0, limit)} byYear={byYear} actions={canEdit ? actions : undefined} />
      {target && <ParentDialog key={target.id} item={target} items={all} onClose={() => setEditing(null)} />}
    </>
  );
}

/** 홈 히어로의 '기록' 숫자 */
export function LifeLogCount({ items, linked }: { items: readonly TimelineItem[]; linked: LibrarySlugs }) {
  return <>{useLifeLog(items, linked).rows.length}</>;
}

/**
 * 홈 히어로의 'since': 가장 오래된 기록의 연도. '기록' 숫자와 같은 목록에서 읽는다
 * (2026-12-05: 작품 파일만 보고 2025 로 나왔다. 영상 기록은 2014 년부터 있다). 기록이 없으면 빈 글자
 */
export function LifeLogSince({ items, linked }: { items: readonly TimelineItem[]; linked: LibrarySlugs }) {
  const { rows } = useLifeLog(items, linked);
  const oldest = rows.reduce<string | undefined>((min, r) => (min === undefined || r.item.date < min ? r.item.date : min), undefined);
  return <>{oldest ? yearOf(oldest) : ""}</>;
}
