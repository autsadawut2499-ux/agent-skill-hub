import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { SkillCard } from "@/components/SkillCard";
import { SourceBanner } from "@/components/SourceBanner";
import { getDictionary, isLocale, defaultLocale, localePath, type Locale } from "@/i18n";
import { listSkillCards } from "@/lib/skills/store";

async function CardList({ lang, searchParams }: { lang: Locale; searchParams: PageProps<"/[lang]">["searchParams"] }) {
  await connection();
  const t = getDictionary(lang);
  const q = (await searchParams).q;
  const query = typeof q === "string" ? q : undefined;
  const { source, skills } = await listSkillCards(query);
  return (
    <>
      <SourceBanner source={source} t={t.source} />
      {skills.length === 0 ? (
        <section className="rounded-xl border border-dashed border-zinc-700 p-10 text-center text-zinc-500">
          {query ? t.home.noMatch : t.home.empty}
        </section>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => (
            <SkillCard key={skill.slug} skill={skill} lang={lang} t={t.card} />
          ))}
        </section>
      )}
    </>
  );
}

const icon = { className: "h-6 w-6", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const ICONS: Record<"create" | "network" | "runtime", ReactNode> = {
  create: (
    <svg viewBox="0 0 24 24" {...icon}>
      <path d="m14 4 6 6-9.5 9.5H4.5v-6z" />
      <path d="m12 6 6 6M4 4l3 3M7 4 4 7" />
    </svg>
  ),
  network: (
    <svg viewBox="0 0 24 24" {...icon}>
      <path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 2-1 3-3 3" />
    </svg>
  ),
  runtime: (
    <svg viewBox="0 0 24 24" {...icon}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 9h18M7 6.5h.01M10 6.5h.01M8 13l2.5 2L8 17M13 17h3" />
    </svg>
  ),
};

function ConfigPreview({ lang, cta }: { lang: Locale; cta: string }) {
  return (
    <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-zinc-700/70 bg-zinc-950/80 shadow-[0_0_40px_-12px_rgb(34_211_238/0.35)]">
      <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        <span className="ml-4 h-4 flex-1 rounded bg-zinc-800/80 px-2 font-mono text-[10px] leading-4 text-zinc-500">/{lang}/settings</span>
      </div>
      <div className="grid grid-cols-[9rem_1fr]">
        <div className="flex flex-col gap-2 border-r border-zinc-800 p-3">
          <span className="h-5 rounded bg-zinc-800" />
          <span className="h-2 w-3/4 rounded bg-zinc-800/70" />
          <span className="h-2 w-1/2 rounded bg-zinc-800/70" />
        </div>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-28 flex-1 rounded-md border border-zinc-700 px-3 py-1.5 font-mono text-xs text-zinc-400">https://router…/v1</span>
            <span className="min-w-28 flex-1 rounded-md border border-zinc-700 px-3 py-1.5 font-mono text-xs text-zinc-400">gpt-4o-mini</span>
            <Link href={localePath(lang, "/settings")} className="btn-primary px-3 py-1.5 text-xs">{cta}</Link>
          </div>
          <span className="h-8 rounded-md bg-zinc-800/60" />
        </div>
      </div>
    </div>
  );
}

export default async function Home({ params, searchParams }: PageProps<"/[lang]">) {
  const { lang: raw } = await params;
  const lang = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang).home;
  const featureLinks = { create: localePath(lang, "/create"), network: "/agent-manifest.json", runtime: localePath(lang, "/agent") };
  return (
    <main className="flex w-full flex-1 flex-col gap-20 px-6 py-16 sm:px-12">
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
        <h1 className="glow-heading text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
          {t.heroLine1}
          <br />
          {t.heroLine2}
        </h1>
        <p className="max-w-2xl text-zinc-300">{t.subtitle}</p>
      </section>

      <section className="mx-auto grid w-full max-w-4xl gap-8 sm:grid-cols-3">
        {(Object.keys(ICONS) as (keyof typeof ICONS)[]).map((key) => (
          <a key={key} href={featureLinks[key]} className="group flex flex-col gap-3">
            <span className="icon-tile">{ICONS[key]}</span>
            <span>
              <strong className="block text-zinc-50 group-hover:text-cyan-200">{t.features[key].title}</strong>
              <span className="text-zinc-300">{t.features[key].body}</span>
            </span>
          </a>
        ))}
      </section>

      <section className="flex flex-col items-center gap-4 text-center">
        <h2 className="text-2xl font-semibold text-cyan-200 [text-shadow:0_0_18px_rgb(34_211_238/0.45)]">{t.configTitle}</h2>
        <p className="text-sm text-zinc-400">{t.configBody}</p>
        <ConfigPreview lang={lang} cta={t.configCta} />
      </section>

      <section id="skills" className="mx-auto flex w-full max-w-5xl scroll-mt-6 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-2xl font-semibold text-zinc-50">{t.cardsTitle}</h2>
          <form role="search" action="#skills" className="flex w-full gap-2 sm:w-auto">
            <input name="q" type="search" placeholder={t.searchPlaceholder} aria-label={t.search} maxLength={120} className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:w-64" />
            <button type="submit" className="rounded-md border border-cyan-300/30 px-4 py-2 text-sm text-cyan-100 hover:border-cyan-300/60">{t.search}</button>
          </form>
        </div>
        <Suspense fallback={<p className="text-sm text-zinc-500">{t.loading}</p>}>
          <CardList lang={lang} searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}
