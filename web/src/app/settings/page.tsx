import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AccountPanel } from "@/components/settings/account-panel";
import { MembersPanel } from "@/components/settings/member-list";
import { AppPanel, GeneralPanel, UsersPanel } from "@/components/settings/settings-panels";
import { type SettingsSection, SettingsShell } from "@/components/settings/settings-shell";
import { Container, PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "설정",
  description: "내 계정·비밀번호·회원 탈퇴, 화면 테마·로그인 이메일 같은 앱 설정, 캐시 지우기.",
  robots: { index: false, follow: false },
};

// 메뉴(왼쪽 사이드바)의 차례와 칸의 제목. 고른 메뉴의 칸 하나만 보인다 (components/settings/settings-shell.tsx).
// 안쪽 내용은 브라우저에서 그린다 (로그인 상태·이 브라우저의 저장 값·운영자 현황은 빌드할 때 알 수 없다).
// id 는 주소의 #조각이다. /settings/#account 는 약관·개인정보처리방침·로그인 화면이 가리키므로 바꾸지 않는다.
const SECTIONS = [
  { id: "account", title: "계정 설정", description: "내 계정 정보를 보고, 비밀번호를 정하거나 바꾸고, 회원 탈퇴를 합니다. 로그아웃은 계정 화면에서 합니다." },
  { id: "app", title: "앱 설정", description: "화면 테마와 로그인 편의 설정입니다. 이 브라우저에만 저장합니다." },
  { id: "general", title: "일반 설정", description: "캐시와 이 브라우저에 저장된 값을 지웁니다." },
  { id: "users", title: "사용자 현황", description: "회원·Store·Showroom 전체 현황입니다. 운영자에게만 보입니다.", adminOnly: true },
  { id: "members", title: "회원 목록", description: "회원 한 명씩 이메일·가입·로그인·올린 앱과 서비스를 봅니다. 운영자에게만 보입니다.", adminOnly: true },
] as const satisfies readonly SettingsSection[];

const PANELS: Record<(typeof SECTIONS)[number]["id"], ReactNode> = {
  account: <AccountPanel />,
  app: <AppPanel />,
  general: <GeneralPanel />,
  users: <UsersPanel />,
  members: <MembersPanel />,
};

export default function SettingsPage() {
  return (
    <>
      <PageHeader eyebrow="Settings" title="설정" description="계정 설정, 앱 설정, 캐시 지우기를 한곳에서 합니다." />
      <Container className="py-12">
        <SettingsShell sections={SECTIONS} panels={PANELS} />
      </Container>
    </>
  );
}
