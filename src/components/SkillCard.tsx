import Link from "next/link";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import type { SkillCard as Card } from "@/lib/skills/types";

export function schemaFields(schema: Record<string, unknown>): string[] {
  const props = schema.properties;
  return props && typeof props === "object" ? Object.keys(props) : [];
}

export function ModeBadge({ live, t }: { live: boolean; t: Dictionary["card"] }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${live ? "bg-emerald-400/15 text-emerald-200" : "bg-cyan-400/10 text-cyan-200"}`}>
      {live ? t.live : t.simulated}
    </span>
  );
}

export function SkillCard({ skill, lang, t }: { skill: Card; lang: Locale; t: Dictionary["card"] }) {
  const href = localePath(lang, `/skills/${skill.slug}`);
  return (
    <article className="card flex flex-col gap-3 p-5">
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col">
          <h2 className="font-semibold text-zinc-50">
            <Link href={href} className="hover:text-cyan-200">{skill.name}</Link>
          </h2>
          <p className="text-xs text-zinc-500">{t.by} {skill.organization}</p>
        </div>
        <ModeBadge live={skill.liveReady} t={t} />
      </header>
      <p className="line-clamp-3 text-sm text-zinc-300">{skill.description}</p>
      <dl className="mt-auto grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-zinc-500">{t.model}</dt>
        <dd className="font-mono">{skill.model}</dd>
        <dt className="text-zinc-500">{t.inputs}</dt>
        <dd className="font-mono">{schemaFields(skill.inputSchema).join(", ")}</dd>
        <dt className="text-zinc-500">{t.outputs}</dt>
        <dd className="font-mono">{schemaFields(skill.outputSchema).join(", ")}</dd>
      </dl>
      <Link href={href} className="link-accent self-start text-sm font-medium">{t.open} →</Link>
    </article>
  );
}
