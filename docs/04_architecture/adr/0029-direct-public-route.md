# ADR-0029: 외부 공개는 지금 쓰는 직접 경로(nginx 443 + Let's Encrypt)를 유지하고, 넘기는 곳만 출시 빌드(127.0.0.1:8081)로 바꾼다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현"). 구현: 설정 템플릿·가이드. 서버 적용은 사용자, sudo 필요
- **날짜**: 2026-12-05
- **대체**: [ADR-0006](0006-cloudflare-tunnel.md) 의 "외부 공개는 Cloudflare Tunnel 로 한다" (지금 당장의 공개 경로만. "nginx 사이트는 127.0.0.1:8081 에서만 듣는다"는 그대로다)
- **관련**: [ADR-0002](0002-deploy-home-server-nginx.md) (릴리스 + current, certbot), [deploy/README.md](../../../deploy/README.md) §0·§4

## 맥락

- 사이트 검토 리포트(2026-12-05)의 가장 급한 지적: **공개 주소 `johnnystudio.net` 이 개발 서버(`next dev`)를 그대로 내보내고 있다.** 보안 헤더(CSP·HSTS)가 없고, 개발 전용 관리 화면(`/admin/`)과 API 명세(`/api/docs`)가 바깥에서 열리며, 저장소를 고치면 곧바로 방문자 화면이 바뀐다.
- 서버에서 확인한 것 (2026-12-05)
  - DNS: `johnnystudio.net`·`www` 가 집 공인 IP 를 직접 가리킨다 (Cloudflare 를 거치지 않는다)
  - nginx: `/etc/nginx/sites-available/johnnystudio.net` (certbot 이 2026-11-16 에 만든 인증서)가 443 을 받아 `127.0.0.1:4000`(개발 서버)으로 넘긴다
  - 없는 것: `/opt/johnnystudio`, 8081 정적 사이트, 8082 API 서비스, cloudflared, ClamAV
- ADR-0006 은 Tunnel 을 채택했지만 "적용은 도메인 확정 후"였고, 그 사이 도메인이 직접 경로로 열렸다. ADR-0006 이 Tunnel 을 고른 이유 중 "`*.iptime.org` 에는 인증서를 받을 수 없다"와 "80/443 을 Arkurator 와 나눠 쓰면 설정이 엮인다"는 지금은 해당하지 않는다: 자기 도메인으로 인증서를 받았고, nginx 가 `server_name` 으로 두 사이트를 따로 받고 있다 (사이트 파일도 따로다).
- 사용자 지시 (2026-12-05): "모든 단계에 대해서 권고 사항으로 구현". 리포트의 권고는 "출시 빌드를 내보내는 것"이지 경로를 바꾸는 것이 아니다.

## 검토한 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| **A. 직접 경로 유지, 443 블록이 넘기는 곳만 8081 로 (채택)** | 이미 동작하는 DNS·인증서·포트포워딩을 그대로 쓴다. 바꾸는 것이 nginx 파일 하나다. 새 계정·새 프로그램이 없다. 개인정보처리방침에 제3자(전달망)를 적을 필요가 없다 | 집 공인 IP 가 DNS 에 보인다. 공격 트래픽을 nginx 가 직접 받는다. IP 가 바뀌면 DNS 를 고쳐야 한다 |
| B. ADR-0006 대로 Cloudflare Tunnel 로 옮긴다 | 집 IP 가 숨는다. 포트포워딩이 필요 없다. 앞단에서 공격을 걸러 준다 | 네임서버 이전·cloudflared 설치·계정이 필요하다 (모두 사용자 작업). 영상 내려받기처럼 큰 응답이 Cloudflare 약관·한도를 탄다. 지금 급한 일(개발 서버 노출)을 늦춘다 |
| C. 그대로 둔다 (개발 서버 공개) | 할 일이 없다 | 리포트의 지적 그대로다 |

## 결정

1. **공개 경로는 직접이다**: 방문자 → nginx 443 (Let's Encrypt, `server_name johnnystudio.net www.johnnystudio.net`) → `127.0.0.1:8081` (정적 사이트 + `/api/` → 8082).
2. **443 블록은 TLS 를 풀고 넘기기만 한다** (`deploy/nginx/johnnystudio-front.conf`). 보안 헤더·캐시·`/api/`·내려받기 규칙은 8081 블록(`deploy/nginx/johnnystudio.conf`) 한곳에만 둔다. 미리보기(`preview.sh`)와 검사(`check_site.py`)가 읽는 파일이 그 파일이기 때문이다.
   - 443 블록이 더하는 것은 HSTS 뿐이다 (1주로 시작해 문제가 없으면 1년으로)
   - 방문자 IP 는 443 블록이 `CF-Connecting-IP` 헤더에 넣어 넘긴다 (8081 블록이 이미 그 이름을 읽는다. Tunnel 로 바꿔도 8081 블록을 고치지 않는다). 바깥에서 온 같은 이름의 헤더는 덮어쓴다
3. **출시 빌드로 옮기기 전까지는 개발 서버의 위험한 경로를 막는다** (`deploy/nginx/johnnystudio-dev-guard.conf`: `/admin`, `/__admin`, `/api/docs`, `/api/openapi.json`, `/api/redoc` → 404).
4. **Arkurator 의 사이트 파일·조각은 건드리지 않는다.** 이 ADR 이 다루는 파일은 `/etc/nginx/sites-available/johnnystudio.net` 과 `johnnystudio`(8081) 둘뿐이다.
5. **개인정보처리방침 §3** 은 사실대로 적는다: 다른 회사의 전달망을 거치지 않고 홈 서버가 직접 내보낸다. 접속 기록(IP·시각·주소)은 nginx 로그에 14일 남는다.
6. Cloudflare Tunnel(ADR-0006)은 **나중에 고를 수 있는 길**로 남긴다 (deploy/README §4-B). 설정 예시(`deploy/cloudflared/`)를 지우지 않는다.

## 결과

- **좋아지는 점**: 사용자가 할 일이 "nginx 파일 하나 바꾸기"로 줄어 출시 빌드 공개가 빨라진다. 공개 경로에 대한 문서(ARCHITECTURE·README·방침)와 실제가 같아진다.
- **감수할 점**
  - 집 공인 IP 가 공개된다. 같은 IP 로 Arkurator 와 My Claude Inspector(3300)도 열려 있다
  - 요청 제한은 8081 블록의 `limit_req` 와 API 의 제한뿐이다. 대량 트래픽을 막아 주는 앞단이 없다
  - 인증서 갱신(certbot 타이머)과 공유기 포트포워딩에 의존한다
- 확인하지 못한 것: `johnnystudio-front.conf` 는 서버에 설치해 보지 못했다 (sudo). `nginx -t` 와 README §4 의 확인으로 검증한다 `[확인 필요]`

## 재검토 조건

- 집 IP 를 숨기고 싶거나, 공격성 트래픽이 생기거나, 통신사가 80/443 을 막으면 → ADR-0006 의 Tunnel (README §4-B)
- 공인 IP 가 자주 바뀌면 (DDNS 가 필요해지면)
- 회원 파일 내려받기를 별도 도메인으로 나눌 때 (ADR-0012 재검토 조건)
