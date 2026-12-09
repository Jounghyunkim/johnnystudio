"use client";

import { LoaderCircle } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { PASSWORD_MIN_LENGTH, setPassword } from "@/lib/auth";
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, loadRemote, storeApi } from "@/lib/store";

import { buttonClass, cx } from "../ui";
import { FieldLabel, FormError, inputClass, PasswordInput } from "./fields";

/**
 * 비밀번호 정하기·바꾸기. requireCurrent 이면 현재 비밀번호를 먼저 묻는다.
 * 여기서는 길이와 두 칸이 같은지만 본다. 나머지 규칙(흔한 비밀번호, 이메일과 비슷함)은 서버가 판단해 알려 준다.
 * askDisplayName: 가입할 때 표시 이름을 함께 받는다 (ADR-0033). 이름을 먼저 저장하고(약관 동의 없이, /api/store/me/publisher PATCH) 이어서 비밀번호를 저장한다:
 * 이름이 규칙에 걸리면 아무것도 바뀌지 않고, 비밀번호에서 걸리면 고쳐서 다시 누르면 된다 (같은 이름을 다시 저장해도 된다).
 */
export function PasswordForm({
  email,
  requireCurrent,
  askDisplayName = false,
  submitLabel,
  onDone,
}: {
  email: string;
  requireCurrent: boolean;
  askDisplayName?: boolean;
  submitLabel: string;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { name: useId(), nameHint: useId(), current: useId(), next: useId(), confirm: useId(), hint: useId(), error: useId() };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (next.length < PASSWORD_MIN_LENGTH) return setError(`비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`);
    if (next !== confirm) return setError("새 비밀번호와 확인 칸이 서로 다릅니다.");
    setBusy(true);
    setError(null);
    if (askDisplayName) {
      const named = await storeApi.renamePublisher(name);
      if (!named.ok) {
        setBusy(false);
        return setError(named.message);
      }
    }
    const r = await setPassword(next, requireCurrent ? current : undefined);
    // 헤더의 계정 버튼이 새 표시 이름을 보이게 내 정보를 다시 읽는다
    if (askDisplayName) await loadRemote("me", storeApi.me);
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.message);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {/* 비밀번호 관리 프로그램이 어느 계정의 비밀번호인지 알 수 있게 아이디(이메일)를 함께 둔다 */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      {askDisplayName && (
        <div>
          <FieldLabel htmlFor={ids.name}>표시 이름</FieldLabel>
          <input
            id={ids.name}
            name="nickname"
            required
            minLength={DISPLAY_NAME_MIN}
            maxLength={DISPLAY_NAME_MAX}
            autoComplete="nickname"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-describedby={ids.nameHint}
            className={cx(inputClass, "mt-2")}
          />
          <p id={ids.nameHint} className="mt-2 text-sm text-fg-subtle">
            {DISPLAY_NAME_MIN}~{DISPLAY_NAME_MAX}자. 실명이 아니어도 됩니다. 헤더와 계정 화면에 보이고, 앱·서비스를 올리면 &lsquo;올린 사람&rsquo;으로 공개됩니다. 나중에 계정
            화면에서 바꿀 수 있습니다.
          </p>
        </div>
      )}
      {requireCurrent && (
        <div>
          <FieldLabel htmlFor={ids.current}>현재 비밀번호</FieldLabel>
          <PasswordInput
            id={ids.current}
            name="current-password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="mt-2"
          />
        </div>
      )}
      <div>
        <FieldLabel htmlFor={ids.next}>{requireCurrent ? "새 비밀번호" : "비밀번호"}</FieldLabel>
        <PasswordInput
          id={ids.next}
          name="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={128}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-describedby={error ? `${ids.hint} ${ids.error}` : ids.hint}
          aria-invalid={error !== null}
          className="mt-2"
        />
        <p id={ids.hint} className="mt-2 text-sm text-fg-subtle">
          {PASSWORD_MIN_LENGTH}자 이상. 기호를 섞지 않아도 됩니다. 짧은 문장처럼 길게 쓰는 편이 더 안전합니다.
        </p>
      </div>
      <div>
        <FieldLabel htmlFor={ids.confirm}>한 번 더</FieldLabel>
        <PasswordInput
          id={ids.confirm}
          name="confirm-password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="mt-2"
        />
      </div>
      <FormError id={ids.error} message={error} />
      <button type="submit" disabled={busy} className={cx(buttonClass("primary"), "w-full disabled:opacity-60 sm:w-auto")}>
        {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        {busy ? "저장하는 중…" : submitLabel}
      </button>
    </form>
  );
}
