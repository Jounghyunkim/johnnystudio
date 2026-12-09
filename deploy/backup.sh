#!/usr/bin/env bash
# JohnnyStudio 백업: 운영 DB 를 덤프하고, 회원·운영자가 올린 파일 폴더를 한 벌 복사해 둔다.
#
#   ./deploy/backup.sh            지금 한 번 백업한다 (sudo 필요 없음)
#   ./deploy/backup.sh --list     백업 목록
# 매일 자동으로: deploy/systemd/johnnystudio-backup.{service,timer} (설치는 deploy/README.md §3-12)
#
# 만드는 것 ($BACKUP_DIR, 기본 /opt/johnnystudio/backups)
#   db/johnnystudio-YYYYmmdd-HHMMSS.sql.gz   pg_dump (평문 SQL, gzip). 최근 KEEP_DAYS 일치만 남긴다
#   files/store · files/story                올린 파일의 사본 한 벌 (rsync. 지워진 파일은 사본에서도 지운다)
# 되살리기는 deploy/README.md §3-12.
#
# 주의
# - 같은 디스크 안의 사본은 실수로 지운 것·DB 가 깨진 것까지만 막는다. 디스크가 고장 나면 함께 사라진다.
#   BACKUP_DIR 을 다른 디스크(외장·NAS)로 두거나, 그 폴더를 다른 기기로 한 번 더 복사한다 [확인 필요: 어디에 둘지].
# - 덤프에는 회원 이메일과 비밀번호 해시가 들어 있다. 폴더 권한은 700 이고, 밖으로 옮길 때는 암호화한다.
# - DB 주소(비밀번호 포함)는 api.env 에서 읽고 화면·로그에 찍지 않는다.
#
# 환경 변수
#   JOHNNYSTUDIO_ENV_FILE     운영 설정 파일 (기본 /opt/johnnystudio/api.env)
#   JOHNNYSTUDIO_BACKUP_DIR   백업 위치 (기본 /opt/johnnystudio/backups)
#   JOHNNYSTUDIO_BACKUP_KEEP_DAYS   DB 덤프를 남길 날 수 (기본 14. 바꾸면 개인정보처리방침 §4 의 '백업 보관 기간'과 맞춘다)
set -euo pipefail

ENV_FILE="${JOHNNYSTUDIO_ENV_FILE:-/opt/johnnystudio/api.env}"
BACKUP_DIR="${JOHNNYSTUDIO_BACKUP_DIR:-/opt/johnnystudio/backups}"
KEEP_DAYS="${JOHNNYSTUDIO_BACKUP_KEEP_DAYS:-14}"

die() { echo "✗ $*" >&2; exit 1; }
[[ "$KEEP_DAYS" =~ ^[1-9][0-9]*$ ]] || die "JOHNNYSTUDIO_BACKUP_KEEP_DAYS 는 1 이상의 정수여야 합니다: $KEEP_DAYS"

if [[ "${1:-}" == "--list" ]]; then
  ls -lh "$BACKUP_DIR/db" 2>/dev/null || echo "(백업이 없습니다: $BACKUP_DIR/db)"
  exit 0
fi

command -v pg_dump >/dev/null || die "pg_dump 가 없습니다 (postgresql-client)"
command -v rsync >/dev/null || die "rsync 가 없습니다"
[[ -r "$ENV_FILE" ]] || die "$ENV_FILE 을 읽을 수 없습니다."

# api.env 는 셸로 source 하지 않는다 (MAIL_FROM 의 < 가 리다이렉션이 된다). 필요한 줄만 읽는다
value_of() { grep -E "^JOHNNYSTUDIO_$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true; }
url="$(value_of DATABASE_URL)"
[[ "$url" == postgresql* ]] || die "$ENV_FILE 의 JOHNNYSTUDIO_DATABASE_URL 이 PostgreSQL 주소가 아닙니다."
STORE_DIR="$(value_of STORE_DIR)"; STORE_DIR="${STORE_DIR:-/opt/johnnystudio/store}"
STORY_DIR="$(value_of STORY_DIR)"; STORY_DIR="${STORY_DIR:-/opt/johnnystudio/story}"

umask 077
mkdir -p "$BACKUP_DIR/db" "$BACKUP_DIR/files"
chmod 700 "$BACKUP_DIR"

stamp="$(date +%Y%m%d-%H%M%S)"
out="$BACKUP_DIR/db/johnnystudio-$stamp.sql.gz"
# 주소를 명령줄 인자로 넘기면 ps 에 비밀번호가 보인다 → 주소를 풀어 libpq 환경 변수(PGHOST·PGUSER·PGPASSWORD …)로 넘긴다
JOHNNYSTUDIO_BACKUP_URL="$url" python3 -c '
import os, urllib.parse as u
p = u.urlsplit(os.environ.pop("JOHNNYSTUDIO_BACKUP_URL"))
env = dict(os.environ, PGHOST=p.hostname or "127.0.0.1", PGPORT=str(p.port or 5432), PGUSER=u.unquote(p.username or ""),
           PGPASSWORD=u.unquote(p.password or ""), PGDATABASE=u.unquote(p.path.lstrip("/")))
os.execvpe("pg_dump", ["pg_dump", "--no-owner", "--no-privileges"], env)
' | gzip -9 > "$out.tmp"
gzip -t "$out.tmp" || die "덤프 파일이 깨졌습니다."
[[ "$(stat -c %s "$out.tmp")" -gt 200 ]] || die "덤프가 비어 있습니다."
mv "$out.tmp" "$out"
echo "✓ DB: $out ($(du -h "$out" | cut -f1))"

# 올린 파일: DB 의 줄과 짝이라 함께 있어야 되살릴 수 있다. 올리다 만 것은 뺀다
for pair in "store:$STORE_DIR" "story:$STORY_DIR"; do
  name="${pair%%:*}"
  src="${pair#*:}"
  [[ -d "$src" ]] || { echo "  ($name: $src 가 없어 건너뜁니다)"; continue; }
  rsync -a --delete --exclude 'uploads/' --exclude 'tmp/' "$src/" "$BACKUP_DIR/files/$name/"
  echo "✓ 파일: $BACKUP_DIR/files/$name ($(du -sh "$BACKUP_DIR/files/$name" | cut -f1))"
done

# 오래된 덤프 정리
find "$BACKUP_DIR/db" -name 'johnnystudio-*.sql.gz' -mtime "+$KEEP_DAYS" -print -delete | sed 's/^/  지움: /'
