"use client";

import { ArrowUpRight, ChevronDown, Lightbulb, LoaderCircle, PenLine, RefreshCw, Star, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";

import { formatBytes } from "@/lib/format";
import { useHandFont } from "@/lib/handwriting-font";
import { randomSeed } from "@/lib/handwriting-jitter";
import { coverageOf, coverageText, fontFormatOf, missingChars, readCmap } from "@/lib/sfnt-cmap";
import { setRemote } from "@/lib/store";
import { FONT_ACCEPT, FONT_LIST_KEY, POST_NEW_HREF, type PostMeta, type StoryFont, handDraft, postApi, usableFonts } from "@/lib/story-post";

import { Field } from "../showroom/showroom-submit";
import { Pill, dialogClass, inputClass, panelClass } from "../store/store-ui";
import { ExternalButton, buttonClass, cx } from "../ui";
import { HandImage } from "./hand-image";
import { HandText } from "./hand-text";
import { StyleFields, type StyleValue, type WritingData, WriterGate, handStyleOf } from "./post-ui";

/** 서체 미리 보기에 쓰는 문장 (한글 자음을 고루 담은 문장 + 숫자·영문) */
const SAMPLE = "다람쥐 헌 쳇바퀴에 타고파.\n0123456789 Hello, JohnnyStudio!";

const saveFonts = (fonts: StoryFont[]) => setRemote(FONT_LIST_KEY, { fonts });

/** 고른 파일이 받을 수 있는 글꼴인지 본다. 맞으면 글자 범위(읽을 수 있을 때)와 함께 돌려준다 */
async function checkFontFile(file: File, meta: PostMeta): Promise<{ ok: true; cmap: Set<number> | null } | { ok: false; message: string }> {
  const extensions = meta.font_extensions.join(" ");
  if (!meta.font_extensions.some((ext) => file.name.toLowerCase().endsWith(ext))) return { ok: false, message: `글꼴 파일(${extensions})을 골라 주세요.` };
  if (file.size > meta.font_max_bytes) return { ok: false, message: `글꼴 파일은 ${formatBytes(meta.font_max_bytes)}까지 올릴 수 있습니다.` };
  const buffer = await file.arrayBuffer();
  if (!fontFormatOf(buffer)) return { ok: false, message: `글꼴 파일이 아닙니다. ${extensions} 파일을 올려 주세요 (글꼴 모음 .ttc 와 .woff 는 받지 않습니다).` };
  return { ok: true, cmap: readCmap(buffer) };
}

/** 글꼴 파일을 올리고, 읽을 수 있으면 글자 범위 요약도 저장한다 */
async function uploadFontFile(code: string, file: File, cmap: Set<number> | null) {
  const up = await postApi.uploadFont(code, file);
  if (!up.ok || !cmap) return up;
  const covered = await postApi.editFont(code, { coverage: coverageOf(cmap) });
  return covered.ok ? covered : up;
}

/**
 * 손글씨 글꼴을 만드는 바깥 도구 (ADR-0024: 글꼴 파일은 사이트 밖에서 만들어 올린다).
 * 링크만 건다 (새 탭). 이 사이트가 그곳에서 무엇을 불러오지는 않는다
 */
const FONT_TOOL = { name: "폰트공방", href: "https://my-only-font.vercel.app/" };

/** 만드는 순서. 2~6 은 폰트공방 첫 화면의 다섯 단계(고르기·쓰기·찍기·다듬기·완성)를 따른다 (2026-12-04 에 본 화면) */
const FONT_STEPS: readonly (readonly [string, string])[] = [
  ["열기", "휴대폰으로 폰트공방을 열고 ‘폰트 만들기 시작’을 누릅니다."],
  ["고르기", "빠른 모드 또는 일반 모드를 고릅니다. 빠른 모드는 템플릿 한 장에 한글 90자를 씁니다. 처음에는 빠른 모드로 내 글씨처럼 나오는지 먼저 보세요."],
  ["쓰기", "템플릿을 인쇄해 칸 위 글자를 평소 글씨로 따라 씁니다. 번지지 않는 검은 펜으로, 칸 테두리에 닿지 않게 쓰면 잘 잘립니다."],
  ["찍기", "네 모서리 마커가 모두 보이게 휴대폰으로 찍습니다. 밝은 곳에서 종이를 평평하게 펴고 그림자 없이 찍으세요."],
  ["다듬기", "잘못 잘린 칸과 자모만 고칩니다."],
  ["완성", "문장으로 확인하고 TTF 파일을 내려받습니다."],
  ["올리기", "이 화면의 ‘서체 올리기’에 서체 이름을 쓰고 내려받은 TTF 파일을 올립니다."],
];

/** Tip: 손글씨 글꼴 만드는 방법 (폰트공방 링크와 순서). 처음에는 접혀 있고, 누르면 펼쳐진다 */
function FontGuide() {
  return (
    <details className="group rounded-card border border-line bg-surface px-6 py-5 open:border-line-strong">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-semibold text-fg [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center gap-2">
          <Pill>
            <Lightbulb aria-hidden="true" className="size-3.5" />
            Tip
          </Pill>
          손글씨 글꼴 만드는 방법
        </span>
        <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-4">
        <p className="text-sm leading-relaxed text-fg-muted">
          종이에 쓴 글씨를 휴대폰으로 찍어 글꼴 파일(TTF)로 만들어 주는 {FONT_TOOL.name}에서 만들 수 있습니다. 템플릿 한 장에 90자를 쓰면 한글 11,172자가 모두 들어간 글꼴이 나옵니다.
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ExternalButton href={FONT_TOOL.href} variant="secondary" size="sm">
            {FONT_TOOL.name} 열기
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </ExternalButton>
          <span className="text-sm break-all text-fg-subtle">{FONT_TOOL.href}</span>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-fg-muted">
          {FONT_STEPS.map(([name, text]) => (
            <li key={name}>
              <strong className="font-semibold text-fg">{name}</strong> · {text}
            </li>
          ))}
        </ol>
        <p className="text-xs leading-relaxed text-fg-subtle">
          {FONT_TOOL.name}은 JohnnyStudio가 만든 곳이 아닌 바깥 사이트라서 화면과 순서가 바뀔 수 있습니다. 그곳의 갤러리에 글씨체를 공개할지는 따로 정하세요 (여기에 올리는 데는 필요 없습니다). 글씨가 어색하면 고쳐서 다시 내려받은 뒤 서체의
          &lsquo;파일 바꾸기&rsquo;로 바꾸면 됩니다.
        </p>
      </div>
    </details>
  );
}

/** 새 서체: 이름 + 글꼴 파일 */
function FontAdd({ meta, fonts }: { meta: PostMeta; fonts: StoryFont[] }) {
  const ids = { name: useId(), file: useId() };
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("서체 이름을 입력해 주세요.");
    if (!file) return setError("글꼴 파일을 골라 주세요.");
    setBusy(true);
    const checked = await checkFontFile(file, meta);
    if (!checked.ok) {
      setBusy(false);
      return setError(checked.message);
    }
    const created = await postApi.createFont(name);
    if (!created.ok) {
      setBusy(false);
      return setError(created.message);
    }
    const up = await uploadFontFile(created.data.code, file, checked.cmap);
    setBusy(false);
    if (!up.ok) {
      void postApi.removeFont(created.data.code); // 파일 없는 서체를 남기지 않는다
      return setError(up.message);
    }
    saveFonts([...fonts.filter((f) => f.code !== up.data.code), up.data].sort((a, b) => Number(b.is_default) - Number(a.is_default)));
    setName("");
    setFile(null);
    if (input.current) input.current.value = "";
  }

  return (
    <form onSubmit={submit} className={cx(panelClass, "space-y-5")}>
      <h3 className="font-semibold text-fg">서체 올리기</h3>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={ids.name} label="서체 이름" hint="글 쓰는 화면에서 고를 때 보입니다 (예: 볼펜 글씨)">
          <input id={ids.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={meta.font_name_max} className={cx(inputClass, "h-11")} />
        </Field>
        <Field id={ids.file} label="글꼴 파일" hint={`${meta.font_extensions.join(" · ")}, ${formatBytes(meta.font_max_bytes)}까지. 글자 범위는 TTF·OTF 에서만 읽습니다`}>
          <input
            ref={input}
            id={ids.file}
            type="file"
            accept={FONT_ACCEPT}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-fg-muted file:mr-3 file:h-11 file:cursor-pointer file:rounded-full file:border file:border-line-strong file:bg-raised file:px-4 file:text-sm file:font-semibold file:text-fg"
          />
        </Field>
      </div>
      <p className="text-xs leading-relaxed text-fg-subtle">
        손글씨 글꼴 파일은 위 Tip &lsquo;손글씨 글꼴 만드는 방법&rsquo;처럼 손글씨를 글꼴로 만드는 도구로 만든 것을 올립니다. 올린 글꼴은 공개한 글과 함께 누구나 내려받을 수 있으니, 서명처럼 흉내 내면 안 되는 글씨는 넣지 마세요.
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={cx(buttonClass("primary"), "disabled:opacity-60")}>
        {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Upload aria-hidden="true" className="size-4" />}
        {busy ? "올리는 중" : "서체 올리기"}
      </button>
    </form>
  );
}

function FontDeleteDialog({ font, onDone, onClose }: { font: StoryFont; onDone: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    const r = await postApi.removeFont(font.code);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    ref.current?.close();
    onDone();
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="font-delete-title" className={dialogClass}>
      <h2 id="font-delete-title" className="text-lg font-semibold">
        서체를 지울까요?
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        <strong className="font-semibold text-fg">{font.name}</strong>의 글꼴 파일이 바로 지워지고 되돌릴 수 없습니다.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus onClick={() => ref.current?.close()} className={buttonClass("secondary")}>
          취소
        </button>
        <button type="button" disabled={busy} onClick={run} className={cx(buttonClass("primary"), "bg-danger text-danger-ink hover:bg-danger/90 disabled:opacity-60")}>
          {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          지우기
        </button>
      </div>
    </dialog>
  );
}

/** 서체 하나: 미리 보기 · 파일 정보 · 글자 범위 · 기본으로 · 파일 바꾸기 · 지우기 */
function FontCard({ font, meta, fonts }: { font: StoryFont; meta: PostMeta; fonts: StoryFont[] }) {
  const fileId = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const replace = (next: StoryFont) => saveFonts(fonts.map((f) => (f.code === next.code ? next : next.is_default ? { ...f, is_default: false } : f)));

  async function makeDefault() {
    setBusy("default");
    setError(null);
    const r = await postApi.editFont(font.code, { is_default: true });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    replace(r.data);
  }

  async function swapFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("file");
    setError(null);
    const checked = await checkFontFile(file, meta);
    if (!checked.ok) {
      setBusy(null);
      return setError(checked.message);
    }
    const r = await uploadFontFile(font.code, file, checked.cmap);
    setBusy(null);
    if (!r.ok) return setError(r.message);
    replace(r.data);
  }

  return (
    <li className={cx(panelClass, "space-y-4")}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-fg">{font.name}</h3>
        {font.is_default && <Pill tone="ok">기본 서체</Pill>}
        <span className="text-sm text-fg-subtle">글 {font.posts}편</span>
      </div>
      <HandText text={SAMPLE} styleOf={{ font, paper: "plain", text_size: "s", jitter: 0, seed: 0 }} />
      <p className="text-sm leading-relaxed text-fg-muted">
        {font.file ? (
          <>
            <span className="break-all">{font.file.name}</span> · {formatBytes(font.file.size)} · {font.format?.toUpperCase()}
            <br />
            {font.coverage ? coverageText(font.coverage) : "글자 범위를 읽지 못했습니다 (WOFF2 는 읽지 않습니다). 글을 쓸 때 없는 글자를 알려 드리지 못합니다."}
          </>
        ) : (
          "글꼴 파일이 없습니다."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {!font.is_default && font.url && (
          <button type="button" onClick={makeDefault} disabled={busy !== null} className={cx(buttonClass("secondary", "sm"), "disabled:opacity-60")}>
            {busy === "default" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Star aria-hidden="true" className="size-4" />}
            기본으로
          </button>
        )}
        <label htmlFor={fileId} className={cx(buttonClass("secondary", "sm"), "cursor-pointer focus-within:outline-2 focus-within:outline-accent", busy !== null && "opacity-60")}>
          {busy === "file" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4" />}
          파일 바꾸기
          <input id={fileId} type="file" accept={FONT_ACCEPT} onChange={swapFile} disabled={busy !== null} className="sr-only" />
        </label>
        <button type="button" onClick={() => setDeleting(true)} disabled={font.posts > 0} title={font.posts > 0 ? "이 서체를 쓰는 글이 있어 지울 수 없습니다" : undefined} className={cx(buttonClass("danger", "sm"), "disabled:opacity-50")}>
          <Trash2 aria-hidden="true" className="size-4" />
          지우기
        </button>
      </div>
      {font.posts > 0 && <p className="text-xs text-fg-subtle">이 서체를 쓰는 글이 있어 지울 수 없습니다. 파일을 바꾸면 그 글들도 새 글꼴로 보입니다.</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {deleting && (
        <FontDeleteDialog
          font={font}
          onClose={() => setDeleting(false)}
          onDone={() => {
            // 기본 서체를 지우면 다른 서체가 기본이 된다 (API 가 정한다): 목록을 다시 읽는다
            void postApi.fonts().then((r) => saveFonts(r.ok ? r.data.fonts : fonts.filter((f) => f.code !== font.code)));
          }}
        />
      )}
    </li>
  );
}

/** 변환해 보기: 글 → 손글씨 그림(PNG). 저장하지 않는다. 마음에 들면 '글 쓰기'로 가져간다 */
function Converter({ meta, fonts }: { meta: PostMeta; fonts: StoryFont[] }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [style, setStyle] = useState<StyleValue>(() => ({ font: fonts[0]?.code ?? "", paper: "lined", text_size: "m", jitter: 1, seed: randomSeed() }));
  // 서체를 지워 고른 것이 없어졌으면 첫 서체로
  const chosen = fonts.some((f) => f.code === style.font) ? style : { ...style, font: fonts[0]?.code ?? "" };
  const styleOf = handStyleOf(chosen, fonts);
  const hand = useHandFont(styleOf.font);
  const missing = hand?.cmap ? missingChars(text, hand.cmap) : [];

  return (
    <div className="space-y-6">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold text-fg">
          바꿔 볼 글
        </label>
        <textarea
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={meta.body_max}
          rows={6}
          className={cx(inputClass, "mt-2 py-3 leading-relaxed")}
          placeholder="여기에 글을 쓰면 아래에 손글씨 그림으로 보입니다."
        />
        <p className="mt-1 text-right text-xs tabular-nums text-fg-subtle">
          {text.length.toLocaleString()}/{meta.body_max.toLocaleString()}
        </p>
        {missing.length > 0 && (
          <p role="status" className="mt-2 text-sm leading-relaxed text-fg-muted">
            이 서체에 없는 글자가 있습니다 (그 글자는 보통 글씨로 그려집니다): <span className="font-semibold text-fg">{missing.join(" ")}</span>
          </p>
        )}
      </div>
      <StyleFields meta={meta} fonts={fonts} value={chosen} onChange={(patch) => setStyle({ ...chosen, ...patch })} />
      {text.trim() ? (
        <>
          <HandImage text={text} title={text.trim().split("\n")[0] ?? ""} styleOf={styleOf} hand={hand} />
          <button
            type="button"
            onClick={() => {
              handDraft({ body: text, font: chosen.font, paper: chosen.paper, text_size: chosen.text_size, jitter: chosen.jitter });
              router.push(POST_NEW_HREF);
            }}
            className={buttonClass("primary")}
          >
            <PenLine aria-hidden="true" className="size-4" />이 글로 글 쓰기
          </button>
        </>
      ) : (
        <p className="rounded-card border border-dashed border-line-strong px-5 py-8 text-center text-sm text-fg-subtle">글을 쓰면 여기에 손글씨 그림이 보입니다.</p>
      )}
    </div>
  );
}

function Studio({ meta, fonts }: WritingData) {
  const usable = usableFonts(fonts);
  return (
    <div className="space-y-14">
      <section aria-labelledby="hand-fonts" className="space-y-5">
        <div>
          <h2 id="hand-fonts" className="text-xl font-semibold text-fg">
            서체
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">손글씨로 만든 글꼴 파일 하나가 서체 하나입니다. 글은 고른 서체의 글꼴로 보이고, 서체에 없는 글자만 보통 글씨로 보입니다.</p>
        </div>
        <FontGuide />
        {fonts.length > 0 && (
          <ul className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {fonts.map((f) => (
              <FontCard key={f.code} font={f} meta={meta} fonts={fonts} />
            ))}
          </ul>
        )}
        <FontAdd meta={meta} fonts={fonts} />
      </section>

      <section aria-labelledby="hand-convert" className="space-y-5">
        <div>
          <h2 id="hand-convert" className="text-xl font-semibold text-fg">
            변환해 보기
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">글을 손글씨 그림(PNG)으로 바꿔 내려받습니다. 이 브라우저 안에서 그리며 서버에 저장하지 않습니다.</p>
        </div>
        {usable.length > 0 ? <Converter meta={meta} fonts={usable} /> : <p className={cx(panelClass, "text-sm text-fg-muted")}>서체를 올리면 여기에서 글을 손글씨로 바꿔 볼 수 있습니다.</p>}
      </section>
    </div>
  );
}

/** /story/article/handwriting/: 내 손글씨 (운영자) */
export function HandwritingStudio() {
  return <WriterGate next="/story/article/handwriting/">{(data) => <Studio {...data} />}</WriterGate>;
}
