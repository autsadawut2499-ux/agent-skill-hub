import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { SkillCardWorkspace } from "@/components/SkillCardWorkspace";
import { SourceBanner } from "@/components/SourceBanner";
import { defaultLocale, getDictionary, isLocale, type Locale } from "@/i18n";
import { exampleFromSchema } from "@/lib/runs/json-schema";
import { getSkillCard } from "@/lib/skills/store";

export async function generateMetadata({ params }: PageProps<"/[lang]/skills/[slug]">): Promise<Metadata> {
  const { slug, lang } = await params;
  const { skill } = await getSkillCard(slug);
  return { title: skill?.name ?? slug, description: skill?.description ?? getDictionary(lang).meta.description };
}

async function SkillDetail({ params }: { params: PageProps<"/[lang]/skills/[slug]">["params"] }) {
  await connection();
  const { lang: raw, slug } = await params;
  const lang: Locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(lang);
  const { source, skill } = await getSkillCard(slug);
  if (!skill) notFound();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}`;
  const rawSample = skill.sampleInput ?? exampleFromSchema(skill.inputSchema, "example");
  const sample =
    rawSample && typeof rawSample === "object" && !Array.isArray(rawSample)
      ? (rawSample as Record<string, unknown>)
      : {};
  return (
    <>
      <SourceBanner source={source} t={t.source} />
      <SkillCardWorkspace skill={skill} lang={lang} origin={origin} sample={sample} t={t} />
    </>
  );
}

export default function SkillPage({ params }: PageProps<"/[lang]/skills/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <SkillDetail params={params} />
      </Suspense>
    </main>
  );
}
