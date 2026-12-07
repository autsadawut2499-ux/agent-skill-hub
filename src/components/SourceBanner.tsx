import type { Dictionary } from "@/i18n";
import type { DataSource } from "@/lib/skills/types";

export function SourceBanner({ source, t }: { source: DataSource; t: Dictionary["source"] }) {
  if (source !== "unavailable") return null;
  return (
    <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
      {t.unavailable}
    </p>
  );
}
