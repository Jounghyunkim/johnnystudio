/**
 * Story 글 클라이언트 (/api/story/, ADR-0024). 클라이언트 컴포넌트에서만 쓴다 (fetch).
 *
 * - 서체 = 운영자의 손글씨 글꼴 파일. 글은 글자 그대로 저장하고, 보는 사람의 브라우저가 그 글꼴로 그린다 (그림이 아니다).
 * - 글 목록·글은 빌드된 HTML 에 없다. 운영자가 사이트 화면에서 바로 쓰고 고치므로 브라우저에서 API 로 읽는다 (Story 영상과 같은 예외).
 * - 넣고 고치는 사람은 운영자뿐이다. 버튼을 숨기는 것은 편의이고 권한은 API 가 판단한다.
 * - 본문은 글자로만 그린다 (HTML·Markdown 이 아니다).
 */
import { type ApiResult, toApiError } from "./auth";
import type { Paper, TextSize } from "./handwriting-canvas";
import type { Coverage, FontFormat } from "./sfnt-cmap";
import { putImage } from "./store";

/** 글에 붙어 오는 서체: 글꼴 파일 주소와 이름 */
export type StoryFontRef = { code: string; name: string; format: FontFormat | null; url: string | null };

/** 운영자의 서체 목록 (GET /fonts) */
export type StoryFont = StoryFontRef & {
  file: { name: string; size: number } | null;
  /** 운영자의 브라우저가 글꼴에서 읽은 글자 수. WOFF2 는 읽지 못해 null */
  coverage: Coverage | null;
  is_default: boolean;
  /** 이 서체를 쓰는 글 수 (0 이어야 지울 수 있다) */
  posts: number;
  created_at: string;
  updated_at: string;
};

export type StoryPost = {
  code: string;
  title: string;
  /** 본문의 앞부분 (목록의 카드) */
  excerpt: string;
  length: number;
  /** YYYY-MM-DD: 목록 순서를 정하는 날 */
  date: string;
  font: StoryFontRef | null;
  paper: Paper;
  text_size: TextSize;
  /** 글자 흔들림: 0 없음 · 1 조금 · 2 많이 */
  jitter: number;
  seed: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  /** 글 하나를 읽을 때만 온다 (목록에는 없다) */
  body?: string;
  /** 운영자에게만 온다 */
  published?: boolean;
};

export type StoryPostList = { posts: StoryPost[]; admin: boolean };

export type PostMeta = {
  title_max: number;
  body_max: number;
  papers: Paper[];
  text_sizes: TextSize[];
  jitter_max: number;
  font_extensions: string[];
  font_max_bytes: number;
  font_name_max: number;
};

export type PostInput = { title: string; body: string; date: string; font: string; paper: Paper; text_size: TextSize; jitter: number; published: boolean };

export const PAPER_LABELS: Record<Paper, string> = { plain: "무지", lined: "줄노트", letter: "편지지" };
export const SIZE_LABELS: Record<TextSize, string> = { s: "작게", m: "보통", l: "크게" };
export const JITTER_LABELS = ["없음", "조금", "많이"] as const;
export const FONT_ACCEPT = ".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2";

// ── 주소 ──

const enc = encodeURIComponent;
const CODE = /^[0-9A-Za-z]{4,12}$/;

export const POST_LIST_HREF = "/story/article/";
export const POST_NEW_HREF = "/story/article/new/";
export const HANDWRITING_HREF = "/story/article/handwriting/";
export const postHref = (code: string) => `/story/article/read/?p=${enc(code)}`;
export const postEditHref = (code: string) => `/story/article/edit/?p=${enc(code)}`;

/** 불러 둔 목록·글·서체의 키 (lib/store 의 useRemote) */
export const POST_LIST_KEY = "story:posts";
export const POST_META_KEY = "story:post-meta";
export const FONT_LIST_KEY = "story:fonts";
export const postKey = (code: string) => `story:post:${code}`;

export function parsePostCode(value: string | null | undefined): string | null {
  return value && CODE.test(value) ? value : null;
}

/** 운영자가 보는 목록에서만: 공개 글 수 */
export function countPublishedPosts(posts: readonly StoryPost[]): number {
  return posts.filter((p) => p.published !== false).length;
}

/** 글에 쓸 수 있는 서체 (글꼴 파일이 있는 것). 기본 서체가 맨 앞이다 (API 가 그렇게 준다) */
export function usableFonts(fonts: readonly StoryFont[]): StoryFont[] {
  return fonts.filter((f) => f.url !== null);
}

// ── 변환해 본 글을 '글 쓰기'로 가져가기 ──
// 같은 탭에서 화면만 옮기므로 메모리에 잠깐 둔다 (브라우저 저장소를 쓰지 않는다). 새로 읽으면 사라진다

export type PostDraft = Pick<PostInput, "body" | "font" | "paper" | "text_size" | "jitter">;

let handedDraft: PostDraft | null = null;

export function handDraft(draft: PostDraft | null): void {
  handedDraft = draft;
}

/** 넘겨받은 글. 받은 화면이 그린 뒤 handDraft(null) 로 비운다 (다음에 '글 쓰기'를 열면 빈 양식이게) */
export function handedPostDraft(): PostDraft | null {
  return handedDraft;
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

export const postApi = {
  meta: () => call<PostMeta>("GET", "post-meta"),
  list: () => call<StoryPostList>("GET", "posts"),
  post: (code: string) => call<StoryPost>("GET", `posts/${enc(code)}`),
  create: (body: PostInput & { seed?: number }) => call<StoryPost>("POST", "posts", body),
  edit: (code: string, body: Partial<PostInput> & { seed?: number }) => call<StoryPost>("PATCH", `posts/${enc(code)}`, body),
  remove: (code: string) => call<undefined>("DELETE", `posts/${enc(code)}`),

  fonts: () => call<{ fonts: StoryFont[] }>("GET", "fonts"),
  createFont: (name: string) => call<StoryFont>("POST", "fonts", { name }),
  /** 글꼴 파일을 그대로 보낸다 (서버는 풀지 않는다) */
  uploadFont: (code: string, file: File) => putImage<StoryFont>(`/api/story/uploads/fonts/${enc(code)}?name=${enc(file.name)}`, file),
  editFont: (code: string, body: { name?: string; is_default?: boolean; coverage?: Coverage }) => call<StoryFont>("PATCH", `fonts/${enc(code)}`, body),
  removeFont: (code: string) => call<undefined>("DELETE", `fonts/${enc(code)}`),
};
