/**
 * 공통 레이아웃·버튼 조각. 서버·클라이언트 어디서나 쓴다.
 */
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("mx-auto w-full max-w-page px-4 sm:px-6", className)}>{children}</div>;
}

/**
 * 헤더 오른쪽의 버튼 (테마 · 설정 · My Studio · 계정 · 휴대폰 메뉴). My Studio · 계정 · 휴대폰 메뉴는 accent(연두색) (2026-11-28 사용자 요청),
 * 테마 · 설정은 흰색 글자(fg 토큰: 어두운 테마는 흰색, 밝은 테마는 짙은 남색이라 바탕에서 보인다)다 (같은 날 사용자 요청: HEADER_ICON_PLAIN).
 * HEADER_ICON 은 아이콘만(36px 동그라미), HEADER_PILL 은 아이콘 옆에 글자(즐겨찾기 개수, 표시 이름)가 붙는 알약 모양이다.
 * display 는 넣지 않는다: 쓰는 쪽에서 inline-flex(또는 "hidden lg:inline-flex")를 붙인다 (hidden 과 inline-flex 가 함께 있으면 CSS 순서로 갈린다)
 */
const HEADER_BUTTON = "relative items-center justify-center rounded-full border border-line transition-colors hover:border-line-strong hover:bg-raised";
export const HEADER_ICON = `${HEADER_BUTTON} size-9 shrink-0 text-accent`;
export const HEADER_ICON_PLAIN = `${HEADER_BUTTON} size-9 shrink-0 text-fg`;
export const HEADER_PILL = `${HEADER_BUTTON} h-9 gap-1.5 whitespace-nowrap px-3 text-sm font-semibold text-accent`;

type Variant = "primary" | "secondary" | "ghost" | "danger";

// 글자색은 한 종류에 하나만 둔다. 뒤에 text-… 를 덧붙이면 CSS 순서에 따라 지기도 한다 (ghost + text-danger 가 회색으로 보였다)
const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink hover:bg-accent-hover",
  secondary: "border border-line-strong bg-raised text-fg hover:border-fg-subtle",
  ghost: "text-fg-muted hover:bg-raised hover:text-fg",
  /** 되돌릴 수 없는 동작(지우기)의 여는 버튼. 확인 버튼은 대화상자 안의 bg-danger */
  danger: "text-danger hover:bg-danger/10",
};

export function buttonClass(variant: Variant = "primary", size: "md" | "sm" = "md"): string {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors",
    size === "md" ? "h-11 px-5 text-sm" : "h-9 px-3.5 text-sm",
    VARIANT[variant],
  );
}

/** 사이트 안 링크 */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: "md" | "sm" }) {
  return <Link {...props} className={cx(buttonClass(variant, size), className)} />;
}

/** 외부 링크: 새 탭, 출처 정보 보내지 않음 */
export function ExternalButton({
  variant,
  size,
  className,
  children,
  ...props
}: ComponentProps<"a"> & { variant?: Variant; size?: "md" | "sm" }) {
  return (
    <a {...props} target="_blank" rel="noopener noreferrer" className={cx(buttonClass(variant, size), className)}>
      {children}
      <span className="sr-only">(새 탭에서 열림)</span>
    </a>
  );
}

/**
 * 현재 위치 (Library › 영상 처럼). 마지막 칸이 이 페이지다. href 가 없는 칸은 글자만
 */
export function Breadcrumb({ items, className }: { items: readonly { label: string; href?: string }[]; className?: string }) {
  return (
    <nav aria-label="현재 위치" className={cx("text-sm text-fg-subtle", className)}>
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`} className="flex items-center gap-1.5">
              {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5" />}
              {last ? (
                <span aria-current="page" className="text-fg-muted">
                  {item.label}
                </span>
              ) : item.href ? (
                <Link href={item.href} className="hover:text-fg">
                  {item.label}
                </Link>
              ) : (
                item.label
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * 페이지 머리글.
 * - actions: 머리글 맨 아래(가로줄 위)의 버튼 줄. 있으면 아래 여백을 조금 줄인다 (버튼이 가로줄에서 너무 떠 보이지 않게)
 * - location: 제목 위의 현재 위치 (Breadcrumb). 있으면 위 여백을 줄인다
 * - tabs: 머리글 아래 가로줄에 붙는 탭 메뉴 (Library 묶음의 탭, components/story-header)
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  location,
  tabs,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  location?: ReactNode;
  tabs?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="hero-glow border-b border-line">
      <Container
        className={cx(
          location ? "pt-8 sm:pt-12" : "pt-14 sm:pt-20",
          tabs ? "pb-8 sm:pb-10" : actions ? "pb-10 sm:pb-14" : "pb-14 sm:pb-20",
        )}
      >
        {location && <div className="mb-8 sm:mb-10">{location}</div>}
        {eyebrow && <p className="mb-3 text-sm font-semibold tracking-wide text-accent">{eyebrow}</p>}
        <h1 className="text-3xl font-bold tracking-tight text-fg sm:text-5xl">{title}</h1>
        {description && <p className="mt-4 max-w-2xl text-base leading-relaxed text-fg-muted sm:text-lg">{description}</p>}
        {children}
        {actions && <div className="mt-6 flex flex-wrap gap-2">{actions}</div>}
      </Container>
      {tabs && <Container>{tabs}</Container>}
    </header>
  );
}

export function SectionHeading({ id, title, description, action }: { id: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 id={id} className="text-xl font-bold tracking-tight text-fg sm:text-2xl">
          {title}
        </h2>
        {description && <p className="mt-2 text-sm text-fg-muted sm:text-base">{description}</p>}
      </div>
      {action}
    </div>
  );
}
