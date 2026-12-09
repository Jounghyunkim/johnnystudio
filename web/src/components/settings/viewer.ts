/*
 * 설정 화면의 '보는 사람': 로그인 상태, 내 Store 정보(운영자인가), 운영자 현황.
 * 불러오기는 설정 화면의 틀(settings-shell.tsx)이 useLoadViewer 로 한 번만 하고, 칸들은 useViewer 로 읽기만 한다.
 * (칸은 메뉴를 고를 때만 보인다. 한 칸이 불러오기를 맡으면 그 칸을 열지 않았을 때 다른 칸이 비어 보인다)
 */
import { useEffect } from "react";

import { useSession } from "@/lib/auth";
import { type SiteStats, siteApi } from "@/lib/site";
import { type StoreMe, loadRemote, storeApi, useRemote } from "@/lib/store";

export const STATS_KEY = "site:stats";

export function useViewer() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const me = useRemote<StoreMe>(signedIn ? "me" : null);
  const admin = me?.status === "ready" && me.data.admin;
  const stats = useRemote<SiteStats>(admin ? STATS_KEY : null);
  // 운영자인지 아직 모른다: 로그인 상태를 묻는 중이거나, 로그인했고 Store 정보를 불러오는 중
  const pending = session.status === "loading" || (signedIn && (!me || me.status === "loading"));
  return { session, signedIn, me, admin, stats, pending };
}

/** useViewer + 불러오기. 설정 화면의 틀만 쓴다 */
export function useLoadViewer() {
  const viewer = useViewer();
  const { signedIn, admin } = viewer;
  useEffect(() => {
    if (signedIn) void loadRemote("me", storeApi.me);
  }, [signedIn]);
  useEffect(() => {
    if (admin) void loadRemote(STATS_KEY, siteApi.stats);
  }, [admin]);
  return viewer;
}
