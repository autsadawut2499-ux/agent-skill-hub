import type { Dictionary, Locale } from "@/i18n";
import type { PlatformNotes } from "@/lib/review/platform";

export function PlatformNotesView({ notes, lang, t }: { notes: PlatformNotes; lang: Locale; t: Dictionary["detail"] }) {
  const n = notes[lang];
  const groups = [[t.compatibility, n.compatibility], [t.requirements, n.requirements], [t.limitations, n.limitations]] as const;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${notes.mode === "live" ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}>
          {notes.mode === "live" ? t.platformLive : t.platformSimulated}
        </span>
        <span className="text-xs text-zinc-500">{t.platformNote}</span>
      </div>
      <p className="text-zinc-300">{n.summary}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {groups.map(([title, items]) => (
          <div key={title} className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wider text-cyan-300">{title}</h3>
            <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
        ))}
      </div>
    </div>
  );
}
