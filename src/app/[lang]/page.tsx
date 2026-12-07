import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { HeroBackdrop } from "@/components/landing/HeroBackdrop";
import { IconAgent, IconConnect, IconJson } from "@/components/landing/HubIcons";
import { InteractiveSkillGrid } from "@/components/landing/InteractiveSkillGrid";
import { SourceBanner } from "@/components/SourceBanner";
import { getDictionary, isLocale, defaultLocale, localePath, type Locale } from "@/i18n";
import { listSkillCards } from "@/lib/skills/store";

async function CardSection({
  lang,
  searchParams,
}: {
  lang: Locale;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  await connection();
  const dict = getDictionary(lang);
  const qRaw = (await searchParams).q;
  const query = typeof qRaw === "string" ? qRaw.trim().slice(0, 120) : undefined;
  const { source, skills } = await listSkillCards(query);
  return (
    <div className="flex flex-col gap-4">
      <SourceBanner source={source} t={dict.source} />
      <InteractiveSkillGrid
        skills={skills}
        lang={lang}
        t={dict.card}
        detail={dict.detail}
        code={dict.code}
        empty={dict.home.empty}
        openCard={dict.home.openCard}
        chatWithAi={dict.home.chatWithAi}
      />
    </div>
  );
}

export default async function Home({ params, searchParams }: PageProps<"/[lang]">) {
  const { lang: raw } = await params;
  const lang = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang).home;
  return (
    <main className="flex w-full flex-1 flex-col">
      <section className="hero-section relative isolate overflow-hidden px-6 py-16 sm:px-10 sm:py-20">
        <HeroBackdrop />
        <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
          <div className="flex items-center gap-3 text-cyan-300/90" aria-hidden>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-400/25 bg-cyan-400/5">
              <IconAgent className="h-5 w-5" />
            </span>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-400/25 bg-cyan-400/5">
              <IconJson className="h-5 w-5" />
            </span>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-400/25 bg-cyan-400/5">
              <IconConnect className="h-5 w-5" />
            </span>
          </div>
          <h1 className="glow-heading text-center text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
            {t.heroLine1}
            <br />
            {t.heroLine2}
          </h1>
          <p className="mx-auto max-w-xl text-center text-sm text-zinc-300 sm:text-base">{t.subtitle}</p>
          <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href={localePath(lang, "/guide")}
              className="inline-flex h-11 w-full items-center justify-center rounded-md border border-zinc-500/70 bg-zinc-950/40 px-4 text-sm font-semibold text-zinc-100 backdrop-blur hover:border-cyan-300/50"
            >
              {t.ctaGuide}
            </Link>
            <Link href={localePath(lang, "/create")} className="btn-primary h-11 w-full justify-center">
              {t.ctaCreate}
            </Link>
          </div>
        </div>
      </section>

      <section id="skills" className="flex flex-col gap-5 border-t border-white/5 px-6 py-12 sm:px-10">
        <header className="mx-auto flex max-w-2xl flex-col items-center gap-2 text-center">
          <div className="flex items-center gap-2 text-cyan-300/80" aria-hidden>
            <IconJson className="h-4 w-4" />
            <IconConnect className="h-4 w-4" />
            <IconAgent className="h-4 w-4" />
          </div>
          <h2 className="text-2xl font-semibold text-zinc-50">{t.cardsTitle}</h2>
          <p className="text-sm text-zinc-400">{t.cardsBody}</p>
        </header>
        <Suspense fallback={<p className="text-center text-sm text-zinc-500">{t.loading}</p>}>
          <CardSection lang={lang} searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}
