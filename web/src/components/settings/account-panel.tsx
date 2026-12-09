"use client";

/*
 * 설정 화면(/settings/)의 '계정 설정' 칸: 내 계정 카드, 비밀번호 정하기·바꾸기, 회원 탈퇴.
 * 비밀번호·탈퇴는 2026-11-28 사용자 요청으로 계정 화면(/account/)에서 옮겼다. 계정 화면에는 계정 정보와 로그아웃이 남는다.
 * 내 계정 카드는 같은 날 사용자 요청으로 '사용자 현황'에서 옮겼다 (사용자 현황은 이제 운영자 전체 현황만).
 */
import { KeyRound, LoaderCircle, LogIn, UserRound, UserX } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { type AuthUser, deleteAccount, loginHref, useSession } from "@/lib/auth";
import { useBookmarks, useIsClient } from "@/lib/bookmarks";
import { forgetRememberedEmail } from "@/lib/remember-email";
import { localDate } from "@/lib/store";

import { PasswordForm } from "../auth/password-form";
import { DisplayName } from "../display-name";
import { ErrorBox, Loading, dialogClass, panelClass } from "../store/store-ui";
import { ButtonLink, buttonClass, cx } from "../ui";
import { Rows } from "./settings-panels";
import { useViewer } from "./viewer";

/** 내 계정 요약과 내 것으로 가는 길. 표시 이름은 여기서 바로 바꾼다 */
function MyAccountCard({ user }: { user: AuthUser }) {
  const { me, admin } = useViewer();
  const { slugs, place, status } = useBookmarks();
  return (
    <div className={panelClass}>
      <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
        <UserRound aria-hidden="true" className="size-4 text-fg-subtle" />내 계정
      </h3>
      <div className="mt-4">
        <Rows
          rows={[
            ["이메일", user.email],
            ["표시 이름", <DisplayName key="name" me={me} />],
            ["가입한 날", localDate(user.created_at)],
            ["마지막 로그인", localDate(user.last_login_at, true)],
            ["로그인 방법", user.has_password ? "이메일 + 비밀번호, 메일 링크" : "메일 링크 (비밀번호를 정하지 않았습니다)"],
            ["권한", me?.status === "ready" ? (admin ? "운영자" : "회원") : "…"],
            ["즐겨찾기 (계정에 저장)", place === "account" && status === "ready" ? `${slugs.length}개` : status === "error" ? "불러오지 못했습니다" : "…"],
          ]}
        />
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <ButtonLink href="/account/" variant="secondary" size="sm">
          계정 관리
        </ButtonLink>
        <ButtonLink href="/studio/" variant="ghost" size="sm">
          My Studio
        </ButtonLink>
        <ButtonLink href="/store/mine/" variant="ghost" size="sm">
          내 앱
        </ButtonLink>
        <ButtonLink href="/showroom/mine/" variant="ghost" size="sm">
          내 서비스
        </ButtonLink>
      </div>
    </div>
  );
}

function PasswordBox({ user }: { user: AuthUser }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className={panelClass}>
      <h3 className="text-base font-semibold text-fg">비밀번호</h3>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        {user.has_password
          ? "이메일과 비밀번호로 로그인합니다. 바꾸면 이 기기를 뺀 다른 기기는 모두 로그아웃됩니다."
          : "아직 비밀번호가 없습니다. 정해 두면 메일을 기다리지 않고 이메일과 비밀번호로 로그인할 수 있습니다."}
      </p>
      {notice && !open && (
        <p role="status" className="mt-3 text-sm text-accent">
          {notice}
        </p>
      )}
      {open ? (
        <div className="mt-5">
          <PasswordForm
            email={user.email}
            requireCurrent={user.has_password}
            submitLabel={user.has_password ? "비밀번호 바꾸기" : "비밀번호 저장"}
            onDone={() => {
              setOpen(false);
              setNotice(user.has_password ? "비밀번호를 바꿨습니다. 다른 기기는 로그아웃되었습니다." : "비밀번호를 저장했습니다.");
            }}
          />
          <button type="button" onClick={() => setOpen(false)} className={cx(buttonClass("ghost", "sm"), "mt-3 -ml-3.5")}>
            취소
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setOpen(true);
          }}
          className={cx(buttonClass("secondary", "sm"), "mt-4")}
        >
          <KeyRound aria-hidden="true" className="size-4" />
          {user.has_password ? "비밀번호 바꾸기" : "비밀번호 정하기"}
        </button>
      )}
      {user.has_password && (
        <p className="mt-4 text-xs leading-relaxed text-fg-subtle">
          현재 비밀번호가 기억나지 않으면{" "}
          <Link href="/account/" className="underline underline-offset-4 hover:text-fg">
            계정 화면
          </Link>
          에서 로그아웃한 뒤 로그인 화면의 &lsquo;비밀번호를 잊었나요?&rsquo;로 재설정하세요.
        </p>
      )}
    </div>
  );
}

function DeleteBox({ email, onDeleted }: { email: string; onDeleted: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await deleteAccount();
    setBusy(false);
    if (!r.ok) return setError(r.message);
    forgetRememberedEmail(email); // 없어진 계정의 이메일은 기억하지 않는다
    dialog.current?.close();
    onDeleted();
  }

  return (
    <div className={panelClass}>
      <h3 className="text-base font-semibold text-fg">회원 탈퇴</h3>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        계정과 로그인 기록, 즐겨찾기, Store에 올린 앱과 파일, Showroom에 소개한 서비스가 바로 지워지고 되돌릴 수 없습니다.
      </p>
      <button
        type="button"
        onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}
        className={cx(buttonClass("danger", "sm"), "mt-4 -ml-3.5")}
      >
        <UserX aria-hidden="true" className="size-4" />
        탈퇴하기
      </button>
      <dialog ref={dialog} aria-labelledby="delete-title" className={dialogClass}>
        <h2 id="delete-title" className="text-lg font-semibold">
          정말 탈퇴할까요?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          <strong className="font-semibold text-fg">{email}</strong> 계정이 바로 삭제됩니다. 같은 주소로 다시 가입할 수는 있지만, 지금의 계정은 되살릴 수 없습니다.
        </p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className={buttonClass("secondary")}>
            취소
          </button>
          <button type="button" disabled={busy} onClick={remove} className={cx(buttonClass("primary"), "bg-danger text-danger-ink hover:bg-danger/90 disabled:opacity-60")}>
            {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            탈퇴하기
          </button>
        </div>
      </dialog>
    </div>
  );
}

/** '계정 설정' 칸. 로그인하지 않았으면 로그인 안내(이 브라우저의 즐겨찾기 개수와 함께), 탈퇴하면 그 자리에 인사를 남긴다 */
export function AccountPanel() {
  const isClient = useIsClient();
  const session = useSession();
  const { me } = useViewer();
  const { slugs } = useBookmarks();
  const [deleted, setDeleted] = useState(false);

  if (!isClient || session.status === "loading") return <Loading>로그인 상태를 확인하는 중입니다…</Loading>;
  if (session.status === "unavailable") {
    return <ErrorBox error={{ ok: false, status: 0, code: "unavailable", message: "회원 서버에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요." }} />;
  }
  if (session.status === "signed-out") {
    return (
      <div role={deleted ? "status" : undefined} className={panelClass}>
        <p className="font-semibold text-fg">{deleted ? "탈퇴했습니다. 그동안 이용해 주셔서 고맙습니다." : "로그인하지 않았습니다"}</p>
        {!deleted && (
          <>
            <p className="mt-2 text-sm text-fg-muted">
              로그인하면 여기서 내 계정 정보를 보고, 비밀번호를 정하거나 바꾸고, 회원 탈퇴를 할 수 있습니다. 이 브라우저의 즐겨찾기는 {slugs.length}개이고, 로그인하면 계정으로 옮겨 다른
              브라우저에서도 볼 수 있습니다.
            </p>
            <div className="mt-4">
              <ButtonLink href={loginHref("/settings/#account")} size="sm">
                <LogIn aria-hidden="true" className="size-4" />
                로그인
              </ButtonLink>
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <MyAccountCard user={session.user} />
      {me?.status === "error" && <ErrorBox error={me.error} title="Store 정보를 불러오지 못했습니다" />}
      <PasswordBox user={session.user} />
      <DeleteBox email={session.user.email} onDeleted={() => setDeleted(true)} />
    </div>
  );
}
