# 2026-12-06: 새로 올린 앱(NO TOUCH!!)의 내려받기 403, 로고 미리 읽기 경고

> **작업자**: 정현 님 / Claude Code (Fable 5.2)
> **관련**: [2026-12-05 작업 로그 (내려받기 403)](2026-12-05_store-download-403.md), [ADR-0012](../docs/04_architecture/adr/0012-member-store.md) 결정 7 (내려받기는 nginx 가 보낸다), [deploy/README.md](../deploy/README.md) §8
>
> 작업은 2026-12-05 22:45 ~ 22:50 에 했고, 이 로그는 2026-12-06 01:40 에 썼다 (재시작 뒤의 운영 로그를 함께 봤다).

## 목표

사용자 보고: "최근 NO TOUCH!! 앱을 업로드했는데 다운로드되지 않고 아래와 같은 에러가 발생":
`The resource https://johnnystudio.net/brand/johnny-logo.png was preloaded using link preload but not used within a few seconds …`

내려받기가 안 되는 원인을 찾아 고치고, 콘솔 경고도 확인한다.

## 한 일

- **내려받기 403 의 원인** (콘솔 경고와는 상관이 없었다): 2026-12-05 21시대와 같은 문제다. 새로 올린 파일이 `0640` 으로 저장돼 nginx(`www-data`)가 열지 못했다.
  - `/var/log/nginx/johnnystudio.error.log`: `open() "/opt/johnnystudio/store/files/2374b079…" failed (13: Permission denied)` (22:41 ~ 22:45). 응답은 403
  - 고친 코드(`api/app/store/files.py` 의 `let_nginx_read`)는 저장소에 있었지만, 운영 API 는 그 전인 17:42:41 에 시작한 그대로였다 (서비스는 저장소의 `api/` 를 바로 돌린다: `WorkingDirectory=…/JohnnyStudio/api`). 직전 로그의 남은 일 "(사용자) `sudo systemctl restart johnnystudio-api`" 가 아직 안 된 상태에서 새 버전을 올린 것이다
  - `0640` 이던 파일은 두 개였다: NO TOUCH!! (`LNkrThAV`, 버전 17, 22:39 에 올림)와 JohnnyPlanner Android 0.1.3 (`PmtW7Hpj`, 버전 16, 22:09 에 올림)
- **운영 서버** (sudo 없이, 소유자가 같은 계정): 그 두 파일을 `chmod 644`. 폴더(`751`)와 다른 파일은 이미 맞아 있었다
- **API 다시 시작**: 사용자가 했다 (`systemctl show johnnystudio-api`: `ActiveEnterTimestamp=2026-12-05 22:52:24`). 이제 운영 API 가 `let_nginx_read`·`_first_part`(뒤 조각은 내려받기 수에 세지 않는다)가 든 코드로 돈다
- **콘솔 경고** (`web/src/components/logo-mark.tsx` 의 `LogoFull`): `fetchPriority="low"` 를 넣었다
  - 원인: React 는 서버 컴포넌트의 `<img>` 마다 미리 읽기 힌트를 페이지 데이터(RSC, `index.txt` 의 `:HL["/brand/johnny-logo.png","image"]`)에 넣는다. 큰 로고는 홈에서만 쓰는데, 다른 페이지가 홈을 미리 받아 둘 때(헤더의 홈 링크) 그 힌트가 지금 페이지에서 실행돼 쓰지 않는 그림을 미리 읽는다 → 경고
  - 힌트를 넣지 않는 조건은 `loading="lazy"`·`fetchPriority="low"`·`<picture>` 안이다 (`node_modules/next/dist/compiled/react-server-dom-turbopack/…server.node.production.js` 의 `getChildFormatContext`). `fetchPriority="low"` 를 골랐다: 홈에서는 HTML 의 `<img>` 로 그대로 일찍 발견된다
  - 헤더의 `LogoMark`(`johnny-mark.png`)는 모든 페이지에 있어서 힌트가 있어도 경고가 없다. 고치지 않았다
  - 동작에는 영향이 없는 경고다 (내려받기 실패의 원인이 아니다)

## 결정 (→ ADR)

- 새 ADR 없음. 권한 방식(폴더 `751` + 파일 `644`)은 직전 로그에서 정한 그대로다.

## 확인 (어떻게 검증했나)

- 고치기 전: `curl` 로 8081(nginx 사이트)·공개 주소 모두 **403**, 8082(API 직접)는 200 + `x-accel-redirect: /_store_files/2374b079…` (API 는 정상, nginx 가 파일을 못 읽는다)
- `chmod` 뒤 공개 주소 `https://johnnystudio.net/api/store/apps/LNkrThAV/releases/17/download`: **200**, 15,664,750 바이트, sha256 `15cf7b4c…c40265` (등록된 값과 같다), `content-disposition: attachment; filename="notouch_36_20261205.apk"`. JohnnyPlanner 0.1.3 (`PmtW7Hpj/releases/16`): 200, 3,767,796 바이트
- `johnnystudio.store-files.log`: 22:49 에 Windows 브라우저(200)와 안드로이드 Chrome(200 + 206 두 번)이 NO TOUCH!! 를 받았다
- **재시작 뒤 새로 올린 버전도 받아진다**: 버전 18(`vUJ3qbbV`, 23:49)·19(`fWEMWLgg`, 00:47)·20(`RNScfTj4`, 01:34)의 내려받기가 200/206. `error.log` 에 22:46 뒤로 `Permission denied` 가 없고, `/opt/johnnystudio/store/files/` 의 파일 14개가 모두 `644` 다 (01:40 확인)
- 로고: `JOHNNYSTUDIO_SNAPSHOT_API=http://127.0.0.1:8082 npm --prefix web run build` 결과(`web/out`)의 `.txt` 에서 `:HL[…johnny-logo.png…]` 가 없어졌다 (전에는 운영 빌드에 4건). 홈 HTML 의 `<link rel="preload" … johnny-logo.png>` 도 없어지고 `<img … fetchPriority="low">` 만 남았다
- `./scripts/check.sh`: 모든 검사 통과
- **미검증**: 브라우저 콘솔에서 경고가 사라진 것 (빌드 결과로만 확인했다). 로고 수정은 **아직 배포하지 않았다**: 운영(`/opt/johnnystudio/current` → `releases/20261205-180516`)의 홈에는 로고 preload 태그가 그대로 있다 (01:40 확인)
- **미검증**: 내려받기 수. 운영 DB 를 읽거나 고치지 않았다 (아래 남은 일)

## 남은 일 · 다음 세션

- [ ] (사용자 요청 시) `./deploy/deploy.sh`: 로고 경고 수정이 방문자에게 보이게
- [ ] 내려받기 수 (바로잡을지는 사용자 결정): 재시작 전의 옛 코드는 403 으로 끝난 시도와 확인용 요청도 셌다
  - NO TOUCH!! (버전 17): 브라우저의 403 8건(22:41 ~ 22:44. 운영자로 로그인한 요청은 원래 세지 않으므로 실제로 세어진 수는 더 적을 수 있다) + AI 의 확인용 4건(22:45 에 3건, 22:47 에 1건: 쿠키 없이 보냈으므로 세어졌다)
  - JohnnyPlanner Android 0.1.3 (버전 16): AI 의 확인용 1건 (22:47)
  - 22:49 의 안드로이드 내려받기(200 + 206 두 번)는 옛 코드라 로그인하지 않았다면 3번 세어졌다

## 메모

- `api/` 를 고치면 **API 를 다시 시작해야** 운영에 반영된다 (웹과 달리 `deploy.sh` 로 바뀌지 않는다. `deploy.sh` 는 "회원 API 코드가 서비스 시작 뒤에 바뀌었습니다" 경고만 한다). 이번 일은 고친 코드가 있었는데도 재시작 전이라 되풀이됐다.
- 내려받기가 403 이면: `error.log` 의 `Permission denied` → `namei -l /opt/johnnystudio/store/files/<키>` → `systemctl show johnnystudio-api -p ActiveEnterTimestamp` 가 코드를 고친 시각보다 뒤인지 본다.
- "preloaded using link preload but not used" 경고는 그 그림을 쓰는 페이지가 아니라 **그 페이지를 미리 받아 두는 다른 페이지**에서 난다. 한 페이지에서만 쓰는 `<img>` 를 서버 컴포넌트에 더할 때 같은 경고가 날 수 있다 (지금 빌드의 그림 힌트는 `johnny-mark.png` 하나뿐이다).
