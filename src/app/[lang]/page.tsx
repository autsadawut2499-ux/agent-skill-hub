import { connection } from "next/server";
import { Suspense } from "react";
import { SkillCard } from "@/components/SkillCard";
import { SourceBanner } from "@/components/SourceBanner";
import { getDictionary, isLocale, defaultLocale, type Locale } from "@/i18n";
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
        <section className="rounded-xl border border-dashed border-zinc-300 p-10 text-center text-zinc-500 dark:border-zinc-700">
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

export default async function Home({ params, searchParams }: PageProps<"/[lang]">) {
  const { lang: raw } = await params;
  const lang = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang).home;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{t.tagline}</p>
      </header>
      <form role="search" className="flex gap-2">
        <input name="q" type="search" placeholder={t.searchPlaceholder} aria-label={t.search} maxLength={120} className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
        <button type="submit" className="rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700">{t.search}</button>
      </form>
      <Suspense fallback={<p className="text-sm text-zinc-500">{t.loading}</p>}>
        <CardList lang={lang} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
