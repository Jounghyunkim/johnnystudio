/**
 * Story 영상 클라이언트 (/api/story/, ADR-0021). 클라이언트 컴포넌트에서만 쓴다 (fetch·XMLHttpRequest).
 *
 * - 영상 목록은 빌드된 HTML 에 없다. 운영자가 사이트 화면에서 바로 넣고 고치므로 빌드 없이 바뀌어 브라우저에서 API 로 읽는다 (ADR-0021 의 예외).
 * - 넣고 고치는 사람은 운영자뿐이다. 버튼을 숨기는 것은 편의이고 권한은 API 가 판단한다.
 * - 설명(Markdown 일부)은 SafeMarkdown 으로만 그린다 (HTML 로 넣지 않는다).
 * - YouTube 는 영상 ID 만 저장한다. 썸네일은 i.ytimg.com (CSP 에 허용된 출처), 재생은 누른 뒤 youtube-nocookie.com
 * - 운영자가 YouTube 주소를 넣으면 API 가 YouTube 에서 제목·설명·게시일·길이를 읽어 양식을 미리 채운다 (ADR-0023, lib/story-youtube.ts)
 */
import { type ApiResult, toApiError } from "./auth";
import { putChunk, putImage } from "./store";

export type StoryVideo = {
  code: string;
  source: "file" | "youtube";
  youtube_id: string | null;
  format: "mp4" | "webm" | null;
  title: string;
  description: string;
  /** YYYY-MM-DD: 목록 순서를 정하는 날 */
  date: string;
  /** 초. 모르면 null */
  duration: number | null;
  has_thumbnail: boolean;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  /** 운영자에게만 온다 */
  published?: boolean;
  file?: { name: string; size: number } | null;
};

export type StoryVideoList = { videos: StoryVideo[]; admin: boolean };

export type StoryMeta = {
  extensions: string[];
  video_max_bytes: number;
  chunk_bytes: number;
  thumbnail_max_bytes: number;
  title_max: number;
  description_max: number;
};

export type StoryUploaded = { upload_id: string; file_name: string; size: number; format: "mp4" | "webm"; duration: number | null };

/** POST /api/story/youtube: API 가 YouTube 에서 읽은 값 (ADR-0023). 저장된 것이 아니다 */
export type YoutubeInfo = {
  youtube_id: string;
  title: string;
  /** YouTube 에 쓴 설명 그대로 (글자만). 설명 칸에는 lib/story-youtube.ts 가 Markdown 으로 짜서 넣는다 */
  description: string;
  /** 게시 시각 (ISO 8601) 또는 날짜만. 모르면 null */
  published_at: string | null;
  duration: number | null;
  channel: string;
  channel_url: string | null;
  tags: string[];
  /** 다른 사이트에서 재생할 수 있는가. 모르면 null */
  embeddable: boolean | null;
  /** false 면 제목·채널만 읽었다 (영상 페이지를 읽지 못했다) */
  complete: boolean;
  /** 이미 넣은 영상이면 그 영상 */
  existing: { code: string; title: string } | null;
};

export type VideoInput = { title: string; description: string; date: string; published: boolean };

export const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm";
export const THUMBNAIL_ACCEPT = "image/png,image/jpeg,image/webp";

// ── 주소 ──

const enc = encodeURIComponent;
const CODE = /^[0-9A-Za-z]{4,12}$/;

export const VIDEO_LIST_HREF = "/story/video/";
/** 불러 둔 목록·영상의 키 (lib/store 의 useRemote) */
export const VIDEO_LIST_KEY = "story:videos";
export const videoKey = (code: string) => `story:video:${code}`;
export const VIDEO_NEW_HREF = "/story/video/new/";
export const videoHref = (code: string) => `/story/video/watch/?v=${enc(code)}`;
export const videoEditHref = (code: string) => `/story/video/edit/?v=${enc(code)}`;
export const videoFileSrc = (code: string) => `/api/story/videos/${enc(code)}/file`;

export function parseVideoCode(value: string | null | undefined): string | null {
  return value && CODE.test(value) ? value : null;
}

/** 썸네일: 올린 그림 → YouTube 썸네일 → 없음(null). 그림을 바꾼 뒤 새 그림이 보이도록 고친 시각을 붙인다 */
export function thumbnailSrc(v: Pick<StoryVideo, "code" | "has_thumbnail" | "youtube_id" | "updated_at">): string | null {
  if (v.has_thumbnail) return `/api/story/videos/${enc(v.code)}/thumbnail?v=${enc(v.updated_at)}`;
  if (v.youtube_id) return youtubeThumbnail(v.youtube_id);
  return null;
}

/** YouTube 가 만든 썸네일 (480×360, 모든 영상에 있다). CSP 에 허용된 출처다 */
export function youtubeThumbnail(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${enc(youtubeId)}/hqdefault.jpg`;
}

// ── 글자 읽기 ──

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
const YOUTUBE_PATHS = ["/shorts/", "/embed/", "/live/", "/v/"];

/** YouTube 주소(watch?v=·youtu.be·shorts·embed·live) 또는 영상 ID 에서 ID 를 꺼낸다. API 의 story.service.youtube_id 와 같은 규칙 */
export function parseYoutubeId(raw: string): string | null {
  let text = raw.trim();
  if (YOUTUBE_ID.test(text)) return text;
  if (!/^https?:\/\//i.test(text)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return null; // 다른 scheme (javascript: 등)
    text = `https://${text}`;
  }
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  let candidate = "";
  if (host === "youtu.be") candidate = u.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
  else if (YOUTUBE_HOSTS.has(host)) {
    if (u.pathname === "/watch" || u.pathname === "/watch/") candidate = u.searchParams.get("v") ?? "";
    else {
      const prefix = YOUTUBE_PATHS.find((p) => u.pathname.startsWith(p));
      if (prefix) candidate = u.pathname.slice(prefix.length).split("/")[0] ?? "";
    }
  }
  return YOUTUBE_ID.test(candidate) ? candidate : null;
}

/** 125 → "2:05", 3725 → "1:02:05". 모르면 "" */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return "";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * 설명에서 본문이 아닌 구역의 제목. YouTube 영상을 넣을 때 lib/story-youtube.ts 가 이 이름으로 구역을 만든다 (목차·링크·영상 정보).
 * 카드의 요약(plainExcerpt)은 이 구역을 건너뛴다
 */
export const VIDEO_SECTION = { chapters: "목차", links: "링크", facts: "영상 정보" } as const;
const META_SECTIONS: readonly string[] = Object.values(VIDEO_SECTION);

/** 본문이 아닌 구역(목차·링크·영상 정보)과 제목 줄을 뺀 설명. 구역은 같거나 높은 단계의 다음 제목 앞에서 끝난다 */
function bodyOnly(markdown: string): string {
  const out: string[] = [];
  let skipDepth = 0;
  for (const line of markdown.split("\n")) {
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      const depth = h[1]!.length;
      if (skipDepth === 0 || depth <= skipDepth) skipDepth = META_SECTIONS.includes(h[2]!.trim()) ? depth : 0;
      continue; // 제목 줄('소개' 등)은 요약에 넣지 않는다
    }
    if (skipDepth === 0) out.push(line);
  }
  return out.join("\n");
}

/**
 * 설명(Markdown)의 앞부분을 글자만으로 (카드의 두 줄). 강조·링크 주소·코드 표시를 빼고, 제목 줄과 본문이 아닌 구역(목차·링크·영상 정보)은 건너뛴다
 * (2026-12-05 사이트 검토: 요약이 "소개 …", "영상 정보 채널: … 게시일: …" 로 시작했다). 본문이 없으면 빈 글자다
 */
export function plainExcerpt(markdown: string, max = 140): string {
  const text = bodyOnly(markdown.replace(/```[\s\S]*?```/g, " "))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(?:>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
    .replace(/[*_~`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** 파일 이름에서 확장자를 뺀 것 (제목 칸의 처음 값) */
export function fileStem(name: string): string {
  return name.replace(/\.[^.]+$/, "").trim();
}

/** 이 브라우저의 오늘 (YYYY-MM-DD). 앱·서비스의 날짜 칸도 쓰게 lib/format.ts 로 옮겼다 (ADR-0034) */
export { todayLocal } from "./format";

/** 운영자가 보는 목록에서만: 공개 영상 수 / 전체 */
export function countPublished(videos: readonly StoryVideo[]): number {
  return videos.filter((v) => v.published !== false).length;
}

// ── 요청 ──

type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function call<T>(method: Method, path: string, body?: unknown): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/story/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return toApiError(0, null);
  }
  if (res.status === 204) return { ok: true, data: undefined as T };
  const json: unknown = await res.json().catch(() => null);
  if (res.ok && json !== null) return { ok: true, data: json as T };
  return toApiError(res.ok ? 500 : res.status, json);
}

const RETRY_DELAYS = [1000, 2000, 4000, 8000, 15000];

/** 영상 파일 올리기 (8MB 조각) → 형식 확인·길이. 실패하면 받던 파일을 지운다. signal 로 멈춘다 */
async function uploadVideo(file: File, onProgress: (ratio: number) => void, signal?: AbortSignal): Promise<ApiResult<StoryUploaded>> {
  const start = await call<{ id: string; chunk_bytes: number }>("POST", "uploads", { file_name: file.name, size: file.size });
  if (!start.ok) return start;
  const { id, chunk_bytes: chunk } = start.data;
  let offset = 0;
  while (offset < file.size) {
    if (signal?.aborted) {
      void call("DELETE", `uploads/${enc(id)}`);
      return { ok: false, status: 0, code: "aborted", message: "올리기를 멈췄습니다." };
    }
    const part = file.slice(offset, offset + chunk);
    const send = () => putChunk(`/api/story/uploads/${enc(id)}?offset=${offset}`, part, (loaded) => onProgress(file.size ? (offset + loaded) / file.size : 1));
    let r = await send();
    // 429: nginx 가 요청 횟수 제한으로 받지 않았다 (API 에 닿지 않아 쓴 것이 없다). 잠시 뒤 같은 조각을 다시 보낸다
    for (let attempt = 0; !r.ok && r.status === 429 && attempt < RETRY_DELAYS.length; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
      r = await send();
    }
    if (!r.ok) {
      void call("DELETE", `uploads/${enc(id)}`);
      return r;
    }
    offset = r.data.received;
  }
  onProgress(1);
  return call<StoryUploaded>("POST", `uploads/${enc(id)}/complete`);
}

export const storyApi = {
  meta: () => call<StoryMeta>("GET", "meta"),
  list: () => call<StoryVideoList>("GET", "videos"),
  /** 공개한 영상 수 (홈 '다루는 작품'의 영상 줄) */
  video: (code: string) => call<StoryVideo>("GET", `videos/${enc(code)}`),
  upload: uploadVideo,
  /** YouTube 영상의 제목·설명·게시일·길이 (운영자만). 주소나 영상 ID 를 보낸다 */
  youtube: (youtube: string) => call<YoutubeInfo>("POST", "youtube", { youtube }),
  create: (body: VideoInput & ({ source: "file"; upload_id: string } | { source: "youtube"; youtube: string; duration?: number })) => call<StoryVideo>("POST", "videos", body),
  edit: (code: string, body: Partial<VideoInput> & { youtube?: string; upload_id?: string; duration?: number }) => call<StoryVideo>("PATCH", `videos/${enc(code)}`, body),
  remove: (code: string) => call<undefined>("DELETE", `videos/${enc(code)}`),
  /** 그림(PNG·JPEG·WebP, 5MB)을 그대로 보낸다. 서버가 WebP 로 다시 그린다 */
  uploadThumbnail: (code: string, image: Blob) => putImage<StoryVideo>(`/api/story/uploads/thumbnails/${enc(code)}`, image),
  deleteThumbnail: (code: string) => call<StoryVideo>("DELETE", `videos/${enc(code)}/thumbnail`),
};
