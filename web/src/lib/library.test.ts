import { describe, expect, it } from "vitest";

import { assetHref } from "./hrefs";
import { mergeOfficial, serviceCardSummary, storeCardSummary, videoCardSummary } from "./library";
import type { ServiceCard } from "./showroom";
import type { StoreCard } from "./store";
import type { StoryVideo } from "./story-video";
import type { AssetSummary } from "./types";

const card = (over: Partial<AssetSummary>): AssetSummary => ({
  slug: "x",
  href: "/library/x/",
  bookmark: "x",
  title: "X",
  type: "desktop-app",
  summary: "작품 파일 소개",
  status: "live",
  date: "2026-01-01",
  tags: ["태그"],
  icon: "/media/x/icon.png",
  featured: false,
  draft: false,
  ...over,
});

const app = (over: Partial<StoreCard>): StoreCard => ({
  code: "Ab12Cd34",
  official: true,
  name: "DB 이름",
  summary: "DB 소개",
  category: "utility",
  category_label: "유틸리티",
  publisher: "JohnnyStudio",
  has_icon: true,
  version: "1.0.0",
  arch: "x64",
  size: 1000,
  updated_at: "2026-11-20T03:00:00+00:00",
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
  ...over,
});

const linkedApp = card({ slug: "tool", storeApp: "Ab12Cd34", href: "/store/app/?id=Ab12Cd34", bookmark: "tool", title: "Tool" });
const linkedSvc = card({ slug: "web", type: "web-app", showroomService: "Xy98Zw76", href: "/showroom/service/?id=Xy98Zw76", bookmark: "web", title: "Web", quickAction: { label: "실행", href: "https://old.example/" } });
const plain = card({ slug: "video", type: "video", href: "/library/video/", bookmark: "video", title: "Video" });

describe("assetHref", () => {
  it("Store·Showroom 코드가 있으면 그 화면, 없으면 Library 상세", () => {
    expect(assetHref({ slug: "a", storeApp: "Ab12Cd34" })).toBe("/store/app/?id=Ab12Cd34");
    expect(assetHref({ slug: "a", showroomService: "Xy98Zw76" })).toBe("/showroom/service/?id=Xy98Zw76");
    expect(assetHref({ slug: "a" })).toBe("/library/a/");
  });
});

describe("mergeOfficial: Library 를 Store·Showroom 의 공식 목록에 맞춘다", () => {
  it("목록을 아직 받지 못하면(null) 작품 파일의 카드 그대로", () => {
    expect(mergeOfficial([linkedApp, linkedSvc, plain], null, null)).toEqual([linkedApp, linkedSvc, plain]);
  });

  it("이어진 작품은 이름·소개를 Store·Showroom 의 것으로, 그 밖(slug·즐겨찾기·태그·아이콘·날짜)은 작품 파일 그대로", () => {
    const [a, s, p] = mergeOfficial([linkedApp, linkedSvc, plain], [app({})], [service({})]);
    expect(a).toEqual({ ...linkedApp, title: "DB 이름", summary: "DB 소개" });
    expect(s).toEqual({ ...linkedSvc, title: "DB 서비스", summary: "DB 서비스 소개", quickAction: { label: "실행", href: "https://svc.example/" } });
    expect(p).toBe(plain);
  });

  it("이어진 작품의 날짜: Store·Showroom 화면에서 정했으면(date_set) 그 날짜, 아니면 작품 파일의 날짜 (ADR-0034)", () => {
    const [a, s] = mergeOfficial([linkedApp, linkedSvc], [app({ date: "2024-03-09", date_set: true })], [service({ date: "2026-11-26", date_set: false })]);
    expect([a?.date, s?.date]).toEqual(["2024-03-09", "2026-01-01"]);
  });

  it("Store·Showroom 에서 내리거나 숨긴 작품은 빠진다 (받은 쪽만)", () => {
    expect(mergeOfficial([linkedApp, linkedSvc, plain], [], null).map((x) => x.slug)).toEqual(["web", "video"]);
    expect(mergeOfficial([linkedApp, linkedSvc, plain], null, []).map((x) => x.slug)).toEqual(["tool", "video"]);
  });

  it("작품 파일 없이 Store·Showroom 에만 올린 공식 앱·서비스를 더한다", () => {
    const more = mergeOfficial([linkedApp], [app({}), app({ code: "New11111", name: "새 앱" })], [service({ code: "Svc22222", name: "새 서비스" })]);
    expect(more.map((x) => [x.slug, x.href, x.bookmark])).toEqual([
      ["tool", "/store/app/?id=Ab12Cd34", "tool"],
      ["store:New11111", "/store/app/?id=New11111", "store:New11111"],
      ["showroom:Svc22222", "/showroom/service/?id=Svc22222", null],
    ]);
  });

  it("공식이 아니라고 온 것은 넣지 않는다", () => {
    expect(mergeOfficial([], [app({ official: false })], [service({ official: false })])).toEqual([]);
  });
});

describe("웹 서비스 카드의 큰 화면 그림 (2026-11-28)", () => {
  const cover = { id: "0daa6d9ea1cbb752", caption: "홈 화면", width: 1600, height: 900 };
  it("Showroom 그림 모음의 첫 장을 cover 로, 그림 설명을 대체 글로", () => {
    const [web] = mergeOfficial([linkedSvc], null, [service({ cover })]);
    expect(web?.cover).toBe("/api/showroom/services/Xy98Zw76/gallery/0daa6d9ea1cbb752");
    expect(web?.coverAlt).toBe("홈 화면");
    expect(serviceCardSummary(service({ cover })).cover).toBe(web?.cover);
  });
  it("그림 모음이 없으면 예전 화면 그림, 그것도 없으면 작품 파일의 cover 그대로", () => {
    expect(serviceCardSummary(service({ has_screenshot: true })).cover).toBe("/api/showroom/services/Xy98Zw76/screenshot?v=2026-11-21T03%3A00%3A00%2B00%3A00");
    const [kept] = mergeOfficial([{ ...linkedSvc, cover: "/media/web/cover.png" }], null, [service({ cover: null })]);
    expect(kept?.cover).toBe("/media/web/cover.png");
    expect(serviceCardSummary(service({})).cover).toBeUndefined();
  });
});

describe("Store·Showroom 에만 있는 공식 카드", () => {
  it("Store 앱: 데스크톱 앱, 아이콘은 API, 날짜는 마지막 공개 버전", () => {
    expect(storeCardSummary(app({}))).toMatchObject({
      type: "desktop-app",
      title: "DB 이름",
      date: "2026-11-20",
      icon: "/api/store/apps/Ab12Cd34/icon?v=2026-11-20T03%3A00%3A00%2B00%3A00",
      tags: [],
    });
    expect(storeCardSummary(app({ has_icon: false })).icon).toBeUndefined();
  });

  it("Store 의 Android 앱은 안드로이드 앱 칸, macOS·Linux 앱은 데스크톱 앱 칸 (ADR-0020)", () => {
    expect(storeCardSummary(app({ platform: "android" })).type).toBe("android-app");
    expect(storeCardSummary(app({ platform: "macos" })).type).toBe("desktop-app");
    expect(storeCardSummary(app({ platform: "linux" })).type).toBe("desktop-app");
  });

  it("Showroom 서비스: 웹 서비스, 카드에서 바로 실행, 즐겨찾기 없음", () => {
    expect(serviceCardSummary(service({}))).toMatchObject({ type: "web-app", bookmark: null, quickAction: { label: "실행", href: "https://svc.example/" }, icon: undefined });
  });
});

describe("Library 에 Story 영상도 보인다 (ADR-0026, 2026-12-04 사용자 요청)", () => {
  const video = (over: Partial<StoryVideo>): StoryVideo => ({
    code: "nCDUQQTn",
    source: "youtube",
    youtube_id: "abcdefghijk",
    format: null,
    title: "JohnnoBot rev1.0",
    description: "**굵게** 쓴 설명",
    date: "2012-05-01",
    duration: 95,
    has_thumbnail: false,
    created_at: "2026-11-30T22:00:00+00:00",
    updated_at: "2026-11-30T22:03:54+00:00",
    published_at: "2026-11-30T22:03:54+00:00",
    ...over,
  });

  it("공개한 영상은 '영상' 카드로 들어가고 영상 보기 화면으로 간다. 그림은 썸네일, 소개는 설명의 글자만", () => {
    expect(videoCardSummary(video({}))).toEqual({
      slug: "video:nCDUQQTn",
      href: "/story/video/watch/?v=nCDUQQTn",
      bookmark: null,
      title: "JohnnoBot rev1.0",
      type: "video",
      summary: "굵게 쓴 설명",
      status: "live",
      date: "2012-05-01",
      tags: [],
      cover: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
      coverAlt: "JohnnoBot rev1.0 썸네일",
      featured: false,
      draft: false,
    });
    // 올린 썸네일이 있으면 그 그림, 파일 영상에 썸네일이 없으면 그림 없이 (유형 아이콘)
    expect(videoCardSummary(video({ has_thumbnail: true })).cover).toMatch(/^\/api\/story\/videos\/nCDUQQTn\/thumbnail\?v=/);
    expect(videoCardSummary(video({ source: "file", youtube_id: null, format: "mp4" })).cover).toBeUndefined();
  });

  it("작품 카드 뒤에 더한다. 운영자에게 오는 비공개 영상은 빼고, 목록을 받지 못하면(null) 더하지 않는다", () => {
    const merged = mergeOfficial([plain], null, null, [video({}), video({ code: "Hidden11", published: false }), video({ code: "Shown222", published: true })]);
    expect(merged.map((x) => [x.slug, x.type])).toEqual([
      ["video", "video"],
      ["video:nCDUQQTn", "video"],
      ["video:Shown222", "video"],
    ]);
    expect(mergeOfficial([plain], null, null, null)).toEqual([plain]);
    expect(mergeOfficial([plain], null, null)).toEqual([plain]);
  });
});
