import type { Metadata } from "next";
import Link from "next/link";
import { defaultLocale, getDictionary, isLocale, localePath, type Locale } from "@/i18n";

const SECTION_KEYS = ["overview", "prepare", "workflow", "test", "integrate", "precautions"] as const;

export async function generateMetadata({ params }: PageProps<"/[lang]/guide">): Promise<Metadata> {
  return { title: getDictionary((await params).lang).guide.title };
}

export default async function GuidePage({ params }: PageProps<"/[lang]/guide">) {
  const raw = (await params).lang;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang).guide;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="glow-heading text-3xl font-bold">{t.title}</h1>
        <p className="text-zinc-400">{t.intro}</p>
      </header>

      <div className="flex flex-col gap-5">
        {SECTION_KEYS.map((key) => {
          const section = t.sections[key];
          return (
            <section key={key} className="card flex flex-col gap-3 p-5">
              <h2 className="text-lg font-semibold text-zinc-50">{section.title}</h2>
              <ul className="list-disc space-y-2 pl-5 text-sm text-zinc-300">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="flex flex-wrap gap-3 text-sm">
        <Link href="/api/v1/skills" prefetch={false} className="link-accent">
          {t.openApi}
        </Link>
        <Link href={localePath(lang, "/create")} className="link-accent">
          {t.openCreate}
        </Link>
      </section>
    </main>
  );
}
