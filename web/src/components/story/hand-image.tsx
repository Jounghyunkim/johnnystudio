"use client";

import { ChevronLeft, ChevronRight, Download, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { type HandImageOptions, downloadCanvas, drawPage, imageFileName, layoutPages } from "@/lib/handwriting-canvas";
import type { HandFontState } from "@/lib/handwriting-font";

import { buttonClass, cx } from "../ui";
import type { HandStyle } from "./hand-text";

/**
 * 손글씨 글을 그림(PNG)으로 내려받는다 (ADR-0024). 불러 둔 글꼴로 브라우저 캔버스에 그린다. 서버는 그림을 만들지 않는다.
 * 긴 글은 쪽으로 나눈다 (캔버스 크기 한도). 미리 보기는 캔버스 그대로다 (그림 주소를 만들지 않는다).
 */
export function HandImage({ text, title, styleOf, hand }: { text: string; title: string; styleOf: HandStyle; hand: HandFontState | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = hand?.status === "ready";
  const family = hand?.family ?? "";
  const { paper, text_size: size, jitter, seed } = styleOf;

  const options: HandImageOptions = useMemo(() => ({ text, family, paper, size, jitter, seed }), [text, family, paper, size, jitter, seed]);
  const pages = useMemo(() => (ready ? layoutPages(options) : [[]]), [ready, options]);
  const shown = Math.min(page, pages.length - 1);

  useEffect(() => {
    if (ready && ref.current) drawPage(ref.current, pages[shown] ?? [], options);
  }, [ready, pages, shown, options]);

  if (!ready) {
    return <p className="text-sm text-fg-subtle">{hand?.status === "error" ? "손글씨 글꼴을 불러오지 못해 그림을 만들 수 없습니다." : "손글씨 글꼴을 불러오는 중입니다…"}</p>;
  }

  async function save(all: boolean) {
    setBusy(true);
    setError(null);
    let ok = true;
    if (all) {
      const canvas = document.createElement("canvas");
      for (let i = 0; i < pages.length && ok; i++) {
        drawPage(canvas, pages[i] ?? [], options);
        ok = await downloadCanvas(canvas, imageFileName(title, i, pages.length));
        await new Promise((resolve) => setTimeout(resolve, 250)); // 브라우저가 연속 내려받기를 막지 않게
      }
    } else if (ref.current) ok = await downloadCanvas(ref.current, imageFileName(title, shown, pages.length));
    setBusy(false);
    if (!ok) setError("그림을 만들지 못했습니다. 글을 줄이거나 글자 크기를 낮춰 보세요.");
  }

  return (
    <div className="space-y-3">
      <canvas ref={ref} role="img" aria-label={`손글씨 그림 미리 보기 (${shown + 1}/${pages.length}쪽)`} className="h-auto w-full rounded-card border border-line" />
      <div className="flex flex-wrap items-center gap-2">
        {pages.length > 1 && (
          <div className="flex items-center gap-1 text-sm tabular-nums text-fg-muted">
            <button type="button" onClick={() => setPage(Math.max(0, shown - 1))} disabled={shown === 0} className={cx(buttonClass("ghost", "sm"), "px-2 disabled:opacity-40")}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              <span className="sr-only">앞 쪽</span>
            </button>
            {shown + 1} / {pages.length}
            <button type="button" onClick={() => setPage(Math.min(pages.length - 1, shown + 1))} disabled={shown === pages.length - 1} className={cx(buttonClass("ghost", "sm"), "px-2 disabled:opacity-40")}>
              <ChevronRight aria-hidden="true" className="size-4" />
              <span className="sr-only">다음 쪽</span>
            </button>
          </div>
        )}
        <button type="button" onClick={() => save(false)} disabled={busy} className={cx(buttonClass("secondary", "sm"), "disabled:opacity-60")}>
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
          {pages.length > 1 ? "이 쪽 PNG 내려받기" : "PNG 내려받기"}
        </button>
        {pages.length > 1 && (
          <button type="button" onClick={() => save(true)} disabled={busy} className={cx(buttonClass("ghost", "sm"), "disabled:opacity-60")}>
            모두 내려받기 ({pages.length}쪽)
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
