/**
 * 유형별 Story 페이지 (/story/<slug>/, ADR-0018, 2026-11-27 사용자 요청). 메뉴에서는 Library 묶음 아래다 (Library 페이지 머리글의 탭, ADR-0027).
 * Store·Showroom 에 없는 작품 유형(영상·사진·글·하드웨어)은 Library(= Store·Showroom 의 공식 앱·서비스, ADR-0015) 대신 여기에 모인다.
 * zod 없이 값만 둔다 (헤더 메뉴 = 클라이언트 컴포넌트에서도 쓴다).
 * 영상은 운영자가 사이트 화면에서 넣는 Story 영상(API, ADR-0021)이라 페이지가 따로 있다 (app/story/video/).
 * 글도 운영자가 사이트 화면에서 쓰는 손글씨 글(API, ADR-0024)이라 페이지가 따로 있다 (app/story/article/). 나머지는 app/story/[kind]/
 */
import type { AssetType } from "./asset-types";

export const STORY_KINDS = [
  { slug: "video", type: "video", description: "직접 만든 영상을 모았습니다. 영상마다 어떻게 만들었는지 설명을 붙였습니다. YouTube 영상은 누를 때만 불러옵니다." },
  { slug: "photo", type: "gallery", description: "찍은 사진과 앨범을 모았습니다. 사진을 크게 넘겨 볼 수 있습니다." },
  // TODO(content): 운영자가 문구를 정한다 (2026-12-04, 손글씨 글로 바뀌면서 새로 쓴 안내 문구다)
  { slug: "article", type: "article", description: "직접 쓴 글을 모았습니다. 글자는 손글씨로 만든 서체로 보이고, 보통 글씨로 바꿔 읽을 수 있습니다." },
  { slug: "hardware", type: "hardware", description: "직접 만든 하드웨어 작품을 만든 과정의 사진과 영상으로 소개합니다." },
] as const satisfies readonly { slug: string; type: AssetType; description: string }[];

export type StoryKind = (typeof STORY_KINDS)[number];

export const storyHref = (kind: Pick<StoryKind, "slug">) => `/story/${kind.slug}/`;

export function storyKindOf(type: AssetType): StoryKind | undefined {
  return STORY_KINDS.find((k) => k.type === type);
}

/** Library 에 넣지 않고 Story 페이지에 모으는 유형 */
export function isStoryType(type: AssetType): boolean {
  return storyKindOf(type) !== undefined;
}

/** 유형 하나를 모아 보는 곳: Story 유형은 그 페이지, 나머지(앱·서비스)는 Library 의 유형 칸 */
export function typeHref(type: AssetType): string {
  const kind = storyKindOf(type);
  return kind ? storyHref(kind) : `/library/?type=${type}`;
}

/** app/story/[kind]/ 가 그리는 유형 (영상은 app/story/video/, 글은 app/story/article/ 가 따로 그린다, ADR-0021 · ADR-0024) */
export const STORY_KINDS_FROM_ASSETS = STORY_KINDS.filter((k) => k.slug !== "video" && k.slug !== "article");
