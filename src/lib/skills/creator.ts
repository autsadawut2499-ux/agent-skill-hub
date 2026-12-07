import type { JsonSchema } from "@/db/schema";
import { DEFAULT_CREATOR_PROVIDER, isCustomProvider } from "./providers";
import { slugify, type SkillWrite } from "./validation";

export {
  CREATOR_PROVIDERS,
  CREATOR_PROVIDER_IDS,
  DEFAULT_CREATOR_PROVIDER,
  findCreatorProvider,
  isCustomProvider,
  type CreatorProvider,
} from "./providers";

export type CreatorForm = {
  organization: string;
  nameLocal: string;
  nameEn: string;
  slug: string;
  description: string;
  /** Capability JSON: plain sample input, or { sampleInput, description?, workflowSteps?, provider?, model? }. */
  inputJson: string;
  steps: string[];
  provider: string;
  model: string;
  /** Required when provider is Custom (OpenAI-Compatible). */
  providerBaseUrl: string;
};

/** Canonical English step stored in drafts; UI may show a localized label. */
export const JSON_EXPORT_STEP =
  "Export the final result as a JSON file (a valid JSON object only; never include API keys or secrets).";

export function emptyCreatorForm(sampleJson: string): CreatorForm {
  return {
    organization: "",
    nameLocal: "",
    nameEn: "",
    slug: "",
    description: "",
    inputJson: sampleJson,
    steps: [""],
    provider: DEFAULT_CREATOR_PROVIDER.id,
    model: DEFAULT_CREATOR_PROVIDER.model,
    providerBaseUrl: "",
  };
}

export type CapabilityImport = {
  sampleInput: Record<string, unknown>;
  description?: string;
  workflowSteps?: string[];
  provider?: string;
  model?: string;
};

// Builds a JSON Schema describing an example value; every key of an example object is required.
export function inferSchema(value: unknown): JsonSchema {
  if (Array.isArray(value)) return { type: "array", items: value.length ? inferSchema(value[0]) : {} };
  if (value === null) return { type: "null" };
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return {
      type: "object",
      properties: Object.fromEntries(entries.map(([k, v]) => [k, inferSchema(v)])),
      required: entries.map(([k]) => k),
    };
  }
  if (typeof value === "number") return { type: Number.isInteger(value) ? "integer" : "number" };
  if (typeof value === "boolean") return { type: "boolean" };
  return { type: "string" };
}

export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function parseCapabilityJson(text: string): CapabilityImport | null {
  const obj = parseJsonObject(text);
  if (!obj) return null;
  const sample = obj.sampleInput;
  if (sample && typeof sample === "object" && !Array.isArray(sample)) {
    const steps = Array.isArray(obj.workflowSteps)
      ? obj.workflowSteps.filter((s): s is string => typeof s === "string").map((s) => s.trim()).filter(Boolean)
      : undefined;
    return {
      sampleInput: sample as Record<string, unknown>,
      description: typeof obj.description === "string" ? obj.description : undefined,
      workflowSteps: steps?.length ? steps : undefined,
      provider: typeof obj.provider === "string" ? obj.provider : undefined,
      model: typeof obj.model === "string" ? obj.model : undefined,
    };
  }
  return { sampleInput: obj };
}

export function draftSlug(name: string): string {
  return slugify(name) || `skill-${Date.now().toString(36)}`;
}

export function formatCapabilityName(nameEn: string, nameLocal: string): string {
  const en = nameEn.trim();
  const local = nameLocal.trim();
  if (en && local) return `${en} / ${local}`;
  return en || local;
}

export function splitCapabilityName(name: string): { nameEn: string; nameLocal: string } {
  const idx = name.indexOf(" / ");
  if (idx === -1) return { nameEn: name, nameLocal: "" };
  return { nameEn: name.slice(0, idx), nameLocal: name.slice(idx + 3) };
}

export function isJsonExportStep(step: string): boolean {
  const s = step.trim().toLowerCase();
  if (!s) return false;
  if (s === JSON_EXPORT_STEP.toLowerCase()) return true;
  return /export.*\bjson\b|\bjson\b.*export|ส่งออก.*json|json.*ส่งออก/.test(s);
}

/** Ensures workflow steps end with the canonical JSON export step (idempotent). */
export function withJsonExportStep(steps: string[]): string[] {
  const body = steps.map((s) => s.trim()).filter(Boolean);
  while (body.length && isJsonExportStep(body[body.length - 1]!)) body.pop();
  return [...body, JSON_EXPORT_STEP];
}

/** Editable rows only — strips a trailing JSON export step so the UI can show it locked. */
export function withoutJsonExportStep(steps: string[]): string[] {
  const body = steps.map((s) => s.trim()).filter(Boolean);
  while (body.length && isJsonExportStep(body[body.length - 1]!)) body.pop();
  return body.length ? body : [""];
}

/**
 * Skill-specific prompt body: identity, input field names, and workflow steps.
 * Fixed runtime rules (structured JSON, schema boundaries) are applied separately at execution time.
 */
export function composePrompt(
  form: Pick<CreatorForm, "organization" | "nameEn" | "nameLocal">,
  steps: string[],
  inputFields: string[],
): string {
  const lines = withJsonExportStep(steps).map((s, i) => `${i + 1}. ${s}`);
  const label = formatCapabilityName(form.nameEn, form.nameLocal);
  return [
    `You are "${label}", an AI agent capability published by ${form.organization.trim() || "its creator"}.`,
    `Accepted input fields: ${inputFields.join(", ") || "(none listed)"}.`,
    "Follow these workflow steps in order:",
    ...lines,
  ].join("\n");
}

// The draft sent to review, test and save; the output schema comes from a successful test run.
export function buildDraft(form: CreatorForm, outputSchema: JsonSchema | null): Omit<SkillWrite, "aiApiKey"> | null {
  const imported = parseCapabilityJson(form.inputJson);
  if (!imported) return null;
  const name = formatCapabilityName(form.nameEn, form.nameLocal);
  const slug = form.slug.trim() || draftSlug(form.nameEn || form.nameLocal);
  if (!name || !slug) return null;
  const description =
    form.description.trim() ||
    imported.description?.trim() ||
    `${name} — JSON capability card for external agents.`;
  const workflowSteps = withJsonExportStep(form.steps);
  return {
    name,
    slug,
    description: description.slice(0, 1000),
    prompt: composePrompt(form, workflowSteps, Object.keys(imported.sampleInput)),
    provider: form.provider,
    providerBaseUrl: isCustomProvider(form.provider) ? form.providerBaseUrl.trim() || undefined : undefined,
    model: form.model.trim(),
    inputSchema: inferSchema(imported.sampleInput) as SkillWrite["inputSchema"],
    outputSchema: (outputSchema ?? { type: "object" }) as SkillWrite["outputSchema"],
    status: "published",
    workflowSteps,
    serviceConnectorUrls: [],
    sampleInput: imported.sampleInput,
  };
}
