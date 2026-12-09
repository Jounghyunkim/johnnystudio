#!/usr/bin/env node
/**
 * 빌드 앞 처리: API 의 공개 목록(공식 앱·서비스, 공개한 Story 영상, 공개 글 수, myStory 의 부모 노드)을 한 번 읽어
 * web/.snapshot/official.json 에 둔다 (ADR-0031). 빌드가 이 파일로 홈·Library·myStory 의 HTML 을 미리 채운다.
 *
 *   JOHNNYSTUDIO_SNAPSHOT_API=http://127.0.0.1:8082 node scripts/snapshot-official.mjs     (npm run build 가 next build 앞에 부른다)
 *
 * 왜: 이 목록은 빌드 없이 바뀌어서 브라우저가 /api/ 에서 받는다 (ADR-0015·0022·0026). 그래서 빌드된 HTML 에는 작품 파일(13개)만 있었고,
 *     브라우저가 목록을 받은 뒤에야 개수(42)와 카드가 바뀌었다 (숫자가 튀고, 스크립트를 돌리지 않는 수집기는 13개로 읽는다).
 *     빌드할 때의 목록을 함께 실어 두면 처음부터 맞는 화면이 나오고, 브라우저는 그 뒤에 바뀐 것만 맞춘다.
 *
 * - JOHNNYSTUDIO_SNAPSHOT_API 가 없으면 스냅샷을 만들지 않고 예전 파일도 지운다 (CI·API 없는 빌드: 작품 파일만으로 빌드된다).
 * - 읽지 못하면 경고하고 스냅샷 없이 빌드한다. JOHNNYSTUDIO_SNAPSHOT_REQUIRED=1 이면 멈춘다 (deploy.sh: 운영 API 가 있는데 못 읽으면 배포하지 않는다).
 * - 읽는 것은 로그인 없이 누구나 받는 목록뿐이다 (비공개 영상·검토 중인 앱은 오지 않는다). 같은 기기의 API 만 부른다.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".snapshot", "official.json");
/** 영상 설명은 카드의 두 줄 요약(140자)에만 쓴다. 전체를 싣지 않는다 */
const DESCRIPTION_MAX = 2000;

async function get(origin, pathname) {
  const res = await fetch(new URL(pathname, origin), { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${pathname} → ${res.status}`);
  return res.json();
}

export async function takeSnapshot(origin) {
  const [store, showroom, story, posts, links] = await Promise.all([
    get(origin, "/api/store/apps?official=true"),
    get(origin, "/api/showroom/services?official=true"),
    get(origin, "/api/story/videos"),
    get(origin, "/api/story/posts"),
    get(origin, "/api/lifelog/links"),
  ]);
  for (const [name, list] of [["apps", store.apps], ["services", showroom.services], ["videos", story.videos], ["posts", posts.posts], ["links", links.links]]) {
    if (!Array.isArray(list)) throw new Error(`${name} 목록의 모양이 다르다`);
  }
  return {
    apps: store.apps,
    services: showroom.services,
    videos: story.videos
      .filter((v) => v.published !== false)
      .map((v) => ({ ...v, description: String(v.description ?? "").slice(0, DESCRIPTION_MAX) })),
    postCount: posts.posts.filter((p) => p.published !== false).length,
    links: links.links,
  };
}

async function main() {
  const origin = process.env.JOHNNYSTUDIO_SNAPSHOT_API;
  const required = process.env.JOHNNYSTUDIO_SNAPSHOT_REQUIRED === "1";
  fs.rmSync(OUT, { force: true });
  if (!origin) {
    if (required) {
      console.error("✗ JOHNNYSTUDIO_SNAPSHOT_REQUIRED=1 인데 JOHNNYSTUDIO_SNAPSHOT_API 가 없다");
      process.exit(1);
    }
    console.log("공개 목록 스냅샷: 만들지 않는다 (JOHNNYSTUDIO_SNAPSHOT_API 없음. 작품 파일만으로 빌드한다)");
    return;
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(origin)) {
    console.error(`✗ JOHNNYSTUDIO_SNAPSHOT_API 는 같은 기기의 API 주소여야 한다 (http://127.0.0.1:<포트>): ${origin}`);
    process.exit(1);
  }
  try {
    const snap = await takeSnapshot(origin);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(snap));
    console.log(`공개 목록 스냅샷: 앱 ${snap.apps.length} · 서비스 ${snap.services.length} · 영상 ${snap.videos.length} · 글 ${snap.postCount} · 부모 노드 ${snap.links.length} (${origin})`);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (required) {
      console.error(`✗ 공개 목록 스냅샷을 만들지 못했다: ${why}`);
      process.exit(1);
    }
    console.warn(`⚠ 공개 목록 스냅샷을 만들지 못했다 (작품 파일만으로 빌드한다): ${why}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
