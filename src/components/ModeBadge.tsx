import type { Dictionary } from "@/i18n";

export function ModeBadge({ live, t }: { live: boolean; t: Dictionary["card"] }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${live ? "bg-emerald-400/15 text-emerald-200" : "bg-cyan-400/10 text-cyan-200"}`}>
      {live ? t.live : t.simulated}
    </span>
  );
}
