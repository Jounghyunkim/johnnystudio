#!/usr/bin/env bash
# 개발 서버에서 쌓은 내용을 운영으로 옮긴다 (1회, deploy/README.md §3-11).
#
#   ./scripts/copy-dev-data.sh --dry-run    무엇을 옮길지만 본다 (운영 DB·폴더를 바꾸지 않는다)
#   ./scripts/copy-dev-data.sh              옮긴다
#
# 왜: 출시 전까지 운영자가 사이트 화면에서 넣은 것(회원 계정, Store 앱·버전, Showroom 서비스, Story 영상·글·서체, 즐겨찾기,
#     History 의 부모 노드)은 개발 DB(api/data/dev.sqlite3)와 api/data/{store,story} 폴더에만 있다.
# 차례: 1) DB 의 줄을 운영 DB 로 (api/app/copy_db.py: 운영 DB 가 비어 있을 때만) → 2) 파일 폴더를 /opt/johnnystudio/{store,story} 로
# 먼저 할 것: deploy/README.md §2-1(폴더) · §3-1(DB) · §3-2(api.env) · §3-7 의 1번 · §3-9 의 1번(store·story 폴더).
#            개발 서버(./scripts/dev.sh)는 꺼 둔다 (옮기는 동안 새로 넣은 것이 빠지지 않게).
# 올리다 만 파일(uploads·tmp)은 옮기지 않는다.
#
# 환경 변수
#   JOHNNYSTUDIO_ENV_FILE   운영 설정 파일 (기본 /opt/johnnystudio/api.env)
#   JOHNNYSTUDIO_DEV_DATA   개발 데이터 폴더 (기본 api/data)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${JOHNNYSTUDIO_ENV_FILE:-/opt/johnnystudio/api.env}"
DATA="${JOHNNYSTUDIO_DEV_DATA:-$ROOT/api/data}"
dry=()
[[ "${1:-}" == "--dry-run" ]] && dry=(--dry-run)

die() { echo "✗ $*" >&2; exit 1; }
command -v uv >/dev/null || die "uv 가 없습니다 (https://docs.astral.sh/uv/)"
command -v rsync >/dev/null || die "rsync 가 없습니다"
[[ -r "$ENV_FILE" ]] || die "$ENV_FILE 을 읽을 수 없습니다. deploy/README.md §3-2 를 먼저 하세요."
[[ -f "$DATA/dev.sqlite3" ]] || die "$DATA/dev.sqlite3 이 없습니다."

echo "▶ 1/2 DB: $DATA/dev.sqlite3 → 운영 DB"
(cd "$ROOT/api" && uv run --frozen --quiet python -m app.copy_db --source "sqlite:///$DATA/dev.sqlite3" --env-file "$ENV_FILE" "${dry[@]}")

# 운영 폴더: api.env 에 따로 적지 않았으면 /opt/johnnystudio/{store,story} (api/app/config.py)
dir_of() {
  local value
  value="$(grep -E "^JOHNNYSTUDIO_$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true)"
  echo "${value:-$2}"
}
STORE_DIR="$(dir_of STORE_DIR /opt/johnnystudio/store)"
STORY_DIR="$(dir_of STORY_DIR /opt/johnnystudio/story)"

echo "▶ 2/2 파일: $DATA/{store,story} → $STORE_DIR, $STORY_DIR"
for pair in "store:$STORE_DIR" "story:$STORY_DIR"; do
  name="${pair%%:*}"
  dest="${pair#*:}"
  [[ -d "$DATA/$name" ]] || { echo "  ($name: 개발 폴더가 없어 건너뜁니다)"; continue; }
  [[ -d "$dest" && -w "$dest" ]] || die "$dest 가 없거나 쓸 수 없습니다. deploy/README.md §3-7 · §3-9 의 1번을 먼저 하세요."
  # -a: 시각·권한 그대로. 이미 있는 같은 파일은 건너뛴다. 올리다 만 것은 뺀다
  rsync -a "${dry[@]}" --exclude 'uploads/' --exclude 'tmp/' --info=stats1 "$DATA/$name/" "$dest/" | sed 's/^/  /'
done

if [[ ${#dry[@]} -gt 0 ]]; then
  echo "미리 보기만 했습니다. 옮기려면 --dry-run 없이 다시 실행하세요."
else
  echo "✓ 옮겼습니다. 다음: sudo systemctl restart johnnystudio-api → 운영자 계정으로 로그인해 Store·Showroom·영상이 보이는지 확인"
fi
