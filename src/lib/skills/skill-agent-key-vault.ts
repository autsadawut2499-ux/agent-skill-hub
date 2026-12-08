/** Browser vault for creator-issued skill agent keys (ash_…), never ashc_ or LLM secrets. */

export type SkillAgentKeyEntry = {
  id: string;
  slug: string;
  key: string;
  name: string;
  kind: "agent" | "connection";
  savedAt: string;
};

const STORAGE_KEY = "ash.skillAgentKeyVault";

function readAll(): SkillAgentKeyEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is SkillAgentKeyEntry =>
        Boolean(
          row &&
            typeof row === "object" &&
            typeof (row as SkillAgentKeyEntry).id === "string" &&
            typeof (row as SkillAgentKeyEntry).slug === "string" &&
            typeof (row as SkillAgentKeyEntry).key === "string" &&
            (row as SkillAgentKeyEntry).key.startsWith("ash_") &&
            !(row as SkillAgentKeyEntry).key.startsWith("ashc_"),
        ),
    );
  } catch {
    return [];
  }
}

function writeAll(entries: SkillAgentKeyEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* ignore quota / private mode */
  }
}

/** Persist a creator-issued skill agent key locally after publish (shown once from the server). */
export function saveSkillAgentKey(input: {
  slug: string;
  key: string;
  name?: string;
  kind?: "agent" | "connection";
}): SkillAgentKeyEntry | null {
  const key = input.key.trim();
  if (!key.startsWith("ash_") || key.startsWith("ashc_")) return null;
  const existing = readAll();
  const duplicate = existing.find((e) => e.slug === input.slug && e.key === key);
  if (duplicate) return duplicate;
  const entry: SkillAgentKeyEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    slug: input.slug,
    key,
    name: input.name?.trim() || input.slug,
    kind: input.kind ?? "agent",
    savedAt: new Date().toISOString(),
  };
  writeAll([entry, ...existing]);
  return entry;
}
