/**
 * YouTube 주소에서 영상 ID 읽기. 가져오는 것이 없는 파일이다 (Story 영상과 소개 자료의 Shorts 카드가 함께 쓴다).
 *
 * 주소를 열어 보지 않는다 (글자만 읽는다). API 의 story.service.youtube_id 와 같은 규칙이다.
 */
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

/** 소개 자료의 Shorts 영상이 저장되는 모양: 영상 ID 로 다시 만든 주소 (api/app/listing.py 의 SHORTS_URL 과 같다) */
export const shortsUrl = (id: string) => `https://www.youtube.com/shorts/${id}`;
