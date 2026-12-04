"use client";

/*
 * 작품 파일(빌드된 카드)을 Store·Showroom 의 공식 목록(`?official=true`)에 맞춘 목록 (lib/library.ts 의 mergeOfficial, ADR-0015).
 * Library 와 홈('다루는 작품'·'공개 작품' 개수)이 같은 것을 쓴다. 그래야 두 화면의 개수가 같다
 * (2026-11-29 사용자 요청: 홈은 작품 파일만 세서 Showroom 에만 올린 공식 서비스가 빠졌었다).
 * - 받기 전(불러오는 중·오류)인 쪽은 작품 파일 그대로 둔다. 빌드된 HTML 의 개수도 작품 파일 기준이다
 * - 불러 둔 값은 화면 사이에 함께 쓴다 (홈에서 Library 로 가면 바로 맞춘 목록이 보인다). 화면을 열 때마다 새로 받는다
 * - 같은 화면의 여러 칸이 함께 불러도 요청은 한 번만 나간다
 * - 공개한 Story 영상도 더한다 (ADR-0026, 2026-12-04 사용자 요청). 영상 화면과 같은 요청·캐시(VIDEO_LIST_KEY)를 쓴다.
 *   홈의 '영상' 개수도 여기서 나온다 (전에는 /api/story/count 를 따로 더했다)
 * - Life Log(페이지·홈의 '최근 기록')도 같은 목록을 받는다 (useOfficialLists·useStoryVideos, components/life-log-timeline.tsx, ADR-0022)
 */
import { useEffect, useMemo } from "react";

import { OFFICIAL_SEARCH, mergeOfficial } from "@/lib/library";
import { type ServiceCard, showroomApi } from "@/lib/showroom";
import { type StoreCard, loadRemote, storeApi, useRemote } from "@/lib/store";
import { type StoryVideo, type StoryVideoList, VIDEO_LIST_KEY, storyApi } from "@/lib/story-video";
import type { AssetSummary } from "@/lib/types";

const STORE_KEY = "library:store";
const SHOWROOM_KEY = "library:showroom";

const pending = new Map<string, Promise<void>>();

/** 같은 키를 이미 부르는 중이면 다시 부르지 않는다 (같은 화면의 여러 칸이 함께 불러도 요청은 한 번) */
export function loadOnce(key: string, load: () => Promise<void>): void {
  if (pending.has(key)) return;
  pending.set(
    key,
    load().finally(() => pending.delete(key)),
  );
}

/** Store·Showroom 의 공식 목록. 받기 전(불러오는 중·오류)인 쪽은 null */
export function useOfficialLists(): { apps: StoreCard[] | null; services: ServiceCard[] | null } {
  const storeList = useRemote<{ apps: StoreCard[] }>(STORE_KEY);
  const showroomList = useRemote<{ services: ServiceCard[] }>(SHOWROOM_KEY);

  useEffect(() => {
    loadOnce(STORE_KEY, () => loadRemote(STORE_KEY, () => storeApi.list(OFFICIAL_SEARCH)));
    loadOnce(SHOWROOM_KEY, () => loadRemote(SHOWROOM_KEY, () => showroomApi.list(OFFICIAL_SEARCH)));
  }, []);

  return {
    apps: storeList?.status === "ready" ? storeList.data.apps : null,
    services: showroomList?.status === "ready" ? showroomList.data.services : null,
  };
}

/** Story 영상 목록 (영상 화면과 같은 캐시). 받기 전(불러오는 중·오류)이면 null. 운영자에게는 비공개 영상도 온다 (쓰는 쪽이 뺀다) */
export function useStoryVideos(): StoryVideo[] | null {
  const list = useRemote<StoryVideoList>(VIDEO_LIST_KEY);
  useEffect(() => {
    loadOnce(VIDEO_LIST_KEY, () => loadRemote(VIDEO_LIST_KEY, storyApi.list));
  }, []);
  return list?.status === "ready" ? list.data.videos : null;
}

export function useOfficialAssets(built: readonly AssetSummary[]): AssetSummary[] {
  const { apps, services } = useOfficialLists();
  const videos = useStoryVideos();
  return useMemo(() => mergeOfficial(built, apps, services, videos), [built, apps, services, videos]);
}
