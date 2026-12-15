"use client";

import { CheckCircle2, FileUp, LoaderCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type DragEvent, type FormEvent, type ReactNode, useEffect, useId, useState } from "react";

import { loginHref, useSession } from "@/lib/auth";
import { useIsClient } from "@/lib/bookmarks";
import { formatBytes, todayLocal } from "@/lib/format";
import {
  ARCH_LABELS,
  type Analysis,
  type StoreApp,
  type StoreMe,
  type StoreMeta,
  appHref,
  loadRemote,
  parseAppCode,
  platformOf,
  setRemote,
  storeApi,
  storeListingApi,
  useRemote,
} from "@/lib/store";
import { LISTING_LIMITS, emptyPage, listingEditHref } from "@/lib/listing";
import { type ListingDraft, dateField, installField, newDraft, saveListing } from "@/lib/listing-draft";
import {
  ARCH_HINTS,
  DEFAULT_PLATFORM,
  PLATFORM_ARCHES,
  STORE_PLATFORMS,
  type StorePlatform,
  acceptAttr,
  acceptsFile,
  parsePlatform,
  platformInfo,
} from "@/lib/store-platforms";
import { useLocationSearch } from "@/lib/use-location-search";

import { ListingEditor, importListing } from "../listing/listing-editor";
import { ListingKit, ListingKitPreview } from "../listing/listing-kit";
import { ButtonLink, buttonClass, cx } from "../ui";
import { AppIcon, ErrorBox, Loading, inputClass, panelClass } from "./store-ui";

/** 아키텍처 고르기 (플랫폼마다 선택지가 다르다. 분석한 값이 목록에 없으면 그것도 넣는다) */
function ArchSelect({ id, platform, value, onChange, name }: { id: string; platform: StorePlatform; value?: string; onChange?: (v: string) => void; name?: string }) {
  const options = PLATFORM_ARCHES[platform];
  const all = value && !options.includes(value) ? [...options, value] : options;
  return (
    <select
      id={id}
      name={name}
      {...(onChange ? { value, onChange: (e) => onChange(e.target.value) } : { defaultValue: value })}
      className={cx(inputClass, "h-12")}
    >
      {all.map((v) => (
        <option key={v} value={v}>
          {ARCH_LABELS[v] ?? v}
        </option>
      ))}
    </select>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-fg">
        {label}
      </label>
      <div className="mt-2">{children}</div>
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

/** 처음 올리기 전: 표시 이름, Store·Showroom 이용약관 동의, 만 14세 확인 (Showroom 등록 화면도 쓴다) */
export function PublisherForm({ me }: { me: StoreMe }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { name: useId(), terms: useId(), age: useId() };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await storeApi.setPublisher({
      display_name: String(form.get("display_name") ?? ""),
      agree_terms: form.get("agree_terms") === "on",
      age_14: form.get("age_14") === "on",
    });
    setBusy(false);
    if (r.ok) setRemote<StoreMe>("me", { ...me, publisher: r.data.publisher });
    else setError(r.message);
  }

  return (
    <form onSubmit={submit} className={cx(panelClass, "space-y-5")}>
      <div>
        {/* terms_version 이 빈 값이면 표시 이름만 정한 회원이다 (가입할 때, ADR-0033): 약관에 동의한 적이 없다 */}
        <h2 className="text-lg font-semibold text-fg">{me.publisher?.terms_version ? "바뀐 이용약관 확인" : "올리기 전에"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          {me.publisher?.terms_version
            ? "Store·Showroom 이용약관이 바뀌었습니다. 확인하고 다시 동의해 주세요."
            : "앱·서비스 화면에 보일 표시 이름을 정하고 Store·Showroom 이용약관에 동의해 주세요. 이메일 주소는 다른 사람에게 보이지 않습니다."}
        </p>
      </div>
      <Field id={ids.name} label="표시 이름" hint="2~30자. 앱 화면에 '올린 사람'으로 보입니다. 운영자로 오해할 수 있는 이름은 쓸 수 없습니다.">
        <input id={ids.name} name="display_name" required minLength={2} maxLength={30} defaultValue={me.publisher?.display_name ?? ""} className={cx(inputClass, "h-12")} />
      </Field>
      <div className="space-y-3 text-sm text-fg">
        <label htmlFor={ids.terms} className="flex items-start gap-3">
          <input id={ids.terms} name="agree_terms" type="checkbox" required className="mt-1 size-4 accent-accent" />
          <span>
            <Link href="/store/terms/" target="_blank" className="underline underline-offset-4">
              Store·Showroom 이용약관
            </Link>
            에 동의합니다. 악성코드·피싱이나 다른 사람의 권리를 침해하는 프로그램·서비스는 올리지 않습니다.
          </span>
        </label>
        <label htmlFor={ids.age} className="flex items-start gap-3">
          <input id={ids.age} name="age_14" type="checkbox" required className="mt-1 size-4 accent-accent" />
          <span>만 14세 이상입니다.</span>
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
        {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        동의하고 계속하기
      </button>
    </form>
  );
}

/** 설치 파일 분석 결과 (아이콘·형식·아키텍처·서명·패키지 이름·최소 환경·SHA-256·경고) */
function AnalysisPanel({ a }: { a: Analysis }) {
  const platform = a.platform ?? DEFAULT_PLATFORM;
  const signature = a.signed_known === false ? "서명 확인 안 함" : a.signed ? (platform === "android" ? "APK 서명 포함" : "코드 서명 포함") : "코드 서명 없음";
  return (
    <section aria-label="파일 분석 결과" className={panelClass}>
      <div className="flex items-start gap-4">
        {a.icon ? (
          <img src={a.icon} alt="파일에서 찾은 아이콘" width={256} height={256} className="size-16 shrink-0 rounded-2xl bg-raised" />
        ) : (
          <AppIcon code="none" hasIcon={false} name="" className="size-16 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="break-all font-semibold text-fg">{a.file_name}</p>
          <p className="mt-1 text-sm text-fg-subtle">
            {[platformInfo(platform).short, formatBytes(a.size), a.file_type.toUpperCase(), ARCH_LABELS[a.arch] ?? a.arch, signature, a.min_os].filter(Boolean).join("  ·  ")}
          </p>
          {a.bundle_id && <p className="mt-1 break-all font-mono text-xs text-fg-subtle">패키지 {a.bundle_id}</p>}
          <p className="mt-2 break-all font-mono text-xs text-fg-subtle">SHA-256 {a.sha256}</p>
        </div>
      </div>
      {a.warnings.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-amber-300 light:text-amber-800">
          {a.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 버전 칸 아래 안내: 올린 파일에서 읽은 버전이 칸에 들어 있다는 것을 알린다 (읽지 못했으면 직접 적는다) */
const versionHint = (a: Analysis) => (a.suggested.version ? `올린 파일에서 읽은 버전: ${a.suggested.version}` : "파일에서 버전을 읽지 못했습니다. 직접 적어 주세요 (예: 1.2.0)");

/**
 * 새 앱: 분석 결과 → AI 키트(프롬프트 복사·소개 자료 불러오기) → 소개 자료 편집 → 버전 → 검토 요청 (ADR-0013).
 * 앱을 만든 뒤 아이콘·그림·소개 자료를 이어서 올린다. 그림 하나가 실패해도 앱은 접수된다.
 */
function NewAppForm({
  analysis: a,
  platform,
  meta,
  onDone,
  onCancel,
}: {
  analysis: Analysis;
  platform: StorePlatform;
  meta: StoreMeta;
  onDone: (app: StoreApp, failed: string[]) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ListingDraft>(() =>
    newDraft(
      // 날짜의 처음 값은 올리는 오늘이다 (ADR-0034). 예전에 만든 앱이면 '기본 정보'의 날짜 칸에서 바꾼다
      { name: a.suggested.name, summary: a.suggested.summary, version: a.suggested.version, category: "utility" in meta.categories ? "utility" : Object.keys(meta.categories)[0], date: todayLocal() },
      { ...emptyPage(), developer: a.company_name.slice(0, LISTING_LIMITS.developer), copyright: a.legal_copyright.slice(0, LISTING_LIMITS.copyright) },
    ),
  );
  const [arch, setArch] = useState(a.arch);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ids = { version: useId(), arch: useId(), notes: useId() };
  const msCategories = meta.listing.ms_categories;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy("앱을 접수하는 중");
    const r = await storeApi.createApp({
      upload_id: a.upload_id,
      platform,
      name: draft.name,
      summary: draft.summary,
      description: draft.description,
      category: draft.category,
      version: draft.version,
      notes: draft.notes,
      arch,
      ...dateField(draft),
      ...installField(draft, platform),
    });
    if (!r.ok) {
      setBusy(null);
      return setError(r.message);
    }
    const s = await saveListing(storeListingApi, r.data.code, draft, setBusy);
    const failed = s.ok ? s.failed : [...s.failed, `소개 자료: ${s.message}`];
    const fresh = await storeApi.app(r.data.code);
    setBusy(null);
    const app = fresh.ok ? fresh.data : r.data;
    setRemote(`app:${app.code}`, app);
    onDone(app, failed);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <AnalysisPanel a={a} />
      <ListingKit
        kind="store"
        platform={platform}
        categories={meta.categories}
        msCategories={msCategories}
        onImport={async (imp) => {
          // 버전은 올린 파일에서 읽은 값이 먼저다: 소개 자료의 version 이 덮어쓰지 않는다
          const r = await importListing(draft, imp, meta.categories, msCategories, a.suggested.version);
          setDraft(r.draft);
          return r.notes;
        }}
      />
      <ListingEditor kind="store" platform={platform} draft={draft} onChange={setDraft} categories={meta.categories} msCategories={msCategories} iconSrc={a.icon} releaseNotes />
      <fieldset className={cx(panelClass, "space-y-5")}>
        <legend className="sr-only">버전</legend>
        <p aria-hidden="true" className="text-base font-semibold text-fg">
          버전
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id={ids.version} label="버전" hint={versionHint(a)}>
            <input id={ids.version} required maxLength={40} value={draft.version} onChange={(e) => setDraft({ ...draft, version: e.target.value })} className={cx(inputClass, "h-12 font-mono")} />
          </Field>
          <Field id={ids.arch} label="아키텍처" hint={ARCH_HINTS[platform]}>
            <ArchSelect id={ids.arch} platform={platform} value={arch} onChange={setArch} />
          </Field>
        </div>
        <Field id={ids.notes} label="바뀐 점 (선택)" hint={`${LISTING_LIMITS.notes}자까지${platform === "windows" ? " (Microsoft Store 의 '이번 버전의 새로운 기능'과 같은 한도)" : ""}`}>
          <textarea id={ids.notes} maxLength={LISTING_LIMITS.notes} rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className={cx(inputClass, "py-3")} />
        </Field>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy !== null} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {busy ?? "검토 요청하기"}
        </button>
        <button type="button" disabled={busy !== null} onClick={onCancel} className={buttonClass("ghost")}>
          취소하고 파일 지우기
        </button>
      </div>
    </form>
  );
}

type Phase = { step: "pick"; error?: string } | { step: "uploading"; name: string; ratio: number } | { step: "form"; analysis: Analysis } | { step: "done"; app: StoreApp; failed: string[] };

/** 새 앱의 플랫폼 고르기 (Store ▾ 의 하위 메뉴와 같은 넷). 고른 값은 주소(?platform=)에 남는다 */
function PlatformPicker({ value, onChange }: { value: StorePlatform; onChange: (p: StorePlatform) => void }) {
  return (
    <fieldset className={panelClass}>
      <legend className="sr-only">어떤 앱을 올리나요</legend>
      <p aria-hidden="true" className="text-sm font-semibold text-fg">
        어떤 앱을 올리나요
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STORE_PLATFORMS.map((p) => (
          <label
            key={p.slug}
            className={cx(
              "flex h-12 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
              value === p.slug ? "border-accent bg-accent/10 text-fg" : "border-line text-fg-muted hover:border-line-strong hover:text-fg",
            )}
          >
            <input type="radio" name="platform" value={p.slug} checked={value === p.slug} onChange={() => onChange(p.slug)} className="sr-only" />
            {p.label}
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-fg-subtle">{platformInfo(value).formats}</p>
    </fieldset>
  );
}

function Uploader({ me, meta, target, platform, onPlatform }: { me: StoreMe; meta: StoreMeta; target: StoreApp | null; platform: StorePlatform; onPlatform: (p: StorePlatform) => void }) {
  const [phase, setPhase] = useState<Phase>({ step: "pick" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const ids = { file: useId(), version: useId(), notes: useId(), arch: useId() };
  const { limits, usage } = me;
  const info = platformInfo(platform);

  async function start(file: File) {
    if (!acceptsFile(platform, file.name)) return setPhase({ step: "pick", error: `${info.label}으로 올릴 수 있는 형식은 ${info.extensions.join(" ")} 입니다.` });
    if (file.size > limits.file_max_bytes) return setPhase({ step: "pick", error: `파일이 너무 큽니다. ${formatBytes(limits.file_max_bytes)}까지 올릴 수 있습니다.` });
    if (file.size === 0) return setPhase({ step: "pick", error: "빈 파일입니다." });
    setPhase({ step: "uploading", name: file.name, ratio: 0 });
    const r = await storeApi.upload(file, platform, (ratio) => setPhase({ step: "uploading", name: file.name, ratio }));
    if (r.ok) setPhase({ step: "form", analysis: r.data });
    else setPhase({ step: "pick", error: r.message });
    void loadRemote("me", storeApi.me);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void start(file);
  }

  async function submit(e: FormEvent<HTMLFormElement>, analysis: Analysis) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    setSaving(true);
    setError(null);
    if (!target) return;
    const release = { upload_id: analysis.upload_id, version: text("version"), notes: text("notes"), arch: text("arch") };
    const r = await storeApi.addRelease(target.code, release);
    setSaving(false);
    if (!r.ok) return setError(r.message);
    // 이 화면은 캐시의 viewer.owner 로 '내 앱인가'를 본다 (StoreUpload). viewer 없이 바꾸면 '접수했습니다' 대신 오류 상자가 보인다
    const app = { ...r.data, viewer: r.data.viewer ?? target.viewer };
    setRemote(`app:${app.code}`, app);
    setPhase({ step: "done", app, failed: [] });
  }

  async function cancel(analysis: Analysis) {
    await storeApi.cancelUpload(analysis.upload_id);
    setPhase({ step: "pick" });
    void loadRemote("me", storeApi.me);
  }

  if (phase.step === "done") {
    return (
      <div role="status" className={panelClass}>
        <p className="flex items-center gap-2 text-lg font-semibold text-fg">
          <CheckCircle2 aria-hidden="true" className="size-5 text-accent" />
          접수했습니다
        </p>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          운영자가 검토한 뒤 공개합니다. 검토와 바이러스 검사 결과는 <Link href="/store/mine/" className="underline underline-offset-4">내 앱</Link>에서 볼 수 있습니다.
        </p>
        {phase.failed.length > 0 && (
          <ul role="alert" className="mt-3 space-y-1 text-sm text-danger">
            {phase.failed.map((f) => (
              <li key={f}>{f}</li>
            ))}
            <li className="text-fg-muted">&lsquo;소개 꾸미기&rsquo;에서 다시 올릴 수 있습니다.</li>
          </ul>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href={appHref(phase.app.code)}>앱 화면 보기</ButtonLink>
          <ButtonLink href={listingEditHref(phase.app.code)} variant="secondary">
            소개 꾸미기
          </ButtonLink>
          <ButtonLink href="/store/mine/" variant="secondary">
            내 앱
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (phase.step === "form" && !target) {
    const analysis = phase.analysis;
    return <NewAppForm analysis={analysis} platform={platform} meta={meta} onDone={(app, failed) => setPhase({ step: "done", app, failed })} onCancel={() => void cancel(analysis)} />;
  }

  if (phase.step === "form") {
    const a = phase.analysis;
    return (
      <form onSubmit={(e) => submit(e, a)} className="space-y-6">
        <AnalysisPanel a={a} />

        <div className={cx(panelClass, "space-y-5")}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id={ids.version} label="버전" hint={versionHint(a)}>
              <input id={ids.version} name="version" required maxLength={40} defaultValue={a.suggested.version} className={cx(inputClass, "h-12 font-mono")} />
            </Field>
            <Field id={ids.arch} label="아키텍처" hint={ARCH_HINTS[platform]}>
              <ArchSelect id={ids.arch} name="arch" platform={platform} value={a.arch} />
            </Field>
          </div>
          <Field id={ids.notes} label="바뀐 점 (선택)" hint={`${LISTING_LIMITS.notes}자까지${platform === "windows" ? " (Microsoft Store 의 '이번 버전의 새로운 기능'과 같은 한도)" : ""}`}>
            <textarea id={ids.notes} name="notes" maxLength={1500} rows={3} className={cx(inputClass, "py-3")} />
          </Field>
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={saving} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
            {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            검토 요청하기
          </button>
          <button type="button" onClick={() => void cancel(a)} className={buttonClass("ghost")}>
            취소하고 파일 지우기
          </button>
        </div>
      </form>
    );
  }

  const uploading = phase.step === "uploading";
  return (
    <div className="space-y-4">
      {!target && !uploading && (
        <PlatformPicker
          value={platform}
          onChange={(p) => {
            setPhase({ step: "pick" }); // 다른 플랫폼의 형식 오류 문구를 지운다
            onPlatform(p);
          }}
        />
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx(
          "rounded-card border-2 border-dashed px-6 py-14 text-center transition-colors",
          dragging ? "border-accent bg-accent/5" : "border-line-strong bg-surface",
        )}
      >
        {uploading ? (
          <div aria-live="polite">
            <p className="font-semibold text-fg">{phase.ratio < 1 ? "올리는 중" : "파일을 분석하는 중"}</p>
            <p className="mt-1 break-all text-sm text-fg-muted">{phase.name}</p>
            <div className="mx-auto mt-5 h-2 max-w-sm overflow-hidden rounded-full bg-raised">
              <progress value={Math.round(phase.ratio * 100)} max={100} className="sr-only">
                {Math.round(phase.ratio * 100)}%
              </progress>
              <div aria-hidden="true" className={cx("h-full rounded-full bg-accent transition-[width]", PROGRESS[Math.min(10, Math.floor(phase.ratio * 10))])} />
            </div>
            <p className="mt-2 text-xs tabular-nums text-fg-subtle">{Math.round(phase.ratio * 100)}%</p>
          </div>
        ) : (
          <>
            <FileUp aria-hidden="true" className="mx-auto size-8 text-fg-subtle" />
            <p className="mt-3 font-semibold text-fg">{target ? `${target.name}의 새 버전 파일을 여기에 놓으세요` : `${info.label} 파일을 여기에 놓으세요`}</p>
            <p className="mt-1 text-sm text-fg-muted">
              {info.extensions.join(" ")} · {formatBytes(limits.file_max_bytes)}까지
            </p>
            <label htmlFor={ids.file} className={cx(buttonClass("secondary"), "mt-5 cursor-pointer focus-within:outline-2 focus-within:outline-accent")}>
              파일 고르기
              <input
                id={ids.file}
                type="file"
                accept={acceptAttr(platform)}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void start(file);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="mt-4 text-xs text-fg-subtle">파일을 놓으면 이름·버전·아키텍처·아이콘을 읽어 양식을 채웁니다 (형식에 따라 일부만 읽습니다).</p>
          </>
        )}
      </div>
      {phase.step === "pick" && phase.error && (
        <p role="alert" className="text-sm text-danger">
          {phase.error}
        </p>
      )}
      <p className="text-xs text-fg-subtle">
        올려 둔 파일 {formatBytes(usage.bytes_used)}
        {limits.user_quota_bytes !== null && ` / ${formatBytes(limits.user_quota_bytes)}`} · 24시간 동안 {usage.uploads_24h}
        {limits.daily_uploads !== null && ` / ${limits.daily_uploads}`}번
        {(limits.user_quota_bytes === null || limits.daily_uploads === null) && " · 운영자는 합계·횟수 한도가 없습니다"}
      </p>
      {/* 새 앱: 파일을 올리기 전에도 AI 프롬프트·양식을 볼 수 있다. 고른 플랫폼에 맞춘 것이다 (새 버전에는 소개 자료 칸이 없다) */}
      {!target && !uploading && <ListingKitPreview kind="store" platform={platform} categories={meta.categories} msCategories={meta.listing.ms_categories} />}
    </div>
  );
}

// 진행 막대 너비 (인라인 style 을 쓰지 않는다: CSP style-src 'self')
const PROGRESS = ["w-0", "w-1/10", "w-2/10", "w-3/10", "w-4/10", "w-5/10", "w-6/10", "w-7/10", "w-8/10", "w-9/10", "w-full"];

/** /store/new/?platform=android (새 앱, 플랫폼을 고른 채로) · /store/new/?app=코드 (새 버전: 그 앱의 플랫폼) */
export function StoreUpload() {
  const session = useSession();
  const isClient = useIsClient();
  const [search, setSearch] = useLocationSearch();
  const params = new URLSearchParams(search);
  const targetCode = parseAppCode(params.get("app"));
  const chosen = parsePlatform(params.get("platform")) ?? DEFAULT_PLATFORM;
  const signedIn = session.status === "signed-in";
  const me = useRemote<StoreMe>(signedIn ? "me" : null);
  const meta = useRemote<StoreMeta>("meta");
  const target = useRemote<StoreApp>(signedIn && targetCode ? `app:${targetCode}` : null);

  useEffect(() => {
    void loadRemote("meta", storeApi.meta);
  }, []);
  useEffect(() => {
    if (signedIn) void loadRemote("me", storeApi.me);
  }, [signedIn]);
  useEffect(() => {
    if (signedIn && targetCode) void loadRemote(`app:${targetCode}`, () => storeApi.app(targetCode));
  }, [signedIn, targetCode]);

  if (!isClient || session.status === "loading") return <Loading>로그인 상태를 확인하는 중입니다…</Loading>;
  if (session.status === "unavailable") return <ErrorBox error={{ ok: false, status: 0, code: "unavailable", message: "회원 서버에 연결할 수 없습니다. 잠시 뒤 다시 시도해 주세요." }} />;
  if (session.status === "signed-out") {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">로그인이 필요합니다</p>
        <p className="mt-2 text-sm text-fg-muted">앱을 올리려면 로그인하세요. 처음이면 이메일 인증으로 가입합니다.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href={loginHref(`/store/new/${search}`)}>로그인</ButtonLink>
          <ButtonLink href="/signup/" variant="secondary">
            가입하기
          </ButtonLink>
        </div>
      </div>
    );
  }
  if (!me || me.status === "loading" || !meta || meta.status === "loading") return <Loading />;
  if (me.status === "error") return <ErrorBox error={me.error} />;
  if (meta.status === "error") return <ErrorBox error={meta.error} />;

  const m = me.data;
  if (m.publisher?.blocked) {
    return (
      <div role="alert" className={panelClass}>
        <p className="font-semibold text-danger">이 계정은 Store에 앱을 올릴 수 없습니다</p>
        {m.publisher.blocked_reason && <p className="mt-2 text-sm text-fg-muted">사유: {m.publisher.blocked_reason}</p>}
        <p className="mt-2 text-sm text-fg-muted">이의가 있으면 운영자에게 문의해 주세요 (이용약관 제10조).</p>
      </div>
    );
  }
  if (!m.uploads_open && !m.admin) {
    return (
      <div className={panelClass}>
        <p className="font-semibold text-fg">지금은 새 앱을 받지 않습니다</p>
        <p className="mt-2 text-sm text-fg-muted">잠시 뒤 다시 확인해 주세요. 이미 공개된 앱은 그대로 내려받을 수 있습니다.</p>
      </div>
    );
  }
  if (!m.publisher || !m.publisher.terms_current) return <PublisherForm me={m} />;

  if (targetCode) {
    if (!target || target.status === "loading") return <Loading />;
    if (target.status === "error") return <ErrorBox error={target.error} title="새 버전을 올릴 앱을 찾지 못했습니다" />;
    if (!target.data.viewer?.owner) return <ErrorBox error={{ ok: false, status: 403, code: "not_owner", message: "내가 올린 앱에만 새 버전을 올릴 수 있습니다." }} />;
  }
  const app = targetCode && target?.status === "ready" ? target.data : null;
  return <Uploader me={m} meta={meta.data} target={app} platform={app ? platformOf(app) : chosen} onPlatform={(p) => setSearch(`?platform=${p}`)} />;
}
