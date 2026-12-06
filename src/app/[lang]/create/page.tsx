import type { Metadata } from "next";
import { CreateSkillForm } from "@/components/CreateSkillForm";
import { MyCards } from "@/components/MyCards";
import { defaultLocale, getDictionary, isLocale, type Locale } from "@/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/create">): Promise<Metadata> {
  return { title: getDictionary((await params).lang).create.title };
}

export default async function CreatePage({ params }: PageProps<"/[lang]/create">) {
  const raw = (await params).lang;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="glow-heading text-3xl font-bold">{t.create.title}</h1>
        <p className="text-zinc-400">{t.create.intro}</p>
      </header>
      <CreateSkillForm lang={lang} t={t.create} run={t.run} code={t.code} detail={t.detail} />
      <MyCards lang={lang} t={t.mine} />
    </main>
  );
}
