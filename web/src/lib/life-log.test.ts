import { describe, expect, it } from "vitest";

import { applyParents, applyPostDates, mergeTimeline, officialTimelineItems, parentChoices, seoulDay, videoTimelineItems } from "./life-log";
import type { ServiceCard } from "./showroom";
import type { StoreCard } from "./store";
import type { StoryVideo } from "./story-video";
import type { LibrarySlugs, TimelineItem } from "./types";

const app = (over: Partial<StoreCard>): StoreCard => ({
  code: "Ab12Cd34",
  official: true,
  platform: "windows",
  name: "DB 앱",
  summary: "DB 앱 소개",
  category: "utility",
  category_label: "유틸리티",
  publisher: "JohnnyStudio",
  has_icon: true,
  version: "1.0.0",
  arch: "x64",
  size: 1000,
  updated_at: "2026-11-20T03:00:00+00:00",
  published_at: "2026-11-10T03:00:00+00:00",
  ...over,
});

const service = (over: Partial<ServiceCard>): ServiceCard => ({
  code: "Xy98Zw76",
  official: true,
  name: "DB 서비스",
  url: "https://svc.example/",
  host: "svc.example",
  summary: "DB 서비스 소개",
  category: "ai",
  category_label: "AI",
  publisher: "JohnnyStudio",
  has_icon: false,
  updated_at: "2026-11-21T03:00:00+00:00",
  published_at: "2026-11-21T03:00:00+00:00",
  ...over,
});

const item = (over: Partial<TimelineItem>): TimelineItem => ({
  date: "2026-11-15",
  title: "작품 파일",
  kind: "asset",
  href: "/library/x/",
  draft: false,
  ...over,
});

const video = (over: Partial<StoryVideo>): StoryVideo => ({
  code: "nCDUQQTn",
  source: "youtube",
  youtube_id: "abcdefghijk",
  format: null,
  title: "클로드코드 사용법 바뀜",
  description: "**굵게** 쓴 설명과 [링크](https://example.com)",
  date: "2026-12-01",
  duration: null,
  has_thumbnail: false,
  created_at: "2026-11-30T22:00:00+00:00",
  updated_at: "2026-11-30T22:03:54+00:00",
  published_at: "2026-11-30T22:03:54+00:00",
  ...over,
});

const none: LibrarySlugs = { store: {}, showroom: {} };
const lists = (over: Partial<{ apps: StoreCard[] | null; services: ServiceCard[] | null; videos: StoryVideo[] | null }>) => ({ apps: null, services: null, videos: null, ...over });

describe("seoulDay: API 시각(UTC) → 서울 날짜", () => {
  it("UTC 로 전날 밤이면 서울에서는 다음 날이다 (마이크로초 6자리도 읽는다)", () => {
    expect(seoulDay("2026-11-29T23:48:50.988237+00:00")).toBe("2026-11-30");
    expect(seoulDay("2026-11-29T14:00:00+00:00")).toBe("2026-11-29");
  });

  it("값이 없거나 읽을 수 없으면 undefined", () => {
    expect(seoulDay(null)).toBeUndefined();
    expect(seoulDay(undefined)).toBeUndefined();
    expect(seoulDay("어제")).toBeUndefined();
  });
});

describe("officialTimelineItems: 작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스 (ADR-0022)", () => {
  it("Store 에만 올린 Android 앱은 공개한 날에 '안드로이드 앱' 작품으로 들어가고 Store 앱 화면으로 간다", () => {
    const android = app({ code: "2LaVGbnd", platform: "android", name: "Pingpong League", published_at: "2026-11-29T23:48:50.988237+00:00" });
    expect(officialTimelineItems([android], null, none)).toEqual([
      {
        date: "2026-11-30",
        title: "Pingpong League",
        kind: "asset",
        description: "DB 앱 소개",
        href: "/store/app/?id=2LaVGbnd",
        assetType: "android-app",
        draft: false,
        id: "app:2LaVGbnd",
        family: "pingpong league",
        at: "2026-11-29T23:48:50.988237+00:00",
      },
    ]);
  });

  it("Windows 앱은 '데스크톱 앱', Showroom 서비스는 '웹 서비스'이고 서비스 화면으로 간다", () => {
    const [desktop, web] = officialTimelineItems([app({})], [service({})], none);
    expect([desktop?.id, web?.id]).toEqual(["app:Ab12Cd34", "service:Xy98Zw76"]);
    expect([desktop?.assetType, desktop?.date]).toEqual(["desktop-app", "2026-11-10"]);
    expect(web).toMatchObject({ assetType: "web-app", href: "/showroom/service/?id=Xy98Zw76", date: "2026-11-21", title: "DB 서비스" });
  });

  it("작품 파일과 이어진 앱·서비스는 더하지 않는다 (작품 파일의 날짜·마일스톤이 이미 있다)", () => {
    const linked: LibrarySlugs = { store: { Ab12Cd34: "tool" }, showroom: { Xy98Zw76: "web" } };
    expect(officialTimelineItems([app({})], [service({})], linked)).toEqual([]);
  });

  it("회원 앱·서비스(official: false)는 더하지 않는다", () => {
    expect(officialTimelineItems([app({ official: false })], [service({ official: false })], none)).toEqual([]);
  });

  it("공개일이 없는 예전 응답은 updated_at 을 쓰고, 날짜가 없으면 뺀다", () => {
    expect(officialTimelineItems([app({ published_at: undefined })], null, none)[0]?.date).toBe("2026-11-20");
    expect(officialTimelineItems([app({ published_at: null, updated_at: null })], null, none)).toEqual([]);
  });

  it("소개가 비어 있으면 설명 줄을 두지 않는다", () => {
    expect(officialTimelineItems([app({ summary: "" })], null, none)[0]?.description).toBeUndefined();
  });

  it("앱·서비스의 날짜가 있으면 공개한 날이 아니라 그 날짜에 놓는다 (ADR-0034). 같은 날의 앞뒤는 공개한 시각으로 가린다", () => {
    const [old] = officialTimelineItems([app({ date: "2024-03-09", date_set: true })], null, none);
    expect([old?.date, old?.at]).toEqual(["2024-03-09", "2026-11-10T03:00:00+00:00"]);
    // 날짜를 받기 전에 올린 것: API 가 등록한 날로 채워 준다 (date_set: false). 그 값도 그대로 쓴다
    expect(officialTimelineItems(null, [service({ date: "2026-11-19", date_set: false })], none)[0]?.date).toBe("2026-11-19");
    // 날짜 모양이 아니면 예전처럼 공개한 날
    expect(officialTimelineItems([app({ date: "" })], null, none)[0]?.date).toBe("2026-11-10");
  });
});

describe("applyPostDates: 작품 파일과 이어진 앱·서비스에 Store·Showroom 화면에서 정한 날짜 (ADR-0034)", () => {
  const linked: LibrarySlugs = { store: { Ab12Cd34: "tool" }, showroom: { Xy98Zw76: "web" } };
  const built = [
    item({ date: "2026-10-18", title: "도구", id: "asset:tool" }),
    item({ date: "2025-12-19", title: "웹 개발 시작", kind: "start", id: "log:2025-12-19:0000abcd" }),
    item({ date: "2025-12-19", title: "웹", id: "asset:web" }),
  ];

  it("정한 날짜(date_set)가 있으면 그 작품 줄의 날짜를 바꾼다. 마일스톤은 그대로다", () => {
    const out = applyPostDates(built, [app({ date: "2024-03-09", date_set: true })], [service({ date: "2025-11-30", date_set: true })], linked);
    expect(out.map((i) => [i.id, i.date])).toEqual([
      ["asset:tool", "2024-03-09"],
      ["log:2025-12-19:0000abcd", "2025-12-19"],
      ["asset:web", "2025-11-30"],
    ]);
  });

  it("정하지 않은 것(등록한 날로 채운 값)은 작품 파일의 날짜 그대로다", () => {
    expect(applyPostDates(built, [app({ date: "2026-11-16", date_set: false })], [service({ date: "2026-11-26" })], linked)).toBe(built);
  });

  it("목록을 받지 못했거나, 이어지지 않았거나, 회원 앱이거나, 날짜가 같으면 받은 목록 그대로", () => {
    expect(applyPostDates(built, null, null, linked)).toBe(built);
    expect(applyPostDates(built, [app({ date: "2024-03-09", date_set: true })], null, none)).toBe(built);
    expect(applyPostDates(built, [app({ date: "2024-03-09", date_set: true, official: false })], null, linked)).toBe(built);
    expect(applyPostDates(built, [app({ date: "2026-10-18", date_set: true })], null, linked)).toBe(built);
  });

  it("mergeTimeline 이 바뀐 날짜로 다시 최신순으로 늘어놓는다", () => {
    const merged = mergeTimeline(built, lists({ apps: [app({ date: "2024-03-09", date_set: true })] }), linked);
    expect(merged.map((i) => [i.date, i.title])).toEqual([
      ["2025-12-19", "웹 개발 시작"],
      ["2025-12-19", "웹"],
      ["2024-03-09", "도구"],
    ]);
  });
});

describe("mergeTimeline: 빌드된 Life Log 에 공식 앱·서비스를 더한다", () => {
  const built = [item({ date: "2026-11-27", title: "최근 작품" }), item({ date: "2025-12", title: "예전 이정표", kind: "start" })];

  it("목록을 아직 받지 못하면(null) 빌드된 기록 그대로", () => {
    expect(mergeTimeline(built, lists({}), none)).toBe(built);
  });

  it("더한 줄도 날짜 최신순으로 끼운다", () => {
    const merged = mergeTimeline(
      built,
      lists({
        apps: [app({ name: "새 앱", published_at: "2026-11-30T01:00:00+00:00" })],
        services: [service({ name: "중간 서비스", published_at: "2026-01-05T00:00:00+00:00" })],
        videos: [video({ title: "새 영상", date: "2026-12-01" })],
      }),
      none,
    );
    expect(merged.map((i) => [i.date, i.title])).toEqual([
      ["2026-12-01", "새 영상"],
      ["2026-11-30", "새 앱"],
      ["2026-11-27", "최근 작품"],
      ["2026-01-05", "중간 서비스"],
      ["2025-12", "예전 이정표"],
    ]);
  });
});

describe("videoTimelineItems: 운영자가 넣은 Story 영상 (ADR-0022, 2026-12-01 사용자 요청)", () => {
  it("공개한 영상은 영상의 날짜에 '영상' 작품으로 들어가고 영상 보기 화면으로 간다. 설명은 글자만", () => {
    expect(videoTimelineItems([video({})])).toEqual([
      {
        date: "2026-12-01",
        title: "클로드코드 사용법 바뀜",
        kind: "asset",
        description: "굵게 쓴 설명과 링크",
        href: "/story/video/watch/?v=nCDUQQTn",
        assetType: "video",
        draft: false,
        id: "video:nCDUQQTn",
        at: "2026-11-30T22:03:54+00:00",
      },
    ]);
  });

  it("운영자에게 오는 비공개 영상은 빼고, 설명이 없으면 설명 줄을 두지 않는다", () => {
    expect(videoTimelineItems([video({ published: false }), video({ code: "b", published: true, description: "" })]).map((i) => [i.href, i.description])).toEqual([
      ["/story/video/watch/?v=b", undefined],
    ]);
  });

  it("영상은 다른 작품과 묶지 않는다 (본줄)", () => {
    expect(videoTimelineItems([video({})])[0]?.family).toBeUndefined();
  });

  it("목록을 받지 못하면(null) 없다", () => {
    expect(videoTimelineItems(null)).toEqual([]);
  });
});

describe("부모 노드 (ADR-0025, 2026-12-04 사용자 요청): 운영자가 고른 관계를 줄에 단다", () => {
  const rev1 = video({ code: "Rev1Code", title: "JohnnoBot rev1.0", date: "2012-05-01" });
  const rev2 = video({ code: "Rev2Code", title: "JohnnoBot rev2.0", date: "2012-09-01" });
  const rev3 = video({ code: "Rev3Code", title: "JohnnoBot rev3.0", date: "2013-02-01" });
  const built = [item({ date: "2012-09-01", title: "같은 날 작품", id: "asset:same-day" }), item({ date: "2011-01-01", title: "이름표 없는 기록" })];
  const links = [
    { child: "video:Rev2Code", parent: "video:Rev1Code" },
    { child: "video:Rev3Code", parent: "video:Rev1Code" },
  ];

  it("관계가 없으면(받지 못했거나 비어 있으면) 받은 목록 그대로, 있으면 자식 줄에 parent 를 단다", () => {
    expect(applyParents(built, null)).toBe(built);
    expect(applyParents(built, [])).toBe(built);
    const merged = mergeTimeline(built, lists({ videos: [rev1, rev2, rev3] }), none, links);
    expect(merged.map((i) => [i.id, i.parent])).toEqual([
      ["video:Rev3Code", "video:Rev1Code"],
      ["asset:same-day", undefined],
      ["video:Rev2Code", "video:Rev1Code"],
      ["video:Rev1Code", undefined],
      [undefined, undefined],
    ]);
    // 빌드된 줄도 부모를 가질 수 있다 (이름표로 가리킨다)
    expect(applyParents(built, [{ child: "asset:same-day", parent: "video:Rev1Code" }])[0]?.parent).toBe("video:Rev1Code");
  });

  it("부모로 고를 수 있는 기록: 같은 날이거나 더 이른, 이름표가 있는 다른 기록", () => {
    const merged = mergeTimeline(built, lists({ videos: [rev1, rev2, rev3] }), none, links);
    const of = (id: string) => parentChoices(merged, merged.find((i) => i.id === id)!).map((i) => i.id);
    expect(of("video:Rev3Code")).toEqual(["asset:same-day", "video:Rev2Code", "video:Rev1Code"]);
    expect(of("video:Rev2Code")).toEqual(["asset:same-day", "video:Rev1Code"]);
    expect(of("video:Rev1Code")).toEqual([]);
    expect(parentChoices(merged, merged[merged.length - 1]!)).toEqual([]); // 이름표가 없는 기록은 부모를 고르지 못한다
  });

  it("자기에서 갈라진 기록은 부모로 고를 수 없다 (고리가 된다)", () => {
    const sameDay = [
      item({ date: "2026-01-01", title: "A", id: "asset:a" }),
      item({ date: "2026-01-01", title: "B", id: "asset:b", parent: "asset:a" }),
      item({ date: "2026-01-01", title: "C", id: "asset:c", parent: "asset:b" }),
      item({ date: "2026-01-01", title: "D", id: "asset:d" }),
    ];
    expect(parentChoices(sameDay, sameDay[0]!).map((i) => i.id)).toEqual(["asset:d"]);
    expect(parentChoices(sameDay, sameDay[2]!).map((i) => i.id)).toEqual(["asset:a", "asset:b", "asset:d"]);
  });
});
