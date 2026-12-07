"use client";

import { LiveSkillCard } from "@/components/landing/LiveSkillCard";
import type { Dictionary, Locale } from "@/i18n";
import type { SkillCard } from "@/lib/skills/types";

export function InteractiveSkillGrid({
  skills,
  lang,
  t,
  detail,
  code,
  empty,
  openCard,
  chatWithAi,
}: {
  skills: SkillCard[];
  lang: Locale;
  t: Dictionary["card"];
  detail: Dictionary["detail"];
  code: Dictionary["code"];
  empty: string;
  openCard: string;
  chatWithAi: string;
}) {
  if (skills.length === 0) {
    return <p className="rounded-xl border border-dashed border-zinc-700 p-10 text-center text-zinc-500">{empty}</p>;
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2" style={{ perspective: "1200px" }}>
      {skills.map((skill) => (
        <LiveSkillCard
          key={skill.slug}
          skill={skill}
          lang={lang}
          t={t}
          detail={detail}
          code={code}
          openCard={openCard}
          chatWithAi={chatWithAi}
        />
      ))}
    </div>
  );
}
