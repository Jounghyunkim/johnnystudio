# ADR-0020: Store 를 'Store ▾'(전체 앱 · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱)로 나누고, 플랫폼마다 그 형식의 앱을 올린다

- **상태**: 채택됨 (2026-12-05 일괄 확정: 사용자 지시 "모든 단계에 대해서 권고 사항으로 구현"). 헤더의 펼침 메뉴(Store ▾)는 [ADR-0032](0032-mystory-store-direct.md) 가 바꾼다: 펼치지 않고 '전체 앱'으로. 플랫폼별 주소·탭은 그대로다
- **날짜**: 2026-11-30
- **관련**: [ADR-0012](0012-member-store.md) (회원 Store: Windows 파일만 → 이 ADR 이 넓힌다), [ADR-0013](0013-listing-kit.md) (소개 자료, Microsoft Store 항목),
  [ADR-0016](0016-android-app-type.md) (재검토 조건 "회원이 안드로이드 앱을 올리게 하면 Store 에 Android 를 받을지 다시 정한다"), [ADR-0018](0018-story-menu.md) (Story ▾ 메뉴·탭 모양),
  [기능 명세](../../02_planning/features/store.md)

## 맥락

- 사용자 요청 (2026-11-30): "Store > 앱 올리기 기능이 현재 Window Desktop App 기준으로 되어 있는데 Story와 같이 Submenu를 Window Desktop App, Android App, Mac App, Linux App 등으로 세분화 하여 업로드 할 수 있도록 수정해 주세요."
- Store 는 Windows 파일(.exe .msi .msix .zip .7z)만 받았다 (ADR-0012). 분석기(`api/app/store/analyze.py`)도 PE·MSI·MSIX 만 읽었다.
- ADR-0016 은 안드로이드 앱을 Library 작품 유형으로만 두고, 회원이 올리게 되면 Store 에 받을지 다시 정한다고 했다 (선택지 C).
- 메뉴는 `Story ▾ · Work with me · About | Store · Showroom` 이다. Story ▾ 는 하위 메뉴·현재 위치·탭이 있다 (ADR-0018 결정 1·5).
- 개발 DB 는 테이블에 없는 열이 생기면 지우고 다시 만든다 (`db.ensure_schema`). 공식 앱 11개·시험 계정·소개 자료가 들어 있다.

## 검토한 선택지

| 선택지 | 장점 | 단점 |
|---|---|---|
| **A. 앱 하나 = 플랫폼 하나, 플랫폼별 하위 메뉴 (채택)** | 사용자가 말한 '하위 메뉴로 나눠 올리기'와 같다. 버전·아키텍처·서명 문구가 앱 안에서 한 가지다. 목록을 플랫폼으로 거르기 쉽다 | 같은 앱의 Windows·macOS 판은 앱을 따로 올리고 소개 자료도 따로 둔다 |
| B. 앱 하나에 여러 플랫폼의 버전 | 크로스플랫폼 앱의 소개가 하나다 | 버전 번호·최신 버전·카드의 크기·아키텍처가 플랫폼마다 갈린다. 화면·API·검토가 크게 바뀐다 |
| C. 플랫폼을 분류(category)처럼 필터로만 | 바꿀 것이 적다 | 하위 메뉴·탭이 아니다. 올릴 때 형식 검사를 나눌 수 없다 |

플랫폼을 저장하는 곳

| 선택지 | 장점 | 단점 |
|---|---|---|
| **새 테이블 `store_app_platforms(app_id, platform)` (채택)** | 기존 테이블에 열을 더하지 않아 개발 DB 를 다시 만들지 않는다 (소개 자료 `store_app_pages` 와 같은 방식). 기록이 없으면 Windows | 조인 하나가 는다 |
| `store_apps.platform` 열 | 단순하다 | 개발 DB 가 지워진다 (공식 앱·시험 계정·그림을 다시 넣어야 한다). 운영 DB 가 생긴 뒤라면 마이그레이션이 필요하다 |

## 결정

1. **메뉴: `Story ▾ · Work with me · About | Store ▾ · Showroom`.** Store ▾ 아래: 전체 앱(`/store/`) · Windows 앱 · Android 앱 · Mac 앱 · Linux 앱 (`/store/windows/` · `/store/android/` · `/store/macos/` · `/store/linux/`, `lib/nav.ts` 의 `storeNav`, `lib/store-platforms.ts`).
   - 펼침 메뉴·휴대폰 메뉴는 Story ▾ 와 같은 컴포넌트다. Store 아래 어느 페이지(`/store/app/` · `/store/new/` …)에서나 'Store' 가 켜지고, '전체 앱'은 `/store/` 에서만 켜진다 (`NavItem.exact`, `NavGroup.href`)
   - 목록 페이지(전체 앱·플랫폼 4개)의 머리글에 현재 위치(`Store › Android 앱`)와 Store 탭을 둔다 (Story 탭 컴포넌트를 함께 쓴다). 앱 상세는 `Store › Android 앱 › 앱 이름`
   - 바닥글에는 'Store' 하나로 둔다 (하위 메뉴 5개를 풀면 바닥글이 길어진다)
2. **앱 하나는 플랫폼 하나다.** 앱을 만들 때 정하고 바꾸지 않는다. 새 버전은 같은 플랫폼의 파일만 받는다 (`platform_mismatch`). 플랫폼 기록이 없는 앱(이 결정 전에 올린 앱·공식 앱)은 Windows 다.
3. **받는 형식** (`analyze.PLATFORM_EXTENSIONS`, 웹 `STORE_PLATFORMS` 와 테스트로 맞춘다)
   - Windows: .exe .msi .msix .zip .7z (그대로)
   - Android: .apk (기기에 바로 설치할 수 없는 .aab 는 받지 않는다)
   - macOS: .dmg .pkg .zip (zip 은 안의 .app 번들을 본다. 같은 .zip 이라도 Windows 앱이면 안의 .exe 를 본다)
   - Linux: .AppImage .deb .rpm .tar.gz .tar.xz
4. **분석은 새 의존성 없이** 표준 라이브러리와 Pillow 로 한다. 자식 프로세스(시간·메모리 한도)에서 도는 것은 그대로다.
   - APK: 바이너리 AndroidManifest.xml·resources.arsc 를 직접 읽어 패키지 이름·버전·최소 Android·앱 이름(한국어 → 기본 → 영어)·아이콘(그림, 또는 적응형 아이콘의 앞·뒤 그림을 합쳐 가운데만), `lib/<ABI>/` 로 아키텍처, 서명 블록(v1·v2+) 여부
   - macOS: Info.plist(이름·버전·번들 ID·최소 macOS·저작권)·.icns 아이콘·Mach-O 아키텍처(유니버설)·`_CodeSignature` / pkg 의 xar 목차·Distribution / dmg 는 끝 표시(koly)만 보고 안은 열지 않는다
   - Linux: deb 의 control(gz·xz·zst), rpm 헤더(서명 헤더 포함), AppImage 의 ELF 머리. tar 는 시그니처만
   - 분석하지 못해도 등록은 막지 않는다 (파일명으로 이름·버전·아키텍처를 짐작한다). 압축 목록을 여는 검사(APK 의 매니페스트 등)는 API 프로세스가 아니라 자식 프로세스가 한다
   - 서명은 '블록이 있는가'만 본다 (유효성·공증은 보지 않는다). dmg·AppImage·tar 는 확인하지 않는다고 따로 표시한다 (`signed_known`)
5. **아키텍처에 `universal`(여러 CPU)을 더한다.** macOS 유니버설 바이너리, 여러 ABI 를 담은 APK. 고를 수 있는 값은 플랫폼마다 다르다.
6. **상세 화면의 안내를 플랫폼에 맞춘다**: 체크섬 명령(PowerShell·shasum·sha256sum), 서명 문구(SmartScreen·Gatekeeper·APK 서명), 설치 방법(APK 출처 허용, dmg 끌어 놓기, `apt install`·`dnf install`·`chmod +x`).
   명령 안의 파일 이름은 회원이 정한 값이라 작은따옴표로 감싼다 (`$(…)` 가 실행되지 않게. Windows 도 `-LiteralPath '…'` 로 바꿨다).
7. **소개 자료(ADR-0013)는 그대로 함께 쓴다.** Microsoft Store 칸·AI 프롬프트의 Microsoft Store 항목은 Windows 앱(과 Showroom)에만 보인다. 저장해 둔 값은 지우지 않는다. 프롬프트의 캡처 방법(Android 는 `adb screencap`)과 환경 예시가 플랫폼마다 다르다.
8. **공식 앱**: Store 에 올린 운영자 계정의 Android 앱은 Library 의 '안드로이드 앱' 칸, macOS·Linux 앱은 '데스크톱 앱' 칸에 보인다. 작품 파일에만 있는 공식 앱(옮기지 않은 것)은 데스크톱 앱이면 Windows → macOS → Linux 순으로 처음 있는 파일의 플랫폼에, 안드로이드 앱은 APK 가 있으면 Android 에 보인다.
9. **이용약관 제1조 4(앱의 정의)를 플랫폼별 형식으로 고친다** (판 `2026-11-30`. 올리는 회원은 다시 동의한다).

## 결과

- **좋아지는 점**: Android·Mac·Linux 앱도 같은 검토·검사(ClamAV)·체크섬·신고 흐름으로 올리고 내려받는다. 플랫폼마다 목록·탭으로 바로 간다. ADR-0016 의 재검토 조건을 푼다 (회원 안드로이드 앱은 Store 에).
- **나빠지는 점·주의**
  - 크로스플랫폼 앱은 플랫폼마다 앱을 따로 올린다 (소개 자료도 따로)
  - ClamAV 는 APK·Mach-O·ELF 도 검사하지만 Windows 만큼 잘 잡는다는 보장은 없다. 운영자 검토가 그만큼 중요하다
  - APK·pkg·deb·rpm 분석기는 이번에 새로 썼다. 테스트는 만든 견본 파일로 했고, 실제 앱 파일로는 확인하지 않았다 [확인 필요]
  - 휴대폰 세로 화면 그림도 그림 모음에 들어가지만, 상세 화면의 그림 모음은 가로 그림 기준으로 그린다
  - dmg 안의 앱 정보·아이콘은 읽지 않는다 (파일명으로 짐작하고, 아이콘은 회원이 올린다)
- **재검토 조건**: 같은 앱을 여러 플랫폼으로 올리는 회원이 많아지면 선택지 B(앱 하나에 여러 플랫폼)를 다시 본다. iOS·웹 패키지처럼 내려받아 설치하지 않는 플랫폼을 받게 되면 따로 정한다.
