import { Lexer } from "marked";
import { describe, expect, it } from "vitest";

import { splitLooseStrong } from "./loose-strong";

describe("splitLooseStrong: Markdown 이 굵게로 읽지 못한 **…**", () => {
  it("닫는 ** 앞이 괄호이고 뒤에 조사가 붙은 경우", () => {
    expect(splitLooseStrong("이 영상은 **4족 보행 로봇(JohnnyBot)**의 조립 과정")).toEqual([
      { text: "이 영상은 ", strong: false },
      { text: "4족 보행 로봇(JohnnyBot)", strong: true },
      { text: "의 조립 과정", strong: false },
    ]);
    expect(splitLooseStrong("**끝.**다음 **또(하나)**를")).toEqual([
      { text: "끝.", strong: true },
      { text: "다음 ", strong: false },
      { text: "또(하나)", strong: true },
      { text: "를", strong: false },
    ]);
  });

  it("굵게가 아닌 것은 그대로 둔다", () => {
    for (const text of ["별표 없는 글", "2 ** 3 ** 4", "** 띄운 것 **", "**닫지 않음", "줄이\n**바뀌\n면** 아니다", ""]) {
      expect(splitLooseStrong(text)).toEqual([{ text, strong: false }]);
    }
  });

  it("marked 가 실제로 이 모양을 글자 토큰으로 남긴다 (고쳐지면 이 처리를 지워도 된다)", () => {
    const [p] = Lexer.lex("이 영상은 **4족 보행 로봇(JohnnyBot)**의 동작을 **보여** 줍니다.", { gfm: true, breaks: true });
    const inline = (p as { tokens: { type: string; raw: string }[] }).tokens;
    expect(inline.map((t) => t.type)).toEqual(["text", "strong", "text"]);
    expect(inline[0]!.raw).toContain("**4족 보행 로봇(JohnnyBot)**의");
  });
});
