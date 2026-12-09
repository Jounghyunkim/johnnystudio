#!/usr/bin/env bash
# JohnnyStudio 배포: 백엔드(회원 API)와 프론트엔드(웹)를 한 스크립트로 다룬다 (ADR-0036).
#
#   ./deploy/deploy.sh             둘 다 (= all): 검사 → API 다시 시작 → 출시 빌드 → 새 릴리스로 바꾸기
#   ./deploy/deploy.sh backend     백엔드만: API 테스트 → API 시작·다시 시작 → 응답 확인
#   ./deploy/deploy.sh frontend    프론트엔드만: 검사·출시 빌드 → 새 릴리스로 바꾸기 (API 는 그대로)
#   ./deploy/deploy.sh --help
#
# 백엔드: 회원 API(api/)는 작업 폴더의 코드와 api/.venv 로 systemd 서비스가 돈다. 그래서 '배포'는 서비스를 다시 시작하는 것이다.
#         다시 시작하는 데 sudo 가 필요하다. 비밀번호를 물어야 하면 이 터미널에서 받는다 (처음에 한 번 물어 둔다).
#         터미널이 없으면(다른 프로그램이 돌릴 때) 아무것도 바꾸지 않고 멈춘다. sudo 로 이 스크립트를 실행하지 않는다.
# 프론트엔드: 웹은 정적 파일이라 다시 시작할 프로세스가 없다. web/out 을 새 릴리스 폴더로 복사하고 current 링크를 바꾸면
#         nginx 가 그때부터 새 파일을 내준다 (nginx 는 건드리지 않는다).
#
# 서버(M8)에서 실행한다. 다른 PC 에서 실행할 때 (sudo 가 비밀번호를 물을 수 있게 -t 를 붙인다):
#   ssh -t jounghyun-kim@192.168.0.206 "cd ~/workspace/JohnnyStudio && git pull && ./deploy/deploy.sh"
#
# 처음 한 번은 deploy/README.md §2 의 서버 설정이 필요하다.
#
# 환경 변수
#   JOHNNYSTUDIO_API_URL       운영 API 주소 (기본 http://127.0.0.1:8082). 다시 시작한 뒤 여기의 /api/health 를 본다
#   JOHNNYSTUDIO_SNAPSHOT_API  빌드할 때 공개 목록을 읽을 API (기본: 운영 API 서비스가 있으면 JOHNNYSTUDIO_API_URL)
#   JOHNNYSTUDIO_DEPLOY_BASE   배포 위치 (기본 /opt/johnnystudio)
#   JOHNNYSTUDIO_KEEP          남길 릴리스 수 (기본 5)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEFAULT_BASE="/opt/johnnystudio"
BASE="${JOHNNYSTUDIO_DEPLOY_BASE:-$DEFAULT_BASE}"
KEEP="${JOHNNYSTUDIO_KEEP:-5}"
RELEASES="$BASE/releases"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$RELEASES/$STAMP"
SERVICE="johnnystudio-api"
API_URL="${JOHNNYSTUDIO_API_URL:-http://127.0.0.1:8082}"
SITE_LOCAL_URL="http://127.0.0.1:8081/"   # nginx 의 사이트 (deploy/nginx/johnnystudio.conf)
API_WAIT_SECONDS=30

die() { echo "✗ $*" >&2; exit 1; }

usage() {
  cat <<EOF
사용법: ./deploy/deploy.sh [all|backend|frontend]

  (없음)·all   백엔드와 프론트엔드 둘 다: 검사 → API 다시 시작 → 출시 빌드 → 새 릴리스로 바꾸기
  backend      백엔드만: API 테스트 → 회원 API($SERVICE) 시작·다시 시작 → 응답 확인 (sudo)
  frontend     프론트엔드만: 검사·출시 빌드 → 새 릴리스로 바꾸기 (API 는 건드리지 않는다)

되돌리기(웹): ./deploy/rollback.sh
EOF
}

# ── 공통 ────────────────────────────────────────────────────────────────

have_api_service() { systemctl cat "$SERVICE" >/dev/null 2>&1; }

# sudo 는 비밀번호를 표준 입력이 아니라 터미널(/dev/tty)에서 받는다
have_tty() { { : >/dev/tty; } 2>/dev/null; }

# 다시 시작할 때 쓸 sudo 를 처음에 준비한다: 검사가 다 끝난 뒤에야 비밀번호를 묻고 멈춰 있지 않게.
# 비밀번호 없이 되면(방금 인증했거나 NOPASSWD) 묻지 않는다.
prepare_sudo() {
  command -v sudo >/dev/null || die "sudo 가 없습니다. 회원 API 를 다시 시작할 수 없습니다."
  if sudo -n true 2>/dev/null; then
    return 0
  fi
  have_tty || die "회원 API 를 다시 시작하려면 sudo 비밀번호를 받아야 하는데 터미널이 없습니다. 아무것도 바꾸지 않았습니다.
  터미널에서 직접 실행하세요 (ssh 로 돌릴 때는 ssh -t). 웹만 배포하려면: ./deploy/deploy.sh frontend"
  echo "▶ 회원 API 를 다시 시작하려면 sudo 권한이 필요합니다. 비밀번호를 물으면 입력하세요."
  echo "  (검사가 오래 걸려 인증이 풀리면 다시 시작하기 직전에 한 번 더 묻습니다)"
  sudo -v || die "sudo 인증에 실패했습니다. 아무것도 바꾸지 않았습니다."
}

# ── 백엔드 ──────────────────────────────────────────────────────────────

# API 가 /api/health 에 답할 때까지 기다린다. 서비스가 실패 상태가 되면 바로 그만둔다
wait_api() {
  local i
  for (( i = 0; i < API_WAIT_SECONDS; i++ )); do
    if curl -fsS -m 2 -o /dev/null "$API_URL/api/health" 2>/dev/null; then
      return 0
    fi
    if systemctl is-failed --quiet "$SERVICE"; then
      return 1
    fi
    sleep 1
  done
  return 1
}

backend_tests() {
  command -v uv >/dev/null || die "uv 가 없습니다 (https://docs.astral.sh/uv/)"
  echo "▶ 회원 API 테스트 (pytest, SQLite)"
  # uv run --frozen 이 api/.venv 를 uv.lock 에 맞춘다 (운영 서비스가 이 .venv 로 돈다)
  (cd "$ROOT/api" && uv run --frozen --quiet pytest) || die "API 테스트 실패. 회원 API 를 다시 시작하지 않았습니다."
}

# 서비스가 서 있으면 시작하고, 돌고 있으면 다시 시작한다 (systemctl restart 가 둘 다 한다)
restart_backend() {
  local verb="다시 시작"
  systemctl is-active --quiet "$SERVICE" || verb="시작"
  command -v curl >/dev/null || die "curl 이 없습니다. 회원 API 의 응답을 확인할 수 없습니다."

  echo "▶ 회원 API $verb (sudo systemctl restart $SERVICE)"
  sudo systemctl restart "$SERVICE" || die "회원 API 를 $verb 하지 못했습니다 (sudo systemctl restart $SERVICE)."

  if ! wait_api; then
    systemctl status "$SERVICE" --no-pager -n 20 2>&1 | sed 's/^/  /' >&2 || true
    die "회원 API 가 ${API_WAIT_SECONDS}초 안에 응답하지 않습니다 ($API_URL/api/health).
  로그: sudo journalctl -u $SERVICE -n 50 --no-pager   (스키마가 코드와 다르면 시작을 멈춘다: api/app/db.py)
  웹은 바꾸지 않았습니다."
  fi
  echo "✓ 회원 API $verb 완료: $API_URL/api/health 응답, 시작 시각 $(systemctl show -p ActiveEnterTimestamp --value "$SERVICE")"
}

# 프론트엔드만 배포했을 때: API 코드가 서비스 시작 뒤에 바뀌었으면 알려 준다 (다시 시작하지는 않는다)
api_stale_notice() {
  have_api_service || { echo "  회원 API 서비스가 아직 없습니다. 로그인을 쓰려면 deploy/README.md §3 을 따른다."; return 0; }
  if ! systemctl is-active --quiet "$SERVICE"; then
    echo "⚠ 회원 API 가 돌고 있지 않습니다: ./deploy/deploy.sh backend"
    return 0
  fi
  local started started_s newest
  started="$(systemctl show -p ActiveEnterTimestamp --value "$SERVICE")"
  started_s="$(date -d "$started" +%s 2>/dev/null || echo 0)"
  newest="$(find "$ROOT/api/app" "$ROOT/api/uv.lock" "$ROOT/api/pyproject.toml" -type f -printf '%T@\n' | sort -n | tail -1)"
  if (( ${newest%.*} > started_s )); then
    echo "⚠ 회원 API 코드가 서비스 시작 뒤에 바뀌었습니다: ./deploy/deploy.sh backend"
  fi
}

# ── 프론트엔드 ──────────────────────────────────────────────────────────

frontend_preflight() {
  [[ -d "$RELEASES" && -w "$RELEASES" ]] \
    || die "$RELEASES 가 없거나 쓸 수 없습니다. deploy/README.md §2 (서버 1회 설정)를 먼저 하세요."
  [[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || die "JOHNNYSTUDIO_KEEP 은 1 이상의 정수여야 합니다: $KEEP"
  [[ "${SHOW_DRAFTS:-}" != "1" ]] || die "SHOW_DRAFTS=1 이 켜져 있습니다. 초안이 섞인 빌드는 배포하지 않습니다."
}

# 빌드할 때 운영 API 의 공개 목록(공식 앱·서비스·영상)을 읽어 HTML 을 미리 채운다 (web/scripts/snapshot-official.mjs, ADR-0031).
# 운영 API 서비스가 설치돼 있으면 꼭 읽어야 한다 (못 읽으면 작품이 빠진 화면이 나가므로 배포를 멈춘다). 아직 없으면 작품 파일만으로 빌드한다.
use_snapshot() {
  if have_api_service; then
    export JOHNNYSTUDIO_SNAPSHOT_API="${JOHNNYSTUDIO_SNAPSHOT_API:-$API_URL}"
    export JOHNNYSTUDIO_SNAPSHOT_REQUIRED=1
  fi
}

# web/out 을 새 릴리스로 복사하고 current 링크를 바꾼다. 검사·빌드는 부르는 쪽이 먼저 끝낸다
release_frontend() {
  [[ -f "$ROOT/web/out/index.html" ]] || die "web/out/index.html 이 없습니다. 빌드 결과를 확인하세요."

  # 커밋 정보 (web/·content/ 에 커밋되지 않은 변경이 있으면 경고한다)
  local commit dirty="" previous excess i
  commit="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  if [[ -n "$(git -C "$ROOT" status --porcelain -- web content 2>/dev/null)" ]]; then
    dirty=" +커밋 안 된 변경"
    echo "⚠ web/ 또는 content/ 에 커밋되지 않은 변경이 있습니다. 지금 상태 그대로 배포합니다."
  fi

  # 새 릴리스로 복사 (같은 초에 두 번 배포하면 mkdir 이 실패해서 멈춘다)
  mkdir "$TARGET"
  cp -a "$ROOT/web/out/." "$TARGET/"

  # 릴리스 정보. 숨김 파일이라 nginx 가 외부에 내주지 않는다
  cat > "$TARGET/.release" <<EOF
release=$STAMP
commit=$commit$dirty
deployed_at=$(date -Iseconds)
deployed_by=$(id -un)@$(hostname)
EOF

  chmod -R u=rwX,go=rX "$TARGET"   # nginx(www-data) 가 읽을 수 있게

  # current 링크 교체. 임시 링크를 만든 뒤 mv 로 한 번에 바꿔서, 링크가 비는 순간이 없다
  previous="$(readlink "$BASE/current" 2>/dev/null || true)"
  ln -sfn "$TARGET" "$BASE/.current.tmp"
  mv -Tf "$BASE/.current.tmp" "$BASE/current"

  # 오래된 릴리스 정리 (최근 KEEP 개만 남긴다. 방금 만든 릴리스가 가장 최근이다)
  local -a all
  mapfile -t all < <(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort)
  excess=$(( ${#all[@]} - KEEP ))
  for (( i = 0; i < excess; i++ )); do
    rm -rf -- "${RELEASES:?}/${all[$i]}"
  done

  echo "✓ 웹 배포 완료: $STAMP (commit $commit$dirty)"
  if [[ -n "$previous" ]]; then
    echo "  이전 릴리스: $(basename "$previous")  (되돌리기: ./deploy/rollback.sh)"
  fi
  site_up_notice
}

# nginx 가 새 릴리스를 내주는지 본다 (경고만 한다. nginx 는 Arkurator 와 함께 쓰므로 이 스크립트가 다시 시작하지 않는다)
site_up_notice() {
  [[ "$BASE" == "$DEFAULT_BASE" ]] || return 0   # 다른 위치로 시험할 때는 운영 사이트를 보지 않는다
  command -v curl >/dev/null || return 0
  local code
  code="$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$SITE_LOCAL_URL" 2>/dev/null || true)"
  if [[ "$code" == "200" ]]; then
    echo "  사이트 응답 확인: $SITE_LOCAL_URL → 200"
  else
    echo "⚠ 사이트가 200 을 주지 않습니다 ($SITE_LOCAL_URL → ${code:-응답 없음}). nginx 를 확인하세요 (deploy/README.md §8)."
  fi
}

# ── 실행 ────────────────────────────────────────────────────────────────

(( $# <= 1 )) || { usage >&2; exit 2; }
case "${1:-all}" in
  all | backend | frontend) what="${1:-all}" ;;
  -h | --help | help) usage; exit 0 ;;
  *)
    echo "✗ 모르는 대상: $1" >&2
    usage >&2
    exit 2
    ;;
esac

(( EUID != 0 )) || die "sudo 로 실행하지 마세요 (빌드 결과가 root 것이 됩니다). 그냥 실행하면 필요한 곳에서만 sudo 를 부릅니다."

case "$what" in
  backend)
    have_api_service || die "회원 API 서비스($SERVICE)가 아직 없습니다. deploy/README.md §3 을 먼저 하세요."
    prepare_sudo
    backend_tests
    restart_backend
    ;;

  frontend)
    frontend_preflight
    use_snapshot
    "$ROOT/scripts/check.sh" || die "검사 실패. 배포를 중단합니다."
    release_frontend
    api_stale_notice
    ;;

  all)
    frontend_preflight
    if have_api_service; then
      # API 를 먼저 다시 시작하고 웹을 빌드한다: 빌드가 새 API 의 공개 목록을 읽고, 새 화면이 옛 API 를 부르지 않는다.
      # 빌드 없이 하는 검사(타입·린트·테스트·API 테스트)가 모두 통과해야 API 를 건드린다.
      prepare_sudo
      "$ROOT/scripts/check.sh" --static || die "검사 실패. 아무것도 바꾸지 않았습니다."
      restart_backend
      use_snapshot
      "$ROOT/scripts/check.sh" --build-only || die "출시 빌드 실패. 회원 API 는 새 코드로 다시 시작했고, 웹은 이전 릴리스 그대로입니다.
  고친 뒤 웹만 다시 배포하세요: ./deploy/deploy.sh frontend"
    else
      echo "  회원 API 서비스($SERVICE)가 아직 없습니다. 웹만 배포합니다 (API 는 deploy/README.md §3)."
      "$ROOT/scripts/check.sh" || die "검사 실패. 배포를 중단합니다."
    fi
    release_frontend
    ;;
esac
