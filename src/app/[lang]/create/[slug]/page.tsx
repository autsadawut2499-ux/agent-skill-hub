import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ManageSkill } from "@/components/ManageSkill";
import { defaultLocale, getDictionary, isLocale, localePath, type Locale } from "@/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/create/[slug]">): Promise<Metadata> {
  const { slug, lang } = await params;
  return { title: `${getDictionary(lang).manage.title}: ${slug}` };
}

async function ManageSkillBody({ params }: { params: PageProps<"/[lang]/create/[slug]">["params"] }) {
  const { lang: raw, slug } = await params;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Link href={localePath(lang, "/create")} className="link-accent self-start text-sm">
        {t.manage.back}
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="glow-heading text-3xl font-bold">{t.manage.title}</h1>
      </header>
      <ManageSkill slug={slug} lang={lang} t={t.manage} />
    </main>
  );
}

export default function ManageSkillPage({ params }: PageProps<"/[lang]/create/[slug]">) {
  return (
    <Suspense fallback={<p className="px-6 py-10 text-sm text-zinc-500">Loading…</p>}>
      <ManageSkillBody params={params} />
    </Suspense>
  );
}
