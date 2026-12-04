"use client";

import { LoaderCircle, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { type ApiResult, loginHref, logout, logoutEverywhere, useSession } from "@/lib/auth";
import { type StoreMe, useRemote } from "@/lib/store";

import { DisplayName } from "../display-name";
import { ButtonLink, buttonClass, cx } from "../ui";

const panel = "rounded-card border border-line bg-surface p-6 sm:p-8";

/** 보는 사람의 시간대로 표시한다 (API 는 UTC 로 준다) */
function localDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

type Busy = null | "logout" | "logout-all";

/**
 * 계정 정보(표시 이름 보기·바꾸기 포함)와 로그아웃.
 * 비밀번호 정하기·바꾸기와 회원 탈퇴는 설정 화면의 '계정 설정'에 있다 (components/settings/account-panel.tsx, 2026-11-28 사용자 요청)
 */
export function AccountView() {
  const session = useSession();
  // 표시 이름: 헤더의 계정 버튼이 불러 둔 값 (lib/store.ts 의 useStoreMe)
  const me = useRemote<StoreMe>(session.status === "signed-in" ? "me" : null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(kind: Exclude<Busy, null>, action: () => Promise<ApiResult<undefined>>, done: string) {
    setBusy(kind);
    setError(null);
    const r = await action();
    setBusy(null);
    if (r.ok) setNotice(done);
    else setError(r.message);
  }

  if (session.status === "loading") {
    return <p className="text-sm text-fg-subtle">로그인 상태를 확인하는 중입니다…</p>;
  }

  if (session.status === "unavailable") {
    return (
      <div className={panel}>
        <p className="font-semibold text-fg">회원 서버에 연결할 수 없습니다</p>
        <p className="mt-2 text-sm text-fg-muted">잠시 뒤 다시 시도해 주세요. 즐겨찾기는 이 브라우저에 그대로 있습니다.</p>
      </div>
    );
  }

  if (session.status === "signed-out") {
    return (
      <div role={notice ? "status" : undefined} className={panel}>
        <p className="font-semibold text-fg">{notice ?? "로그인하지 않았습니다"}</p>
        <p className="mt-2 text-sm text-fg-muted">이메일과 비밀번호로 로그인합니다. 처음이면 이메일 인증으로 가입합니다.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href={loginHref("/account/")}>로그인</ButtonLink>
          <ButtonLink href="/signup/" variant="secondary">
            가입하기
          </ButtonLink>
        </div>
      </div>
    );
  }

  const { user } = session;
  return (
    <section aria-labelledby="account-info" className={panel}>
      <h2 id="account-info" className="text-lg font-semibold text-fg">
        계정 정보
      </h2>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-fg-subtle">이메일</dt>
        <dd className="break-all text-fg">{user.email}</dd>
        <dt className="text-fg-subtle">표시 이름</dt>
        <dd className="min-w-0 text-fg">
          <DisplayName me={me} />
        </dd>
        <dt className="text-fg-subtle">가입일</dt>
        <dd className="text-fg">{localDate(user.created_at)}</dd>
        <dt className="text-fg-subtle">마지막 로그인</dt>
        <dd className="text-fg">{localDate(user.last_login_at, true)}</dd>
      </dl>
      <p className="mt-5 text-sm text-fg-subtle">
        로그인은 30일 동안 유지됩니다. 받는 정보는 이메일 주소와 비밀번호(되돌릴 수 없게 변환해 저장)이고, 표시 이름을 정하면 더해집니다.
        표시 이름은 Store·Showroom에서 &lsquo;올린 사람&rsquo;·&lsquo;소개한 사람&rsquo;으로 공개되고, 이메일 주소는 다른 사람에게 보이지 않습니다 (
        <Link href="/store/mine/" className="underline underline-offset-4 hover:text-fg">
          내 앱
        </Link>
        {" · "}
        <Link href="/showroom/mine/" className="underline underline-offset-4 hover:text-fg">
          내 서비스
        </Link>
        ).
      </p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" disabled={busy !== null} onClick={() => run("logout", logout, "로그아웃했습니다")} className={cx(buttonClass("secondary"), "disabled:opacity-60")}>
          {busy === "logout" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <LogOut aria-hidden="true" className="size-4" />}
          로그아웃
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => run("logout-all", logoutEverywhere, "모든 기기에서 로그아웃했습니다")}
          className={cx(buttonClass("ghost"), "disabled:opacity-60")}
        >
          {busy === "logout-all" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          모든 기기에서 로그아웃
        </button>
      </div>
      <p className="mt-6 flex items-start gap-2 border-t border-line pt-5 text-sm text-fg-subtle">
        <Settings aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          비밀번호 정하기·바꾸기와 회원 탈퇴는{" "}
          <Link href="/settings/#account" className="underline underline-offset-4 hover:text-fg">
            설정 › 계정 설정
          </Link>
          에서 합니다.
        </span>
      </p>
    </section>
  );
}
