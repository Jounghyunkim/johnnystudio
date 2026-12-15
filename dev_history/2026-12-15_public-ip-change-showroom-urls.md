# 2026-12-15: 집 공인 IP 변경 — Showroom·Store 에 IP 로 적힌 주소를 DDNS 이름으로

> **작업자**: 정현 님 / Claude Code (Fable 5.2)
> **관련**: [deploy/README.md](../deploy/README.md) §4-A(새로 씀)·§9, [ADR-0019](../docs/04_architecture/adr/0019-showroom-http-and-public-ip.md) (Showroom 의 http·공인 IP 주소), [ADR-0029](../docs/04_architecture/adr/0029-direct-public-route.md) (직접 공개), [ADR-0031](../docs/04_architecture/adr/0031-build-snapshot.md) (빌드 스냅샷). 커밋 전 (기준 `dbed620`)

## 목표

사용자 요청: 집 공인 IP 가 `124.62.127.119` → `39.122.183.164` 로 바뀌었다. 이와 관련해 고칠 곳을 확인해서 고친다.
Showroom 에 옛 IP 로 등록된 두 건(`http://124.62.127.119:3300/`, `http://124.62.127.119:5000/`)은 다음에 또 바뀔 때를 생각해
`http://johnnyhouse.iptime.org:3300/` 과 `http://johnnyhouse.iptime.org:5000/` 으로 바꾼다. 이어서 사용자 요청으로 `deploy.sh frontend` 를 돌렸다.

## 한 일

- **옛 IP 가 남은 곳을 찾았다**
  - 저장소: `deploy/README.md` §9 (My Claude Inspector 의 공개 주소), ADR-0019 (결정 당시의 예), 테스트 3곳 (`web/src/lib/showroom.test.ts`·`listing.test.ts`, `api/tests/test_showroom.py`: '공인 IP 주소' 예시 값)
  - 운영 DB: `showroom_services` 2줄, `store_app_pages` 1줄(Pingpong League 소개 자료), `store_releases` 1줄(Pingpong League 1.1 의 릴리스 노트)
  - 배포된 HTML(`/opt/johnnystudio/current`): 홈·Library·myStory 의 12개 파일 (빌드 스냅샷), `web/.snapshot/official.json`
  - 개발 DB(`api/data/dev.sqlite3`): 운영 DB 와 같은 세 테이블
  - 다른 저장소 `~/workspace/pingpong-league`: `.env.production.local` 의 `VITE_API_BASE_URL=http://124.62.127.119:5000`, Android 빌드 결과물(`android/app/src/main/assets/public/assets/index-*.js`)
- **운영 DB 를 직접 고쳤다** (SQL, 한 트랜잭션. 줄 수가 1이 아니면 되돌리게 했다)
  - Showroom `zq3zcer5` My Claude Inspector: `http://124.62.127.119:3300/` → `http://johnnyhouse.iptime.org:3300/`
  - Showroom `2ES2dthc` Pingpong League: `http://124.62.127.119:5000/` → `http://johnnyhouse.iptime.org:5000/`
  - Store 앱 Pingpong League(app_id 12) 소개 자료의 `website` 와 링크 '웹 버전 바로가기': 같은 주소로 (사용자가 말한 두 건 밖이지만 같은 서비스의 죽은 링크라 함께 고쳤다)
  - `status` 는 건드리지 않았다 (둘 다 `published` 그대로). `updated_at` 은 고친 시각으로
- **개발 DB 도 같은 세 곳을 맞췄다** (개발 서버는 떠 있지 않았다)
- **`deploy/README.md`**: §4-A '집 공인 IP 가 바뀌면'(DNS → 서버 설정 → Showroom·Store 주소 → 빌드된 HTML → 주소를 넣어 빌드한 앱)을 새로 썼다. §9 의 공개 주소를 `http://johnnyhouse.iptime.org:3300/` 으로. Last Updated
- **웹 배포**: `./deploy/deploy.sh frontend` → 릴리스 `20261215-180338` (이전 `20261209-123611`, commit `dbed620`). 빌드 스냅샷이 새 주소를 읽어 HTML 에 넣었다
- **고치지 않은 것 (이유)**
  - `store_releases` 의 1.1 릴리스 노트("새로운 전용 서버(`http://124.62.127.119:5000/`)로 연동 주소 최신화"): 그 버전이 한 일의 기록이다. 고치면 파일이 하는 일과 설명이 달라진다
  - 테스트의 `124.62.127.119`: '공인 IP 주소를 받는다'의 예시 값이라 IP 가 바뀐 것과 상관없다
  - ADR-0019: 결정 기록은 고치지 않는다
  - `~/workspace/pingpong-league`: 다른 저장소다. 찾은 것만 보고했다

## 결정 (→ ADR)

- **이 서버에서 띄운 서비스는 IP 대신 `johnnyhouse.iptime.org` 이름으로 등록한다** (사용자 결정: "다음을 위해서라도"). ADR 은 없고 `deploy/README.md` §4-A 의 3번에 적었다. ADR 로 남길지는 사용자에게 물었다

## 확인 (어떻게 검증했나)

- DNS: `getent ahostsv4` 로 `johnnystudio.net`·`www.johnnystudio.net`·`johnnyhouse.iptime.org` 모두 `39.122.183.164`. 이 서버의 공인 IP 도 같다
- 사이트: `http://127.0.0.1:8081/` 200, `http://127.0.0.1:8082/api/health` `{"ok":true}`, `https://johnnystudio.net/` 200
- 새 주소 (이 서버에서): `http://johnnyhouse.iptime.org:5000/` 200, `http://johnnyhouse.iptime.org:3300/` 307 (로그인하지 않으면 `/download` 로 보내는 앱 동작, deploy/README §9)
- 서버 설정: `/etc/nginx`·`/etc/letsencrypt/renewal`·`/etc/systemd/system` 에 옛 IP 가 든 파일 0개 (못 읽은 파일 0개), `/opt/johnnystudio/api.env` 0줄
- 운영 DB: 고친 뒤 `pg_dump` 에서 옛 IP 가 남은 곳은 `store_releases` 1줄뿐
- 공개 API: `https://johnnystudio.net/api/showroom/services` 가 두 서비스의 `url`·`host` 를 새 주소로 준다. Store 앱 상세에 새 주소 2곳, 옛 IP 1곳(릴리스 노트)
- 배포: `deploy.sh frontend` 의 검사 모두 통과 (HTML 58개), `http://127.0.0.1:8081/` 200. 배포본에 옛 IP 가 든 파일 0개, 새 주소가 든 파일 12개. 공개 주소의 `/`·`/library/`·`/history/` HTML 에 옛 IP 0곳
- **미검증**
  - 바깥 회선(집 밖)에서 `johnnyhouse.iptime.org:3300`·`:5000` 이 열리는지 (이 서버에서 공인 주소로 요청한 것만 봤다)
  - 브라우저 화면 (curl 로 HTML·API 응답만 봤다)
  - `johnnystudio.net` 의 A 레코드를 어디서 어떻게 고쳤는지 (이미 새 IP 였다. deploy/README §4-A 에 `[확인 필요: DNS 관리 업체 화면]`)
  - Store 의 Pingpong League 1.1 앱이 실제로 서버에 닿지 못하는지 (빌드 결과물과 릴리스 노트에 옛 IP 가 있는 것만 확인했다)

## 남은 일 · 다음 세션

- [ ] Pingpong League Android 앱: `~/workspace/pingpong-league` 의 `VITE_API_BASE_URL` 을 `http://johnnyhouse.iptime.org:5000` 으로 바꿔 새 버전을 빌드하고 Store 에 올린다 (사용자)
- [ ] 이번 변경(`deploy/README.md`, `docs/ROADMAP.md`, 이 로그) 커밋 (사용자가 요청할 때)
- [ ] 바깥 회선에서 두 주소가 열리는지 확인

## 메모

- **Showroom 주소를 화면에서 바꾸면 다시 검토로 간다**: 소개한 사람이 승인된 서비스의 주소를 바꾸면 `pending` 이 된다 (`api/app/showroom/router.py` 의 `edit_service`). 공식 서비스는 소개한 사람이 운영자 계정이라 화면에서 바꾸면 운영자가 다시 승인해야 한다. 이번에는 DB 를 직접 고쳐서 `published` 그대로다
- 운영 DB 에는 `deploy/backup.sh` 와 같은 방식으로 붙었다: `api.env` 의 주소를 풀어 libpq 환경 변수로 넘기고 화면·`ps` 에 내지 않는다
- 소개 자료(`store_app_pages.data`)는 `json` 열이다. `replace(data::text, 옛, 새)::json` 으로 주소 글자만 바꿨다
- 고치기 전 줄은 세션 임시 폴더에만 있다 (재부팅하면 사라진다). 되돌리려면 위 '한 일'의 주소를 거꾸로 넣으면 된다
- Showroom 화면(`/showroom/`)의 HTML 에는 목록이 없다 (API 에서 읽는다). 빌드 스냅샷이 들어가는 곳은 홈·Library·myStory 다
