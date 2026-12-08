"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { CodeCard } from "@/components/CodeCard";
import { ConnectorLinks } from "@/components/ConnectorLinks";
import { EditPinButton } from "@/components/EditPinGate";
import { ModeBadge } from "@/components/ModeBadge";
import { PlatformNotesView } from "@/components/PlatformNotes";
import { SchemaFieldTable } from "@/components/SchemaFieldTable";
import { SkillConnect } from "@/components/SkillConnect";
import { SmeTestRunPanel } from "@/components/SmeTestRunPanel";
import { type Dictionary, type Locale } from "@/i18n";
import { fill } from "@/lib/i18n/format";
import { capabilityJson } from "@/lib/skills/capability-json";
import { isSmeTestRunSkill } from "@/lib/skills/sme-test-run";
import type { SkillCard } from "@/lib/skills/types";

type Props = {
  skill: SkillCard;
  lang: Locale;
  origin: string;
  sample: Record<string, unknown>;
  t: Dictionary;
};

// Dedicated page body for one published skill card: JSON-first, connect key, chat; creator AI key never shown.
export function SkillCardWorkspace({ skill, lang, origin, sample, t }: Props) {
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();
  const d = t.detail;
  const json = JSON.stringify(capabilityJson(skill, origin), null, 2);
  const showSmeTestRun = isSmeTestRunSkill(skill.slug, sample);

  return (
    <div className="flex flex-col gap-6" data-testid={`skill-workspace-${skill.slug}`}>
      <header className="card flex flex-col gap-2 p-6">
        <p className="text-xs uppercase tracking-wider text-cyan-300">
          {d.organization} · {skill.organization}
        </p>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs text-zinc-500">
              {t.card.creator}: {skill.organization}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-zinc-50">
              <span className="sr-only">{d.capability}: </span>
              {skill.name}
            </h1>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ModeBadge live={skill.liveReady} t={t.card} />
            <EditPinButton
              slug={skill.slug}
              lang={lang}
              labels={t.editPin}
              className="inline-flex items-center rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-sm font-medium text-cyan-100 hover:border-cyan-300 hover:bg-cyan-400/20"
              testId={`edit-skill-${skill.slug}`}
            >
              {t.card.edit}
            </EditPinButton>
          </div>
        </div>
        <p className="text-zinc-300">{skill.description}</p>
        {skill.serviceConnectorUrls.length > 0 && (
          <ConnectorLinks urls={skill.serviceConnectorUrls} title={d.serviceConnectors} className="mt-3 flex flex-col gap-1" />
        )}
      </header>

      {showSmeTestRun ? (
        <SmeTestRunPanel
          slug={skill.slug}
          sample={sample}
          lang={lang}
          t={d.testRun}
          code={t.code}
          runLabels={t.run}
        />
      ) : null}

      <section className="card flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{d.spec}</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-expanded={showDetails}
              aria-controls={detailsId}
              onClick={() => setShowDetails((v) => !v)}
              className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:border-cyan-400/50"
            >
              {d.viewDetails}
            </button>
            <Link href={`/api/v1/skills/${skill.slug}`} prefetch={false} className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:border-cyan-400/50">
              {d.openSpec}
            </Link>
          </div>
        </div>
        <p className="text-xs text-zinc-500">{d.specNote}</p>
        <CodeCard title={fill(d.capabilityFileTitle, { slug: skill.slug })} code={json} labels={t.code} />
      </section>

      {showDetails && (
        <section id={detailsId} className="card flex flex-col gap-4 p-5 text-sm">
          <h2 className="text-lg font-semibold">{d.deepDive}</h2>
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">{d.workflow}</h3>
            {skill.workflowSteps.length ? (
              <ol className="list-decimal space-y-1 pl-5 text-zinc-300">
                {skill.workflowSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-zinc-500">{d.noSteps}</p>
            )}
          </div>
          <ConnectorLinks urls={skill.serviceConnectorUrls} title={d.serviceConnectors} empty={d.noConnectors} />
          <SchemaFieldTable title={d.inputFields} schema={skill.inputSchema} labels={d} />
          <SchemaFieldTable title={d.outputFields} schema={skill.outputSchema} labels={d} />
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">{d.sampleInput}</h3>
            <CodeCard title={t.code.exampleInputJson} code={JSON.stringify(sample, null, 2)} labels={t.code} />
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-zinc-500">{d.provider}</dt>
            <dd className="font-mono">{skill.provider}</dd>
            <dt className="text-zinc-500">{t.card.model}</dt>
            <dd className="font-mono">{skill.model}</dd>
            <dt className="text-zinc-500">{d.endpoint}</dt>
            <dd className="font-mono">
              {t.common.post} {skill.endpointPath}
            </dd>
            {skill.publishedAt && (
              <>
                <dt className="text-zinc-500">{d.published}</dt>
                <dd>{new Date(skill.publishedAt).toLocaleDateString(lang)}</dd>
              </>
            )}
          </dl>
          <div>
            <h3 className="mb-2 font-medium">{d.platform}</h3>
            <PlatformNotesView notes={skill.platformNotes} lang={lang} t={d} />
          </div>
          <p className="text-xs text-zinc-500">{d.endpointNote}</p>
        </section>
      )}

      <SkillConnect
        slug={skill.slug}
        lang={lang}
        t={t.connect}
        code={t.code}
        invokeUrl={new URL(skill.endpointPath, origin).href}
        sample={JSON.stringify(sample)}
        agentName={skill.name}
        organization={skill.organization}
      />
    </div>
  );
}
