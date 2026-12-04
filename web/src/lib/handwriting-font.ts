/**
 * 손글씨 글꼴 불러오기 (Story 글, ADR-0024). 클라이언트 컴포넌트에서만 쓴다.
 *
 * - 글꼴 파일을 같은 출처의 API 에서 받아 FontFace 로 등록한다 (CSP: connect-src 'self', 새 외부 출처 없음).
 * - 글꼴 이름은 정해 둔 자리 4개("JS Hand 1" ~ "4")뿐이고, globals.css 에 그 자리마다 클래스(.font-hand-1 ~ 4)가 있다.
 *   서체마다 다른 글꼴 이름을 인라인 스타일로 줄 수 없어서다 (CSP style-src 'self').
 * - 한 화면에 서체가 4개를 넘으면 가장 오래 안 쓴 자리를 비운다 (그 서체로 그린 글은 사이트 글꼴로 돌아간다).
 * - 받은 파일에서 글자 범위(cmap)도 읽어 둔다: 글을 쓸 때 서체에 없는 글자를 알린다 (TTF·OTF 만, lib/sfnt-cmap.ts).
 */
import { useEffect, useSyncExternalStore } from "react";

import { readCmap } from "./sfnt-cmap";
import type { StoryFontRef } from "./story-post";

export const HAND_SLOTS = 4;
const familyOf = (slot: number) => `JS Hand ${slot + 1}`;
const classOf = (slot: number) => `font-hand-${slot + 1}`;

export type HandFontState = {
  status: "loading" | "ready" | "error";
  /** 이 글꼴이 등록된 자리의 글꼴 이름 (캔버스에 쓴다) */
  family: string;
  /** 그 자리의 CSS 클래스 */
  className: string;
  /** 들어 있는 글자. undefined: 아직 모른다 · null: 읽지 못한다 (WOFF2) */
  cmap: ReadonlySet<number> | null | undefined;
};

type Entry = { id: number; slot: number; state: HandFontState; face: FontFace | null; used: number };

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let clock = 0;

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function takeSlot(): number {
  const taken = new Set(Array.from(entries.values(), (e) => e.slot));
  for (let slot = 0; slot < HAND_SLOTS; slot++) if (!taken.has(slot)) return slot;
  // 자리가 없다: 가장 오래 안 쓴 서체를 내린다
  let oldest: [string, Entry] | null = null;
  for (const pair of entries) if (!oldest || pair[1].used < oldest[1].used) oldest = pair;
  if (!oldest) return 0;
  if (oldest[1].face) document.fonts.delete(oldest[1].face);
  entries.delete(oldest[0]);
  return oldest[1].slot;
}

async function load(url: string, entry: Entry): Promise<void> {
  // 받는 사이에 자리를 내줬거나 다시 불렀으면(id 가 다르다) 아무것도 하지 않는다
  const mine = () => entries.get(url)?.id === entry.id;
  const set = (patch: Partial<HandFontState>, face: FontFace | null) => {
    const current = entries.get(url);
    if (!current || current.id !== entry.id) return;
    entries.set(url, { ...current, face, state: { ...current.state, ...patch } });
    emit();
  };
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    const buffer = await res.arrayBuffer();
    const cmap = readCmap(buffer);
    const face = new FontFace(entry.state.family, buffer);
    await face.load();
    if (!mine()) return;
    document.fonts.add(face);
    set({ status: "ready", cmap }, face);
  } catch {
    set({ status: "error", cmap: null }, null);
  }
}

/** 서체의 글꼴을 불러 둔다 (이미 불렀으면 그대로). 주소에 저장 키가 들어 있어 파일을 바꾸면 새로 받는다 */
export function ensureHandFont(url: string): void {
  const existing = entries.get(url);
  if (existing) {
    existing.used = ++clock;
    return;
  }
  const slot = takeSlot();
  const entry: Entry = { id: ++clock, slot, face: null, used: clock, state: { status: "loading", family: familyOf(slot), className: classOf(slot), cmap: undefined } };
  entries.set(url, entry);
  emit();
  void load(url, entry);
}

/** 서체의 글꼴 상태. font 가 없거나 글꼴 파일이 없으면 null (사이트 글꼴로 그린다) */
export function useHandFont(font: Pick<StoryFontRef, "url"> | null | undefined): HandFontState | null {
  const url = font?.url ?? null;
  useEffect(() => {
    if (url) ensureHandFont(url);
  }, [url]);
  return useSyncExternalStore(
    subscribe,
    () => (url ? (entries.get(url)?.state ?? null) : null),
    () => null,
  );
}
