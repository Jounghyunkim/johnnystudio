/**
 * 주소의 ?쿼리를 상태처럼 쓴다. 정적 내보내기에서 useSearchParams 를 쓰면 빌드된 HTML 에 목록 대신
 * Suspense 대체 화면이 들어가므로(검색엔진·JS 꺼진 환경에서 빈 화면), 브라우저에서 직접 읽는다.
 */
import { useCallback, useSyncExternalStore } from "react";

const EVENT = "johnnystudio:locationchange";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  const off = subscribe(onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    off();
  };
}

/** 주소의 #조각(# 은 뺀다). 빌드된 HTML 과 처음 그릴 때는 "" 다. `<a href="#…">` 를 누르면 hashchange 로 바뀐다 */
export function useLocationHash(): string {
  return useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  );
}

export function useLocationSearch(): [string, (search: string) => void] {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const setSearch = useCallback((next: string) => {
    const url = `${window.location.pathname}${next}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [search, setSearch];
}
