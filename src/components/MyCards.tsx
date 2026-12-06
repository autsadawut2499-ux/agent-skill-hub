"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { CREATOR_CARDS_EVENT, readCreatorKey } from "@/lib/skills/creator-key-client";

type Row = { slug: string; name: string; organization: string; connections: number; runs: number };

// The creator's own cards (per-browser creator key) and how many callers have connected to each.
export function MyCards({ lang, t }: { lang: Locale; t: Dictionary["mine"] }) {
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
      <p className="mt-1 text-xs text-zinc-500">{t.note}</p>
      <ul className="mt-3 flex flex-col divide-y divide-white/5">
        {rows.map((r) => (
          <li key={r.slug} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <Link href={localePath(lang, `/skills/${r.slug}`)} className="link-accent">
              {r.organization} · {r.name}
            </Link>
            <span className="text-xs text-zinc-400">
              {r.connections} {t.connections} · {r.runs} {t.runs}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
