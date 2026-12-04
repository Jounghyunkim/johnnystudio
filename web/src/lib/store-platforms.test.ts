import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  acceptAttr,
  acceptsFile,
  checksumCommand,
  installHint,
  parsePlatform,
  PLATFORM_ARCHES,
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
