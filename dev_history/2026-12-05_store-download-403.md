# 2026-12-05: Store 내려받기가 모두 403 (nginx 가 파일을 읽을 권한이 없었다)

> **작업자**: 정현 님 / Claude Code (Fable 5.2)
> **관련**: [ADR-0012](../docs/04_architecture/adr/0012-member-store.md) 결정 7 (내려받기는 nginx 가 보낸다), [ADR-0021](../docs/04_architecture/adr/0021-story-videos-in-api.md) 결정 4, [deploy/README.md](../deploy/README.md) §3-7 · §3-9 · §8

## 목표

사용자 보고 (21:20 무렵): "android App에 대해서 안드로이드 폰에서 다운로드 시도 시 에러가 발생합니다", 이어서 "데스크탑앱 및 안드로이드앱 모두 다운로드가 되지 않고 … status of 409".

## 한 일

- **원인**: 운영에서는 API 가 `X-Accel-Redirect` 로 넘기고 nginx 가 `/opt/johnnystudio/store/files/<키>` 를 직접 읽어 보낸다. nginx 일꾼은 `www-data` 인데 그 폴더는 `0750`, 새로 올린 파일은 `0640` (둘 다 `jounghyun-kim:jounghyun-kim`)이라 열지 못했다.
  - `/var/log/nginx/johnnystudio.error.log`: `open() "/opt/johnnystudio/store/files/…" failed (13: Permission denied)` 18건 (21:11~21:20), 응답은 모두 403. Windows·Android·Linux 브라우저와 curl 모두 같다 (안드로이드만의 문제가 아니다)
  - 개발 서버(dev.sh·preview.sh)에서는 API 가 파일을 직접 보내서(`FileResponse`) 드러나지 않았다. 오늘 운영으로 옮긴 뒤 처음 나타났다
  - 사용자가 본 409 는 내려받기가 아니다: nginx 로그의 409 는 20:54:04 의 `POST /api/store/admin/releases/14/approve` 한 건뿐이다 (검사가 끝나기 전 승인: `scan_running` 또는 `scan_required`). 그 버전은 그 뒤 공개됐다
- **코드** (`api/app/store/files.py` 의 `let_nginx_read`): nginx 가 읽는 폴더는 `0751`, 파일은 `0644` 로 맞춘다. 이미 맞으면 아무것도 하지 않는다
  - 부르는 곳: 업로드를 버전 파일로 옮길 때(`store/router.py` `_new_release`), 공식 앱을 옮길 때(`import_official.py` `store_file`), Story 영상 파일을 붙일 때(`story/router.py` `_attach_file`), 그리고 **X-Accel-Redirect 를 보내기 직전** (Store 내려받기·Story 영상 파일: 사본에서 되살린 옛 파일도 여기서 바로잡힌다)
  - API 만 읽는 폴더(uploads·icons·thumbs·fonts …)는 `0750`·`0640` 그대로다
  - 폴더에 목록 권한(r)을 주지 않았다: 다른 계정은 무작위 키(40자)를 알아야 파일을 연다
- **운영 서버** (sudo 없이, 소유자가 같은 계정): `chmod 751 /opt/johnnystudio/store/files /opt/johnnystudio/story/videos`, 그 안 파일 14개를 `644` 로
- **문서**: deploy/README.md §3-7·§3-9 (폴더 설명과 설치 명령의 권한 750 → 755: 실제 서버는 775 다), §3-7 확인 4번에 `200`·`content-length`, §8 문제 해결에 'Store 내려받기·Story 영상이 403' 줄

## 결정 (→ ADR)

- 새 ADR 없음. ADR-0012·0021 의 "nginx 가 보낸다"를 실제로 되게 하는 권한 설정이다.
- 고른 방법: 폴더 `751` + 파일 `644`. 다른 방법(폴더 그룹을 `www-data` 로: `sudo chgrp` 가 필요하고, 옮겨 온 파일의 그룹은 따로 바꿔야 한다)은 쓰지 않았다.

## 확인 (어떻게 검증했나)

- `(cd api && uv run pytest -q)`: 모두 통과 (1 건너뜀). 더한 검사: X-Accel 방식에서 파일 644·폴더 751, 0640·0750 으로 되돌린 뒤 내려받으면 다시 맞춰진다, uploads 는 다른 계정에 닫혀 있다 (`test_store.py`), Story 영상 파일도 같다 (`test_story.py`)
- 바깥 주소 `https://johnnystudio.net/api/store/apps/<코드>/releases/<번호>/download`: 고치기 전 403 → 고친 뒤 **200** (앱 4개: JohnnyPlanner 4,910,401B · Pingpong League 3,360,409B · 8SYghujH 31,224,048B · EN5LDRC4 21,598,779B). `content-type: application/octet-stream`, `content-disposition: attachment; filename="app-debug.apk"`, `x-content-type-options: nosniff`
- `https://johnnystudio.net/_store_files/<키>` 는 404 (바깥에서 직접 열 수 없다: 그대로)
- **미검증**: 실제 안드로이드 폰·Windows 브라우저에서 받기와 설치. Story 영상 파일 재생 (운영에 올린 영상 파일이 아직 없다). 고친 API 코드는 **API 를 다시 시작해야** 돈다 (그 전에 새로 올린 버전은 다시 0640 이 된다)
- ruff 는 이 환경에 없어서 돌리지 않았다

## 남은 일 · 다음 세션

- [ ] (사용자) `sudo systemctl restart johnnystudio-api` : 고친 코드로 돌게
- [ ] (사용자) 안드로이드 폰과 PC 에서 다시 받아 보기
- [ ] 내려받기 수: 403 으로 끝난 시도(`johnnystudio.store-files.log` 에 21건, 그중 2건은 원인 확인용)와 고친 뒤 확인용 내려받기(5건)도 세어졌다 (API 가 nginx 에 넘기기 전에 센다). 바로잡을지는 사용자 결정

## 메모

- 2026-12-01 의 "실제 nginx 로 확인"은 nginx 를 같은 계정으로 띄운 확인이었다. 일꾼 계정이 다른 운영 nginx 에서는 권한이 따로 필요하다.
- 내려받기가 안 되면 먼저 `/var/log/nginx/johnnystudio.error.log` 와 `johnnystudio.store-files.log` 를 본다 (X-Accel 뒤의 응답은 `johnnystudio.api.log` 가 아니라 여기에 남는다).

## 추가 (21:32): 내려받기 수 바로잡기

사용자 요청: "내려받기 수 바로잡아 줘".

- **어떻게 셌나**: 운영 DB 의 값을 옮겨 오기 전 값(개발 DB `api/data/dev.sqlite3`, 17:12)과 견주고, 늘어난 만큼을 `johnnystudio.store-files.log` 의 요청과 하나씩 맞췄다. 늘어난 수가 모두 '403 으로 끝난 시도'와 'AI 의 확인용 내려받기'로 설명됐다 (실제로 받은 방문자의 내려받기는 없었다)
  - 운영자 계정으로 로그인한 요청은 원래 세지 않는다. 안드로이드 폰의 요청은 21:15:21 에 로그인 세션이 생기기 전 3건만 세어졌다 (`sessions.created_at` 으로 확인. 이메일·토큰은 읽지 않았다)
- **운영 DB** (`store_releases.download_count` 와 `store_apps.download_count`, 값이 예상과 같을 때만 바꾸는 한 트랜잭션):

  | 버전 | 앱 | 전 | 뒤 | 빼낸 것 |
  |---|---|---|---|---|
  | 3 | Screen-REC (8SYghujH) | 9 | 0 | 403 8건, 확인용 1건 |
  | 7 | JohnnyPlanner Windows (EN5LDRC4) | 11 | 10 | 확인용 1건 |
  | 13 | Pingpong League (2LaVGbnd) | 1 | 0 | 확인용 1건 |
  | 14 | JohnnyPlanner Android (2dBZEtcf) | 7 | 0 | 403 3건, 확인용 4건 |

  바꾼 뒤 모든 앱에서 앱의 수 = 버전 수의 합이다. 다른 열(`updated_at` 등)은 건드리지 않았다
- **코드** (`api/app/store/router.py` 의 `_first_part`): 나눠 받기·이어 받기의 뒤 조각(`Range` 가 0 이 아닌 곳에서 시작)은 세지 않는다. 안드로이드 Chrome 이 한 파일을 요청 3개(200 + 206 두 번)로 받는 것이 로그에 보였다: 그대로면 한 번 받을 때 3번 세어진다
- **확인**: `(cd api && uv run pytest -q)` 모두 통과 (1 건너뜀). `test_store.py` 에 Range 요청 검사를 더했다
- **미검증**: 고친 코드는 API 를 다시 시작해야 돈다 (`systemctl show johnnystudio-api`: 아직 17:42:41 에 시작한 그대로다). 다시 시작하기 전에는 새 버전의 파일 권한(0640)과 조각마다 세는 문제가 남아 있다
- 남은 일의 '내려받기 수' 항목은 이것으로 끝났다. 403 으로 끝난 요청을 세는 순서(API 가 nginx 에 넘기기 전에 센다)는 그대로다: nginx 가 파일을 못 읽는 경우에만 어긋난다
