/**
 * 유형·상태별 아이콘과 색 포인트. Tailwind 가 클래스를 찾을 수 있도록 클래스 이름은 모두 완전한 문자열로 쓴다.
 * 밝은 테마는 light: 짝을 쓴다: 글자는 같은 계열 700 (흰 바탕에서 4.5:1 이상), 배경·테두리는 한 단계 진하게.
 */
import {
  AppWindow,
  Clapperboard,
  Cpu,
  FileText,
  Images,
  Laptop,
  type LucideIcon,
  Monitor,
  MonitorDown,
  Package,
  Smartphone,
  Terminal,
} from "lucide-react";

import type { AssetStatus, AssetType } from "./schema";
import type { StorePlatform } from "./store-platforms";

interface TypeStyle {
  icon: LucideIcon;
  /** 배지 글자·배경·테두리 */
  badge: string;
  /** 대표 이미지가 없을 때의 배경 */
  placeholder: string;
  /** 아이콘 색 */
  ink: string;
}

export const TYPE_STYLE: Record<AssetType, TypeStyle> = {
  // 웹 서비스는 브라우저 화면 모양 (2026-11-27 사용자 요청, 전에는 지구). Showroom 버튼·서비스 아이콘·실행 패널도 이것을 쓴다
  "web-app": {
    icon: AppWindow,
    badge: "text-sky-300 bg-sky-400/10 ring-sky-400/25 light:text-sky-700 light:bg-sky-500/10 light:ring-sky-600/25",
    placeholder: "from-sky-400/20 via-sky-400/5 to-transparent light:from-sky-500/15 light:via-sky-500/5",
    ink: "text-sky-300 light:text-sky-700",
  },
  "desktop-app": {
    icon: MonitorDown,
    badge: "text-violet-300 bg-violet-400/10 ring-violet-400/25 light:text-violet-700 light:bg-violet-500/10 light:ring-violet-600/25",
    placeholder: "from-violet-400/20 via-violet-400/5 to-transparent light:from-violet-500/15 light:via-violet-500/5",
    ink: "text-violet-300 light:text-violet-700",
  },
  // lime 은 사이트 강조색(accent)과 같아서 피했다. 비어 있던 보라~분홍 사이를 쓴다
  "android-app": {
    icon: Smartphone,
    badge: "text-fuchsia-300 bg-fuchsia-400/10 ring-fuchsia-400/25 light:text-fuchsia-700 light:bg-fuchsia-500/10 light:ring-fuchsia-600/25",
    placeholder: "from-fuchsia-400/20 via-fuchsia-400/5 to-transparent light:from-fuchsia-500/15 light:via-fuchsia-500/5",
    ink: "text-fuchsia-300 light:text-fuchsia-700",
  },
  "web-package": {
    icon: Package,
    badge: "text-amber-300 bg-amber-400/10 ring-amber-400/25 light:text-amber-700 light:bg-amber-500/10 light:ring-amber-600/25",
    placeholder: "from-amber-400/20 via-amber-400/5 to-transparent light:from-amber-500/15 light:via-amber-500/5",
    ink: "text-amber-300 light:text-amber-700",
  },
  video: {
    icon: Clapperboard,
    badge: "text-rose-300 bg-rose-400/10 ring-rose-400/25 light:text-rose-700 light:bg-rose-500/10 light:ring-rose-600/25",
    placeholder: "from-rose-400/20 via-rose-400/5 to-transparent light:from-rose-500/15 light:via-rose-500/5",
    ink: "text-rose-300 light:text-rose-700",
  },
  gallery: {
    icon: Images,
    badge: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25 light:text-emerald-700 light:bg-emerald-500/10 light:ring-emerald-600/25",
    placeholder: "from-emerald-400/20 via-emerald-400/5 to-transparent light:from-emerald-500/15 light:via-emerald-500/5",
    ink: "text-emerald-300 light:text-emerald-700",
  },
  article: {
    icon: FileText,
    badge: "text-zinc-300 bg-zinc-400/10 ring-zinc-400/25 light:text-zinc-700 light:bg-zinc-500/10 light:ring-zinc-600/25",
    placeholder: "from-zinc-400/20 via-zinc-400/5 to-transparent light:from-zinc-500/15 light:via-zinc-500/5",
    ink: "text-zinc-300 light:text-zinc-700",
  },
  hardware: {
    icon: Cpu,
    badge: "text-orange-300 bg-orange-400/10 ring-orange-400/25 light:text-orange-700 light:bg-orange-500/10 light:ring-orange-600/25",
    placeholder: "from-orange-400/20 via-orange-400/5 to-transparent light:from-orange-500/15 light:via-orange-500/5",
    ink: "text-orange-300 light:text-orange-700",
  },
};

/**
 * Store 앱의 플랫폼 배지 (components/badges.tsx 의 PlatformBadge, 2026-12-06 사용자 요청: Windows 앱과 Android 앱을 한눈에 구별).
 * Windows·Android 는 Library 의 데스크톱 앱·안드로이드 앱 배지와 같은 색이다 (같은 앱이 두 곳에서 같은 색으로 보인다).
 * 색만으로 구별하지 않는다: 아이콘(모니터·휴대폰·노트북·터미널)과 이름을 함께 쓴다.
 */
export const PLATFORM_STYLE: Record<StorePlatform, { icon: LucideIcon; badge: string }> = {
  windows: { icon: Monitor, badge: TYPE_STYLE["desktop-app"].badge },
  android: { icon: Smartphone, badge: TYPE_STYLE["android-app"].badge },
  macos: { icon: Laptop, badge: "text-cyan-300 bg-cyan-400/10 ring-cyan-400/25 light:text-cyan-700 light:bg-cyan-500/10 light:ring-cyan-600/25" },
  linux: { icon: Terminal, badge: "text-yellow-300 bg-yellow-400/10 ring-yellow-400/25 light:text-yellow-800 light:bg-yellow-500/10 light:ring-yellow-700/25" },
};

export const STATUS_DOT: Record<AssetStatus, string> = {
  live: "bg-emerald-400 light:bg-emerald-500",
  beta: "bg-sky-400 light:bg-sky-500",
  dev: "bg-amber-400 light:bg-amber-500",
  archived: "bg-zinc-500 light:bg-zinc-400",
};
