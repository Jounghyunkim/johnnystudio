import { describe, expect, it } from "vitest";

import { flatNav, isActive, isGroup, isGroupActive, isItemActive, libraryNav, LIBRARY_CRUMB, mainNav, NAV_MEMBER, storeNav } from "./nav";
import { isStoryType, typeHref } from "./story";

const BLOG = "https://atozcode.tistory.com/";

describe("주 메뉴", () => {
  it("Life Log · Library · Work with me · About | Store ▾ · Showroom (2026-12-05 사용자 요청, ADR-0027)", () => {
    expect(mainNav(BLOG).map((e) => e.label)).toEqual(["Life Log", "Library", "Work with me", "About"]);
    expect(NAV_MEMBER.map((e) => e.label)).toEqual(["Store", "Showroom"]);
    expect(NAV_MEMBER.filter(isGroup).map((g) => g.label)).toEqual(["Store"]);
  });

  it("Library 는 펼치지 않고 바로 /library/ 로 간다. 펼치는 묶음은 Store 뿐이다", () => {
    const library = mainNav(BLOG).find(isGroup)!;
    expect(library).toMatchObject({ label: "Library", href: "/library/", direct: true });
    expect(LIBRARY_CRUMB).toEqual({ label: "Library", href: "/library/" });
    const dropdowns = [...mainNav(BLOG), ...NAV_MEMBER].filter(isGroup).filter((g) => !g.direct);
    expect(dropdowns.map((g) => g.label)).toEqual(["Store"]);
  });

  it("Life Log 는 맨 위 칸이다 (Library 묶음 안에 없다)", () => {
    const log = mainNav(BLOG).find((e) => e.label === "Life Log")!;
    expect(isGroup(log)).toBe(false);
    expect(log).toMatchObject({ href: "/log/" });
    expect(libraryNav(BLOG).items.map((i) => i.href)).not.toContain("/log/");
  });

  it("Store 아래: 전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱 (ADR-0020)", () => {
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

  it("하위 페이지에서도 켜지고, Library 는 묶음의 페이지 중 하나면 켜진다 (Life Log 에서는 켜지지 않는다)", () => {
    expect(isActive("/store/app/", "/store/")).toBe(true);
    expect(isActive("/showroom/service/", "/showroom/")).toBe(true);
    expect(isActive("/store/app/", "/library/")).toBe(false);
    expect(isActive("/", BLOG)).toBe(false);
    const library = mainNav(BLOG).find(isGroup)!;
    for (const path of ["/library/", "/library/some-asset/", "/story/photo/", "/story/video/watch/"]) expect(isGroupActive(path, library)).toBe(true);
    expect(isGroupActive("/log/", library)).toBe(false);
    expect(isGroupActive("/work/", library)).toBe(false);
    expect(isActive("/log/", "/log/")).toBe(true);
  });

  it("바닥글은 Library 묶음을 풀어 한 줄로 늘어놓고, Store 는 이름 하나로", () => {
    expect(flatNav(BLOG).map((i) => i.label)).toEqual([
      "Life Log", "Library", "Blog", "영상", "사진", "글", "하드웨어", "Work with me", "About", "Store", "Showroom",
    ]);
    expect(flatNav(BLOG).find((i) => i.label === "Store")?.href).toBe("/store/");
  });

  it("영상·사진·글·하드웨어는 Story 페이지, 앱·서비스는 Library 의 유형 칸", () => {
    expect(typeHref("video")).toBe("/story/video/");
    expect(typeHref("gallery")).toBe("/story/photo/");
    expect(typeHref("desktop-app")).toBe("/library/?type=desktop-app");
    expect(["web-app", "desktop-app", "android-app", "web-package"].some((t) => isStoryType(t as never))).toBe(false);
  });
});
