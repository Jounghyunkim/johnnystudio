/**
 * Store ▾ 의 플랫폼별 하위 메뉴와 앱 올리기 형식 (/store/<플랫폼>/, ADR-0020, 2026-11-30 사용자 요청).
 * 앱 하나는 플랫폼 하나다. 받는 형식은 API 의 app/store/analyze.py 의 PLATFORM_EXTENSIONS 와 같아야 한다 (store-platforms.test.ts).
 * zod 없이 값만 둔다 (헤더 메뉴 = 클라이언트 컴포넌트, 바닥글 = 서버 컴포넌트가 함께 쓴다).
 */

export const STORE_PLATFORMS = [
  {
    slug: "windows",
    /** 메뉴·탭·머리글 이름 */
    label: "Windows 앱",
    /** 카드·배지에 쓰는 짧은 이름 */
    short: "Windows",
    extensions: [".exe", ".msi", ".msix", ".zip", ".7z"],
    description: "Windows PC에서 쓰는 데스크톱 앱을 모았습니다. 설치 파일(.exe .msi .msix)이나 압축 파일로 내려받습니다.",
    /** 앱 올리기의 형식 안내 */
    formats: "설치 파일(.exe .msi .msix)이나 압축 파일(.zip .7z)",
    requirementsHint: "Windows 10 이상 (64비트)\n.NET 8 런타임",
  },
  {
    slug: "android",
    label: "Android 앱",
    short: "Android",
    extensions: [".apk"],
    description: "Android 휴대폰·태블릿에서 쓰는 앱을 모았습니다. 휴대폰에서 APK 파일을 내려받아 설치합니다. PC에서 adb로 설치하는 앱은 앱 화면에 설치 순서가 있습니다.",
    formats: "APK 파일(.apk). 서명한 릴리스 빌드를 올려 주세요 (.aab 는 기기에 바로 설치할 수 없어 받지 않습니다)",
    requirementsHint: "Android 8.0 이상\n카메라 권한",
  },
  {
    slug: "macos",
    label: "Mac 앱",
    short: "macOS",
    extensions: [".dmg", ".pkg", ".zip"],
    description: "macOS에서 쓰는 앱을 모았습니다. 디스크 이미지(.dmg), 설치 패키지(.pkg), 압축한 앱(.zip)으로 내려받습니다.",
    formats: "디스크 이미지(.dmg), 설치 패키지(.pkg), 앱 번들을 압축한 파일(.zip)",
    requirementsHint: "macOS 13 이상\nApple 실리콘·Intel",
  },
  {
    slug: "linux",
    label: "Linux 앱",
    short: "Linux",
    extensions: [".AppImage", ".deb", ".rpm", ".tar.gz", ".tar.xz"],
    description: "Linux 데스크톱에서 쓰는 앱을 모았습니다. AppImage, 배포판 패키지(.deb .rpm), 압축 파일로 내려받습니다.",
    formats: "AppImage, 배포판 패키지(.deb .rpm), 압축 파일(.tar.gz .tar.xz)",
    requirementsHint: "Ubuntu 22.04 이상 (x64)\nFUSE 2",
  },
] as const satisfies readonly {
  slug: string;
  label: string;
  short: string;
  extensions: readonly string[];
  description: string;
  formats: string;
  requirementsHint: string;
}[];

export type StorePlatformInfo = (typeof STORE_PLATFORMS)[number];
export type StorePlatform = StorePlatformInfo["slug"];

/** 플랫폼 기록이 없는 앱(플랫폼을 나누기 전에 올린 앱)은 Windows 다 */
export const DEFAULT_PLATFORM: StorePlatform = "windows";

export const storePlatformHref = (p: StorePlatform) => `/store/${p}/`;

export function storePlatformOf(value: string | null | undefined): StorePlatformInfo | undefined {
  return STORE_PLATFORMS.find((p) => p.slug === value);
}

/** 주소의 ?platform= 같은 값 → 플랫폼 (모르는 값이면 null) */
export function parsePlatform(value: string | null | undefined): StorePlatform | null {
  return storePlatformOf(value)?.slug ?? null;
}

/** 예전 응답(플랫폼 없음)도 Windows 로 읽는다 */
export function platformInfo(value: string | null | undefined): StorePlatformInfo {
  return storePlatformOf(value) ?? STORE_PLATFORMS[0];
}

/** 파일 이름이 그 플랫폼의 형식인가 (.tar.gz 처럼 두 겹 확장자도, 대소문자 무시) */
export function acceptsFile(platform: StorePlatform, fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return platformInfo(platform).extensions.some((ext) => lower.endsWith(ext.toLowerCase()));
}

/** <input type="file" accept>: 브라우저는 마지막 확장자만 보므로 .tar.gz 는 .gz 로 */
export function acceptAttr(platform: StorePlatform): string {
  return [...new Set(platformInfo(platform).extensions.map((ext) => (ext.startsWith(".tar.") ? ext.slice(4) : ext)))].join(",");
}

/** 플랫폼마다 고를 수 있는 아키텍처 (값은 API 의 ARCHES) */
export const PLATFORM_ARCHES: Record<StorePlatform, readonly string[]> = {
  windows: ["x64", "x86", "arm64", "arm", "anycpu", "neutral", "unknown"],
  android: ["arm64", "arm", "universal", "neutral", "x64", "x86", "unknown"],
  macos: ["universal", "arm64", "x64", "unknown"],
  linux: ["x64", "arm64", "x86", "arm", "neutral", "unknown"],
};

/** 아키텍처 칸의 도움말 */
export const ARCH_HINTS: Record<StorePlatform, string> = {
  windows: "설치 프로그램은 32비트라도 64비트 앱을 깔 수 있습니다.",
  android: "네이티브 라이브러리(lib/)가 없으면 'CPU 무관', 여러 CPU를 담았으면 '유니버설'입니다.",
  macos: "Apple 실리콘과 Intel을 함께 담았으면 '유니버설'입니다.",
  linux: "패키지에 적힌 아키텍처를 읽었습니다. 압축 파일은 직접 골라 주세요.",
};

// ── 설치 방식 (ADR-0035) ──

/**
 * 앱마다 고르는 설치 방식. 앱 상세의 버전 칸이 이 값에 맞는 설치 안내를 보여 준다 (installHint).
 * device: 그 기기에서 파일을 열어 설치 · adb: PC 에 내려받아 USB 로 이은 Android 기기에 adb install 로 설치.
 * 값과 플랫폼별 선택지는 API 의 app/store/models.py (INSTALL_METHODS·PLATFORM_INSTALLS) 와 같아야 한다 (store-platforms.test.ts).
 */
export const INSTALL_METHODS = ["device", "adb"] as const;
export type InstallMethod = (typeof INSTALL_METHODS)[number];
/** 기록이 없는 앱(설치 방식을 받기 전에 올린 앱)과 예전 응답 */
export const DEFAULT_INSTALL: InstallMethod = "device";

/** 플랫폼마다 고를 수 있는 설치 방식. 하나뿐이면 양식에 칸을 그리지 않는다 */
export const PLATFORM_INSTALLS: Record<StorePlatform, readonly InstallMethod[]> = {
  windows: ["device"],
  android: ["device", "adb"],
  macos: ["device"],
  linux: ["device"],
};

/** 양식의 선택지 이름 */
export const INSTALL_LABELS: Record<InstallMethod, string> = {
  device: "휴대폰에서 바로 설치",
  adb: "PC에서 adb로 설치",
};

/** 올리기·고치기 양식의 '설치 방식' 칸 도움말 */
export const INSTALL_FIELD_HINT =
  "휴대폰에서 APK를 바로 열어 설치하면 안 되는 앱이면 'PC에서 adb로 설치'를 고릅니다. 앱 화면의 버전 칸에 adb 설치 순서와 명령이 보입니다.";

/** 그 플랫폼에서 설치 방식을 고를 수 있는가 (지금은 Android 만) */
export const hasInstallChoice = (platform: StorePlatform) => PLATFORM_INSTALLS[platform].length > 1;

/** 응답·양식의 값 → 그 플랫폼에서 쓸 수 있는 설치 방식 (모르는 값·고를 수 없는 값은 기본값) */
export function installMethodOf(platform: StorePlatform, value: string | null | undefined): InstallMethod {
  return PLATFORM_INSTALLS[platform].find((m) => m === value) ?? DEFAULT_INSTALL;
}

/** adb 가 들어 있는 Google 의 Android SDK Platform-Tools 내려받기 페이지 */
export const ADB_TOOLS_URL = "https://developer.android.com/tools/releases/platform-tools";

// ── 내려받기 화면의 안내 (앱 상세의 버전 칸) ──

/** 셸에 붙여 넣을 파일 이름. 회원이 정한 이름이라 작은따옴표로 감싸서 $(…)·` 가 실행되지 않게 한다 */
export const shQuote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
/** PowerShell 의 작은따옴표 문자열 (안의 ' 는 '' 로) */
export const psQuote = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** 내려받은 파일의 SHA-256 을 확인하는 명령 */
export function checksumCommand(platform: StorePlatform, fileName: string): string {
  const windows = `# Windows (PowerShell)\nGet-FileHash -LiteralPath ${psQuote(`.\\${fileName}`)} -Algorithm SHA256`;
  const mac = `# macOS (터미널)\nshasum -a 256 ${shQuote(fileName)}`;
  const linux = `# Linux\nsha256sum ${shQuote(fileName)}`;
  switch (platform) {
    case "windows":
      return windows;
    case "macos":
      return mac;
    case "linux":
      return linux;
    case "android":
      return `# 파일을 PC로 옮겨서 확인할 때\n${windows}\n\n${mac}\n\n${linux}`;
  }
}

/** 코드 서명 안내 한 줄. signedKnown 이 false 면 그 형식은 서명을 확인하지 않았다 (dmg·AppImage·tar) */
export function signatureNote(platform: StorePlatform, signed: boolean, signedKnown = true): string {
  if (!signedKnown) return "이 형식은 서명을 확인하지 않았습니다. 체크섬으로 파일을 확인하세요.";
  if (signed) {
    const what = { windows: "코드 서명이", android: "APK 서명이", macos: "macOS 코드 서명이", linux: "패키지 서명이" }[platform];
    return `${what} 들어 있습니다 (서명이 유효한지는 확인하지 않았습니다).`;
  }
  return {
    windows: "코드 서명이 없어서 Windows가 경고(SmartScreen)를 띄울 수 있습니다. 체크섬으로 파일을 확인하세요.",
    android: "APK 서명을 찾지 못했습니다. Android는 서명하지 않은 APK를 설치하지 않습니다.",
    macos: "코드 서명이 없어서 macOS가 '확인되지 않은 개발자' 경고(Gatekeeper)를 띄울 수 있습니다. 체크섬으로 파일을 확인하세요.",
    linux: "패키지 서명이 없습니다. 체크섬으로 파일을 확인하세요.",
  }[platform];
}

/** adb 로 설치하는 명령. APK 를 platform-tools 폴더(adb 가 있는 곳)에 넣고 그 폴더에서 실행한다 */
export function adbInstallCommand(fileName: string): string {
  const windows = `# Windows (PowerShell)\n.\\adb.exe devices\n.\\adb.exe install -r ${psQuote(`.\\${fileName}`)}`;
  const unix = `# macOS · Linux (터미널)\n./adb devices\n./adb install -r ./${shQuote(fileName)}`;
  return `${windows}\n\n${unix}`;
}

/** PC 에서 adb 로 설치하는 순서 (ADR-0035). 명령(adbInstallCommand)은 5번에서 실행한다 */
export const ADB_INSTALL_STEPS: readonly string[] = [
  "PC에 Android SDK Platform-Tools를 내려받아 압축을 풉니다. adb가 그 안의 platform-tools 폴더에 들어 있습니다.",
  "휴대폰의 설정 → 휴대전화 정보 → 소프트웨어 정보에서 빌드 번호를 일곱 번 눌러 개발자 옵션을 켜고, 개발자 옵션에서 USB 디버깅을 켭니다. 메뉴 이름은 기기마다 조금 다릅니다.",
  "휴대폰을 USB 케이블로 PC에 잇고, 휴대폰에 뜨는 USB 디버깅 허용 창에서 허용을 누릅니다.",
  "위의 내려받기 버튼으로 APK를 PC에 받아 platform-tools 폴더에 넣습니다.",
  "platform-tools 폴더에서 터미널을 열고 아래 명령을 실행합니다. 첫 명령에 기기가 device로 보이고 둘째 명령이 Success로 끝나면 설치된 것입니다.",
  "설치를 마치면 USB 디버깅을 다시 끕니다.",
];

export type InstallHint = {
  text: string;
  command?: string;
  /** 순서대로 따라 하는 설치 단계 (adb) */
  steps?: readonly string[];
  /** 설치에 필요한 도구를 받는 곳 (adb) */
  tool?: { label: string; href: string };
};

/** 설치 방법 (Windows 는 설치 프로그램을 여는 것이라 따로 적지 않는다). method: 앱의 설치 방식 (ADR-0035) */
export function installHint(platform: StorePlatform, fileType: string, fileName: string, method: InstallMethod = DEFAULT_INSTALL): InstallHint | null {
  switch (platform) {
    case "android":
      if (installMethodOf(platform, method) === "adb") {
        return {
          text: "이 앱은 휴대폰에서 바로 설치하지 않고, PC에 내려받아 USB로 이은 휴대폰에 adb로 설치합니다.",
          steps: ADB_INSTALL_STEPS,
          command: adbInstallCommand(fileName),
          tool: { label: "Android SDK Platform-Tools 내려받기", href: ADB_TOOLS_URL },
        };
      }
      return { text: "휴대폰에서 APK를 내려받아 엽니다. 처음이면 브라우저나 파일 앱에 '출처를 알 수 없는 앱 설치'를 허용해야 합니다." };
    case "macos":
      if (fileType === "dmg") return { text: "DMG를 열고 앱을 응용 프로그램(Applications) 폴더로 끌어 놓습니다." };
      if (fileType === "pkg") return { text: "PKG를 열어 설치 안내를 따릅니다." };
      return { text: "압축을 풀고 앱을 응용 프로그램(Applications) 폴더로 옮깁니다." };
    case "linux":
      if (fileType === "appimage") return { text: "실행 권한을 주고 바로 실행합니다.", command: `chmod +x ${shQuote(fileName)}\n./${shQuote(fileName)}` };
      if (fileType === "deb") return { text: "Debian·Ubuntu 계열에서 설치합니다.", command: `sudo apt install ./${shQuote(fileName)}` };
      if (fileType === "rpm") return { text: "Fedora·openSUSE 계열에서 설치합니다.", command: `sudo dnf install ./${shQuote(fileName)}` };
      return { text: "압축을 풀고 안의 안내(README)를 따릅니다.", command: `tar -xf ${shQuote(fileName)}` };
    case "windows":
      return null;
  }
}
