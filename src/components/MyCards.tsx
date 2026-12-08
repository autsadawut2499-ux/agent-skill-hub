"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConnectorLinks } from "@/components/ConnectorLinks";
import { EditPinButton } from "@/components/EditPinGate";
import { getDictionary, localePath, type Dictionary, type Locale } from "@/i18n";
import { CREATOR_CARDS_EVENT, readCreatorKey } from "@/lib/skills/creator-key-client";

type Row = {
  slug: string;
  name: string;
  organization: string;
  connections: number;
  runs: number;
  serviceConnectorUrls?: string[];
};

// The creator's own cards (per-browser creator key) and how many callers have connected to each.
export function MyCards({ lang, t, detail }: { lang: Locale; t: Dictionary["mine"]; detail: Dictionary["detail"] }) {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const load = () => {
      const key = readCreatorKey();
      if (!key) return setRows([]);
      fetch("/api/creator/skills", { headers: { "X-Creator-Key": key }, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { skills: [] }))
        .then((b: { skills?: Row[] }) => setRows(b.skills ?? []))
        .catch(() => setRows([]));
    };
    load();
    window.addEventListener(CREATOR_CARDS_EVENT, load);
    return () => window.removeEventListener(CREATOR_CARDS_EVENT, load);
  }, []);

  if (!rows?.length) return null;
  return (
    <section className="card p-5" data-testid="my-cards">
      <h2 className="text-lg font-semibold">{t.title}</h2>
      <ul className="mt-3 flex flex-col divide-y divide-white/5">
        {rows.map((r) => (
          <li key={r.slug} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-zinc-100">
                {r.organization} · {r.name}
              </span>
              <span className="text-xs text-zinc-400">
                {r.connections} {t.connections} · {r.runs} {t.runs}
              </span>
              {r.serviceConnectorUrls && r.serviceConnectorUrls.length > 0 && (
                <ConnectorLinks urls={r.serviceConnectorUrls} title={detail.serviceConnectors} className="mt-1 flex flex-col gap-0.5" />
              )}
            </div>
            <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
              <EditPinButton
                slug={r.slug}
                lang={lang}
                labels={getDictionary(lang).editPin}
                className="inline-flex items-center rounded-md border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 font-medium text-cyan-100 hover:border-cyan-300 hover:bg-cyan-400/20"
                testId={`edit-mine-${r.slug}`}
              >
                {t.edit}
              </EditPinButton>
              <Link href={localePath(lang, `/create/${r.slug}`)} className="link-accent px-1 py-1.5">
                {t.manage}
              </Link>
              <Link href={localePath(lang, `/skills/${r.slug}`)} className="px-1 py-1.5 text-zinc-400 hover:text-zinc-200">
                {t.view}
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
