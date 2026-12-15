# 배포 가이드: 홈 서버 M8 (nginx, 직접 공개)

> **Last Updated**: 2026-12-15
> **상태**: 출시 빌드 설치됨 (2026-12-05 사용자가 §0 을 실행. 같은 날 확인: 443 → 8081, 릴리스 `20261205-164743`, `johnnystudio-api`·`clamav-freshclam`·`johnnystudio-backup.timer` 동작, 바깥에서 `/admin/`·`/api/docs` 404, CSP·HSTS 헤더).
> 그 전에는 nginx(443)가 개발 서버(`127.0.0.1:4000`)로 넘겼다. 그때 옮긴 순서가 **§0** 이다. §2~§4 는 그 순서가 가리키는 자세한 절이다.
> Store(회원 앱, [ADR-0012](../docs/04_architecture/adr/0012-member-store.md))는 §3 다음에 §3-7 을 한다.
> 결정 배경: [ADR-0002](../docs/04_architecture/adr/0002-deploy-home-server-nginx.md) (릴리스 + current),
> [ADR-0029](../docs/04_architecture/adr/0029-direct-public-route.md) (직접 공개: nginx 443 → 8081. Cloudflare Tunnel 은 [ADR-0006](../docs/04_architecture/adr/0006-cloudflare-tunnel.md), 나중에 바꿀 수 있다),
> [ADR-0007](../docs/04_architecture/adr/0007-magic-link-auth-api.md) · [ADR-0008](../docs/04_architecture/adr/0008-password-login.md) (회원 API),
> [ADR-0031](../docs/04_architecture/adr/0031-build-snapshot.md) (빌드할 때 공개 목록 스냅샷)

## 0. 지금 상태에서 출시 상태로 (2026-12-05)

> sudo 가 필요한 줄은 **사용자가 직접** 터미널에서 실행한다. (AI 도구는 실행하지 않는다)
> 기존 `arkurator-backend` 사이트 파일과 `/opt/arkurator/` 는 건드리지 않는다. `sudo nginx -t` 가 실패하면 reload 하지 않는다.

### 0-1. 오늘 바로: 개발 서버의 관리 화면·API 명세를 막는다

출시 빌드로 옮기기 전까지, 공개 도메인으로 들어오는 `/admin/`·`/__admin/`(작품 파일을 쓰고 지우는 관리 서버)과 `/api/docs`·`/api/openapi.json`(API 전체 명세)을 막는다.
집 안에서 `http://192.168.0.206:4000/admin/` 으로 여는 작품 관리 화면은 그대로 된다.

```bash
cd ~/workspace/JohnnyStudio
sudo cp -a /etc/nginx/sites-available/johnnystudio.net ~/johnnystudio.net.nginx.bak        # 되돌릴 사본
sudo install -m 644 deploy/nginx/johnnystudio-dev-guard.conf /etc/nginx/snippets/johnnystudio-dev-guard.conf
# 443 server 블록의 첫 "location / {" 바로 위에 include 한 줄을 넣는다 (파일에서 처음 나오는 location / 가 443 블록이다)
sudo sed -i '0,/^    location \/ {/s//    include snippets\/johnnystudio-dev-guard.conf;\n\n    location \/ {/' /etc/nginx/sites-available/johnnystudio.net
grep -n "dev-guard" /etc/nginx/sites-available/johnnystudio.net                            # 한 줄이 보여야 한다
sudo nginx -t && sudo systemctl reload nginx

# 확인 (모두 404 여야 한다. 홈은 200)
for p in /admin/ /__admin/ /api/docs /api/openapi.json; do curl -s -o /dev/null -w "%{http_code} $p\n" "https://johnnystudio.net$p"; done
curl -s -o /dev/null -w "%{http_code} /\n" https://johnnystudio.net/
```

되돌리기: `sudo cp ~/johnnystudio.net.nginx.bak /etc/nginx/sites-available/johnnystudio.net && sudo nginx -t && sudo systemctl reload nginx`

### 0-2. 출시 빌드로 옮기기 (순서대로)

| 차례 | 할 일 | 절 |
|---|---|---|
| 1 | 배포 폴더 `/opt/johnnystudio` 만들기 | §2-1 |
| 2 | PostgreSQL 역할·DB, `api.env`, API 서비스(8082) | §3-1 ~ §3-3 |
| 3 | Store·Story 폴더, ClamAV 설치 | §3-7 의 1·2번, §3-9 의 1번 |
| 4 | 개발 서버를 끄고, 개발 DB·파일을 운영으로 옮기기 | §3-11 |
| 5 | API 다시 시작, 첫 배포 (`./deploy/deploy.sh` 가 둘 다 한다) | §2-2 |
| 6 | 정적 사이트 nginx(8081) 설치, 서버 안에서 확인 | §2-3, §3-4 |
| 7 | 바깥 주소(443)를 개발 서버에서 8081 로 돌리기 | §4 |
| 8 | 백업 타이머 | §3-12 |
| 9 | 메일 발송 설정 (가입·비밀번호 재설정) | §3-5 |
| 10 | 출시 체크리스트의 나머지 (검색 차단은 2026-12-08 에 풀었다: 배포한 뒤 Search Console 확인·사이트맵 제출) | §7 |

- 7번을 하기 전까지 방문자는 계속 개발 서버를 본다. 1~6번은 방문자에게 영향이 없다 (4번에서 개발 서버를 끄는 동안만 사이트가 멈춘다. 4→7 을 이어서 한다).
- 7번 뒤에는 `./scripts/dev.sh` 를 공개 주소 없이(기본 `localhost:3000`) 개발할 때만 띄운다.

## 1. 구조

```
[방문자] ─HTTPS─▶ nginx 443 (johnnystudio-front.conf, Let's Encrypt) ─▶ nginx 127.0.0.1:8081 ─┬▶ /opt/johnnystudio/current
                  (Arkurator 의 사이트 파일과 따로다. server_name 으로 갈린다)   (johnnystudio.conf) └▶ /api/ → 127.0.0.1:8082 (johnnystudio-api)
                                                                                                    └▶ PostgreSQL DB johnnystudio

/opt/johnnystudio/
├── releases/
│   ├── 20261105-153000/     ← deploy.sh 가 web/out 을 복사해서 만든 릴리스 (최근 5개 보관)
│   └── 20261106-101500/
├── current → releases/20261106-101500    ← nginx root. 이 링크만 바꿔서 배포·롤백한다
├── files/                   ← 다운로드 파일 (exe·zip·사진). 배포와 상관없이 유지된다 → /files/
├── store/                   ← Store 에 회원이 올린 파일 (uploads·files·icons). API 만 쓴다. 바깥에서 직접 열 수 없다
├── story/                   ← 운영자가 올린 영상·썸네일·글꼴 (§3-9, §3-10)
├── backups/                 ← DB 덤프와 올린 파일의 사본 (§3-12, 권한 700)
└── api.env                  ← 회원 API 운영 설정·비밀값 (권한 600, 커밋하지 않는다)
```

| 파일 | 역할 |
|---|---|
| `deploy.sh [all\|backend\|frontend]` | 백엔드와 프론트엔드를 함께 배포한다 (§5, ADR-0036). 백엔드: API 테스트 → 회원 API 다시 시작(sudo) → 응답 확인. 프론트엔드: 검사·출시 빌드 → 새 릴리스로 복사 → `current` 교체 → 오래된 릴리스 정리 |
| `rollback.sh` | `current` 를 이전 릴리스(또는 지정한 릴리스)로 되돌린다 |
| `nginx/johnnystudio.conf` | 사이트 설정 템플릿: 127.0.0.1:8081 에서 정적 파일·`/api/`·보안 헤더 (`__DOMAIN__` 을 실제 도메인으로 바꿔서 쓴다) |
| `nginx/johnnystudio-front.conf` | 바깥에서 받는 443 블록 템플릿: TLS 를 풀고 8081 로 넘긴다 (직접 공개, ADR-0029) |
| `nginx/johnnystudio-dev-guard.conf` | 개발 서버를 공개하는 동안 `/admin/`·API 명세를 막는 조각 (§0-1) |
| `backup.sh` · `systemd/johnnystudio-backup.{service,timer}` | DB 덤프 + 올린 파일 사본, 하루 한 번 (§3-12) |
| `../scripts/copy-dev-data.sh` | 개발 DB·파일을 운영으로 옮긴다 (1회, §3-11) |
| `cloudflared/config.yml.example` | Cloudflare Tunnel 설정 예시 (지금은 쓰지 않는다, §4-B) |
| `systemd/johnnystudio-api.service` | 회원·Store API 서비스 (작업 폴더의 `api/.venv` 에서 uvicorn, 127.0.0.1:8082). `/opt/johnnystudio/store` 에만 쓸 수 있다 |
| `api.env.example` | 회원 API 운영 설정 예시 → `/opt/johnnystudio/api.env` |

## 2. 서버 1회 설정

> sudo 가 필요하다. **사용자가 직접** 터미널에서 실행한다. (AI 도구는 실행하지 않는다)

### 2-1. 배포 폴더

```bash
sudo mkdir -p /opt/johnnystudio/releases /opt/johnnystudio/files
sudo chown -R jounghyun-kim:jounghyun-kim /opt/johnnystudio
```

### 2-2. 첫 배포 (`current` 링크가 생긴다)

```bash
cd ~/workspace/JohnnyStudio
./deploy/deploy.sh
```

### 2-3. nginx 사이트 추가

```bash
DOMAIN=johnnystudio.net
sed "s/__DOMAIN__/$DOMAIN/g" deploy/nginx/johnnystudio.conf \
  | sudo tee /etc/nginx/sites-available/johnnystudio >/dev/null
sudo ln -s /etc/nginx/sites-available/johnnystudio /etc/nginx/sites-enabled/johnnystudio
sudo nginx -t && sudo systemctl reload nginx

# 확인: 서버 안에서 직접 요청
curl -sI -H "Host: $DOMAIN" http://127.0.0.1:8081/ | head -5
```

- `nginx -t` 가 실패하면 reload 하지 않는다. Arkurator 백엔드도 같은 nginx 를 쓴다.
- 이 사이트는 `127.0.0.1:8081` 에서만 듣는다. 기존 `arkurator-backend`(80/443)와 포트가 달라서 서로 영향을 주지 않는다.
- 여기까지는 바깥에 보이지 않는다. 바깥 주소(443)를 이 사이트로 돌리는 것은 §4 다.

## 3. 회원 API (로그인) 1회 설정

> sudo 가 필요한 줄은 **사용자가 직접** 실행한다. 도메인이 정해진 뒤에 한다 (메일 링크와 CSRF 검사에 사이트 주소가 들어간다).
> 이 절을 하기 전에는 로그인 화면에 "회원 서버에 연결할 수 없습니다"가 나온다. 나머지 페이지는 그대로 동작한다.

### 3-1. PostgreSQL 역할·DB 만들기

M8 에서 돌고 있는 PostgreSQL 에 **JohnnyStudio 전용** 역할과 DB 를 만든다. Arkurator 의 역할·DB 는 건드리지 않는다.

```bash
DB_PW="$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE ROLE johnnystudio LOGIN PASSWORD '$DB_PW'"
sudo -u postgres createdb -O johnnystudio johnnystudio
echo "$DB_PW"    # 3-2 의 DATABASE_URL 에 넣는다
```

테이블은 API 가 처음 시작할 때 만든다.

### 3-2. 설정 파일

```bash
cd ~/workspace/JohnnyStudio
install -m 600 deploy/api.env.example /opt/johnnystudio/api.env
nano /opt/johnnystudio/api.env       # 도메인, JOHNNYSTUDIO_SECRET, DATABASE_URL 의 비밀번호, SMTP (3-5)

# 확인: 설정 검사 + DB 연결 (비밀값은 찍지 않는다)
(cd api && uv sync --frozen && .venv/bin/python -m app.check_config /opt/johnnystudio/api.env)
```

- `JOHNNYSTUDIO_SECRET` 만들기: `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`
- 이 파일은 셸에서 `source` 하지 않는다. `MAIL_FROM` 의 `<` 가 리다이렉션이 된다. 확인은 `app.check_config` 로 한다.

### 3-3. 서비스 설치·시작

```bash
sudo install -m 644 deploy/systemd/johnnystudio-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now johnnystudio-api
systemctl status johnnystudio-api --no-pager
curl -s http://127.0.0.1:8082/api/health        # {"ok":true}
```

- 서비스는 `jounghyun-kim` 사용자로, 작업 폴더의 `api/.venv` 에서 돈다 (Arkurator 백엔드와 같은 방식). 포트(8082)와 DB 가 따로다.
- 운영 설정이 틀리면 시작하지 않는다. 이유는 `journalctl -u johnnystudio-api -n 30` 에 나온다.

### 3-4. nginx 연결

§2-3 의 템플릿에 `/api/` 가 이미 들어 있다. 이 템플릿보다 예전 것으로 설치했다면 §2-3 을 다시 한다.

```bash
curl -s -H "Host: $DOMAIN" http://127.0.0.1:8081/api/health    # {"ok":true}
```

### 3-5. 메일 발송 (SMTP) `[확인 필요]`

로그인은 메일로만 한다. 메일이 나가지 않으면 아무도 로그인할 수 없다. 발송 방법을 정한다.

| 방법 | 장점 | 주의 |
|---|---|---|
| 개인 메일 계정의 SMTP (앱 비밀번호) | 바로 쓸 수 있다 | 보내는 주소가 개인 메일 주소가 된다. 하루 발송 한도가 있다 `[확인 필요]` |
| 메일 발송 서비스 (SMTP 를 지원하는 곳) | `noreply@도메인` 으로 보낸다. 도달률이 좋다 | 가입이 필요하다. 도메인 DNS(Cloudflare)에 SPF·DKIM 레코드를 추가한다 |

- 가정용 회선에서 25번 포트로 직접 보내는 방식은 쓰지 않는다. 대개 막혀 있고 스팸으로 분류된다. 발송 서비스의 제출 포트(587 STARTTLS 또는 465 SSL)를 쓴다.

**개발 PC 에서 먼저 시험하기** (서버 설정 전에도 된다)

```bash
install -m 600 api/.env.local.example api/.env.local   # 복사 (git 에 올라가지 않는다)
nano api/.env.local                                    # Gmail 또는 네이버 칸의 # 을 지우고 채운다
(cd api && .venv/bin/python -m app.check_config .env.local --no-db --send-test 받을주소@example.com)
./scripts/dev.sh                                       # 다시 띄우면 로그인 메일이 진짜로 나간다
```

| 계정 | 준비 | SMTP | 비밀번호 |
|---|---|---|---|
| Gmail | 2단계 인증을 켜고 `myaccount.google.com/apppasswords` 에서 앱 비밀번호를 만든다 | `smtp.gmail.com:587` STARTTLS, 계정 = Gmail 주소 | 앱 비밀번호 16자 (띄어쓰기 없이) |
| 네이버 | 메일 환경설정 → POP3/IMAP 설정 → **IMAP/SMTP 사용** 켜기 | `smtp.naver.com:587` STARTTLS (안 되면 465 SSL), 계정 = 아이디 또는 주소 | 2단계 인증을 쓰면 애플리케이션 비밀번호 |

- `MAIL_FROM` 의 주소는 **SMTP 계정 주소와 같아야** 한다. 네이버는 다르면 거부하고, Gmail 은 계정 주소로 바꿔서 보낸다. `check_config` 가 경고한다.
- 위 값은 각 서비스의 사용 안내 글로 확인했다. 서비스 쪽 정책이 바뀔 수 있다 `[확인 필요]`.
- 서버에 설치할 때는 같은 값을 `/opt/johnnystudio/api.env` 에 넣는다 (3-2).
- 정한 뒤 `api.env` 의 `JOHNNYSTUDIO_SMTP_*`·`MAIL_FROM` 을 채우고, 시험 메일을 보낸다.

```bash
(cd api && .venv/bin/python -m app.check_config /opt/johnnystudio/api.env --send-test 내주소@example.com)
sudo systemctl restart johnnystudio-api
```

- 업체를 정하면 개인정보처리방침(`content/pages/privacy.md` §3)의 `TODO(content)` 에 이름을 쓴다.

### 3-6. 확인

1. `https://<도메인>/signup/` 에서 내 주소를 넣는다 → 인증 메일이 온다 (스팸함도 본다)
2. 메일의 링크를 열고 **계속하기** → 표시 이름과 비밀번호를 정한다 → "가입을 마쳤습니다" (Home · My Studio로 · 계정 보기 버튼. 헤더의 계정 버튼에 표시 이름이 보인다)
3. 로그아웃한 뒤 `/login/` 에서 이메일 + 비밀번호로 로그인된다. 이때는 메일이 필요 없다
4. `/login/reset/` 으로 재설정 메일이 오고, 새 비밀번호를 정할 수 있다. `/account/` 에서 로그아웃, `/settings/#account`(설정 › 계정 설정)에서 비밀번호 변경·탈퇴가 된다

### 3-7. Store (회원 앱 올리기) 1회 설정

회원이 올린 파일은 운영자가 승인해야 공개되고, 승인하려면 ClamAV 검사 결과가 '탐지 없음'이어야 한다 (운영 기본값).
흐름과 결정 배경: [Store 기능 명세](../docs/02_planning/features/store.md), [ADR-0012](../docs/04_architecture/adr/0012-member-store.md).

```bash
# 1) 파일 폴더 (API 서비스 계정만 쓴다). 그 안의 files/ 만 nginx(www-data)가 읽는다: API 가 폴더 751·파일 644 로 맞춘다 (store/files.py 의 let_nginx_read)
sudo install -d -m 755 -o jounghyun-kim -g jounghyun-kim /opt/johnnystudio/store

# 2) ClamAV: clamscan 과 시그니처 자동 갱신(freshclam). 상주 검사 데몬(clamd)은 쓰지 않는다
sudo apt install clamav clamav-freshclam
systemctl status clamav-freshclam --no-pager    # active (running), 첫 시그니처 내려받기에 몇 분 걸린다
clamscan --version                               # ClamAV 1.x/<시그니처 번호>/<날짜>

# 3) api.env 에 운영자 이메일 (가입한 계정의 주소). 나머지 Store 값은 기본값이면 된다 (api.env.example)
#    JOHNNYSTUDIO_STORE_ADMINS=운영자@example.com

# 4) nginx 템플릿을 다시 설치한다 (§2-3). /api/store/uploads · /api/showroom/uploads(Showroom 그림) · /_store_files/ 가 새로 들어 있다
#    2026-11-25 (ADR-0013): /api/store/apps · /api/showroom/services (본문 128k, 그림 요청 제한 johnnystudio_media) 도 새로 들어 있다.
#    이미 설치했다면 다시 설치하고 sudo nginx -t && sudo systemctl reload nginx
# 5) API 서비스 설정을 다시 설치한다 (ReadWritePaths 가 새로 들어 있다)
sudo install -m 644 deploy/systemd/johnnystudio-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl restart johnnystudio-api
```

확인 (서버 안에서):

```bash
curl -s -H "Host: $DOMAIN" http://127.0.0.1:8081/api/store/meta    # "scanner":true, "scan_required":true
```

1. 일반 회원으로 `/store/new/` 에서 표시 이름·약관 동의 → 설치 파일 하나를 올린다 → "접수했습니다"
2. 운영자 계정으로 `/store/manage/` → 검사 결과가 '탐지 없음'인지 본다 → **승인하고 공개**
3. 로그아웃한 브라우저에서 `/store/` 에 앱이 보이고, 내려받은 파일의 SHA-256 이 화면 값과 같다
4. 내려받기 응답 헤더: `curl -sI -H "Host: $DOMAIN" "http://127.0.0.1:8081/api/store/apps/<코드>/releases/<번호>/download"` →
   `HTTP/1.1 200`, `content-type: application/octet-stream`, `content-length: <파일 크기>`, `content-disposition: attachment; …`, `x-content-type-options: nosniff`
   (403 이면 nginx 가 파일을 못 읽는 것이다: §8 문제 해결)
5. `http://127.0.0.1:8081/_store_files/<아무 값>` 은 404 (바깥에서 직접 열 수 없다)
6. Showroom: 일반 회원으로 `/showroom/new/` 에서 서비스 하나를 소개하고 화면 그림을 넣는다 → 운영자가 `/store/manage/` 아래 Showroom 절에서 승인 → `/showroom/` 에 보인다

문제가 생기면 `JOHNNYSTUDIO_STORE_UPLOADS_OPEN=0` 으로 새 업로드를 막고 API 를 다시 시작한다. 이미 공개된 앱은 그대로 받을 수 있다.

### 3-8. 공식 앱·서비스를 운영 DB 로 옮기기 (1회, ADR-0014)

운영자 작품(Store 의 Windows 앱, Showroom 의 웹 서비스)도 DB 에서 관리한다. 운영 DB 를 만든 뒤(§3-1~3-7) 한 번 돌린다. 여러 번 돌려도 된다.
작품 파일의 `storeApp`·`showroomService` 코드로 같은 코드를 만들어서, Library 카드의 Store·Showroom 링크(ADR-0015)가 그대로 맞는다.

```bash
# 0) 운영자 이메일로 사이트에 한 번 로그인(가입)해 둔다 (주인이 될 계정)
# 1) 미리 보기: 무엇을 옮길지만 본다 (DB·작품 파일을 바꾸지 않는다)
JOHNNYSTUDIO_ENV_FILE=/opt/johnnystudio/api.env JOHNNYSTUDIO_FILES_DIR=/opt/johnnystudio/files ./scripts/import-official.sh --dry-run
# 2) 옮긴다 (설치 파일은 /opt/johnnystudio/files 에서 /opt/johnnystudio/store/files 로 복사, ClamAV 검사)
JOHNNYSTUDIO_ENV_FILE=/opt/johnnystudio/api.env JOHNNYSTUDIO_FILES_DIR=/opt/johnnystudio/files ./scripts/import-official.sh
```

- API 서비스 계정이 `/opt/johnnystudio/store` 에 쓸 수 있는 사용자로 돌린다 (§3-7 의 1번)
- 운영 DB 에는 작품 파일의 **처음 버전**이 들어간다. 개발 DB 에서 올린 새 버전은 운영의 Store 에서 다시 올린다
- 확인: 로그아웃한 브라우저에서 `/store/` 의 앱마다 '공식' 표시, `/library/` 의 카드가 13개이고 누르면 그 Store 앱·Showroom 서비스 화면으로 간다

### 3-9. Story 영상 (운영자가 올리는 영상, 1회 설정, ADR-0021)

운영자가 `/story/video/` 에서 영상 파일을 올리거나 YouTube 주소를 넣는다. 올리는 사람은 §3-7 의 `JOHNNYSTUDIO_STORE_ADMINS` 와 같다.
흐름과 결정 배경: [Story 영상 기능 명세](../docs/02_planning/features/story-video.md), [ADR-0021](../docs/04_architecture/adr/0021-story-videos-in-api.md).

```bash
# 1) 영상 폴더 (API 서비스 계정만 쓴다). 그 안의 videos/ 만 nginx(www-data)가 읽는다 (§3-7 과 같다). 영상 파일이 쌓이므로 디스크 여유를 본다
sudo install -d -m 755 -o jounghyun-kim -g jounghyun-kim /opt/johnnystudio/story
df -h /opt/johnnystudio

# 2) nginx 템플릿을 다시 설치한다 (§2-3). 새로 들어 있다 (2026-12-01):
#    limit_req_zone johnnystudio_story_upload, /api/story/uploads (본문 9m), /api/story/videos (본문 128k, 영상·썸네일은 johnnystudio_media), /_story_videos/ (internal)
#    sudo nginx -t && sudo systemctl reload nginx

# 3) API 서비스 설정을 다시 설치한다 (ReadWritePaths 에 /opt/johnnystudio/story 가 새로 들어 있다)
sudo install -m 644 deploy/systemd/johnnystudio-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl restart johnnystudio-api
```

확인 (서버 안에서):

```bash
curl -s -H "Host: $DOMAIN" http://127.0.0.1:8081/api/story/meta    # "video_max_bytes":2147483648 …
```

1. 운영자 계정으로 `/story/video/` → **영상 넣기** → 짧은 MP4 하나를 올리고 제목·설명을 쓴 뒤 '영상 넣기' → 영상 화면에서 재생된다
2. 영상 화면에서 원하는 장면에 멈추고 **지금 장면을 썸네일로** → 목록 카드에 그 장면이 보인다
3. 로그아웃한 브라우저에서 `/story/video/` 에 영상이 보이고 재생·앞뒤로 넘기기(구간 요청)가 된다
4. 영상 응답 헤더: `curl -sI -H "Host: $DOMAIN" -H "Range: bytes=0-99" http://127.0.0.1:8081/api/story/videos/<코드>/file` →
   `206`, `content-type: video/mp4`, `content-range: bytes 0-99/…`, `cache-control: private, max-age=86400`, `x-content-type-options: nosniff`
5. `http://127.0.0.1:8081/_story_videos/<아무 값>` 은 404, 비공개로 돌린 영상의 `…/file` 은 로그아웃한 브라우저에서 404
6. **영상 넣기 → YouTube 영상**에 YouTube 주소를 넣으면 몇 초 안에 제목·설명·날짜가 채워진다 ([ADR-0023](../docs/04_architecture/adr/0023-youtube-autofill.md)).
   API 서버가 `https://www.youtube.com` 에 직접 요청한다 (설정·키 없음). 안 채워지면 `journalctl -u johnnystudio-api | grep YouTube` 의 경고를 본다:
   '페이지 상태 0' 은 서버에서 YouTube 에 닿지 못한 것(방화벽·DNS), 'oEmbed 만 썼다'는 YouTube 영상 페이지의 형식이 바뀐 것이다. 어느 쪽이든 제목·설명을 직접 쓰면 된다

- 백업: `/opt/johnnystudio/story/videos` 와 `thumbs` 를 DB 백업과 함께 `[확인 필요: 주기]`. `uploads/`·`tmp/` 는 백업하지 않는다 (24시간 뒤 지운다)
- 브라우저가 못 여는 코덱(HEVC .mov 등)은 재생되지 않는다. H.264(MP4)·VP9(WebM)로 올린다

### 3-10. Story 글 (운영자의 손글씨 글, 따로 할 설정 없음, ADR-0024)

운영자가 `/story/article/handwriting/` 에서 손글씨 글꼴 파일(.ttf .otf .woff2, 8MB)을 서체로 올리고 `/story/article/new/` 에서 글을 쓴다. 올리는 사람은 §3-7 의 `JOHNNYSTUDIO_STORE_ADMINS` 와 같다.
흐름과 결정 배경: [Story 글 기능 명세](../docs/02_planning/features/story-article.md), [ADR-0024](../docs/04_architecture/adr/0024-story-posts-handwriting-font.md).

- **새로 할 설정이 없다** (§3-9 를 마친 서버 기준). 글꼴 파일은 `/opt/johnnystudio/story/fonts` 에 두고(서체를 처음 올릴 때 API 가 만든다, §3-9 의 `ReadWritePaths` 안이다),
  올리기는 §3-9 의 `/api/story/uploads` location(본문 9m)을 쓰고, 글·글꼴 파일 응답은 `/api/` 기본 location 으로 나간다. nginx·systemd·`api.env` 는 바뀌지 않는다
- 테이블 `story_fonts`·`story_posts` 는 API 가 시작할 때 만든다 (배포 뒤 `johnnystudio-api` 가 다시 시작되면 생긴다) `[확인 필요: 운영 PostgreSQL 에서]`
- 글 본문은 3,000자까지다. `/api/` 의 본문 한도(16k) 안에 들어가게 정한 값이라, 한도를 올리려면 `/api/story/posts` location 에 `client_max_body_size` 를 더해야 한다
- 확인: `curl -s -H "Host: $DOMAIN" http://127.0.0.1:8081/api/story/post-meta` → `"body_max":3000 …`. 운영자 계정으로 내 손글씨 → 서체 올리기 → 글 쓰기 → 로그아웃한 브라우저에서 글이 손글씨로 보인다.
  글꼴 파일 응답 헤더: `curl -sI -H "Host: $DOMAIN" "http://127.0.0.1:8081/api/story/fonts/<코드>/file"` → `Content-Type: font/ttf`(또는 `font/otf`·`font/woff2`), `X-Content-Type-Options: nosniff`. 공개 글이 쓰지 않는 서체는 로그아웃한 브라우저에서 404
- **글꼴 파일은 공개된다**: 공개 글과 함께 누구나 내려받을 수 있다. 서명처럼 흉내 내면 안 되는 글씨는 글꼴에 넣지 않는다
- 백업: `/opt/johnnystudio/story/fonts` 를 DB 백업과 함께 (글은 DB 에, 글꼴 파일은 이 폴더에 있다) `[확인 필요: 주기]`

### 3-11. 개발 DB·파일을 운영으로 옮기기 (1회)

출시 전까지 운영자가 사이트 화면에서 넣은 것(회원 계정, Store 앱 12개·버전, Showroom 서비스 4개, Story 영상 26개, 즐겨찾기, myStory 의 부모 노드)은
개발 DB(`api/data/dev.sqlite3`)와 `api/data/{store,story}` 에만 있다. 운영 DB 가 **비어 있을 때** 한 번 옮긴다 (§3-8 의 '작품 파일의 처음 버전 넣기'를 대신한다).

```bash
cd ~/workspace/JohnnyStudio
# 0) 개발 서버(./scripts/dev.sh)를 끈다: 옮기는 동안 새로 넣은 것이 빠지지 않게. §3-1·§3-2, §3-7 의 1번, §3-9 의 1번을 먼저 해 둔다
# 1) 미리 보기: 옮길 줄 수와 파일 크기만 본다 (운영 DB·폴더를 바꾸지 않는다)
./scripts/copy-dev-data.sh --dry-run
# 2) 옮긴다
./scripts/copy-dev-data.sh
# 3) API 를 다시 시작하고 확인한다
sudo systemctl restart johnnystudio-api
curl -s http://127.0.0.1:8082/api/store/apps?official=true | head -c 200
```

- 운영 DB 에 이미 줄이 있으면 멈춘다 (덮어쓰지 않는다). 다시 하려면 운영 DB 를 비운 뒤에 한다
- 로그인 세션·메일 링크·올리다 만 파일은 옮기지 않는다. 운영에서는 같은 이메일·비밀번호로 다시 로그인한다
- `api.env` 의 `JOHNNYSTUDIO_STORE_ADMINS` 에 운영자 이메일이 있어야 옮긴 앱·서비스가 '공식'으로 보인다 (§3-7 의 3번)
- 2026-12-05 에 개발 DB 로 시험했다 (SQLite → SQLite, 83줄, 줄 수 일치). **PostgreSQL 로 옮기는 것은 아직 실행해 보지 못했다** `[확인 필요]`: 옮긴 뒤 `/store/`·`/showroom/`·`/story/video/` 의 개수(12·4·26)를 본다
- ClamAV 를 설치한 뒤에는 `/store/manage/` 의 '최근 공개한 앱'에서 **공개한 버전 모두 다시 검사**(또는 버전마다 **다시 검사**)를 눌러 검사 결과를 채운다 (개발 서버에는 검사기가 없어서 '검사 안 함'으로 남아 있다).
  이 버튼은 2026-12-05 에 넣었다 (그 전에는 검토 대기 버전에만 '다시 검사'가 있어서 이미 공개된 버전은 누를 곳이 없었다). 한 번에 하나씩 검사하고, 탐지되면 그 버전은 바로 반려되고 파일이 지워진다

### 3-12. 백업 (DB 덤프 + 올린 파일, 하루 한 번)

```bash
cd ~/workspace/JohnnyStudio
install -d -m 700 /opt/johnnystudio/backups
./deploy/backup.sh                 # 한 번 돌려 본다: db/johnnystudio-<시각>.sql.gz 와 files/{store,story}
./deploy/backup.sh --list

# 매일 새벽 4시 무렵 자동으로
sudo install -m 644 deploy/systemd/johnnystudio-backup.service deploy/systemd/johnnystudio-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now johnnystudio-backup.timer
systemctl list-timers johnnystudio-backup.timer --no-pager
```

- DB 덤프는 최근 14일치만 남긴다 (`JOHNNYSTUDIO_BACKUP_KEEP_DAYS`). 이 값을 정하면 개인정보처리방침 §4 의 '백업 보관 기간'에 적는다 `[확인 필요]`
- **같은 디스크의 사본은 디스크가 고장 나면 함께 사라진다.** `/opt/johnnystudio/backups` 를 다른 기기·외장 디스크로 한 번 더 복사할 방법을 정한다 `[확인 필요]`. 덤프에는 회원 이메일과 비밀번호 해시가 있으므로 밖으로 옮길 때는 암호화한다
- 되살리기 (운영 DB 를 덤프 시점으로 되돌린다. 먼저 API 를 멈춘다):

  ```bash
  sudo systemctl stop johnnystudio-api
  sudo -u postgres dropdb johnnystudio && sudo -u postgres createdb -O johnnystudio johnnystudio
  gunzip -c /opt/johnnystudio/backups/db/johnnystudio-<시각>.sql.gz | psql "postgresql://johnnystudio:<비밀번호>@127.0.0.1:5432/johnnystudio"
  rsync -a /opt/johnnystudio/backups/files/store/ /opt/johnnystudio/store/ && rsync -a /opt/johnnystudio/backups/files/story/ /opt/johnnystudio/story/
  sudo systemctl start johnnystudio-api
  ```

- 2026-12-05: 스크립트는 가짜 `pg_dump` 로만 시험했다. 운영 PostgreSQL 에서의 덤프와 되살리기는 설치한 뒤 한 번 해 본다 `[확인 필요]`
- 스키마를 바꾸는 배포부터는 마이그레이션(Alembic)이 필요하다 (`api/app/db.py` 머리말, ADR-0008): 운영 DB 는 스키마가 코드와 다르면 API 가 시작을 멈춘다. 그 배포 전에 백업을 한 번 돌린다

## 4. 인터넷에 공개 (직접: nginx 443 → 8081)

지금 쓰는 길을 그대로 둔다 ([ADR-0029](../docs/04_architecture/adr/0029-direct-public-route.md)): DNS 가 집 공인 IP 를 가리키고, 공유기가 80/443 을 M8 로 넘기고, nginx 가 Let's Encrypt 인증서로 받는다.
바꾸는 것은 443 블록이 넘기는 곳 하나다: 개발 서버(`127.0.0.1:4000`) → 정적 사이트(`127.0.0.1:8081`, §2-3).

```bash
cd ~/workspace/JohnnyStudio
DOMAIN=johnnystudio.net
# 먼저 서버 안에서 8081 이 제대로 답하는지 본다 (§2-3, §3-4)
curl -sI -H "Host: $DOMAIN" http://127.0.0.1:8081/ | head -3
curl -s  -H "Host: $DOMAIN" http://127.0.0.1:8081/api/health

sudo cp -a /etc/nginx/sites-available/johnnystudio.net ~/johnnystudio.net.nginx.bak2       # 되돌릴 사본
sed "s/__DOMAIN__/$DOMAIN/g" deploy/nginx/johnnystudio-front.conf | sudo tee /etc/nginx/sites-available/johnnystudio.net >/dev/null
sudo nginx -t && sudo systemctl reload nginx
```

확인 (바깥 주소로):

```bash
curl -sI https://$DOMAIN/ | grep -i -E "^HTTP|content-security-policy|strict-transport|x-content-type|x-powered-by"   # CSP·HSTS 가 있고 x-powered-by 는 없다
curl -s  https://$DOMAIN/api/health                                   # {"ok":true}
for p in /admin/ /api/docs /api/openapi.json; do curl -s -o /dev/null -w "%{http_code} $p\n" "https://$DOMAIN$p"; done   # 모두 404
```

- 화면 오른쪽 아래의 Next.js 개발 표시(검은 원의 N)가 사라졌는지, 로그인·내려받기·영상 재생이 되는지 브라우저로 본다
- 되돌리기: `sudo cp ~/johnnystudio.net.nginx.bak2 /etc/nginx/sites-available/johnnystudio.net && sudo nginx -t && sudo systemctl reload nginx` (개발 서버가 떠 있어야 한다)
- HSTS 는 1주(`max-age=604800`)로 시작한다. 한 달쯤 문제가 없으면 `johnnystudio-front.conf` 의 값을 `31536000` 으로 올려 다시 설치한다
- 인증서 갱신은 certbot 타이머가 한다 (`systemctl list-timers | grep certbot`). 이 파일을 다시 쓰지 않는다
- 방문자 IP: 443 블록이 `CF-Connecting-IP` 헤더에 방문자 IP 를 넣어 넘기고, 8081 블록이 그 값을 읽는다 (요청 제한·로그). 이름은 Tunnel 과 같은 설정을 쓰려고 그대로 뒀다

### 4-A. 집 공인 IP 가 바뀌면

2026-12-15 에 집 공인 IP 가 `124.62.127.119` → `39.122.183.164` 로 바뀌었다. 그때 확인한 것과 고친 것이다. 다음에도 같은 순서로 본다.

1. **DNS**: `johnnystudio.net`·`www` 는 집 공인 IP 를 직접 가리키므로 A 레코드를 새 IP 로 고쳐야 사이트가 열린다 `[확인 필요: DNS 관리 업체 화면]`.
   `johnnyhouse.iptime.org` 는 공유기의 iptime DDNS 가 알아서 따라간다. 확인: `getent ahostsv4 johnnystudio.net www.johnnystudio.net johnnyhouse.iptime.org` 의 주소가 모두 같아야 한다
2. **이 서버의 설정은 고칠 것이 없다**: nginx(`/etc/nginx`)·`api.env`·인증서 갱신 설정에는 공인 IP 가 적혀 있지 않다 (2026-12-15 확인). 공유기 포트포워딩은 안쪽 주소(`192.168.0.206`)로 넘기므로 그대로다
3. **Showroom·Store 에 IP 로 적어 둔 주소**: 운영 DB 에 있고 저절로 바뀌지 않는다. 2026-12-15 에 Showroom 2건(My Claude Inspector `:3300`, Pingpong League `:5000`)과 Store 의 Pingpong League 소개 자료 링크(웹사이트·'웹 버전 바로가기')를
   `http://johnnyhouse.iptime.org:<포트>/` 로 바꿨다. **이 서버에서 띄운 서비스는 IP 대신 이 이름으로 등록한다** (IP 가 바뀌어도 따라간다).
   남은 것이 있는지는 공개 목록에서 본다: `curl -s https://johnnystudio.net/api/showroom/services | grep -o 'http://[0-9.]*:[0-9]*/'`
4. **빌드된 HTML**: 홈·Library·myStory 의 HTML 에는 빌드할 때의 공개 목록이 들어 있다 (ADR-0031). 3번을 고친 뒤 `./deploy/deploy.sh frontend` 를 돌려야 HTML 에도 새 주소가 들어간다 (그 전에도 화면은 API 응답을 받아 새 주소로 바뀐다)
5. **주소를 넣어 빌드한 앱**: Pingpong League 의 Android 앱(`~/workspace/pingpong-league`)은 서버 주소를 빌드할 때 넣는다 (`.env.production.local` 의 `VITE_API_BASE_URL`). IP 를 넣어 빌드한 버전은 IP 가 바뀌면 서버에 닿지 못한다:
   주소를 고쳐 새 버전을 빌드하고 Store 에 올린다

### 4-B. (나중에, 선택) Cloudflare Tunnel 로 바꾸기

집 공인 IP 를 숨기고 싶어지면 쓴다 ([ADR-0006](../docs/04_architecture/adr/0006-cloudflare-tunnel.md), ADR-0029 의 재검토 조건). 바꾸면 개인정보처리방침 §3 의 '네트워크' 줄도 고친다.

> 먼저 도메인의 DNS(네임서버)를 Cloudflare 로 옮겨 둔다. 명령과 패키지 이름은 Cloudflare 문서로 한 번 더 확인한다 `[확인 필요]`.

```bash
# 1) cloudflared 설치 (Cloudflare 공식 apt 저장소 또는 .deb)
# 2) Cloudflare 계정 로그인: 브라우저가 열린다
cloudflared tunnel login

# 3) 터널 만들기 → TUNNEL_ID 와 인증 파일(~/.cloudflared/<TUNNEL_ID>.json)이 생긴다
cloudflared tunnel create johnnystudio

# 4) DNS 연결 (도메인 → 터널)
cloudflared tunnel route dns johnnystudio "$DOMAIN"
cloudflared tunnel route dns johnnystudio "www.$DOMAIN"

# 5) 설정 파일과 인증 파일을 서비스 위치로
sudo mkdir -p /etc/cloudflared
sed -e "s/__DOMAIN__/$DOMAIN/g" -e "s/<TUNNEL_ID>/실제-ID/g" deploy/cloudflared/config.yml.example \
  | sudo tee /etc/cloudflared/config.yml >/dev/null
sudo cp ~/.cloudflared/실제-ID.json /etc/cloudflared/
sudo cloudflared tunnel ingress validate --config /etc/cloudflared/config.yml

# 6) 서비스로 설치·시작
sudo cloudflared service install
sudo systemctl status cloudflared --no-pager
```

Cloudflare 대시보드에서 다음을 켠다: **Always Use HTTPS**, **HSTS**(동작을 확인한 뒤), 최소 TLS 1.2.

> 대용량 파일(큰 exe·zip)을 Cloudflare 를 거쳐 내줄 때의 약관 제한을 확인한다 (ideation R7) `[확인 필요]`.
> 문제가 되면 큰 파일은 GitHub Releases 에 두고 `file:` 에 그 주소를 쓴다.

## 5. 일상 배포

```bash
./deploy/deploy.sh             # 둘 다: 검사 → 회원 API 다시 시작 → 출시 빌드 → 새 릴리스로 바꾸기
./deploy/deploy.sh backend     # 백엔드만: API 테스트 → 회원 API 시작·다시 시작 → 응답 확인
./deploy/deploy.sh frontend    # 프론트엔드만: 검사·출시 빌드 → 새 릴리스로 바꾸기 (API 는 그대로)
```

| 고친 곳 | 돌릴 것 |
|---|---|
| `api/` 와 `web/`·`content/` 둘 다, 또는 잘 모르겠을 때 | `./deploy/deploy.sh` |
| `api/` 만 (또는 `api.env` 를 고쳐 API 만 다시 시작하고 싶을 때) | `./deploy/deploy.sh backend` |
| `web/`·`content/` 만, 또는 사이트 화면에서 넣은 것을 HTML 에 다시 채울 때 | `./deploy/deploy.sh frontend` |

- **백엔드** ([ADR-0036](../docs/04_architecture/adr/0036-deploy-backend-frontend.md)): 회원 API 는 작업 폴더의 코드(`api/`)와 `api/.venv` 로 돈다. 그래서 배포는 서비스를 다시 시작하는 것이다 (`sudo systemctl restart johnnystudio-api`. 서 있으면 시작한다).
  - **sudo 비밀번호는 스크립트가 처음에 한 번 묻는다.** 방금 인증했으면 묻지 않는다. 검사가 오래 걸려 인증이 풀리면 다시 시작하기 직전에 한 번 더 묻는다
  - 터미널이 없으면(AI 도구, `ssh` 에 `-t` 를 안 붙였을 때) 아무것도 바꾸지 않고 멈춘다. `sudo ./deploy/deploy.sh` 로 돌리지 않는다 (거부한다)
  - 다시 시작한 뒤 `http://127.0.0.1:8082/api/health` 가 답할 때까지 30초 기다린다. 답하지 않으면 서비스 상태를 보이고 멈춘다 (웹은 바꾸지 않는다). 로그: `sudo journalctl -u johnnystudio-api -n 50 --no-pager`
  - 새 테이블은 API 가 시작할 때 생긴다. 있는 테이블의 스키마가 코드와 다르면 API 가 시작을 멈춘다
  - **백엔드는 `rollback.sh` 로 되돌리지 못한다** (코드가 작업 폴더에 있다). 코드를 되돌리고 `./deploy/deploy.sh backend` 를 다시 돌린다
- **둘 다 배포할 때의 순서**: 빌드 없이 하는 검사(타입·린트·테스트·API 테스트)가 통과하면 API 를 다시 시작하고, 그 뒤에 출시 빌드를 한다 (빌드가 새 API 의 공개 목록을 읽는다). 출시 빌드가 실패하면 API 는 새 코드, 웹은 이전 릴리스인 채로 멈춘다: 고친 뒤 `./deploy/deploy.sh frontend`.
- **프론트엔드**: 배포 전에 `scripts/check.sh` 가 자동으로 돈다 (타입·린트·테스트·출시 빌드·빌드 결과 검사). 실패하면 배포하지 않는다.
- 빌드할 때 운영 API(8082)에서 공개 목록(공식 앱·서비스·영상)을 읽어 홈·Library·myStory 의 HTML 을 미리 채운다 ([ADR-0031](../docs/04_architecture/adr/0031-build-snapshot.md)).
  API 서비스가 설치돼 있는데 읽지 못하면 배포를 멈춘다. **사이트 화면에서 앱·영상을 넣거나 고친 뒤에는 배포를 한 번 돌리면** 처음 받는 HTML 에도 반영된다 (돌리지 않아도 브라우저가 곧 맞춘다).
- 출시 빌드에는 `draft: true` 인 콘텐츠가 들어가지 않는다. `SHOW_DRAFTS=1` 이 켜져 있으면 배포를 거부한다.
- `web/`·`content/` 에 커밋되지 않은 변경이 있으면 경고만 하고 배포한다. 되도록 커밋한 뒤 배포한다 (릴리스의 `.release` 에 커밋 해시가 남는다).
- 정적 파일이라 nginx reload 는 필요 없다 (스크립트는 nginx 를 건드리지 않는다). `current` 를 바꾼 뒤 `127.0.0.1:8081` 이 200 을 주는지 보고, 아니면 경고한다.
- `frontend` 만 돌렸는데 `api/` 가 서비스 시작 뒤에 바뀌어 있으면 마지막에 알려 준다. 그때 `./deploy/deploy.sh backend` 를 돌린다.

### 다운로드 파일 올리기

```bash
./scripts/file-meta.sh ~/build/hw-monitor-1.2.0-setup.exe hardware-monitor   # size·sha256 YAML 출력
install -D -m 644 ~/build/hw-monitor-1.2.0-setup.exe /opt/johnnystudio/files/hardware-monitor/hw-monitor-1.2.0-setup.exe
```

출력된 YAML 을 `content/assets/hardware-monitor.md` 의 `downloads:` 에 붙여 넣고 배포한다. 자세한 방법은 [CONTENT_GUIDE.md](../docs/02_planning/CONTENT_GUIDE.md).

## 6. 롤백

```bash
./deploy/rollback.sh --list             # 릴리스 목록 (▶ = 현재)
./deploy/rollback.sh                    # 바로 이전 릴리스로
./deploy/rollback.sh 20261105-153000    # 지정한 릴리스로
```

## 7. 출시 체크리스트

- [ ] 자리표시 콘텐츠를 실제 콘텐츠로 교체: `grep -rn "TODO(" web/src content` 결과에서 `TODO(launch)` 만 남을 때까지
- [x] `sitemap.xml`(`web/src/app/sitemap.ts`), `<link rel="canonical">`, Open Graph·Twitter 카드와 공유 그림(`web/public/og.png`), `favicon.ico` (2026-12-05)
  - 새 공개 페이지를 만들면 `app/sitemap.ts` 의 `pages` 에 한 줄 더한다
- [x] 바깥 주소가 출시 빌드를 내준다 (§4 의 확인: CSP·HSTS 헤더, `/admin/` 404. 2026-12-05)
- [x] 검색 차단을 풀었다: `web/src/lib/site-url.ts` 의 `SITE_INDEXABLE` 이 `true` 다 (2026-12-08 `5d7164d` 의 결정을 2026-12-09 병합에서 이 값으로 옮겼다).
      `robots.txt`(`app/robots.ts`)가 `/api/` 만 막고 Sitemap 줄을 알리며, 페이지의 `noindex` 가 빠진다. **배포해야 방문자·검색엔진에 보인다**
- [ ] 배포 후 Google Search Console 확인·사이트맵 제출: `https://johnnystudio.net/`(메타태그·HTML 파일·DNS TXT) 또는 `johnnystudio.net` 도메인(DNS TXT). 확인 값은 `web/src/lib/site-url.ts` 의 `GOOGLE_SITE_VERIFICATION`
- [ ] 브라우저 개발자 도구 콘솔에 CSP 위반 경고가 없는지 확인 (특히 영상 재생)
- [ ] 모바일 화면 확인 (가로 스크롤 없음), 키보드만으로 메뉴·검색·즐겨찾기·사진 보기
- [ ] 회원: 메일 발송 설정(§3-5)과 실제 메일 수신 확인, 개인정보처리방침의 운영자·연락처·발송 업체 채우기 (`content/pages/privacy.md`)
- [ ] 회원: DB 백업 방법 정하기 (`pg_dump` 주기, 외부 사본 1부, 보관 기간 → 개인정보처리방침 §4) `[확인 필요]`
- [ ] Store: §3-7 확인 1~5, Store 이용약관(`content/pages/store-terms.md`)의 운영자·연락처·시행일 채우기, 법률 검토 여부 `[확인 필요]`
- [ ] Store: `/opt/johnnystudio/store` 백업을 DB 백업과 같은 주기로 (파일과 DB 행이 함께 있어야 한다) `[확인 필요]`
- [ ] (선택) 검색엔진 등록: Google Search Console, 네이버 서치어드바이저

## 8. 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 502 Bad Gateway | `curl -sI -H "Host: $DOMAIN" http://127.0.0.1:8081/` (8081 사이트가 설치됐는가, §2-3), `sudo tail /var/log/nginx/error.log` |
| 403 Forbidden | `ls -ld /opt/johnnystudio /opt/johnnystudio/current/`: 다른 사용자에게 읽기(r)·실행(x) 권한이 있는가 |
| Store 내려받기·Story 영상이 403 | `sudo tail /var/log/nginx/johnnystudio.error.log` 에 `open() … (13: Permission denied)`: nginx(www-data)가 파일을 못 읽는다. `namei -l /opt/johnnystudio/store/files/<키>` 로 `/opt/johnnystudio/store` 는 다른 계정에 x, `files/` 는 751, 파일은 644 인지 본다. API 를 다시 시작한 뒤 한 번 더 받으면 API 가 맞춘다. 바로 고치려면 `chmod 751 /opt/johnnystudio/store/files && chmod 644 /opt/johnnystudio/store/files/*` (2026-12-05) |
| 다운로드 404 | `/opt/johnnystudio/files/<slug>/<파일명>` 이 `file:` 경로와 같은가 |
| 영상이 안 나온다 | 콘솔의 CSP 경고. `frame-src`·`img-src` 에 YouTube 주소가 있는가 |
| 로그인 화면: "회원 서버에 연결할 수 없습니다" | `systemctl status johnnystudio-api`, `curl -s http://127.0.0.1:8082/api/health`, nginx 의 `/api/` 설정(§3-4) |
| 로그인 링크 요청이 403 (`bad_origin`) | `api.env` 의 `JOHNNYSTUDIO_SITE_URL`·`EXTRA_ORIGINS` 가 방문자가 쓰는 주소(https, www 포함)와 같은가 |
| 로그인 메일이 오지 않는다 | `journalctl -u johnnystudio-api` 의 "메일 발송 실패", `app.check_config … --send-test`, 스팸함, SPF·DKIM |
| 429 "요청이 너무 많습니다" | 정상 동작이다 (같은 이메일 15분 3회, 같은 IP 1시간 10회) |
| 로그 | `sudo tail -f /var/log/nginx/johnnystudio.error.log`, `journalctl -u johnnystudio-api -f`, `/var/log/nginx/johnnystudio.api.log` |

## 9. 같은 서버의 다른 서비스: My Claude Inspector

`~/workspace/myclaudeinspector` (GitHub `Jounghyunkim/myclaudeinspector`). Library 작품 `my-claude-inspector`. 웹은 Vercel(`myclaudeinspector.vercel.app`)에도 있고, M8 에서 같은 Supabase 로 하나 더 띄운다 (2026-11-24).

- **앱은 `0.0.0.0:3300` 에서 듣는다** (2026-11-28 사용자 결정: 공인 주소의 3300 포트로 바로 열고 **모든 화면을 공개**한다. 주소는 `http://johnnyhouse.iptime.org:3300/` 다: 2026-12-15 에 집 공인 IP 가 바뀌어 IP(`124.62.127.119`) 대신 DDNS 이름으로 적는다, §4-A. 대시보드·`/trends`·`/learn` 에 운영자의 Claude 정보와 서버 PC 폴더가 비밀번호 없이 보인다는 것을 알고 골랐다. 그 전에는 `127.0.0.1:3300`).
  `screen` 세션 `MyClaudeInspector` 안에서 `next start` (출시 빌드). Bun 1.3.6 은 `~/.local/bin/bun`
  - 바깥에서 닿으려면 방화벽 `sudo ufw allow 3300/tcp` 와 공유기(iptime) 포트포워딩 TCP 3300 → `192.168.0.206:3300` 이 있어야 한다 (2026-11-28 사용자가 둘 다 열었고, 공인 주소로 `/` 200 · `/ranking` 200 을 확인했다)
  - **로그인한 사람만 대시보드·랭킹** (2026-11-28 사용자 요청, 앱 코드 `lib/supabase/proxy.ts`): 로그인하지 않으면 위쪽 메뉴에 다운로드만 보이고, 첫 화면(`/`)은 `/download` 로, 랭킹·트렌드·자세히 보기·설정은 로그인 화면으로 보낸다. 순위 API(`leaderboard`·`compare`)는 401.
    회원 가입은 열려 있어서 누구나 가입하면 대시보드(운영자의 Claude 정보)를 볼 수 있다. 이 변경은 M8 의 로컬 빌드에만 들어 있다 (커밋·푸시 전이라 Vercel 에는 없다)
  - 다시 숨기려면 아래 '다시 띄우기'의 `--hostname 0.0.0.0` 을 `127.0.0.1` 로 바꿔 띄우고 `sudo ufw delete allow 3300/tcp`
- (아래 nginx 방식은 랭킹·다운로드만 거른 공개다. 2026-11-28 부터는 쓰지 않고 위처럼 포트로 바로 연다) **거른 공개는 랭킹·다운로드만.** 대시보드(`/`)·`/trends`·`/learn/…` 은 주소에 적힌 서버 PC 의 폴더를 읽어서, 열면 운영자의 Claude 정보가 보인다.
  nginx 템플릿 `deploy/nginx/myclaudeinspector.conf` 가 `/ranking`·`/download`·`/auth/login`·`/auth/sign-up`·`/settings`·`/api/ranking/`·빌드 파일만 넘기고 나머지는 404 (첫 화면은 `/ranking` 으로)

다시 띄우기 (코드를 받은 뒤, 또는 M8 을 다시 켠 뒤):

```bash
cd ~/workspace/myclaudeinspector
git pull --ff-only
ELECTRON_SKIP_BINARY_DOWNLOAD=1 bun install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 bun run build
screen -S MyClaudeInspector -X quit 2>/dev/null
screen -dmS MyClaudeInspector bash -c 'cd ~/workspace/myclaudeinspector && NEXT_TELEMETRY_DISABLED=1 export PATH="$HOME/.local/bin:$PATH"; exec ./node_modules/.bin/next start --hostname 0.0.0.0 --port 3300'
curl -s http://127.0.0.1:3300/api/ranking/metrics | head -c 80
```

인터넷에 공개하기 (1회, **사용자가 직접**: DNS 와 sudo):

1. DNS: `inspector.johnnystudio.net` (다른 이름이어도 된다) 의 A 레코드를 `johnnystudio.net` 과 같은 공인 IP 로 [확인 필요: DNS 관리 업체]
2. nginx 사이트 (Arkurator·johnnystudio.net 사이트 파일은 건드리지 않는다):

   ```bash
   HOST=inspector.johnnystudio.net
   sed "s/__HOST__/$HOST/g" deploy/nginx/myclaudeinspector.conf | sudo tee /etc/nginx/sites-available/myclaudeinspector >/dev/null
   sudo ln -s /etc/nginx/sites-available/myclaudeinspector /etc/nginx/sites-enabled/myclaudeinspector
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d $HOST     # HTTPS (443) 와 http→https 리다이렉트를 더한다
   ```

3. 확인: `https://$HOST/ranking` 200, `https://$HOST/` 는 `/ranking` 으로, `https://$HOST/trends` 404
4. 로그인·가입 메일의 링크가 어느 주소로 돌아오는지는 Supabase Auth 설정(Site URL·Redirect URLs)을 따른다. M8 주소로 가입해 보려면 그 목록에 더한다 [확인 필요]

