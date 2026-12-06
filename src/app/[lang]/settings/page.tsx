import type { Metadata } from "next";
import { LlmSettings } from "@/components/LlmSettings";
import { getDictionary } from "@/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/settings">): Promise<Metadata> {
  return { title: getDictionary((await params).lang).settings.title };
}

export default async function SettingsPage({ params }: PageProps<"/[lang]/settings">) {
  const t = getDictionary((await params).lang).settings;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{t.intro}</p>
      </header>
      <LlmSettings t={t} />
      <section className="flex flex-col gap-2 rounded-xl border border-dashed border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <h2 className="text-lg font-semibold">{t.agentKeyTitle}</h2>
        <p className="text-zinc-600 dark:text-zinc-400">{t.agentKeyBody}</p>
      </section>
    </main>
  );
}
