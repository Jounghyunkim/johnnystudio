import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  acceptAttr,
  acceptsFile,
  ADB_INSTALL_STEPS,
  ADB_TOOLS_URL,
  checksumCommand,
  hasInstallChoice,
  INSTALL_LABELS,
  INSTALL_METHODS,
  installHint,
  installMethodOf,
  parsePlatform,
  PLATFORM_ARCHES,
  PLATFORM_INSTALLS,
  platformInfo,
  signatureNote,
  STORE_PLATFORMS,
} from "./store-platforms";

describe("Store 플랫폼 (ADR-0020)", () => {
  it("순서: Windows · Android · Mac · Linux", () => {
    expect(STORE_PLATFORMS.map((p) => p.slug)).toEqual(["windows", "android", "macos", "linux"]);
  });

  it("받는 형식이 API(analyze.py 의 PLATFORM_EXTENSIONS)와 같다", () => {
    const py = readFileSync(path.resolve(__dirname, "../../../api/app/store/analyze.py"), "utf8");
    const block = py.slice(py.indexOf("PLATFORM_EXTENSIONS: dict"), py.indexOf("DEFAULT_PLATFORM ="));
    for (const p of STORE_PLATFORMS) {
      const line = block.split("\n").find((l) => l.trim().startsWith(`"${p.slug}"`));
      expect(line, p.slug).toBeDefined();
      const api = [...line!.matchAll(/"(\.[a-z0-9.]+)":/g)].map((m) => m[1]);
      expect(p.extensions.map((e) => e.toLowerCase())).toEqual(api);
    }
  });

  it("파일 이름 검사 (두 겹 확장자, 대소문자)", () => {
    expect(acceptsFile("linux", "Notes-1.0-x86_64.AppImage")).toBe(true);
    expect(acceptsFile("linux", "notes-1.0.TAR.GZ")).toBe(true);
    expect(acceptsFile("linux", "notes.gz")).toBe(false);
    expect(acceptsFile("android", "notes.apk")).toBe(true);
    expect(acceptsFile("android", "notes.exe")).toBe(false);
    expect(acceptsFile("macos", "Notes.zip")).toBe(true);
  });

  it("accept 속성은 마지막 확장자로", () => {
    expect(acceptAttr("linux")).toBe(".AppImage,.deb,.rpm,.gz,.xz");
    expect(acceptAttr("windows")).toBe(".exe,.msi,.msix,.zip,.7z");
  });

  it("모르는 값은 null, 예전 응답(플랫폼 없음)은 Windows", () => {
    expect(parsePlatform("android")).toBe("android");
    expect(parsePlatform("ios")).toBeNull();
    expect(parsePlatform(null)).toBeNull();
    expect(platformInfo(undefined).slug).toBe("windows");
  });

  it("아키텍처 선택지는 API 의 ARCHES 안에서", () => {
    const py = readFileSync(path.resolve(__dirname, "../../../api/app/store/router.py"), "utf8");
    const arches = [...(py.match(/^ARCHES = \(([^)]*)\)/m)?.[1] ?? "").matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]);
    for (const list of Object.values(PLATFORM_ARCHES)) for (const a of list) expect(arches).toContain(a);
  });
});

describe("내려받기 안내", () => {
  it("회원이 정한 파일 이름은 셸·PowerShell 이 풀지 않게 작은따옴표로", () => {
    const evil = "a$(rm -rf ~)'`x`.deb";
    const linux = checksumCommand("linux", evil);
    expect(linux).toBe(`# Linux\nsha256sum 'a$(rm -rf ~)'\\''\`x\`.deb'`);
    expect(installHint("linux", "deb", evil)?.command).toBe(`sudo apt install ./'a$(rm -rf ~)'\\''\`x\`.deb'`);
    expect(checksumCommand("windows", "it's $(x).exe")).toBe(`# Windows (PowerShell)\nGet-FileHash -LiteralPath '.\\it''s $(x).exe' -Algorithm SHA256`);
  });

  it("서명 안내는 플랫폼과 형식에 맞게", () => {
    expect(signatureNote("windows", false)).toContain("SmartScreen");
    expect(signatureNote("macos", false)).toContain("Gatekeeper");
    expect(signatureNote("android", true)).toContain("APK 서명");
    expect(signatureNote("linux", false, false)).toContain("확인하지 않았습니다");
  });
});

describe("설치 방식 (ADR-0035)", () => {
  const models = readFileSync(path.resolve(__dirname, "../../../api/app/store/models.py"), "utf8");
  const quoted = (text: string) => [...text.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);

  it("값과 플랫폼별 선택지가 API(models.py)와 같다", () => {
    expect(quoted(models.match(/^INSTALL_METHODS = \(([^)]*)\)/m)?.[1] ?? "")).toEqual([...INSTALL_METHODS]);
    expect(models.match(/^DEFAULT_INSTALL = "([a-z]+)"/m)?.[1]).toBe("device");
    const block = models.slice(models.indexOf("PLATFORM_INSTALLS: dict"));
    for (const p of STORE_PLATFORMS) {
      const line = block.split("\n").find((l) => l.trim().startsWith(`"${p.slug}"`));
      expect(line, p.slug).toBeDefined();
      expect(quoted(line!.slice(line!.indexOf(":")))).toEqual([...PLATFORM_INSTALLS[p.slug]]);
    }
    for (const m of INSTALL_METHODS) expect(INSTALL_LABELS[m]).toBeTruthy();
  });

  it("adb 는 Android 앱만 고른다. 모르는 값·예전 응답은 기기에서 바로 설치", () => {
    expect(STORE_PLATFORMS.filter((p) => hasInstallChoice(p.slug)).map((p) => p.slug)).toEqual(["android"]);
    expect(installMethodOf("android", "adb")).toBe("adb");
    expect(installMethodOf("android", undefined)).toBe("device");
    expect(installMethodOf("android", "usb")).toBe("device");
    expect(installMethodOf("windows", "adb")).toBe("device");
  });

  it("Android 앱: 기본은 휴대폰에서 여는 안내, adb 면 PC 에서 설치하는 순서와 명령", () => {
    const device = installHint("android", "apk", "notes.apk");
    expect(device?.text).toContain("휴대폰에서 APK를 내려받아");
    expect(device?.steps).toBeUndefined();
    expect(device?.command).toBeUndefined();

    const adb = installHint("android", "apk", "release_1.0.5_20261206.apk", "adb");
    expect(adb?.text).toContain("adb");
    expect(adb?.steps).toBe(ADB_INSTALL_STEPS);
    expect(adb?.tool?.href).toBe(ADB_TOOLS_URL);
    expect(adb?.command).toBe(
      [
        "# Windows (PowerShell)",
        ".\\adb.exe devices",
        ".\\adb.exe install -r '.\\release_1.0.5_20261206.apk'",
        "",
        "# macOS · Linux (터미널)",
        "./adb devices",
        "./adb install -r ./'release_1.0.5_20261206.apk'",
      ].join("\n"),
    );
    // 다른 플랫폼에 adb 값이 와도 그 플랫폼의 안내를 그대로 쓴다
    expect(installHint("windows", "exe", "a.exe", "adb")).toBeNull();
    expect(installHint("linux", "deb", "a.deb", "adb")?.command).toBe("sudo apt install ./'a.deb'");
  });

  it("adb 명령의 파일 이름도 셸·PowerShell 이 풀지 않게 작은따옴표로", () => {
    const command = installHint("android", "apk", "it's $(x)`y`.apk", "adb")?.command ?? "";
    expect(command).toContain(".\\adb.exe install -r '.\\it''s $(x)`y`.apk'");
    expect(command).toContain("./adb install -r ./'it'\\''s $(x)`y`.apk'");
  });
});
