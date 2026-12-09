import { describe, expect, it } from "vitest";

import { flatNav, HISTORY_NAV, isActive, isGroup, isGroupActive, isItemActive, libraryNav, LIBRARY_CRUMB, mainNav, NAV_MEMBER, storeNav, visibleTabs } from "./nav";
import { isStoryType, typeHref } from "./story";

const BLOG = "https://atozcode.tistory.com/";

describe("주 메뉴", () => {
  it("Library · myStory · Work with me · About | Store · Showroom (2026-12-05 사용자 요청, ADR-0032)", () => {
    expect(mainNav(BLOG).map((e) => e.label)).toEqual(["Library", "myStory", "Work with me", "About"]);
    expect(NAV_MEMBER.map((e) => e.label)).toEqual(["Store", "Showroom"]);
    expect(NAV_MEMBER.filter(isGroup).map((g) => g.label)).toEqual(["Store"]);
  });

  it("묶음은 펼치지 않고 바로 묶음 주소로 간다: Library 는 /library/, Store 는 '전체 앱'(/store/) (ADR-0032)", () => {
    const library = mainNav(BLOG).find(isGroup)!;
    expect(library).toMatchObject({ label: "Library", href: "/library/", spread: true });
    expect(LIBRARY_CRUMB).toEqual({ label: "Library", href: "/library/" });
    const store = storeNav();
    expect(store).toMatchObject({ label: "Store", href: "/store/" });
    expect(store.items[0]).toMatchObject({ label: "전체 앱", href: store.href });
    // 바닥글에 풀어 놓는 묶음은 Library 뿐이다
    expect([...mainNav(BLOG), ...NAV_MEMBER].filter(isGroup).filter((g) => g.spread).map((g) => g.label)).toEqual(["Library"]);
  });

  it("myStory(전의 Life Log·History)는 맨 위 칸이다 (Library 묶음 안에 없다). 주소는 /history/ 다 (ADR-0030)", () => {
    const log = mainNav(BLOG).find((e) => e.label === "myStory")!;
    expect(isGroup(log)).toBe(false);
    expect(log).toMatchObject({ href: "/history/" });
    expect(HISTORY_NAV).toEqual({ href: "/history/", label: "myStory" });
    expect(flatNav(BLOG).map((i) => i.label)).not.toContain("Life Log");
    expect(flatNav(BLOG).map((i) => i.label)).not.toContain("History");
    expect(libraryNav(BLOG).items.map((i) => i.href)).not.toContain("/history/");
  });

  it("Store 묶음(머리글의 탭): 전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱 (ADR-0020)", () => {
    const store = storeNav();
    expect(store.items.map((i) => i.label)).toEqual(["전체 앱", "Windows 앱", "Android 앱", "Mac 앱", "Linux 앱"]);
    expect(store.items.map((i) => i.href)).toEqual(["/store/", "/store/windows/", "/store/android/", "/store/macos/", "/store/linux/"]);
  });

  it("'전체 앱'은 /store/ 에서만 켜지고, Store 는 그 아래 어느 페이지에서나 켜진다", () => {
    const store = storeNav();
    const [all, windows] = store.items;
    expect(isItemActive("/store/", all!)).toBe(true);
    expect(isItemActive("/store/android/", all!)).toBe(false);
    expect(isItemActive("/store/windows/", windows!)).toBe(true);
    for (const path of ["/store/", "/store/linux/", "/store/app/", "/store/new/"]) expect(isGroupActive(path, store)).toBe(true);
    expect(isGroupActive("/showroom/", store)).toBe(false);
  });

  it("Library 묶음(머리글의 탭): Library · Blog · 영상 · 사진 · 글 · 하드웨어", () => {
    const library = libraryNav(BLOG);
    expect(library.items.map((i) => i.label)).toEqual(["Library", "Blog", "영상", "사진", "글", "하드웨어"]);
    expect(library.items.map((i) => i.href)).toEqual(["/library/", BLOG, "/story/video/", "/story/photo/", "/story/article/", "/story/hardware/"]);
    expect(library.items.find((i) => i.label === "Blog")?.external).toBe(true);
  });

  it("블로그 주소가 없으면 Blog 를 뺀다", () => {
    expect(libraryNav().items.map((i) => i.label)).not.toContain("Blog");
  });

  it("하위 페이지에서도 켜지고, Library 는 묶음의 페이지 중 하나면 켜진다 (myStory 에서는 켜지지 않는다)", () => {
    expect(isActive("/store/app/", "/store/")).toBe(true);
    expect(isActive("/showroom/service/", "/showroom/")).toBe(true);
    expect(isActive("/store/app/", "/library/")).toBe(false);
    expect(isActive("/", BLOG)).toBe(false);
    const library = mainNav(BLOG).find(isGroup)!;
    for (const path of ["/library/", "/library/some-asset/", "/story/photo/", "/story/video/watch/"]) expect(isGroupActive(path, library)).toBe(true);
    expect(isGroupActive("/history/", library)).toBe(false);
    expect(isGroupActive("/work/", library)).toBe(false);
    expect(isActive("/history/", "/history/")).toBe(true);
  });

  it("바닥글은 Library 묶음을 풀어 한 줄로 늘어놓고, Store 는 이름 하나로", () => {
    expect(flatNav(BLOG).map((i) => i.label)).toEqual([
      "Library", "Blog", "영상", "사진", "글", "하드웨어", "myStory", "Work with me", "About", "Store", "Showroom",
    ]);
    expect(flatNav(BLOG).find((i) => i.label === "Store")?.href).toBe("/store/");
  });

  it("내용이 없는 유형은 바닥글에서 빠지고, 탭에는 그 페이지에 있을 때와 운영자에게만 보인다 (2026-12-05)", () => {
    const empty = ["photo", "hardware"];
    expect(flatNav(BLOG, empty).map((i) => i.label)).toEqual(["Library", "Blog", "영상", "글", "myStory", "Work with me", "About", "Store", "Showroom"]);
    const { items } = libraryNav(BLOG, empty);
    expect(items.filter((i) => i.empty).map((i) => i.label)).toEqual(["사진", "하드웨어"]);
    expect(visibleTabs(items, "/library/", false).map((i) => i.label)).toEqual(["Library", "Blog", "영상", "글"]);
    expect(visibleTabs(items, "/story/photo/", false).map((i) => i.label)).toEqual(["Library", "Blog", "영상", "사진", "글"]);
    expect(visibleTabs(items, "/library/", true).map((i) => i.label)).toEqual(["Library", "Blog", "영상", "사진", "글", "하드웨어"]);
    // 주소는 그대로 열린다: 숨긴 탭의 페이지에서도 헤더의 Library 가 켜진다
    expect(isGroupActive("/story/hardware/", libraryNav(BLOG, empty))).toBe(true);
  });

  it("영상·사진·글·하드웨어는 Story 페이지, 앱·서비스는 Library 의 유형 칸", () => {
    expect(typeHref("video")).toBe("/story/video/");
    expect(typeHref("gallery")).toBe("/story/photo/");
    expect(typeHref("desktop-app")).toBe("/library/?type=desktop-app");
    expect(["web-app", "desktop-app", "android-app", "web-package"].some((t) => isStoryType(t as never))).toBe(false);
  });
});
