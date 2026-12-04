import { describe, expect, it } from "vitest";

import { arcPath, columnPath, dayLabel, divergingPath, donutAngles, percent, periodChange, polar, runningSum, shortDay, ticks, weeklyChanges } from "./chart";

/** 2026-09-01 부터 하루씩, counts 의 값으로 */
const days = (counts: number[]) =>
  counts.map((count, i) => {
    const d = new Date(Date.UTC(2026, 8, 1 + i));
    return { date: d.toISOString().slice(0, 10), count };
  });

describe("차트 계산 (설정 > 사용자 현황)", () => {
  it("눈금은 0 부터 최댓값을 덮는 깔끔한 정수", () => {
    expect(ticks(0)).toEqual([0, 1]);
    expect(ticks(3)).toEqual([0, 1, 2, 3]);
    expect(ticks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(ticks(37)).toEqual([0, 10, 20, 30, 40]);
    expect(ticks(1234)).toEqual([0, 500, 1000, 1500]);
  });

  it("누적은 시작값부터 더한다 (기간 앞의 회원 + 그날까지 가입)", () => {
    expect(runningSum([1, 0, 2], 10)).toEqual([11, 11, 13]);
    expect(runningSum([])).toEqual([]);
  });

  it("날짜는 '월 일'로, 좁은 축에는 '월.일'로", () => {
    expect(dayLabel("2026-11-04")).toBe("11월 4일");
    expect(shortDay("2026-11-04")).toBe("11.4");
  });

  it("막대는 끝만 둥글고 바닥은 각지다 (낮은 막대는 반지름이 높이를 넘지 않는다)", () => {
    expect(columnPath(0, 10, 20, 30)).toBe("M0,40V14Q0,10 4,10H16Q20,10 20,14V40Z");
    expect(columnPath(0, 38, 20, 2)).toBe("M0,40V40Q0,38 2,38H18Q20,38 20,40V40Z");
  });

  it("증감 막대: 양수는 0 선 위로, 음수는 아래로 자라고 0 선 쪽이 각지다", () => {
    expect(divergingPath(0, 50, 20, 30)).toBe(columnPath(0, 20, 20, 30));
    expect(divergingPath(0, 50, 20, -30)).toBe("M0,50V76Q0,80 4,80H16Q20,80 20,76V50Z");
  });

  it("비율은 반올림한 0~100, 전체가 0 이면 0", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(2, 3)).toBe(67);
    expect(percent(5, 0)).toBe(0);
    expect(percent(7, 5)).toBe(100);
  });

  it("기간 비교: 최근 span 일과 그 앞 span 일 (앞 기간이 모자라면 비교 없음)", () => {
    expect(periodChange(days([1, 2, 3, 4, 5, 6]), 3)).toEqual({ current: 15, previous: 6, diff: 9 });
    expect(periodChange(days([1, 2, 3, 4, 5]), 3)).toEqual({ current: 12, previous: null, diff: null });
  });

  it("주별 증감: 가장 최근 날로 끝나는 7일씩, 앞 주가 있는 주만", () => {
    // 맨 앞 2일은 7일이 안 되어 버리고, 3주로 묶여 증감은 2주
    const d = days([9, 9, ...Array<number>(7).fill(1), ...Array<number>(7).fill(0), 3, 0, 0, 0, 0, 0, 1]);
    const weeks = weeklyChanges(d, 11);
    expect(weeks).toEqual([
      { start: "2026-09-10", end: "2026-09-16", count: 0, previous: 7, diff: -7 },
      { start: "2026-09-17", end: "2026-09-23", count: 4, previous: 0, diff: 4 },
    ]);
    expect(weeklyChanges(d, 1)).toEqual([weeks[1]]);
    expect(weeklyChanges(days([1, 2, 3]), 11)).toEqual([]);
  });

  it("90일이면 증감은 11주", () => {
    expect(weeklyChanges(days(Array<number>(90).fill(1)), 11)).toHaveLength(11);
  });

  it("원 위의 점은 12시에서 시계 방향", () => {
    expect(polar(50, 50, 10, 0)).toEqual([50, 40]);
    expect(polar(50, 50, 10, 90)).toEqual([60, 50]);
    expect(polar(50, 50, 10, -90)).toEqual([40, 50]);
    expect(arcPath(50, 50, 10, -90, 90)).toBe("M40,50A10,10 0 0 1 60,50");
    expect(arcPath(50, 50, 10, 0, 270)).toBe("M50,40A10,10 0 1 1 40,50");
  });

  it("도넛 조각은 값에 비례하고, 0 은 조각이 없고, 조각 사이에 틈을 둔다", () => {
    expect(donutAngles([1, 0, 3], 2)).toEqual([{ from: 1, to: 89 }, null, { from: 91, to: 359 }]);
    // 조각이 하나뿐이면 틈 없이 한 바퀴
    expect(donutAngles([0, 5], 2)).toEqual([null, { from: 0, to: 360 }]);
    expect(donutAngles([0, 0], 2)).toEqual([null, null]);
  });
});
