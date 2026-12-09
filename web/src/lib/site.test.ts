import { describe, expect, it } from "vitest";

import { BOOKMARKS_KEY } from "./bookmarks";
import { REMEMBERED_EMAIL_KEY } from "./remember-email";
import { memberSearch, siteEntries, sinceText } from "./site";
import { THEME_KEY } from "./theme-script";

describe("설정: 이 브라우저에 저장된 값", () => {
  it("JohnnyStudio 키만 고르고, 즐겨찾기 → 이메일 → 테마 → 그 밖의 순서로 둔다", () => {
    const entries = siteEntries([
      ["other-site:token", "x"],
      ["johnnystudio:zzz", "1"],
      [THEME_KEY, "light"],
      [BOOKMARKS_KEY, '["wlt"]'],
      [REMEMBERED_EMAIL_KEY, "dev@example.com"],
      ["johnnystudio:aaa", "2"],
    ]);
    expect(entries.map((e) => [e.key, e.kind])).toEqual([
      [BOOKMARKS_KEY, "bookmarks"],
      [REMEMBERED_EMAIL_KEY, "remembered-email"],
      [THEME_KEY, "theme"],
      ["johnnystudio:aaa", "other"],
      ["johnnystudio:zzz", "other"],
    ]);
  });

  it("크기는 키와 값의 UTF-8 바이트다", () => {
    expect(siteEntries([["johnnystudio:x", "한"]]).map((e) => e.bytes)).toEqual(["johnnystudio:x".length + 3]);
  });
});

describe("설정: 회원 목록 요청", () => {
  it("기본값은 빼고, 검색어는 앞뒤 빈칸을 지워 주소에 넣는다", () => {
    expect(memberSearch({ q: "", sort: "joined", page: 1 })).toBe("");
    expect(memberSearch({ q: "  kim ", sort: "email", page: 3 })).toBe("?q=kim&sort=email&page=3");
    expect(memberSearch({ q: "a&b=c 김", sort: "joined", page: 1 })).toBe("?q=a%26b%3Dc+%EA%B9%80");
  });

  it("지난 시간을 짧게 쓰고, 30일보다 오래되면 null", () => {
    const now = Date.parse("2026-11-29T12:00:00Z");
    expect(sinceText(null, now)).toBeNull();
    expect(sinceText("2026-11-29T11:59:30Z", now)).toBe("방금");
    expect(sinceText("2026-11-29T11:15:00Z", now)).toBe("45분 전");
    expect(sinceText("2026-11-29T07:00:00Z", now)).toBe("5시간 전");
    expect(sinceText("2026-11-26T12:00:00Z", now)).toBe("3일 전");
    expect(sinceText("2026-10-01T12:00:00Z", now)).toBeNull();
    expect(sinceText("이상한 값", now)).toBeNull();
  });
});
