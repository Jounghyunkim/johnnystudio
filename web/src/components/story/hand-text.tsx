"use client";

import { useMemo } from "react";

import type { Paper, TextSize } from "@/lib/handwriting-canvas";
import { type HandFontState, useHandFont } from "@/lib/handwriting-font";
import { handTokens } from "@/lib/handwriting-jitter";
import type { StoryFontRef } from "@/lib/story-post";

import { cx } from "../ui";

/*
 * 손글씨로 보이는 글 (Story 글, ADR-0024). 글은 글자 그대로이고 운영자의 손글씨 글꼴로 그린다 (그림이 아니다).
 * 클래스는 globals.css 의 '손글씨 글' 묶음이다. 인라인 스타일을 쓰지 않는다.
 */

const PAPER_CLASS: Record<Paper, string> = { plain: "hand-paper-plain", lined: "hand-paper-lined", letter: "hand-paper-letter" };
const SIZE_CLASS: Record<TextSize, string> = { s: "hand-size-s", m: "hand-size-m", l: "hand-size-l" };
const JITTER_CLASS = ["", "hand-jitter-1", "hand-jitter-2"];

export type HandStyle = { font: StoryFontRef | null; paper: Paper; text_size: TextSize; jitter: number; seed: number };

/** 글자마다 흔들림 클래스를 준 본문. 스크린리더에는 감추고(글자마다 끊겨 읽힌다) 같은 글을 따로 넣는다 */
function JitteredBody({ text, seed, className }: { text: string; seed: number; className: string }) {
  const tokens = useMemo(() => handTokens(text, seed), [text, seed]);
  return (
    <>
      <p aria-hidden="true" className={className}>
        {tokens.map((token, i) => {
          if (token.kind === "space") return token.text;
          const chars = token.chars.map((c, k) => (
            <span key={k} className={`hj hj-${c.j}`}>
              {c.ch}
            </span>
          ));
          return token.keep ? (
            <span key={i} className="hand-run">
              {chars}
            </span>
          ) : (
            <span key={i}>{chars}</span>
          );
        })}
      </p>
      <p className="sr-only select-none whitespace-pre-wrap">{text}</p>
    </>
  );
}

/**
 * 종이 위의 손글씨 글.
 * - plain: 사이트 글꼴로 보인다 ('보통 글씨로 보기': 손글씨가 읽기 어려운 사람)
 * - hand: 불러 둔 글꼴 상태 (useHandFont). 주면 그것을 쓰고, 없으면 여기서 부른다
 * - clamp: 카드에서 몇 줄만 보인다 (Tailwind 의 line-clamp 클래스)
 */
export function HandText({
  text,
  styleOf,
  plain = false,
  hand: given,
  clamp,
  className,
}: {
  text: string;
  styleOf: HandStyle;
  plain?: boolean;
  hand?: HandFontState | null;
  clamp?: string;
  className?: string;
}) {
  const own = useHandFont(given === undefined ? styleOf.font : null);
  const hand = given === undefined ? own : given;
  const ready = !plain && hand?.status === "ready";
  const jitter = ready ? Math.min(Math.max(styleOf.jitter, 0), 2) : 0;
  const body = cx("hand-body", ready ? hand.className : "font-sans", !plain && hand?.status === "loading" && "hand-loading", JITTER_CLASS[jitter], clamp);

  return (
    <div className={cx("hand-paper", PAPER_CLASS[styleOf.paper], SIZE_CLASS[styleOf.text_size], className)}>
      {jitter > 0 && !clamp ? <JitteredBody text={text} seed={styleOf.seed} className={body} /> : <p className={body}>{text}</p>}
      {!plain && hand?.status === "error" && (
        <p role="status" className="mt-4 font-sans text-xs opacity-70">
          손글씨 글꼴을 불러오지 못해 보통 글씨로 보입니다.
        </p>
      )}
    </div>
  );
}
