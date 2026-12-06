import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CodeCard } from "@/components/CodeCard";
import { PlatformNotesView } from "@/components/PlatformNotes";
import { RunPanel } from "@/components/RunPanel";
import { SkillConnect } from "@/components/SkillConnect";
import { ModeBadge, schemaFields } from "@/components/SkillCard";
import { SourceBanner } from "@/components/SourceBanner";
import { defaultLocale, getDictionary, isLocale, localePath, type Dictionary, type Locale } from "@/i18n";
import { exampleFromSchema } from "@/lib/runs/json-schema";
import { getSkillCard } from "@/lib/skills/store";
import type { SkillCard } from "@/lib/skills/types";

export async function generateMetadata({ params }: PageProps<"/[lang]/skills/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: slug };
}

function FieldTable({ title, schema, t }: { title: string; schema: Record<string, unknown>; t: Dictionary["detail"] }) {
  const props = (schema.properties ?? {}) as Record<string, { type?: unknown; description?: string }>;
  const required = new Set((schema.required as string[] | undefined) ?? []);
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-medium">{title}</h3>
      <table className="w-full text-left text-xs">
        <thead className="text-zinc-500"><tr><th className="py-1 font-normal">{t.field}</th><th className="font-normal">{t.type}</th><th className="font-normal" /></tr></thead>
        <tbody>
          {schemaFields(schema).map((name) => (
            <tr key={name} className="border-t border-zinc-800 align-top">
              <td className="py-1 pr-2 font-mono">{name}{required.has(name) && <span className="text-red-400">*</span>}</td>
              <td className="pr-2 font-mono text-zinc-400">{String(props[name]?.type ?? "any")}</td>
              <td className="text-zinc-400">{props[name]?.description ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function capabilitySpec(skill: SkillCard, origin: string) {
  return {
    name: skill.name,
    slug: skill.slug,
    organization: skill.organization,
    model: skill.model,
    runMode: skill.liveReady ? "live" : "simulated",
    invoke: { method: "POST", url: new URL(skill.endpointPath, origin).href, auth: "Authorization: Bearer <connection key>" },
    connect: { method: "POST", url: new URL(`/api/skills/${skill.slug}/connect`, origin).href, body: { action: "request", name: "<optional agent/app name>" } },
    inputSchema: skill.inputSchema,
    output: { contract: "{ mode, summary, data }", dataSchema: skill.outputSchema },
  };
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
  const sample = skill.sampleInput ?? exampleFromSchema(skill.inputSchema, "example");
  const d = t.detail;
  return (
    <>
      <Link href={localePath(lang)} className="link-accent text-sm">{d.back}</Link>
      <SourceBanner source={source} t={t.source} />
      <header className="card flex flex-col gap-2 p-6">
        <p className="text-xs uppercase tracking-wider text-cyan-300">{d.organization} · {skill.organization}</p>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="text-2xl font-semibold text-zinc-50"><span className="sr-only">{d.capability}: </span>{skill.name}</h1>
          <ModeBadge live={skill.liveReady} t={t.card} />
        </div>
        <p className="text-zinc-300">{skill.description}</p>
      </header>
      <details open className="card p-5">
        <summary className="cursor-pointer text-lg font-semibold">{d.platform}</summary>
        <div className="mt-3"><PlatformNotesView notes={skill.platformNotes} lang={lang} t={d} /></div>
      </details>
      <article className="grid gap-6 lg:grid-cols-2">
        <SkillConnect slug={skill.slug} lang={lang} t={t.connect} code={t.code} invokeUrl={new URL(skill.endpointPath, origin).href} sample={JSON.stringify(sample)} />
        <div className="flex flex-col gap-4">
          <details open className="card p-5">
            <summary className="cursor-pointer text-lg font-semibold">{d.spec}</summary>
            <p className="mt-1 text-xs text-zinc-500">{d.specNote} <Link href={`/api/v1/skills/${skill.slug}`} prefetch={false} className="link-accent">{d.openSpec} →</Link></p>
            <div className="mt-3"><CodeCard title={`${skill.slug}.capability.json`} code={JSON.stringify(capabilitySpec(skill, origin), null, 2)} labels={t.code} /></div>
          </details>
          <details className="card p-5">
            <summary className="cursor-pointer text-lg font-semibold">{d.deepDive}</summary>
            <div className="mt-3 flex flex-col gap-4 text-sm">
              <div className="flex flex-col gap-1">
                <h3 className="font-medium">{d.workflow}</h3>
                {skill.workflowSteps.length ? (
                  <ol className="list-decimal space-y-1 pl-5 text-zinc-300">{skill.workflowSteps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                ) : <p className="text-xs text-zinc-500">{d.noSteps}</p>}
              </div>
              <FieldTable title={d.inputFields} schema={skill.inputSchema} t={d} />
              <FieldTable title={d.outputFields} schema={skill.outputSchema} t={d} />
              <div className="flex flex-col gap-1">
                <h3 className="font-medium">{d.sampleInput}</h3>
                <CodeCard title="example-input.json" code={JSON.stringify(sample, null, 2)} labels={t.code} />
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-zinc-500">{d.provider}</dt><dd className="font-mono">{skill.provider}</dd>
                <dt className="text-zinc-500">{t.card.model}</dt><dd className="font-mono">{skill.model}</dd>
                <dt className="text-zinc-500">{d.endpoint}</dt><dd className="font-mono">POST {skill.endpointPath}</dd>
                {skill.publishedAt && <><dt className="text-zinc-500">{d.published}</dt><dd>{new Date(skill.publishedAt).toLocaleDateString(lang)}</dd></>}
              </dl>
              <p className="text-xs text-zinc-500">{d.endpointNote}</p>
              <Link href={localePath(lang, "/agent")} className="link-accent self-start text-sm">{d.askAgent} →</Link>
            </div>
          </details>
          <RunPanel slug={skill.slug} inputSchema={skill.inputSchema} lang={lang} t={t.run} />
        </div>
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
