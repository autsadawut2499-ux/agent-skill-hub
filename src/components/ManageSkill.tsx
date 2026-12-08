"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConnectorLinks } from "@/components/ConnectorLinks";
import { EditPinButton } from "@/components/EditPinGate";
import { getDictionary, localePath, type Dictionary, type Locale } from "@/i18n";
import { readCreatorKey } from "@/lib/skills/creator-key-client";

type Connection = {
  id: string;
  keyHint: string;
  clientName: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

type Detail = {
  skill: {
    slug: string;
    name: string;
    description: string;
    status: string;
    provider: string;
    model: string;
    endpointPath: string;
    serviceConnectorUrls?: string[];
    serviceConnectors?: { url: string; providerName: string; apiKey: string }[];
    hasAiKey: boolean;
    aiKeyHint: string | null;
    aiApiKey?: string | null;
    publishedAt: string | Date | null;
  };
  connections: Connection[];
  runs: number;
};

type LoadState =
  | { status: "loading" }
  | { status: "need_key" }
  | { status: "error"; kind: "not_found" | "unavailable" | "other" }
  | { status: "ready"; detail: Detail };

function formatWhen(value: string | Date | null | undefined, lang: Locale, never: string) {
  if (!value) return never;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? never : date.toLocaleString(lang);
}

// Owner console for one published card: secret-free metadata and caller connection list.
export function ManageSkill({ slug, lang, t }: { slug: string; lang: Locale; t: Dictionary["manage"] }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const key = readCreatorKey();
      if (!key) {
        if (!cancelled) setState({ status: "need_key" });
        return;
      }
      try {
        const res = await fetch(`/api/creator/skills/${encodeURIComponent(slug)}`, {
          headers: { "X-Creator-Key": key },
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 401) return setState({ status: "need_key" });
        if (res.status === 404) return setState({ status: "error", kind: "not_found" });
        if (res.status === 503) return setState({ status: "error", kind: "unavailable" });
        if (!res.ok) return setState({ status: "error", kind: "other" });
        const body = (await res.json()) as Detail;
        setState({ status: "ready", detail: body });
      } catch {
        if (!cancelled) setState({ status: "error", kind: "unavailable" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (state.status === "loading") return <p className="text-sm text-zinc-500">{t.loading}</p>;
  if (state.status === "need_key") return <p className="text-sm text-amber-300">{t.needKey}</p>;
  if (state.status === "error") {
    const message = state.kind === "not_found" ? t.notFound : state.kind === "unavailable" ? t.unavailable : t.notFound;
    return <p role="alert" className="text-sm text-red-400">{message}</p>;
  }

  const { skill, connections, runs } = state.detail;
  const aiKeyLabel = skill.aiApiKey
    ? skill.aiApiKey
    : skill.hasAiKey
      ? t.aiKeyPresent.replace("{hint}", skill.aiKeyHint ?? t.keyHintUnknown)
      : t.aiKeyMissing;

  return (
    <div className="flex flex-col gap-6" data-testid="manage-skill">
      <header className="card flex flex-col gap-2 p-5">
        <p className="text-xs uppercase tracking-wider text-cyan-300">{skill.slug}</p>
        <h1 className="text-2xl font-semibold text-zinc-50">{skill.name}</h1>
        <p className="text-zinc-300">{skill.description}</p>
        <ConnectorLinks
          urls={skill.serviceConnectorUrls ?? []}
          title={getDictionary(lang).detail.serviceConnectors}
          empty={getDictionary(lang).detail.noConnectors}
          className="mt-2 flex flex-col gap-1"
        />
        {skill.serviceConnectors && skill.serviceConnectors.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs text-cyan-100">
            {skill.serviceConnectors.map((c) => (
              <li key={`${c.providerName}-${c.url}`} className="break-all">
                {c.providerName} · {c.url} · {c.apiKey || "(no key)"}
              </li>
            ))}
          </ul>
        )}
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
          <dt className="text-zinc-500">{t.status}</dt>
          <dd className="font-mono">{skill.status}</dd>
          <dt className="text-zinc-500">{t.provider}</dt>
          <dd className="font-mono">{skill.provider}</dd>
          <dt className="text-zinc-500">{t.model}</dt>
          <dd className="font-mono">{skill.model}</dd>
          <dt className="text-zinc-500">{t.aiKey}</dt>
          <dd className="break-all font-mono text-xs text-cyan-100">{aiKeyLabel}</dd>
          <dt className="text-zinc-500">{t.published}</dt>
          <dd>{formatWhen(skill.publishedAt, lang, t.dateUnavailable)}</dd>
          <dt className="text-zinc-500">{t.endpoint}</dt>
          <dd className="font-mono text-xs">
            {getDictionary(lang).common.post} {skill.endpointPath}
          </dd>
          <dt className="text-zinc-500">{t.runs}</dt>
          <dd>{runs}</dd>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <EditPinButton
            slug={skill.slug}
            lang={lang}
            labels={getDictionary(lang).editPin}
            className="inline-flex items-center rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 font-medium text-cyan-100 hover:border-cyan-300 hover:bg-cyan-400/20"
            testId={`edit-manage-${skill.slug}`}
          >
            {t.editCard}
          </EditPinButton>
          <Link href={localePath(lang, `/skills/${skill.slug}`)} className="link-accent px-2 py-1.5">
            {t.openCard}
          </Link>
        </div>
      </header>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">{t.connectionsTitle}</h2>
        {connections.length === 0 ? (
          <p className="text-sm text-zinc-500">{t.connectionsEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 font-normal">{t.client}</th>
                  <th className="font-normal">{t.keyHint}</th>
                  <th className="font-normal">{t.created}</th>
                  <th className="font-normal">{t.lastUsed}</th>
                </tr>
              </thead>
              <tbody>
                {connections.map((c) => (
                  <tr key={c.id} className="border-t border-zinc-800">
                    <td className="py-2 pr-3">{c.clientName?.trim() || t.anonymous}</td>
                    <td className="pr-3 font-mono text-xs">…{c.keyHint}</td>
                    <td className="pr-3 text-xs text-zinc-400">{formatWhen(c.createdAt, lang, t.dateUnavailable)}</td>
                    <td className="text-xs text-zinc-400">{formatWhen(c.lastUsedAt, lang, t.never)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
