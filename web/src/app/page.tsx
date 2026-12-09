import { ArrowRight, BookMarked, Store } from "lucide-react";
import Link from "next/link";

import { AssetGrid } from "@/components/asset-card";
import { Faq, FeaturedSpotlight, Steps } from "@/components/landing";
import { LifeLogCount, LifeLogSince, LifeLogTimeline } from "@/components/life-log-timeline";
import { LogoFull, LogoMark } from "@/components/logo-mark";
import { OfficialCount, TypeBoard } from "@/components/type-board";
import { ButtonLink, Container, SectionHeading } from "@/components/ui";
import { OfficialSnapshotProvider } from "@/components/use-official-assets";
import { getAssets, getLibrarySlugs, getOfficialSnapshot, getProfile, getTimeline, toSummary } from "@/lib/content";
import { HISTORY_NAV } from "@/lib/nav";
import { TYPE_STYLE } from "@/lib/type-style";

/** Showroom = 웹 서비스: 유형 아이콘(브라우저 화면)과 같다 */
const ShowroomIcon = TYPE_STYLE["web-app"].icon;

/**
 * 홈 = 랜딩 페이지. 처음 온 방문자가 1분 안에 알아야 할 것 (PHILOSOPHY §8): 무엇을 만드는 곳인지, 대표 작품, 바로 써 볼 수 있다는 것.
 * 무엇을 만드는 곳인지 → 대표 작품 → 어떻게 쓰는지 → 최근 기록 → 자주 묻는 질문 → 다음 행동 (여섯 구역).
 * '일하는 원칙'과 '함께 일하는 방식'은 About·Work with me 와 같은 내용이라 홈에서 뺐다 (2026-12-05 사이트 검토: 홈이 여덟 구역으로 길었다).
 * 문구는 content/profile.yaml (landing). 작품 수(공개 작품·다루는 작품)는 Library 와 같은 목록을 센다:
 * 빌드에 실린 작품 파일 + Store·Showroom 공식 목록 (components/type-board.tsx).
 * '기록' 개수와 '최근 기록'은 myStory 페이지와 같은 목록이다: 빌드된 기록 + Store·Showroom 에만 올린 공식 앱·서비스 (components/life-log-timeline.tsx, ADR-0022).
 * 빌드할 때 읽어 둔 공개 목록(ADR-0031)을 함께 넘겨서 HTML 의 개수·기록이 처음부터 맞다. 브라우저는 그 뒤에 바뀐 것만 맞춘다.
 */
export default function HomePage() {
  const profile = getProfile();
  const { landing } = profile;
  const assets = getAssets();
  const summaries = assets.map(toSummary);
  const timeline = getTimeline();
  const linked = getLibrarySlugs();

  // 대표 작품: featured 먼저, 모자라면 최신 작품으로 3개까지 채운다
  const featured = [...assets.filter((a) => a.featured), ...assets.filter((a) => !a.featured)].slice(0, 3).map(toSummary);

  return (
    <OfficialSnapshotProvider snapshot={getOfficialSnapshot()}>
      <section aria-labelledby="hero-title" className="hero-glow relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="landing-grid pointer-events-none absolute inset-0" />
        <Container className="relative grid items-center gap-12 pb-20 pt-10 sm:pb-24 sm:pt-14 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div className="rise">
            {/* 로고 + 이름: 로고는 왼쪽, 이름은 남은 자리의 가운데(아이콘 높이의 가운데, 2026-11-26 사용자 요청). 그림 속 글자와 겹쳐 두 번 읽히지 않게 그림은 장식(alt="") */}
            {/*
              이름은 줄 폭에 맞춰 가장 크게 (컨테이너 쿼리 cqw): 글자 폭은 약 7.7em, 로고(80·112px)와 간격(16·24px)을 뺀 자리를 7.9 로 나눈다.
              줄 바꿈 없이 칸을 넘지 않고, 줄(@container)의 폭이 글자에 끌려 늘지 않는다 (예전에는 휴대폰에서 왼쪽 칸이 화면 밖으로 밀렸다)
            */}
            <div className="@container mb-8 flex items-center justify-between gap-4 sm:gap-6">
              <LogoFull alt="" className="size-20 shrink-0 sm:size-28" />
              {/* brand-wordmark: 굵은 그라데이션 글자 (globals.css), font-display: 각진 글꼴 Oxanium. 중괄호는 꾸밈이라 읽지 않는다 */}
              <p className="brand-wordmark min-w-0 flex-1 whitespace-nowrap pb-1 text-center font-display text-[length:clamp(1.375rem,calc((100cqw-6rem)/7.9),2.75rem)] font-extrabold tracking-tight sm:text-[length:clamp(2rem,calc((100cqw-8.5rem)/7.9),4.5rem)]">
                <span aria-hidden="true">{"{ "}</span>
                JohnnyStudio
                <span aria-hidden="true">{" }"}</span>
              </p>
            </div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface/60 px-3 py-1 text-xs font-medium text-fg-muted">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              {landing.eyebrow}
            </p>
            <h1 id="hero-title" className="max-w-3xl text-4xl font-bold leading-tight tracking-tight text-fg sm:text-6xl">
              {landing.greeting}
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-fg-muted sm:text-lg">{profile.intro}</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <ButtonLink href="/library/">
                Library 둘러보기
                <ArrowRight aria-hidden="true" className="size-4" />
              </ButtonLink>
              {/* 회원이 함께 올리는 곳 (ADR-0012): 앱(Store, Windows·Android·Mac·Linux: ADR-0020), 웹 서비스(Showroom) */}
              <ButtonLink href="/store/" variant="secondary">
                <Store aria-hidden="true" className="size-4" />
                Store
              </ButtonLink>
              <ButtonLink href="/showroom/" variant="secondary">
                <ShowroomIcon aria-hidden="true" className="size-4" />
                Showroom
              </ButtonLink>
            </div>
            <dl className="mt-12 flex flex-wrap gap-x-10 gap-y-4 text-sm">
              <div>
                <dt className="text-fg-subtle">공개 작품</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-fg">
                  <OfficialCount assets={summaries} />
                </dd>
              </div>
              <div>
                <dt className="text-fg-subtle">기록</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-fg">
                  <LifeLogCount items={timeline} linked={linked} />
                </dd>
              </div>
              {timeline.length > 0 && (
                <div>
                  <dt className="text-fg-subtle">since</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums text-fg">
                    <LifeLogSince items={timeline} linked={linked} />
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <div className="rise rise-delay">
            <TypeBoard assets={summaries} />
          </div>
        </Container>
      </section>

      <section aria-labelledby="featured-title" className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            id="featured-title"
            title="대표 작품"
            description="지금 가장 먼저 보여 드리고 싶은 작업입니다."
            action={
              <Link href="/library/" className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
                전체 보기 <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            }
          />
          {featured.length === 1 ? <FeaturedSpotlight asset={featured[0]!} /> : <AssetGrid assets={featured} />}
        </Container>
      </section>

      <section aria-labelledby="steps-title" className="py-16 sm:py-24">
        <Container>
          <SectionHeading id="steps-title" title="이렇게 쓰세요" description="가입하지 않아도 처음부터 끝까지 쓸 수 있습니다." />
          <Steps steps={landing.steps} />
        </Container>
      </section>

      <section aria-labelledby="log-title" className="py-16 sm:py-20">
        <Container className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <SectionHeading id="log-title" title="최근 기록" description="언제, 무엇을, 왜 만들었는지 myStory에 남깁니다." />
            <ButtonLink href={HISTORY_NAV.href} variant="secondary" size="sm">
              <BookMarked aria-hidden="true" className="size-4" />
              myStory 전체 보기
            </ButtonLink>
          </div>
          <LifeLogTimeline items={timeline} linked={linked} limit={4} />
        </Container>
      </section>

      <section aria-labelledby="faq-title" className="py-16 sm:py-20">
        <Container>
          <SectionHeading id="faq-title" title="자주 묻는 질문" />
          <Faq faq={landing.faq} />
        </Container>
      </section>

      <section aria-labelledby="closing-title" className="py-16 sm:py-24">
        <Container>
          <div className="hero-glow relative overflow-hidden rounded-card border border-line bg-surface px-8 py-14 text-center sm:px-12 sm:py-20">
            <div aria-hidden="true" className="landing-grid pointer-events-none absolute inset-0" />
            <div className="relative">
              <LogoMark className="mx-auto mb-6 h-12" />
              <h2 id="closing-title" className="text-3xl font-bold tracking-tight text-fg sm:text-4xl">
                {landing.closing.title}
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-fg-muted">{landing.closing.text}</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <ButtonLink href="/library/">
                  Library 둘러보기
                  <ArrowRight aria-hidden="true" className="size-4" />
                </ButtonLink>
                <ButtonLink href="/work/" variant="secondary">
                  함께 일하기
                </ButtonLink>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </OfficialSnapshotProvider>
  );
}
