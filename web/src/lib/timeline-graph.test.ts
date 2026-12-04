import { describe, expect, it } from "vitest";

import { arrangeTimeline, familyKey, laneCount, logNodeId, resolveParents } from "./timeline-graph";
import type { TimelineItem } from "./types";

const item = (title: string, date: string, over: Partial<TimelineItem> = {}): TimelineItem => ({
  date,
  title,
  kind: "asset",
  draft: false,
  ...over,
});

const product = (title: string, date: string, assetType: TimelineItem["assetType"], over: Partial<TimelineItem> = {}) =>
  item(title, date, { assetType, family: familyKey(title), ...over });

const view = (items: TimelineItem[]) => arrangeTimeline(items).map((r) => [r.item.title, r.item.assetType ?? "-", r.lane, r.segments.map((s) => `${s.lane}${s.kind}`).join(" "), r.branchFrom ?? ""]);

describe("familyKey: 같은 작품인지 가리는 이름", () => {
  it("대소문자·괄호 속 설명·띄어쓰기 차이는 보지 않는다", () => {
    expect(familyKey("Pingpong League (탁구 리그 관리 시스템)")).toBe("pingpong league");
    expect(familyKey("  pingpong   LEAGUE ")).toBe("pingpong league");
    expect(familyKey("TakeScreenShot")).toBe(familyKey("takescreenshot"));
  });

  it("괄호만 있는 이름은 전체 이름으로", () => {
    expect(familyKey("(베타)")).toBe("(베타)");
  });
});

describe("arrangeTimeline: 먼저 공개한 유형이 본줄, 나중에 더한 다른 유형은 브랜치 (2026-12-01 사용자 요청)", () => {
  it("웹 서비스를 먼저, 안드로이드 앱을 나중에 공개하면 앱은 웹 서비스에서 갈라진 브랜치다", () => {
    const rows = view([
      product("Pingpong League (탁구 리그 관리 시스템)", "2026-11-28", "web-app"),
      product("Pingpong League (탁구 리그 관리 시스템)", "2026-11-30", "android-app"),
      item("다른 작품", "2026-11-29", { assetType: "desktop-app", family: "다른 작품" }),
    ]);
    expect(rows).toEqual([
      ["Pingpong League (탁구 리그 관리 시스템)", "android-app", 1, "1down", "web-app"],
      ["다른 작품", "desktop-app", 0, "1full", ""],
      ["Pingpong League (탁구 리그 관리 시스템)", "web-app", 0, "1fork", ""],
    ]);
  });

  it("앱을 먼저 공개했으면 앱이 본줄이고 웹 서비스가 브랜치다", () => {
    const rows = view([product("My Claude Inspector", "2026-11-19", "desktop-app"), product("My Claude Inspector", "2026-11-28", "web-app")]);
    expect(rows).toEqual([
      ["My Claude Inspector", "web-app", 1, "1down", "desktop-app"],
      ["My Claude Inspector", "desktop-app", 0, "1fork", ""],
    ]);
  });

  it("같은 날 공개했으면 브랜치 줄이 위에 온다 (갈라진 곳은 아래)", () => {
    const rows = view([
      product("Tool", "2026-11-28", "web-app"),
      item("같은 날 다른 기록", "2026-11-28"),
      product("Tool", "2026-11-28", "android-app"),
    ]);
    expect(rows[0]?.slice(0, 3)).toEqual(["Tool", "android-app", 1]);
    expect(rows.find((r) => r[1] === "web-app")?.[3]).toBe("1fork");
  });

  it("같은 날이면 공개 시각이 이른 쪽이 본줄, 시각이 없는 작품 파일 줄은 API 에서 온 줄보다 먼저로 본다", () => {
    const byTime = arrangeTimeline([
      product("Tool", "2026-11-28", "android-app", { at: "2026-11-28T01:00:00+00:00" }),
      product("Tool", "2026-11-28", "web-app", { at: "2026-11-28T03:00:00+00:00" }),
    ]);
    expect(byTime.map((r) => [r.item.assetType, r.lane])).toEqual([
      ["web-app", 1],
      ["android-app", 0],
    ]);
    const fileFirst = arrangeTimeline([
      product("Tool", "2026-11-28", "web-app", { at: "2026-11-28T01:00:00+00:00" }),
      product("Tool", "2026-11-28", "desktop-app"),
    ]);
    expect(fileFirst.find((r) => r.lane === 0)?.item.assetType).toBe("desktop-app");
  });

  it("브랜치는 그보다 앞선 본줄 중 가장 최근 줄(마일스톤 포함)에서 갈라진다", () => {
    const rows = view([
      item("Arkurator 개발 시작", "2025-12-19", { kind: "start", assetType: "web-app", family: "arkurator" }),
      item("Arkurator 서버 이전", "2026-10-03", { kind: "milestone", assetType: "web-app", family: "arkurator" }),
      product("Arkurator", "2026-11-30", "android-app"),
    ]);
    expect(rows).toEqual([
      ["Arkurator", "android-app", 1, "1down", "web-app"],
      ["Arkurator 서버 이전", "web-app", 0, "1fork", ""],
      ["Arkurator 개발 시작", "web-app", 0, "", ""],
    ]);
  });

  it("같은 유형의 줄이 더 있으면 같은 브랜치에 이어진다", () => {
    const rows = view([
      product("Tool", "2026-01-01", "web-app"),
      product("Tool", "2026-02-01", "android-app"),
      product("Tool", "2026-03-01", "android-app"),
    ]);
    expect(rows.map((r) => [r[2], r[3]])).toEqual([
      [1, "1down"],
      [1, "1full"],
      [0, "1fork"],
    ]);
  });

  it("위아래로 겹치는 브랜치는 다른 칸, 겹치지 않으면 같은 칸을 쓴다", () => {
    const overlap = arrangeTimeline([
      product("A", "2026-11-28", "web-app"),
      product("A", "2026-11-30", "android-app"),
      product("B", "2026-11-19", "desktop-app"),
      product("B", "2026-11-29", "web-app"),
    ]);
    expect(overlap.map((r) => [r.item.title, r.lane])).toEqual([
      ["A", 1],
      ["B", 2],
      ["A", 0],
      ["B", 0],
    ]);
    expect(laneCount(overlap)).toBe(3);

    const apart = arrangeTimeline([
      product("A", "2026-11-28", "web-app"),
      product("A", "2026-11-30", "android-app"),
      product("B", "2026-11-01", "desktop-app"),
      product("B", "2026-11-02", "web-app"),
    ]);
    expect(apart.filter((r) => r.lane > 0).map((r) => r.lane)).toEqual([1, 1]);
    expect(laneCount(apart)).toBe(2);
  });

  it("묶을 작품이 없으면 모두 본줄, 칸은 하나", () => {
    const rows = arrangeTimeline([item("영상", "2026-12-01", { assetType: "video" }), product("혼자", "2026-11-01", "web-app")]);
    expect(rows.map((r) => [r.lane, r.segments.length])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(laneCount(rows)).toBe(1);
  });
});

describe("부모 노드 (ADR-0025, 2026-12-04 사용자 요청): 운영자가 고른 부모에서 갈라진 브랜치", () => {
  const node = (title: string, date: string, parent?: string, over: Partial<TimelineItem> = {}) =>
    item(title, date, { id: `video:${title}`, assetType: "video", ...(parent ? { parent: `video:${parent}` } : {}), ...over });
  /** [제목, 칸, 선, 부모 제목] */
  const graph = (items: TimelineItem[]) =>
    arrangeTimeline(items).map((r) => [
      r.item.title,
      r.lane,
      r.segments.map((s) => (s.kind === "fork" ? `${s.from}>${s.lane}fork` : `${s.lane}${s.kind}`)).join(" "),
      r.branchParent?.title ?? "",
    ]);

  it("부모를 고르지 않은 기록은 루트: 본줄에 시간순", () => {
    expect(graph([node("rev1", "2012-05-01"), node("rev2", "2012-09-01"), node("다른 영상", "2012-07-01")])).toEqual([
      ["rev2", 0, "", ""],
      ["다른 영상", 0, "", ""],
      ["rev1", 0, "", ""],
    ]);
  });

  it("rev2.0 의 부모로 rev1.0 을 고르면 rev2.0 은 rev1.0 에서 갈라진 브랜치에 놓인다", () => {
    expect(graph([node("rev1", "2012-05-01"), node("rev2", "2012-09-01", "rev1"), node("다른 영상", "2012-07-01")])).toEqual([
      ["rev2", 1, "1down", "rev1"],
      ["다른 영상", 0, "1full", ""],
      ["rev1", 0, "0>1fork", ""],
    ]);
  });

  it("같은 부모를 고른 기록들은 브랜치 하나에 시간순으로 놓인다", () => {
    const rows = graph([
      node("rev3", "2013-02-01", "rev1"),
      node("rev1", "2012-05-01"),
      node("본줄 기록", "2012-12-01"),
      node("rev2", "2012-09-01", "rev1"),
      node("rev4", "2014-01-01", "rev1"),
    ]);
    expect(rows).toEqual([
      ["rev4", 1, "1down", "rev1"],
      ["rev3", 1, "1full", "rev1"],
      ["본줄 기록", 0, "1full", ""],
      ["rev2", 1, "1full", "rev1"],
      ["rev1", 0, "0>1fork", ""],
    ]);
    expect(laneCount(arrangeTimeline([node("rev1", "2012-05-01"), node("rev2", "2012-09-01", "rev1")]))).toBe(2);
  });

  it("브랜치 위의 기록도 부모가 될 수 있다: 그 기록의 칸 오른쪽에 새 브랜치가 생긴다", () => {
    const rows = graph([node("rev1", "2012-05-01"), node("rev2", "2012-09-01", "rev1"), node("rev2 개조", "2013-01-01", "rev2"), node("rev3", "2013-06-01", "rev1")]);
    expect(rows).toEqual([
      ["rev3", 1, "1down", "rev1"],
      ["rev2 개조", 2, "1full 2down", "rev2"],
      ["rev2", 1, "1full 1>2fork", "rev1"],
      ["rev1", 0, "0>1fork", ""],
    ]);
  });

  it("서로 다른 부모의 브랜치가 위아래로 겹치면 다른 칸, 겹치지 않으면 같은 칸", () => {
    const overlap = arrangeTimeline([node("a", "2020-01-01"), node("b", "2020-02-01"), node("a2", "2020-04-01", "a"), node("b2", "2020-03-01", "b")]);
    expect(overlap.map((r) => [r.item.title, r.lane])).toEqual([
      ["a2", 1],
      ["b2", 2],
      ["b", 0],
      ["a", 0],
    ]);
    const apart = arrangeTimeline([node("a", "2020-01-01"), node("a2", "2020-02-01", "a"), node("b", "2020-03-01"), node("b2", "2020-04-01", "b")]);
    expect(apart.map((r) => r.lane)).toEqual([1, 0, 1, 0]);
  });

  it("같은 날이면 자식을 부모 위에 둔다 (갈라진 곳은 아래)", () => {
    const rows = graph([node("부모", "2026-12-04"), node("손자", "2026-12-04", "자식"), node("자식", "2026-12-04", "부모")]);
    expect(rows.map((r) => [r[0], r[1]])).toEqual([
      ["손자", 2],
      ["자식", 1],
      ["부모", 0],
    ]);
  });

  it("그릴 수 없는 부모(목록에 없다, 자식보다 나중, 자기 자신)는 따지지 않고 루트로 둔다", () => {
    const rows = graph([
      node("없는 부모의 자식", "2026-03-01", "없다"),
      node("나중 부모", "2026-02-01"),
      node("이른 자식", "2026-01-01", "나중 부모"),
      node("자기", "2025-12-01", "자기"),
    ]);
    expect(rows.map((r) => [r[1], r[2], r[3]])).toEqual([
      [0, "", ""],
      [0, "", ""],
      [0, "", ""],
      [0, "", ""],
    ]);
  });

  it("고리는 먼저 만난 곳에서 끊는다 (API 가 막지만, 그려도 멈추지 않는다)", () => {
    const loop = [node("a", "2026-01-01", "b"), node("b", "2026-01-01", "a")];
    const parents = resolveParents(loop);
    expect([parents.has(loop[0]!), parents.get(loop[1]!)?.title]).toEqual([false, "a"]);
    expect(arrangeTimeline(loop).map((r) => [r.item.title, r.lane])).toEqual([
      ["b", 1],
      ["a", 0],
    ]);
  });

  it("고른 부모가 유형 브랜치보다 먼저다: 부모를 고른 줄은 같은 이름·다른 유형을 따지지 않는다", () => {
    const rows = arrangeTimeline([
      product("Tool", "2026-01-01", "web-app", { id: "service:Tool1111" }),
      product("Tool", "2026-02-01", "android-app", { id: "app:Tool2222" }),
      product("Tool", "2026-03-01", "android-app", { id: "app:Tool3333", parent: "asset:other" }),
      item("다른 작품", "2025-06-01", { id: "asset:other", assetType: "hardware" }),
    ]);
    expect(rows.map((r) => [r.item.id, r.lane, r.branchFrom ?? "", r.branchParent?.title ?? ""])).toEqual([
      ["app:Tool3333", 1, "", "다른 작품"], // 위에서 시작하는 브랜치가 왼쪽 칸을 먼저 쓴다
      ["app:Tool2222", 2, "web-app", ""],
      ["service:Tool1111", 0, "", ""],
      ["asset:other", 0, "", ""],
    ]);
  });

  it("유형 브랜치 위의 기록에서 갈라지면 그 칸 오른쪽에 놓인다", () => {
    const rows = arrangeTimeline([
      product("Tool", "2026-01-01", "web-app", { id: "service:Tool1111" }),
      product("Tool", "2026-02-01", "android-app", { id: "app:Tool2222" }),
      item("앱 소개 영상", "2026-03-01", { id: "video:Intro111", assetType: "video", parent: "app:Tool2222" }),
    ]);
    expect(rows.map((r) => [r.item.id, r.lane])).toEqual([
      ["video:Intro111", 2],
      ["app:Tool2222", 1],
      ["service:Tool1111", 0],
    ]);
    expect(rows[1]?.segments).toEqual([
      { lane: 2, kind: "fork", from: 1 },
      { lane: 1, kind: "down" },
    ]);
  });

  it("칸은 본줄 포함 4칸까지: 더 깊으면 마지막 칸을 함께 쓴다", () => {
    const rows = arrangeTimeline([node("n0", "2020-01-01"), node("n1", "2020-02-01", "n0"), node("n2", "2020-03-01", "n1"), node("n3", "2020-04-01", "n2"), node("n4", "2020-05-01", "n3")]);
    expect(rows.map((r) => r.lane)).toEqual([3, 3, 2, 1, 0]);
    expect(laneCount(rows)).toBe(4);
  });
});

describe("logNodeId: content/lifelog.yaml 마일스톤의 이름표", () => {
  it("날짜와 제목 해시(16진수 8자리)로 만든다. API 가 받는 모양이다 (app/lifelog.py 의 KEY_PATTERN)", () => {
    const pattern = /^log:\d{4}(?:-\d{2}){0,2}:[0-9a-f]{8}$/;
    for (const [date, title] of [
      ["2025-12-19", "Arkurator 개발 시작"],
      ["2026-06", "Arkwave 에서 Arkurator 로 이름을 바꾸다"],
      ["2026", ""],
    ] as const) {
      expect(logNodeId(date, title)).toMatch(pattern);
    }
    expect(logNodeId("2025-12-19", "Arkurator 개발 시작")).toBe(logNodeId("2025-12-19", "Arkurator 개발 시작"));
    expect(logNodeId("2025-12-19", "Arkurator 개발 시작")).not.toBe(logNodeId("2025-12-19", "Arkurator 개발 시작!"));
    expect(logNodeId("2025-12-19", "같은 제목")).not.toBe(logNodeId("2025-12-20", "같은 제목"));
  });
});
