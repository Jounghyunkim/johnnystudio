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
 * - 빌드할 때 읽어 둔 목록(스냅샷, ADR-0031)이 있으면 받기 전에는 그것을 쓴다: 빌드된 HTML 과 첫 화면이 처음부터 맞는 개수·카드로 나온다
 *   (전에는 작품 파일 13개로 그렸다가 목록을 받은 뒤 42개로 바뀌었다). 화면이 OfficialSnapshotProvider 로 감싸 넘긴다. 없으면 예전과 같다
 */
import { createContext, createElement, type ReactNode, useContext, useEffect, useMemo } from "react";

import { OFFICIAL_SEARCH, mergeOfficial } from "@/lib/library";
import { type ServiceCard, showroomApi } from "@/lib/showroom";
import { type StoreCard, loadRemote, storeApi, useRemote } from "@/lib/store";
import { type StoryVideo, type StoryVideoList, VIDEO_LIST_KEY, storyApi } from "@/lib/story-video";
import type { AssetSummary, OfficialSnapshot } from "@/lib/types";

const STORE_KEY = "library:store";
const SHOWROOM_KEY = "library:showroom";

const SnapshotContext = createContext<OfficialSnapshot | null>(null);

/**
 * 빌드할 때의 공개 목록을 아래 화면에 넘긴다 (서버 컴포넌트인 페이지가 content.ts 의 getOfficialSnapshot() 값을 넣는다).
 * 목록이 HTML 에 함께 실리므로 이 목록을 쓰는 화면(홈·Library·myStory)만 감싼다
 */
export function OfficialSnapshotProvider({ snapshot, children }: { snapshot: OfficialSnapshot | null; children: ReactNode }) {
  return createElement(SnapshotContext.Provider, { value: snapshot }, children);
}

/** 빌드할 때의 공개 목록. 감싸지 않은 화면이거나 스냅샷 없이 빌드했으면 null */
export const useOfficialSnapshot = (): OfficialSnapshot | null => useContext(SnapshotContext);

const pending = new Map<string, Promise<void>>();

/** 같은 키를 이미 부르는 중이면 다시 부르지 않는다 (같은 화면의 여러 칸이 함께 불러도 요청은 한 번) */
export function loadOnce(key: string, load: () => Promise<void>): void {
  if (pending.has(key)) return;
  pending.set(
    key,
    load().finally(() => pending.delete(key)),
  );
}

/** Store·Showroom 의 공식 목록. 받기 전(불러오는 중·오류)인 쪽은 빌드할 때의 목록, 그것도 없으면 null */
export function useOfficialLists(): { apps: StoreCard[] | null; services: ServiceCard[] | null } {
  const snapshot = useOfficialSnapshot();
  const storeList = useRemote<{ apps: StoreCard[] }>(STORE_KEY);
  const showroomList = useRemote<{ services: ServiceCard[] }>(SHOWROOM_KEY);

  useEffect(() => {
    loadOnce(STORE_KEY, () => loadRemote(STORE_KEY, () => storeApi.list(OFFICIAL_SEARCH)));
    loadOnce(SHOWROOM_KEY, () => loadRemote(SHOWROOM_KEY, () => showroomApi.list(OFFICIAL_SEARCH)));
  }, []);

  return {
    apps: storeList?.status === "ready" ? storeList.data.apps : (snapshot?.apps ?? null),
    services: showroomList?.status === "ready" ? showroomList.data.services : (snapshot?.services ?? null),
  };
}

/** Story 영상 목록 (영상 화면과 같은 캐시). 받기 전(불러오는 중·오류)이면 빌드할 때의 목록, 그것도 없으면 null. 운영자에게는 비공개 영상도 온다 (쓰는 쪽이 뺀다) */
export function useStoryVideos(): StoryVideo[] | null {
  const snapshot = useOfficialSnapshot();
  const list = useRemote<StoryVideoList>(VIDEO_LIST_KEY);
  useEffect(() => {
    loadOnce(VIDEO_LIST_KEY, () => loadRemote(VIDEO_LIST_KEY, storyApi.list));
  }, []);
  return list?.status === "ready" ? list.data.videos : (snapshot?.videos ?? null);
}

export function useOfficialAssets(built: readonly AssetSummary[]): AssetSummary[] {
  const { apps, services } = useOfficialLists();
  const videos = useStoryVideos();
  return useMemo(() => mergeOfficial(built, apps, services, videos), [built, apps, services, videos]);
}
