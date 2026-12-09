/**
 * YouTube 영상 정보로 '영상 넣기' 양식을 미리 채운다 (ADR-0023).
 *
 * - API(POST /api/story/youtube)가 YouTube 에서 읽은 제목·설명·게시일·길이·채널·태그를 받아, 설명을 Markdown 으로 다시 짠다:
 *   소개(설명 글) · 목차(타임스탬프) · 링크 · 영상 정보(채널·게시일·길이·태그).
 * - **지어내지 않는다.** YouTube 에 있는 글을 나누어 옮길 뿐이다. 설명이 짧으면 결과도 짧다.
 * - YouTube 의 글은 Markdown 이 아니다. 기호(* _ # < [ 등)가 굵게·제목·HTML 로 읽히지 않게 막는다 (그리는 쪽은 SafeMarkdown).
 * - 이 파일은 글자만 다룬다 (fetch 없음). 요청은 lib/story-video.ts 의 storyApi.youtube
 */
import { VIDEO_SECTION, type YoutubeInfo, todayLocal } from "./story-video";

export type YoutubeFill = { title: string; description: string; date: string | null };

const LINKS_MAX = 30;
const TAGS_MAX = 20;
const LABEL_MAX = 80;

const URL_ANY = /(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const URL_HTTP = /https?:\/\/[^\s<>"]+/gi;
const TIME = String.raw`(?:\d{1,2}:)?\d{1,2}:\d{2}`;
/** "0:00 시작" · "[1:02:03] - 끝" */
const CHAPTER_HEAD = new RegExp(String.raw`^[\[(]?(${TIME})[\])]?[\s\-–—~:|·]*(\S.*)$`);
/** "시작 - 0:00" · "끝 (1:02:03)": 사이에 기호가 있어야 한다 ("오후 3:30" 같은 글과 가르려고) */
const CHAPTER_TAIL = new RegExp(String.raw`^(\S.*?)\s*[-–—~|·(\[]\s*(${TIME})[\])]?$`);
const HASHTAGS_ONLY = /^(?:#[^\s#]+\s*)+$/u;
/** 줄 전체가 기호뿐 (----, ====, ━━━━ …). 그대로 두면 윗줄이 제목이 되거나 가로줄로 읽힌다 */
const RULE = /^[\s\-_=*~━─—–·•.+#|]+$/u;
const HAS_URL = /(?:https?:\/\/|www\.)/i;
const BULLET = /^[•●▪■◦‣∙*]\s+/u;

/** 초 → "0:00" · "1:02:03" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function seconds(time: string): number {
  return time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

/** Markdown 기호를 글자 그대로 보이게 */
function escapeText(text: string): string {
  return text.replace(/[\\`*_[\]<>~|]/g, "\\$&");
}

/** 한 줄: 주소는 그대로(자동 링크), 나머지는 기호를 막는다 */
function escapeInline(line: string): string {
  let out = "";
  let last = 0;
  for (const m of line.matchAll(URL_ANY)) {
    out += escapeText(line.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + escapeText(line.slice(last));
}

/** 본문 한 줄: 들여쓰기(코드 블록)·제목 기호(# )를 막고, 글머리 기호는 목록으로 */
function bodyLine(raw: string): string {
  const line = raw.trim().replace(BULLET, "- ");
  const list = /^[-+]\s+/.exec(line)?.[0] ?? "";
  const rest = escapeInline(line.slice(list.length)).replace(/^(#{1,6})(?=\s|$)/, "\\$1");
  // 목록 기호 뒤가 비면 빈 항목이 된다
  return list ? (rest ? `- ${rest}` : "") : rest;
}

/** 주소 끝에 붙은 문장 부호·짝이 안 맞는 닫는 괄호를 뗀다 */
function trimUrl(url: string): string {
  let u = url;
  for (;;) {
    const last = u.at(-1) ?? "";
    if (/[.,;:!?'"]/.test(last)) u = u.slice(0, -1);
    else if (last === ")" && u.split("(").length <= u.split(")").length - 1) u = u.slice(0, -1);
    else if (last === "]" && u.split("[").length <= u.split("]").length - 1) u = u.slice(0, -1);
    else return u;
  }
}

/** 링크 주소로 쓸 수 있게: http·https 만, Markdown 의 <주소> 안에서 문제 되는 글자는 % 로 */
function linkTarget(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  } catch {
    return null;
  }
  return url.replace(/\\/g, "%5C").replace(/</g, "%3C").replace(/>/g, "%3E");
}

function cleanLabel(text: string): string {
  return text
    .replace(/^[\s\-–—•·*▶►✔✅👉➡️]+/u, "")
    .replace(/[\s:：\-–—|>▶►→👉➡️⬇️·(]+$/u, "")
    .trim();
}

type Link = { label: string; url: string; group: string };
type Parts = { body: string[]; chapters: { at: number; label: string }[]; links: Link[]; tags: string[] };
type Line =
  | { kind: "blank" }
  | { kind: "tags"; tags: string[] }
  | { kind: "chapter"; at: number; label: string }
  | { kind: "link"; label: string; url: string; text: string }
  | { kind: "text"; text: string };

function chapterOf(line: string): { at: number; label: string } | null {
  const head = CHAPTER_HEAD.exec(line);
  const found = head ? { at: seconds(head[1]!), label: cleanLabel(head[2]!) } : null;
  if (found) return found.label ? found : null;
  const tail = CHAPTER_TAIL.exec(line);
  const label = tail ? cleanLabel(tail[1]!) : "";
  return tail && label ? { at: seconds(tail[2]!), label } : null;
}

/** 주소로 끝나는 줄 ("블로그: https://…" · 주소만) */
function linkOf(line: string): { label: string; url: string } | null {
  const urls = line.match(URL_HTTP) ?? [];
  if (urls.length !== 1) return null;
  const at = line.indexOf(urls[0]!);
  const url = trimUrl(urls[0]!);
  const target = linkTarget(url);
  const after = line.slice(at + url.length).replace(/[\s.,;:!?'")\]]+/g, "");
  const label = cleanLabel(line.slice(0, at));
  return target && !after && label.length <= LABEL_MAX ? { label, url: target } : null;
}

/**
 * YouTube 설명(글자)을 소개 글 · 목차 · 링크 · 해시태그로 나눈다.
 *
 * - 목차: 타임스탬프 줄이 둘 이상일 때만 (한 줄뿐이면 그냥 글이다)
 * - 링크: 주소로 끝나는 줄. 주소만 있는 줄은 윗줄이 한 줄짜리 짧은 글이면 그것이 이름이고("Instagram" 다음 줄에 주소),
 *   문단 바로 아래에 있으면 문단에 그대로 둔다 (문맥이 사라지지 않게). "팔로우:" 처럼 링크 여러 줄을 묶는 줄은 묶음 이름이 된다
 */
export function splitDescription(description: string): Parts {
  const raw = description
    .replace(/\r\n?/g, "\n")
    .replace(/[​-‏‪-‮⁠-⁩﻿]/g, "")
    .split("\n")
    .map((l) => l.trim());
  const hasChapters = raw.filter((l) => !HAS_URL.test(l) && chapterOf(l)).length >= 2;
  const lines: Line[] = raw.map((text) => {
    if (!text || RULE.test(text)) return { kind: "blank" };
    if (HASHTAGS_ONLY.test(text)) return { kind: "tags", tags: text.split(/\s+/).map((t) => t.replace(/^#/, "")) };
    const chapter = hasChapters && !HAS_URL.test(text) ? chapterOf(text) : null;
    if (chapter) return { kind: "chapter", ...chapter };
    const link = linkOf(text);
    return link ? { kind: "link", ...link, text } : { kind: "text", text };
  });

  const parts: Parts = { body: [], chapters: [], links: [], tags: [] };
  const seen = new Set<string>();
  let group = ""; // 지금 링크들이 속한 묶음
  let name = ""; // 다음 링크의 이름으로 쓸 윗줄
  let inParagraph = false; // 바로 윗줄이 소개 글에 들어갔다
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    if (line.kind === "link") {
      const label = line.label || name;
      name = "";
      // 이름 없는 주소가 문단 바로 아래에 있으면 문단의 일부다
      if ((!label && inParagraph) || parts.links.length >= LINKS_MAX) {
        parts.body.push(line.text);
        inParagraph = true;
      } else {
        if (!seen.has(line.url)) parts.links.push({ label, url: line.url, group });
        seen.add(line.url);
        inParagraph = false;
      }
      return;
    }
    group = "";
    if (line.kind === "text") {
      // 한 줄짜리 짧은 글 바로 아래가 링크면: 묶음 이름("팔로우:") 또는 그 링크의 이름
      const alone = !inParagraph && next?.kind === "link" && line.text.length <= LABEL_MAX && !HAS_URL.test(line.text);
      if (alone && /[:：]$/.test(line.text) && (next.label || lines[i + 2]?.kind === "link")) group = cleanLabel(line.text);
      else if (alone && !next.label) name = cleanLabel(line.text);
      else {
        parts.body.push(line.text);
        inParagraph = true;
      }
      return;
    }
    inParagraph = false;
    if (line.kind === "blank") parts.body.push("");
    else if (line.kind === "tags") parts.tags.push(...line.tags);
    else parts.chapters.push({ at: line.at, label: line.label });
  });
  return parts;
}

function paragraphs(lines: string[]): string {
  return lines
    .map(bodyLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.replace(/^#+/, "").trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= TAGS_MAX) break;
  }
  return out;
}

/** YouTube 게시 시각 → 이 브라우저의 날짜 (YYYY-MM-DD). 모르면 null */
export function youtubeDate(publishedAt: string | null): string | null {
  if (!publishedAt) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) return publishedAt;
  const at = new Date(publishedAt);
  return Number.isNaN(at.getTime()) ? null : todayLocal(at);
}

/** 설명 칸에 넣을 Markdown. max 자를 넘으면 소개 글을 줄인다 */
export function youtubeMarkdown(info: Pick<YoutubeInfo, "description" | "published_at" | "duration" | "channel" | "channel_url" | "tags">, max = 10000): string {
  const parts = splitDescription(info.description);
  const sections: string[] = [];

  if (parts.chapters.length > 0) {
    sections.push([`## ${VIDEO_SECTION.chapters}`, "", ...parts.chapters.map((c) => `- **${clock(c.at)}** ${escapeInline(c.label)}`)].join("\n"));
  }
  if (parts.links.length > 0) {
    const item = (l: (typeof parts.links)[number]) => (l.label ? `[${escapeText(l.label)}](<${l.url}>)` : `<${l.url}>`);
    const rows: string[] = [];
    parts.links.forEach((l, i) => {
      // 묶음: 이름 아래에 들여 쓴 목록
      if (l.group && l.group !== parts.links[i - 1]?.group) rows.push(`- **${escapeText(l.group)}**`);
      rows.push(l.group ? `  - ${item(l)}` : `- ${item(l)}`);
    });
    sections.push([`## ${VIDEO_SECTION.links}`, "", ...rows].join("\n"));
  }
  const facts: string[] = [];
  const channelUrl = info.channel_url ? linkTarget(info.channel_url) : null;
  if (info.channel) facts.push(`- **채널**: ${channelUrl ? `[${escapeText(info.channel)}](<${channelUrl}>)` : escapeText(info.channel)}`);
  const date = youtubeDate(info.published_at);
  if (date) facts.push(`- **YouTube 게시일**: ${date}`);
  if (info.duration && info.duration > 0) facts.push(`- **길이**: ${clock(info.duration)}`);
  const tags = uniqueTags([...parts.tags, ...info.tags]);
  if (tags.length > 0) facts.push(`- **태그**: ${tags.map(escapeText).join(" · ")}`);
  if (facts.length > 0) sections.push([`## ${VIDEO_SECTION.facts}`, "", ...facts].join("\n"));

  const rest = sections.join("\n\n");
  let body = paragraphs(parts.body);
  const join = (b: string) => [b ? `## 소개\n\n${b}` : "", rest].filter(Boolean).join("\n\n");
  let out = join(body);
  if (out.length > max && body) {
    const room = body.length - (out.length - max) - 1;
    // 줄 끝에서 자른다. 기호를 막는 \ 가 끝에 홀로 남지 않게 한다
    const cut = room > 0 ? body.slice(0, room) : "";
    body = cut.slice(0, Math.max(cut.lastIndexOf("\n"), 0) || cut.length).replace(/\\+$/, "").trimEnd();
    out = join(body ? `${body}\n\n…` : "");
  }
  return out.length > max ? out.slice(0, max).replace(/\\+$/, "") : out;
}

/** 양식에 채울 값: 제목(글자 수 한도까지) · 설명(Markdown) · 날짜 */
export function youtubeFill(info: YoutubeInfo, limits: { title_max: number; description_max: number }): YoutubeFill {
  return {
    title: Array.from(info.title.trim()).slice(0, limits.title_max).join("").trim(),
    description: youtubeMarkdown(info, limits.description_max),
    date: youtubeDate(info.published_at),
  };
}
