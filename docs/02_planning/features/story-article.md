# 기능: Story › 글 (운영자의 손글씨로 보이는 글)

> **상태**: 1~3단계 구현 완료 (2026-12-04, [ADR-0024](../../04_architecture/adr/0024-story-posts-handwriting-font.md) 제안됨). 공개 대안을 조사해 방식을 바꿨다: **MX-Font 로 글자 그림을 합성 → 손글씨 글꼴 파일을 만들어 글꼴로 보인다** (§2).
> 남은 것: 0단계(운영자가 실제 손글씨로 글꼴 파일을 만들어 비교한다, §4), 배포 뒤 확인(§8), 선택 단계(§7). 확인한 것과 못 한 것은 §11
> **Last Updated**: 2026-12-04
> **바탕**: [손글씨_기능.md](../../손글씨_기능.md) (독립 서비스용 개발 프롬프트), [ADR-0018](../../04_architecture/adr/0018-story-menu.md) (Story 메뉴), [ADR-0021](../../04_architecture/adr/0021-story-videos-in-api.md) (Story 영상: 같은 구조를 따른다), [Story 영상 명세](story-video.md)

## 0. 요약

- **만들 것**: 운영자의 손글씨로 만든 서체로, 사이트 화면에서 쓴 글을 `/story/article/` 에 손글씨로 보인다. 방문자·회원은 보기만 한다.
- **사용자 결정 (2026-12-04)**: ① 운영자의 손글씨 글 모음 (회원 체험은 하지 않는다) ② 품질은 먼저 시험해 보고 정한다 ③ 손글씨는 종이에 쓰고 사진으로 받는다
- **v2 에서 바뀐 것**: 문서가 정한 MX-Font(사진 한 장 → 모델이 나머지 글자를 그려 낸다)보다 **조합형 손글씨 글꼴**(자모·글자를 직접 써서 11,172자 글꼴 파일을 만든다)이 이 사이트에 더 맞다 (§2).
  - 글꼴 파일(TTF·WOFF2)이 있으면 '타이핑한 글자 → 손글씨'는 **브라우저의 글꼴 렌더링**이 한다. 서버에 torch·OpenCV·작업 큐·글자 캐시·그림 저장이 필요 없다
  - 글이 그림이 아니라 **글자 그대로** 남는다 (스크린리더·선택·복사·두 테마·휴대폰 줄바꿈). '이미지로 저장'은 브라우저 캔버스가 한다
  - 획이 모델의 추측이 아니라 **운영자가 실제로 쓴 획**이다. GPU·가중치·가중치 라이선스 문제가 사라진다
  - 대신 써야 할 글자가 는다 (53자 한 장 → 도구에 따라 90~225자 또는 자모 131~183칸)
- **설계의 경계는 '글꼴 파일'이다.** 글꼴을 무엇으로 만들든(바깥 도구, 나중에 사이트 안 스튜디오, 생성 모델 + 벡터화) 글을 보이는 쪽은 같다. 그래서 1차는 **바깥 공개 도구로 만든 글꼴 파일을 올리는 것**부터 한다
- **순서**: 0 비교 시험 → 1 API(서체·글) → 2 글 화면 → 3 변환 스튜디오(캔버스) → 4 운영 설정·문서 → 5 (선택) 사이트 안 서체 만들기, Life Log·홈 연동 (§9). **1~3 과 4 의 문서를 먼저 만들었다** (글꼴 파일만 있으면 되므로 0단계와 나란히 갈 수 있다)

## 1. 확인한 사실 (2026-12-04)

### 1-1. 이 서버

| 항목 | 값 | 뜻 |
|---|---|---|
| CPU | AMD Ryzen 5 PRO 6650H (12 스레드) | 모델을 쓴다면 추론은 CPU 로 한다 |
| GPU | 내장 Radeon 680M 뿐 (NVIDIA 없음) | 학습·미세 조정은 이 서버에서 못 한다 |
| 메모리 | 11GB (가용 약 7GB), Arkurator 와 함께 쓴다 | 무거운 모델을 늘 띄워 두기 어렵다 |
| Python | 3.14.4, uv 0.12.18 | torch 2.15.0 · opencv-python-headless 5.1.0.95 · numpy 2.5.5 가 3.14 휠을 낸다 (모델을 쓸 때만 필요) |

### 1-2. 문서가 정한 MX-Font (`clovaai/fewshot-font-generation` · `clovaai/mxfont`)

- 코드는 MIT, 단 `modules.py` 는 NVlabs/FUNIT 에서 온 것이라 MIT 가 아니다 (조건은 README 에 없다 `[확인 필요]`)
- 가중치는 `generator.pth` 하나, **한글로 학습한 가중치가 없다** (예시 이름 `MX_chn.pth`). 가중치 라이선스 표기가 없다
- Python ≥ 3.6·torch ≥ 1.5 의 2021년 연구 코드다. 커밋 9개·21개로 멈춰 있다

### 1-3. 공개 대안 (README·모델 카드를 읽었다. **직접 돌려 보지 않았다**)

**가. 조합형 손글씨 글꼴 도구** — 자모나 글자를 써서 한글 11,172자 글꼴 파일을 만든다. 모델·GPU 가 없다

| 도구 | 쓰는 양 | 방식·실행 | 출력 | 라이선스 | 비고 |
|---|---|---|---|---|---|
| [폰트공방](https://github.com/aikorean89-lgtm/handwriting-font-atelier) ([사이트](https://my-only-font.vercel.app)) | 한글 90자(1장) 또는 225자 + 영문·기호(4장) | 쓴 글자를 초·중·종성으로 나눠 8·4·4벌로 조합. 브라우저 (OpenCV.js), ArUco 마커 4개·자동 촬영 | TTF (약 1MB), WOFF2 | 표기 없음 | 커밋 16. 겹쳐 쓴 자모(은·를·훑)는 손으로 고쳐야 할 수 있다고 적혀 있다 |
| [ayun-jeong/handwriting-font](https://github.com/ayun-jeong/handwriting-font) ([사이트](https://ayun-jeong.github.io/handwriting-font/)) | 자모 157칸 + 영문·숫자·기호 80칸 + 특수문자 82칸. 자주 쓰는 글자 240·480·1,040자를 더 쓰면 그 글자는 쓴 그대로 쓴다 | 자모 조합 + 직접 쓴 글자 우선. 브라우저만, ArUco + QR | TTF·OTF·WOFF2 | **공개하지 않음** (All rights reserved) | 커밋 24. 코드를 가져다 쓸 수 없다. 도구로 쓰는 것만 된다 |
| [semiflow/korean-handwriting-font](https://github.com/semiflow/korean-handwriting-font) (khfont) | 자모 67 + ASCII 64 = 약 131칸 | 자모 조합, **자모 하나에 모양 하나**. Python (fontTools·defcon·ufo2ft·OpenCV·ReportLab·PyMuPDF) + potrace CLI, 기준점 4개 | TTF | **Apache-2.0** | 커밋 1, Windows 기준. 자모 이음·자간 보정은 구현되지 않았다고 적혀 있다 |
| [ajinhajin/Claude 의 handfont](https://github.com/ajinhajin/Claude) | 한글 183칸(초성 19×6벌 + 중성 21×2벌 + 종성 27) + 영문·숫자·문장부호 101칸. 빠른 판 105칸 | 자모 조합(위치별 벌). Python + potrace | TTF, WOFF2 | 표기 없음 | 커밋 2 |
| [글모아](https://github.com/GiyeopKim1993/geulmoa) | 화면에 직접 쓰고 자모를 색칠해 나눈다 | 브라우저, 획 굵기 자동 맞춤 | TTF | **MIT** | 커밋 4. 종이 사진을 받지 않는다 (사용자 결정 ③과 다르다) |
| [HelloFonts](https://github.com/studioroomcode-maker/HelloFonts) | 원고지 사진 또는 화면 쓰기 | 중심선 + 8×4×4벌, 브라우저 | TTF·OTF | 표기 없음 | 커밋 5 |

- 모두 2026년에 올라온 작은 저장소다 (별 0개, 커밋 1~24개). **성숙도가 낮고 품질은 써 봐야 안다.** 다만 방식(조합형)은 오래된 검증된 방법이고 결과가 결정적이다
- 닫힌 서비스인 Calligraphr 는 무료 75자 한도라 한글에는 맞지 않는다

**나. 한글로 학습한 few-shot 생성 모델** — 몇 글자만 쓰면 모델이 나머지를 그린다 (문서와 같은 계열)

| 모델 | 한글 가중치 | 참조 글자 | 실행 | 라이선스 | 비고 |
|---|---|---|---|---|---|
| [HERIUN/vqfont-korean-handwriting](https://huggingface.co/HERIUN/vqfont-korean-handwriting) (VQ-Font 한글 재학습) | 있음 (66.7MB safetensors). 한글 글꼴 709종, 절반이 손글씨 글꼴 | 5~10자면 된다고 적혀 있다 (학습 때 쓴 36자가 가장 좋다) | **CPU 추론 전용 패키지** (torch·numpy·pillow·safetensors). 128×128 흑백 | **명시 없음** (원본 VQ-Font 가 라이선스를 밝히지 않았다) | 카드가 밝힌 한계: 실제 스캔에서는 "학습한 글꼴 쪽으로 끌려가" 쓴 사람의 획보다 깔끔·규칙적으로 나온다. 한글만. 올린 사람 1명, 커밋 3 |
| [clovaai/dmfont](https://github.com/clovaai/dmfont) (DM-Font) | 있음 (`korean-handwriting.pth`, 릴리스 v1.0.0). 어비 손글씨 글꼴로 학습 | "few" (README 에 수가 없다) | Python 3.6 에서 시험된 2020년 코드 | 코드 MIT (FUNIT 유래 `modules.py` 제외), 가중치 표기 없음 | 통합 저장소로 대체됐다고 적혀 있다 |
| [Korean-Diff-Font](https://github.com/ORI-Muchim/Korean-Diff-Font) | 있다고 적혀 있다 (파일은 확인 못 했다) | 1자 | 확산 모델 (CPU 에서는 느리다 `[확인 필요]`) | 표기 없음 | 커밋 10 |
| [HAN2HAN](https://github.com/MINED30/HAN2HAN) | 있음 (나눔 글꼴 138종) | 약 10자 | — | MIT | **32×32** 라 본문에 못 쓴다. 2,420자만 |
| [FontDiffuser](https://github.com/yeungchenwa/FontDiffuser) | 한글 학습 여부 없음 (중→한 교차 언어 예시) | 1자 | GPU 권장 | **비상업 연구용만** | 쓸 수 없다 |
| GAN-handwriting-styler, CKFont1 | 가중치 없음 | 210자 미세 조정 / 28자 | TensorFlow, 학습 필요 | — | 쓸 수 없다 |

**다. 글자 → 손글씨 그림 변환기**

- [Handright](https://github.com/Gsllchb/Handright): TTF 글꼴과 글을 받아, 글자마다 위치·크기를, 획마다 위치·기울기를 흔들어 종이 그림(Pillow)을 만든다. BSD-3. **손글씨 글꼴이 먼저 있어야 한다.** 2026-06-12 에 보관(archived)됐다. 방법이 단순해 그대로 가져올 필요는 없다 (§5-4 의 흔들림)
- [text-to-handwriting](https://github.com/saurabhdaware/text-to-handwriting): 브라우저에서 손글씨 글꼴로 쓴 화면을 그림·PDF 로 바꾼다. MIT, 2021년에 보관됨. 같은 생각이다: 글꼴 + 화면 → 그림
- [One-DM](https://github.com/dailenson/One-DM)·DiffusionPen: 영어 단어용이다. 한글 가중치가 없다
- [Hilokal/korean-handwriting](https://github.com/Hilokal/korean-handwriting): 한글을 획 순서대로 그리는 모델. 한 사람의 필체로만 학습돼 있고, 내 글씨로 하려면 스마트펜 기록으로 다시 학습해야 한다

## 2. 방식 비교와 선택

| 기준 | A. 조합형 손글씨 글꼴 (채택 예정) | B. few-shot 생성 모델 (문서의 방식) |
|---|---|---|
| 내 글씨와 닮음 | 획이 실제로 쓴 것이다. 조합이라 글자 균형이 기계적일 수 있다 (벌 수·직접 쓴 글자 수로 줄인다) | 모델이 그린 추측이다. 학습한 글꼴 쪽으로 끌려간다 (VQ-Font 카드가 밝힌 한계) |
| 써야 하는 양 | 90~225자, 또는 자모 131~183칸 (30분~1시간) | 5~50자 |
| 서버 부담 | 없다 (글꼴 파일을 내주기만 한다) | torch(약 1GB)·작업 큐·자식 프로세스·글자 캐시. CPU 로 2,350자 만드는 시간 `[확인 필요]` |
| 라이선스 | 결과물(글꼴)이 내 것이다. 도구 조건만 본다 | 코드 일부(FUNIT 유래)·가중치 조건이 불확실하다 |
| 결과물 | 벡터 글꼴 (어떤 크기에서도 선명) | 128px 그림 (크게 쓰면 흐리다. 글꼴로 쓰려면 벡터화가 또 필요하다) |
| 사이트 규칙 | 글이 글자로 남는다 → 접근성·두 테마·줄바꿈이 그냥 된다. `font-src 'self'` 안에서 된다 | 글이 그림이 된다 → 대체 글·좁은 화면용 그림·테마 처리를 따로 만들어야 한다 |
| 구현량 | 서체(파일)·글 테이블과 화면. Story 영상보다 작다 | 엔진 프로젝트 + API + 화면. 훨씬 크다 |
| 숫자·영문·문장부호 | 직접 쓴다 | 품질이 불확실해 따로 처리해야 한다 |

**결론**
1. **A 를 기본으로 한다.** '손글씨 사진 → 글꼴 파일'과 '글꼴 파일 → 손글씨 글'을 나누고, 사이트에는 뒤쪽을 먼저 만든다
2. **글꼴 파일은 1차에 바깥 공개 도구로 만든다** (0단계에서 고른 것). 사이트 안에서 사진을 받아 글꼴을 만드는 스튜디오(문서의 1~3단계)는 선택 단계로 미룬다. 만들 때도 결과가 글꼴 파일이면 나머지는 그대로다
3. **B 는 버리지 않고 0단계에서 나란히 본다.** 적게 쓰고도 충분히 닮으면, 모델이 만든 글자를 벡터화해 글꼴 파일로 만드는 길로 5단계에 넣을 수 있다. 문서의 MX-Font 는 한글 가중치가 없어 후보에서 뺀다 (VQ-Font 한글·DM-Font 가 대신한다)
4. 문서의 '흔들림(jitter)·종이 배경·PNG 내려받기'는 Handright 와 같은 방법을 **브라우저**에서 한다 (CSS 클래스와 캔버스, §5-4). 서버에서 그림을 만들지 않는다

## 3. 문서와 이 저장소가 다른 곳 → 적용

| 문서 (`손글씨_기능.md`) | 적용 |
|---|---|
| `code/backend`·`code/frontend`, CORS | 화면은 `web/src/app/story/article/`·`components/story/`, 엔드포인트는 `api/app/story/`. 같은 출처 `/api/`, CORS 없음 |
| 익명 `user_id`·`font_id` | 서체·글을 만드는 것은 운영자뿐 (`JOHNNYSTUDIO_STORE_ADMINS`, ADR-0021 결정 2) |
| MX-Font 로 스타일 추출 → `style.pt`, 글자 그림 캐시 | **글꼴 파일**(TTF·OTF·WOFF2) 하나가 서체다 |
| `preprocessor.py`(OpenCV 크롭)·`font_engine.py`·`BackgroundTasks`·진행률 폴링 | 1차에는 없다 (글꼴은 바깥 도구가 만든다). 5단계에서 사이트 안 스튜디오를 만들 때 자식 프로세스로 둔다 (§7) |
| `renderer.py`: 글자 그림을 이어 문장 PNG 로, 흔들림·종이 배경 | 화면은 글꼴 + CSS (종이 배경·흔들림 클래스), PNG 는 브라우저 캔버스 |
| `POST /api/fonts/{id}/generate` → 그림 URL·Base64 | 서버 엔드포인트가 없다. 변환 스튜디오가 브라우저 안에서 그린다 |
| `MOCK_MODEL=true` | 필요 없다 (모델이 없다). 개발·테스트에는 OFL 글꼴 파일을 시험용 서체로 쓴다 |
| 팬그램 28~36자 한 장 | 고른 도구의 템플릿을 따른다 (90~225자, 또는 자모 칸) |
| Next.js·Tailwind·Lucide, 4단계 스테퍼 | 스택은 이미 같다. 스테퍼는 '서체 올리기 → 미리 보기 → 변환·글 쓰기'로 줄고, 5단계에서 문서의 4단계가 된다 |

## 4. 0단계: 비교 시험 (관문, 저장소에는 아무것도 커밋하지 않는다)

**운영자가 할 일**: 같은 펜으로 템플릿을 써서 사진을 찍는다. 같은 글(200자쯤, 숫자·문장부호 포함)을 손으로도 한 번 쓴다 (비교 기준).

| 시험 | 방법 | 누가 |
|---|---|---|
| A1 폰트공방 | 사이트에서 90자 1장(빠른) → TTF. 괜찮으면 225자 4장 | 운영자 (브라우저) |
| A2 ayun-jeong | 사이트에서 자모 2쪽(빠른) → TTF·WOFF2 | 운영자 (브라우저) |
| A3 khfont | 이 서버에서 Python 으로 (131칸, Apache-2.0). `potrace` 설치가 필요하다 (sudo → 사용자가 실행) | Claude + 운영자의 사진 |
| B1 VQ-Font 한글 | 저장소 밖 venv 에 CPU torch, 참조 10자·36자로 200자 생성. 글자당 시간·메모리를 잰다 | Claude + 운영자의 사진 |
| B2 DM-Font (선택) | `korean-handwriting.pth`. 옛 코드가 지금 torch 에서 도는지부터 | Claude |

- 바깥 사이트에 손글씨 사진을 넣기 전에: 두 사이트 모두 브라우저 안에서만 처리한다고 적혀 있다 `[확인 필요: 개발자 도구의 네트워크 탭에서 사진이 나가지 않는지]`. 만든 글꼴의 사용 조건도 본다 `[확인 필요]`. 서명은 쓰지 않는다
- **고르는 기준** (운영자가 눈으로): ① 내 글씨로 보인다 ② 본문 크기에서 읽힌다 ③ 받침·겹모음 글자가 어색하지 않다 ④ 쓰는 데 든 시간이 받아들일 만하다
- **결과에 따라**
  - A 가 통과 → §5 대로 간다 (그 도구로 만든 글꼴 파일을 올린다)
  - A 는 기계적이고 B 가 더 낫다 → 5단계의 '생성 모델 + 벡터화'를 앞으로 당긴다. 라이선스(VQ-Font 는 명시 없음)를 먼저 정리한다
  - 둘 다 부족 → 직접 쓰는 글자를 늘린다 (ayun-jeong 의 +480·+1,040자 판처럼 자주 쓰는 글자를 쓴 그대로). 그래도 안 되면 '쓴 글을 사진으로 올려 보이기'로 줄인다

## 5. 설계 (A 기준)

### 5-1. 서체 = 글꼴 파일

- 받는 형식: `.ttf` `.otf` `.woff2`, 8MB 까지. API 는 **앞 4바이트만** 본다 (`00 01 00 00`·`true` / `OTTO` / `wOF2`). 글꼴을 서버에서 풀지 않는다 (풀고 그리는 것은 보는 사람의 브라우저다. 브라우저는 글꼴을 검사한 뒤 쓴다)
- 저장 이름은 무작위 키 + 확장자. 올린 파일 이름은 경로에 들어가지 않는다. 내줄 때 `font/ttf`·`font/otf`·`font/woff2` + `nosniff` + 긴 캐시 (파일을 바꾸면 키가 바뀐다)
- **글자 범위**: TTF·OTF 는 운영자의 브라우저가 `cmap` 표를 읽어(작은 읽기 코드 `lib/sfnt-cmap.ts`, 새 의존성 없음) 한글 11,172자 중 몇 자, 숫자·영문·문장부호가 있는지 보이고 요약을 함께 저장한다. WOFF2 는 압축돼 있어 범위를 읽지 않는다 (서체 카드에 '글자 범위를 읽지 못했습니다'로 보이고, 글을 쓸 때 없는 글자를 알리지 못한다)
- 서체는 여러 개 둘 수 있고 하나가 기본이다 (펜을 바꿔 다시 만든 것 등). 처음 올린 서체가 기본이 되고, 기본 서체를 지우면 글꼴 파일이 있는 서체 중 가장 최근 것이 기본이 된다. 글이 쓰는 서체는 지우지 못한다 (409)

### 5-2. API (`api/app/story/`, 접두사 `/api/story/`)

| 테이블 | 주요 칸 |
|---|---|
| `story_fonts` | `code`, `name`, `storage_key`, `file_format`(ttf·otf·woff2), `size`, `coverage`(요약 JSON, 없을 수 있다), `is_default`, `created_by`, 시각 |
| `story_posts` | `code`, `title`(100자), `body`(글자만, 3,000자), `font_id`, `paper`(`plain` \| `lined` \| `letter`), `text_size`(`s` \| `m` \| `l`), `jitter`(0~2), `seed`, `post_date`, `published`, `created_by`, 시각, `published_at` |

| 누가 | 메서드·경로 | 일 |
|---|---|---|
| 누구나 | `GET /post-meta` | 한도와 고를 수 있는 값 (제목·본문 길이, 종이·글자 크기·흔들림, 글꼴 형식·크기) |
| 누구나 | `GET /posts` · `GET /posts/{code}` | 공개 글 목록(본문 앞 160자)·글 하나 (운영자에게는 비공개 글도, `admin: true`). 응답에 서체 파일 주소가 들어 있다 |
| 누구나 | `GET /fonts/{code}/file` | 글꼴 파일. 공개 글이 쓰는 서체만 누구에게나 준다 (그 밖에는 운영자만, 아니면 404) |
| 운영자 | `POST /posts` · `PATCH /posts/{code}` · `DELETE /posts/{code}` | 글 넣기·고치기·지우기. `seed`(흔들림 씨앗)를 함께 보내면 쓰는 화면에서 본 모양 그대로 저장된다 |
| 운영자 | `GET /fonts` · `POST /fonts` · `PATCH /fonts/{code}` · `DELETE /fonts/{code}` | 서체 목록·만들기(이름)·이름과 기본 서체와 글자 범위 요약·지우기 |
| 운영자 | `PUT /uploads/fonts/{code}` | 글꼴 파일 올리기. `/uploads` 아래라 nginx 의 본문 9MB·요청 제한을 그대로 쓴다 (영상 썸네일과 같다) |

- 글 본문은 **3,000자**다 (계획 v2 의 5,000자에서 줄였다). 한글 3,000자 + 제목 100자가 JSON 으로 nginx 의 `/api/` 기본 본문 한도(16k) 안에 들어가게 정한 값이다 (`test_story_posts.py` 가 확인한다). 그래서 nginx 를 바꾸지 않는다. 올리려면 `/api/story/posts` location 을 더한다
- 폴더: `StoryDirs` 에 `fonts/` 를 더한다. systemd 는 바꾸지 않는다 (`/opt/johnnystudio/story` 가 이미 쓰기 허용이다)
- 작업 큐·자식 프로세스·새 Python 의존성이 **없다**

### 5-3. 웹

| 경로 | 내용 |
|---|---|
| `/story/article/` | `app/story/article/page.tsx` 를 따로 둔다 (`[kind]` 에서 `article` 을 뺀다). 위: 손글씨 글 목록(`PostBrowser`, 카드 = 제목·날짜·앞부분을 손글씨로). 아래: '블로그 글'(작품 파일 `type: article`, 있을 때만)과 'Blog 전체 보기'. 운영자에게 '글 쓰기'·'내 손글씨' 버튼과 비공개 표시 |
| `/story/article/read/?p=<코드>` | 종이 위의 손글씨 글, 날짜, 다른 글, '보통 글씨로 보기' 전환, '이미지로 저장'. 운영자 칸: 편집·공개 전환·지우기 |
| `/story/article/new/` · `/edit/?p=` | 제목·본문(글자 수, **서체에 없는 글자 알림**)·서체·종이·글자 크기·흔들림('다시 흔들기')·날짜·공개. 쓰는 동안 아래에 손글씨로 바로 보인다 (서버를 거치지 않는다). 서체가 없으면 '내 손글씨'로 안내한다. 검색엔진 제외 |
| `/story/article/handwriting/` | 내 손글씨(운영자): **Tip: 손글씨 글꼴 만드는 방법**(접는 상자, 처음에는 접혀 있다: [폰트공방](https://my-only-font.vercel.app/) 링크(새 탭)와 순서 7단계. 순서는 2026-12-04 에 본 폰트공방 첫 화면의 고르기·쓰기·찍기·다듬기·완성을 따른다)·서체 목록·글꼴 파일 올리기·글자 범위·미리 보기 문장·기본 서체. **변환해 보기**(문서의 4단계): 글 입력 → 서체·종이·크기·흔들림 → 그림 미리 보기 → PNG 내려받기(긴 글은 18줄마다 쪽을 나눈다) → '이 글로 글 쓰기'(글 쓰기 양식으로 가져간다). 검색엔진 제외 |

- **글꼴 불러오기**: 글 정보에 든 주소로 `FontFace` 를 만들어 `document.fonts` 에 더한다 (`lib/handwriting-font.ts`). 글꼴 이름은 고정된 자리 4개(`JS Hand 1`~`4`)이고, `globals.css` 에 `.font-hand-1`~`4` 클래스를 둔다 → **인라인 스타일을 쓰지 않는다.** CSP `font-src 'self'` 그대로다
- 글꼴이 오기 전에는 글을 감춰 두고, 3초 안에 못 받으면 보통 글씨로 보인다. 한 화면에 서체가 4개를 넘으면 가장 오래 안 쓴 자리를 비운다
- 새 파일: `lib/story-post.ts`(타입·API·주소), `lib/handwriting-font.ts`, `lib/handwriting-jitter.ts`, `lib/handwriting-canvas.ts`, `lib/sfnt-cmap.ts`, `components/story/post-browser.tsx`·`post-read.tsx`·`post-form.tsx`·`post-ui.tsx`(공통 조각)·`hand-text.tsx`(종이 위 손글씨)·`hand-image.tsx`(캔버스 그림)·`handwriting-studio.tsx`
- 영상과 같은 것을 쓴다: `useSession()`, `loadRemote`/`useRemote`, `StoryHeader`, `store-ui` 의 `Loading`·`ErrorBox`·`Pill`
- `lib/story.ts` 의 '글' 설명 문구를 바꾼다 `TODO(content): 운영자가 정한다`

### 5-4. 손글씨답게 보이기 (문서의 흔들림·종이 배경)

- **종이**: `globals.css` 에 `.hand-paper` + `.hand-paper-plain`·`-lined`·`-letter` 클래스 (줄노트는 줄 간격과 맞춘 배경 줄무늬, 짧은 글도 세 줄). 종이·잉크·줄·테두리 색은 `@theme` 토큰 `--color-paper…` 으로 두 테마 값을 둔다. 지금은 두 테마 모두 밝은 종이다 `TODO(design): 어두운 테마에서도 밝은 종이로 둘지`
- **흔들림 (화면)**: 글자마다 `<span>` 에 미리 정해 둔 클래스 12개(`.hj-0`~`11`) 중 하나를 준다. 세기는 '조금'(위아래 ±0.03em · 기울기 ±1.2° · 크기 ±2.5%)과 '많이'(그 두 배)다. 글의 `seed` 로 정하므로 볼 때마다 같다. `jitter` 0 이면 나누지 않는다. 글꼴은 같은 글자가 늘 같은 모양이라, 이 흔들림이 기계적인 느낌을 줄인다
- **흔들림 (PNG)**: 캔버스에 같은 글꼴로 글자를 하나씩 그리며 위치·기울기·크기를 흔든다 (Handright 의 글자 단위 흔들기와 같다). 종이 배경도 캔버스에 그린다 (색은 종이 토큰을 읽는다). 너비 1080px 의 2배 해상도 PNG 로 내려받고, 18줄마다 쪽을 나눈다 (브라우저의 캔버스 크기 한도). 서버·새 의존성이 없다
- 글자 크기는 `s`·`m`·`l` 클래스 (문서의 `font_size: 64` 같은 픽셀 값은 PNG 를 만들 때만 쓴다)

## 6. 안전·접근성

- **권한**: 서체·글을 넣고 고치는 것은 API 가 운영자인지 본다. 비공개 글은 다른 사람에게 404
- **글꼴 파일**: 운영자만 올린다. 서버는 풀지 않는다. 글꼴 MIME + `nosniff` 로만 내준다. 운영자의 브라우저가 `cmap` 을 읽을 때는 길이·오프셋을 확인한다 (깨진 파일에서 멈추지 않게)
- **글**: 본문은 글자로만 저장하고 HTML 로 넣지 않는다. Markdown 을 받지 않는다
- **바깥 요청 없음**: 사이트가 바깥에서 받는 것이 없다. CSP 를 바꾸지 않는다
- **개인정보**: 운영자 본인의 손글씨만 다룬다 → `privacy.md` 는 바꾸지 않는다. 글꼴 파일은 누구나 내려받을 수 있는 주소로 나간다는 점을 올리는 화면에 적는다 (**내 필체 글꼴이 공개된다. 서명은 넣지 않는다**)
- **접근성**: 글이 글자다. 흔들림용으로 글자를 나눈 묶음은 `aria-hidden` 으로 두고, 같은 글을 `sr-only` 로 한 번 더 넣는다. '보통 글씨로 보기' 버튼(`aria-pressed`)으로 사이트 글꼴로 바꿔 읽을 수 있다 (손글씨가 읽기 어려운 사람). 종이·잉크 대비 AA
- **렌더링 규칙 예외**: '콘텐츠는 빌드된 HTML 에'의 예외에 Story 글을 더한다 (영상과 같은 이유·같은 한계)

## 7. (선택) 사이트 안에서 서체 만들기 — 문서의 1~3단계

0단계 결과를 보고 필요할 때만 한다. 어느 쪽이든 **결과가 글꼴 파일**이라 §5 는 바뀌지 않는다.

- **7-가. 조합형 파이프라인**: 가이드 시트(PDF, 모서리 마커) → 사진(브라우저가 긴 변 3000px JPEG 로 줄여 올린다. 위치 정보가 함께 사라진다) → 원근 보정·이진화·칸 자르기 → 자모 나누기 → 벡터화 → 11,172자 조합 → TTF
  - 새 폴더 `handwriting/` 를 따로 된 uv 프로젝트로 두고(OpenCV·fontTools·numpy, potrace), API 가 자식 프로세스로 부른다 (`analyze.py` 와 같은 방식, 시간·메모리 한도). 진행률은 `story_jobs` 테이블과 폴링
  - 참고할 수 있는 코드는 Apache-2.0 인 khfont 와 MIT 인 글모아뿐이다 (나머지는 라이선스가 없어 생각만 참고한다). 자모 하나에 모양 하나로는 부족할 수 있어 벌 수를 정해야 한다 `[0단계 결과로]`
- **7-나. 생성 모델 + 벡터화**: 참조 글자 10~36자 → 모델이 2,350자(또는 11,172자) 그림 → 벡터화 → TTF. torch(CPU 휠)가 필요하고 라이선스 정리가 먼저다
- 두 경우 모두 화면은 문서의 스테퍼(문구·시트 → 사진·크롭 확인 → 만들기 진행률 → 변환)가 된다

## 8. 운영 서버에서 할 일 (4단계. sudo 는 사용자가 실행한다)

- **새로 할 설정이 없다** (deploy/README §3-10). 본문을 3,000자로 잡아 nginx 를 바꾸지 않았다. 글꼴 올리기는 `/api/story/uploads`(본문 9m), 글·글꼴 파일 응답은 `/api/` 기본 location 으로 나간다. 글꼴 파일은 30일 캐시라 요청이 잦지 않다
- systemd·api.env 도 바꾸지 않는다 (`/opt/johnnystudio/story` 가 이미 쓰기 허용이고 새 설정 값이 없다)
- 배포 뒤 확인: 운영 PostgreSQL 에 `story_fonts`·`story_posts` 가 생기는지, 글꼴 파일 응답 헤더 `[확인 필요]`
- 백업 대상에 `story/fonts`(글꼴 파일)가 늘어난다. 글은 DB 에 있다

## 9. 단계별 작업

| 단계 | 할 일 | 끝났다고 보는 기준 |
|---|---|---|
| **0. 비교 시험** (남음) | §4. 조합형 도구 2~3개와 한글 생성 모델 1~2개로 같은 글을 만들어 나란히 본다 | 운영자가 방식과 도구를 고른다. 쓸 글꼴 파일이 하나 생긴다 |
| **1. API** ✅ | ADR-0024 (ADR-0018 결정 3 의 '글'을 일부 대체, ADR-0005 의 예외, 방식 선택 근거). `story_fonts`·`story_posts`, 엔드포인트, `tests/test_story_posts.py` | 권한(비회원·회원·운영자), 비공개 404, 글꼴 형식 확인, 쓰는 서체 지우기 409, 한도 시험 통과 |
| **2. 글 화면** ✅ | 글꼴 불러오기, 종이·흔들림 CSS, 목록·읽기·쓰기·고치기, 내 손글씨(올리기·글자 범위), `[kind]` 에서 `article` 빼기, vitest (`sfnt-cmap`·흔들림) | `dev.sh` 에서 글꼴을 올리고 글을 써서 두 테마·휴대폰 너비로 확인. 출시 빌드와 `check_site.py` 통과 (인라인 스타일 없음) |
| **3. 변환 스튜디오** ✅ | 캔버스로 그리기, 종이·크기·흔들림, PNG 내려받기, '이 글로 글 쓰기', 글 화면의 '이미지로 저장' | 긴 글(여러 줄·빈 줄·문장부호)이 PNG 로 맞게 나온다. 키보드만으로 된다 |
| **4. 운영·문서** (문서 ✅, 운영 남음) | deploy/README §3-10 (nginx 는 바꾸지 않는다), AGENTS.md(§1·§3·§5), ARCHITECTURE, SITEMAP, DESIGN_SYSTEM(종이 토큰), 이 문서, ROADMAP | 운영 서버에서 운영자의 서체로 글 한 편이 공개된다 |
| **5. (선택)** | §7 사이트 안 서체 만들기, Life Log·홈 '다루는 작품'의 글 줄에 공개 글 더하기(ADR-0022 방식, `/api/story/count` 확장) | 필요할 때 따로 정한다 |

1~4단계에는 새 의존성이 없다 (Python·npm 모두). 시험용 글꼴을 만들 때 쓴 fontTools 는 저장소 밖 임시 환경에서만 썼다.

## 10. 미결정

1. 0단계 결과: 방식(A·B)과 도구
2. 글을 **글자 그대로(글꼴)** 보이는 것이 맞는지. 그림으로만 보이길 원하면 §5-3 을 '캔버스로 그린 그림'으로 바꾼다 (접근성용 글자는 따로 둔다)
3. 글꼴 파일이 누구나 내려받을 수 있게 나가도 되는지. 막으려면 서버에서 그림으로 만들어야 하고 v1 의 구조(엔진·작업 큐)가 다시 필요하다
4. 어두운 테마에서의 종이 색, 흔들림 기본 세기
5. 글 길이 한도(지금 3,000자), '글' 메뉴 설명 문구 (`lib/story.ts` 의 `TODO(content)`)
6. 사이트 안 서체 만들기(§7)를 할지, 한다면 가·나 중 어느 쪽인지

## 11. 확인한 것과 확인하지 못한 것 (2026-12-04)

**실행해서 확인한 것**

- `./scripts/check.sh`: 타입·린트·웹 테스트·API 테스트·출시 빌드·빌드 결과 검사(인라인 스타일·CSP 해시·외부 리소스)·셸·CRLF
- API 테스트 `tests/test_story_posts.py` 14개: 운영자만 넣고 고친다, 비공개 글 404, 글꼴 형식(앞 4바이트)·크기, 글꼴 파일 공개 범위, 쓰는 서체 지우기 409, 기본 서체(지우면 다른 서체가 기본), 한도, 본문 3,000자가 16k 안, 탈퇴해도 글·서체는 남는다
- 웹 테스트 37개: cmap 읽기(format 4·12, 깨진 파일·범위를 크게 꾸민 파일), 글자 범위·없는 글자, 흔들림(같은 씨앗 = 같은 모양), 줄 나누기·쪽 나누기·파일 이름, `globals.css` 의 `.hj-N`·`.hand-jitter-N`·줄 높이·글꼴 자리 수와 코드 값 비교, API 상수와 비교
- 헤드리스 Chromium 34개 항목 (출시 빌드 + 운영 nginx 설정과 같은 CSP 헤더를 붙인 미리보기, 임시 DB, 사용자의 개발 서버·DB 는 건드리지 않았다): 서체 올리기(글꼴이 아닌 파일 막기)·글자 범위 요약, **CSP 아래에서 `FontFace` 등록과 그 글꼴로 그리기**, 변환(없는 글자 알림·캔버스·PNG 내려받기 2160px), '이 글로 글 쓰기', 글 올리기, 읽기(흔들림 클래스가 실제로 적용됨·긴 낱말이 종이 밖으로 안 나감·스크린리더용 글·'보통 글씨로 보기'·'이미지로 저장'), 운영자 목록의 비공개 글, 쓰는 서체 지우기 잠금, 방문자(390px): 공개 글만·가로로 넘치지 않음·비공개 글 '찾을 수 없음'·내 손글씨는 로그인 안내, 밝은 테마(종이·잉크 토큰, 그림도 밝은 종이), WOFF2 서체(올리기·등록·'글자 범위를 읽지 못했습니다'), 기본 서체 바꾸기·지우기, 키보드로 종이 고르기. 콘솔에 CSP 위반 없음 (비공개 글을 방문자가 열 때의 404 기록만 있다)

**확인하지 못한 것**

- **실제 손글씨 글꼴**: 시험은 한글이 네모, 영문이 세모로 보이는 시험용 글꼴(fontTools 로 만든 것)로만 했다. 진짜 손글씨 글꼴에서 줄 높이·글자 크기·흔들림 세기가 어울리는지는 운영자의 글꼴로 봐야 한다
- 공개 도구(§1-3)는 README 만 읽었다. 그 도구들이 만든 TTF 가 여기서 받는 형식인지(8MB 이하, 한 글꼴 파일)·품질이 어떤지 써 보지 않았다
- Firefox·Safari(특히 iOS 의 캔버스 한도와 `FontFace`), 실제 휴대폰, 스크린리더 실제 읽기
- 여러 쪽으로 나뉘는 긴 글의 '모두 내려받기'(연속 내려받기)는 브라우저에서 눌러 보지 않았다 (쪽 나누기는 테스트로만)
- 운영 서버(PostgreSQL·실제 nginx)에서의 동작

## 12. 출처 (2026-12-04 에 읽음)

- 문서의 방식: [clovaai/fewshot-font-generation](https://github.com/clovaai/fewshot-font-generation), [clovaai/mxfont](https://github.com/clovaai/mxfont)
- 조합형 글꼴 도구: [폰트공방](https://github.com/aikorean89-lgtm/handwriting-font-atelier), [ayun-jeong/handwriting-font](https://github.com/ayun-jeong/handwriting-font), [semiflow/korean-handwriting-font](https://github.com/semiflow/korean-handwriting-font), [ajinhajin/Claude](https://github.com/ajinhajin/Claude), [글모아](https://github.com/GiyeopKim1993/geulmoa), [HelloFonts](https://github.com/studioroomcode-maker/HelloFonts), [GeekNews: 내 손글씨로 폰트 만들기](https://news.hada.io/topic?id=22946)
- 한글 생성 모델: [HERIUN/vqfont-korean-handwriting](https://huggingface.co/HERIUN/vqfont-korean-handwriting), [clovaai/dmfont](https://github.com/clovaai/dmfont), [Korean-Diff-Font](https://github.com/ORI-Muchim/Korean-Diff-Font), [HAN2HAN](https://github.com/MINED30/HAN2HAN), [FontDiffuser](https://github.com/yeungchenwa/FontDiffuser), [GAN-handwriting-styler](https://github.com/jeina7/GAN-handwriting-styler), [CKFont1](https://github.com/xjnpark/CKFont1), [Diff-Font](https://github.com/Hxyz-123/Font-diff)
- 변환기: [Handright](https://github.com/Gsllchb/Handright), [text-to-handwriting](https://github.com/saurabhdaware/text-to-handwriting), [One-DM](https://github.com/dailenson/One-DM), [Hilokal/korean-handwriting](https://github.com/Hilokal/korean-handwriting)
