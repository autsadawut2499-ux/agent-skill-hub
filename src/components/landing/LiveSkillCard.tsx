"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { CodeCard } from "@/components/CodeCard";
import { ConnectorLinks } from "@/components/ConnectorLinks";
import { IconAgent, IconChat, IconConnect, IconJson } from "@/components/landing/HubIcons";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { capabilityJson } from "@/lib/skills/capability-json";
import type { SkillCard as Card } from "@/lib/skills/types";

type Props = {
  skill: Card;
  lang: Locale;
  t: Dictionary["card"];
  detail: Dictionary["detail"];
  code: Dictionary["code"];
  openCard: string;
  chatWithAi: string;
};

// Landing preview card: soft mouse tilt + JSON peek; click opens the dedicated skill page (chat lives there).
export function LiveSkillCard({ skill, lang, t, detail, code, openCard, chatWithAi }: Props) {
  const shellRef = useRef<HTMLElement>(null);
  const reducedRef = useRef(false);
  const router = useRouter();
  const href = localePath(lang, `/skills/${skill.slug}`);
  const chatHref = `${href}#chat`;
  const json = JSON.stringify(capabilityJson(skill), null, 2);

  useEffect(() => {
    reducedRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  function onPointerMove(e: React.PointerEvent<HTMLElement>) {
    if (reducedRef.current) return;
    const el = shellRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${((0.5 - y) * 2).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 2.5).toFixed(2)}deg`);
    el.style.setProperty("--tx", `${((x - 0.5) * 4).toFixed(2)}px`);
    el.style.setProperty("--ty", `${((y - 0.5) * 3).toFixed(2)}px`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  }

  function onPointerLeave() {
    const el = shellRef.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--tx", "0px");
    el.style.setProperty("--ty", "0px");
    el.style.setProperty("--mx", "50%");
    el.style.setProperty("--my", "40%");
  }

  function onActivate(e: React.MouseEvent | React.KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (target.closest("a, button")) return;
    router.push(href);
  }

  return (
    <article
      ref={shellRef}
      className="live-skill-card flex cursor-pointer flex-col gap-3 p-4"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onClick={onActivate}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate(e);
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`${skill.name} — ${openCard}`}
      data-testid={`live-card-${skill.slug}`}
    >
      <div className="live-skill-card__shine" aria-hidden />
      <header className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <IconAgent className="h-3.5 w-3.5 text-cyan-300/80" />
            <span className="truncate">{skill.organization}</span>
          </p>
          <h3 className="mt-1.5 text-base font-semibold text-zinc-50">
            <span className="sr-only">{t.capability}: </span>
            {skill.name}
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-cyan-300/70" aria-hidden>
          <IconJson className="h-3.5 w-3.5" />
          <IconConnect className="h-3.5 w-3.5" />
        </div>
      </header>

      {skill.serviceConnectorUrls.length > 0 && (
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <ConnectorLinks urls={skill.serviceConnectorUrls} title={detail.serviceConnectors} />
        </div>
      )}

      <div className="relative" onClick={(e) => e.stopPropagation()}>
        <CodeCard title={t.jsonPreview} code={json} labels={code} maxLines={8} />
      </div>

      <div className="relative flex flex-wrap gap-2">
        <Link href={href} className="inline-flex items-center gap-1.5 rounded-md border border-zinc-600 px-3 py-1.5 text-xs text-zinc-200 hover:border-cyan-400/50" onClick={(e) => e.stopPropagation()}>
          <IconConnect className="h-3.5 w-3.5" />
          {openCard}
        </Link>
        <Link href={chatHref} className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" onClick={(e) => e.stopPropagation()}>
          <IconChat className="h-3.5 w-3.5" />
          {chatWithAi}
        </Link>
      </div>
    </article>
  );
}
