import type { ConnectorRowDraft } from "@/lib/retrieval/service-connectors";
import type { CreatorForm } from "@/lib/skills/creator";

const PREFIX = "ash.createDraft.v1:";

/** Session-scoped create/edit form snapshot (cleared when the tab closes). */
export type CreateFormDraft = {
  v: 1;
  workspaceKey: string;
  form: CreatorForm;
  connectors: ConnectorRowDraft[];
  /** Kept only in sessionStorage for this tab — never written to localStorage or shown publicly. */
  aiKey: string;
  slugLocked: boolean;
  savedAt: number;
};

export function draftStorageKey(workspaceKey: string): string {
  const key = workspaceKey.trim() || "_draft";
  return `${PREFIX}${key}`;
}

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function isCreatorForm(value: unknown): value is CreatorForm {
  if (!value || typeof value !== "object") return false;
  const f = value as Record<string, unknown>;
  return (
    typeof f.organization === "string" &&
    typeof f.nameLocal === "string" &&
    typeof f.nameEn === "string" &&
    typeof f.slug === "string" &&
    typeof f.description === "string" &&
    typeof f.inputJson === "string" &&
    Array.isArray(f.steps) &&
    f.steps.every((s) => typeof s === "string") &&
    (typeof f.prompt === "string" || f.prompt === undefined) &&
    typeof f.provider === "string" &&
    typeof f.model === "string" &&
    typeof f.providerBaseUrl === "string"
  );
}

function normalizeConnectors(raw: unknown): ConnectorRowDraft[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const rows: ConnectorRowDraft[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.url !== "string" || typeof row.providerName !== "string" || typeof row.apiKey !== "string") continue;
    rows.push({
      id: typeof row.id === "string" && row.id ? row.id : `row-${rows.length}`,
      url: row.url,
      providerName: row.providerName,
      apiKey: row.apiKey,
      hint: typeof row.hint === "string" ? row.hint : undefined,
    });
  }
  return rows;
}

export function readCreateDraft(workspaceKey: string): CreateFormDraft | null {
  if (!canUseSessionStorage()) return null;
  try {
    const raw = sessionStorage.getItem(draftStorageKey(workspaceKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CreateFormDraft>;
    if (parsed.v !== 1 || !isCreatorForm(parsed.form)) return null;
    const connectors = normalizeConnectors(parsed.connectors);
    const form: CreatorForm = {
      ...parsed.form,
      prompt: typeof parsed.form.prompt === "string" ? parsed.form.prompt : "",
    };
    return {
      v: 1,
      workspaceKey: workspaceKey.trim() || "_draft",
      form,
      connectors,
      aiKey: typeof parsed.aiKey === "string" ? parsed.aiKey : "",
      slugLocked: Boolean(parsed.slugLocked),
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writeCreateDraft(draft: CreateFormDraft): void {
  if (!canUseSessionStorage()) return;
  try {
    const payload: CreateFormDraft = {
      v: 1,
      workspaceKey: draft.workspaceKey.trim() || "_draft",
      form: draft.form,
      connectors: draft.connectors,
      aiKey: draft.aiKey,
      slugLocked: draft.slugLocked,
      savedAt: draft.savedAt || Date.now(),
    };
    sessionStorage.setItem(draftStorageKey(payload.workspaceKey), JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function clearCreateDraft(workspaceKey: string): void {
  if (!canUseSessionStorage()) return;
  try {
    sessionStorage.removeItem(draftStorageKey(workspaceKey));
  } catch {
    /* ignore */
  }
}
