import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RunPanel } from "@/components/RunPanel";
import { ModeBadge } from "@/components/SkillCard";
import { SourceBanner } from "@/components/SourceBanner";
import { defaultLocale, getDictionary, isLocale, localePath, type Locale } from "@/i18n";
import { getSkillCard } from "@/lib/skills/store";

export async function generateMetadata({ params }: PageProps<"/[lang]/skills/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: slug };
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <details className="rounded-lg border border-zinc-200 dark:border-zinc-800">
      <summary className="cursor-pointer px-4 py-2 text-sm font-medium">{title}</summary>
      <pre className="overflow-x-auto border-t border-zinc-200 px-4 py-3 text-xs dark:border-zinc-800">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

async function SkillDetail({ params }: { params: PageProps<"/[lang]/skills/[slug]">["params"] }) {
  await connection();
  const { lang: raw, slug } = await params;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang);
  const { source, skill } = await getSkillCard(slug);
  if (!skill) notFound();
  return (
    <>
      <Link href={localePath(lang)} className="text-sm text-zinc-500 hover:underline">{t.detail.back}</Link>
      <SourceBanner source={source} t={t.source} />
      <article className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
          <header className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-2xl font-semibold">{skill.name}</h1>
              <ModeBadge live={skill.liveReady} t={t.card} />
            </div>
            <p className="text-sm text-zinc-500">{t.card.by} {skill.organization} · {t.card.model} <span className="font-mono">{skill.model}</span></p>
          </header>
          <p className="text-zinc-700 dark:text-zinc-300">{skill.description}</p>
          <div className="flex flex-col gap-1 text-sm">
            <h2 className="font-medium">{t.detail.endpoint}</h2>
            <code className="rounded bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-900">POST {skill.endpointPath}</code>
            <p className="text-xs text-zinc-500">{t.detail.endpointNote}</p>
          </div>
          <JsonBlock title={t.detail.inputSchema} value={skill.inputSchema} />
          <JsonBlock title={t.detail.outputSchema} value={skill.outputSchema} />
          <Link href={localePath(lang, "/agent")} className="self-start text-sm underline">{t.detail.askAgent} →</Link>
        </section>
        <RunPanel slug={skill.slug} inputSchema={skill.inputSchema} lang={lang} t={t.run} />
      </article>
    </>
  );
}

// params includes a runtime slug, so it is read inside Suspense.
export default function SkillPage({ params }: PageProps<"/[lang]/skills/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">…</p>}>
        <SkillDetail params={params} />
      </Suspense>
    </main>
  );
}
