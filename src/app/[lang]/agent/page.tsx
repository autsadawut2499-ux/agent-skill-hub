import type { Metadata } from "next";
import { AgentMount } from "@/components/AgentMount";
import { getDictionary } from "@/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/agent">): Promise<Metadata> {
  return { title: getDictionary((await params).lang).agent.title };
}

export default async function AgentPage({ params }: PageProps<"/[lang]/agent">) {
  const t = getDictionary((await params).lang).agent;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{t.intro}</p>
        <p className="text-xs text-zinc-500">{t.privacy}</p>
      </header>
      <AgentMount t={t} />
    </main>
  );
}
