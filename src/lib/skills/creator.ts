import type { JsonSchema } from "@/db/schema";
import { slugify, type SkillWrite } from "./validation";

// Providers a creator can pick; the server maps each id to a fixed base URL.
export const CREATOR_PROVIDERS = [
  { id: "gemini", label: "Google Gemini", model: "gemini-3-flash-preview" },
  { id: "openai", label: "OpenAI", model: "gpt-4o-mini" },
  { id: "openrouter", label: "OpenRouter", model: "openai/gpt-4o-mini" },
] as const;

export type CreatorForm = {
  organization: string;
  name: string;
  slug: string;
  description: string;
  inputJson: string;
  steps: string[];
  provider: string;
  model: string;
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

export function draftSlug(name: string): string {
  return slugify(name) || `skill-${Date.now().toString(36)}`;
}

export function composePrompt(form: Pick<CreatorForm, "organization" | "name">, steps: string[], inputFields: string[]): string {
  const lines = steps.map((s) => s.trim()).filter(Boolean).map((s, i) => `${i + 1}. ${s}`);
  return [
    `You are "${form.name.trim()}", an AI agent capability published by ${form.organization.trim()}.`,
    `Input fields: ${inputFields.join(", ")}.`,
    "Follow these workflow steps in order:",
    ...lines,
  ].join("\n");
}

// The draft sent to review, test and save; the output schema comes from a successful test run.
export function buildDraft(form: CreatorForm, outputSchema: JsonSchema | null): Omit<SkillWrite, "aiApiKey"> | null {
  const sample = parseJsonObject(form.inputJson);
  if (!sample) return null;
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    description: form.description.trim(),
    prompt: composePrompt(form, form.steps, Object.keys(sample)),
    provider: form.provider,
    providerBaseUrl: undefined,
    model: form.model.trim(),
    inputSchema: inferSchema(sample) as SkillWrite["inputSchema"],
    outputSchema: (outputSchema ?? { type: "object" }) as SkillWrite["outputSchema"],
    status: "published",
    workflowSteps: form.steps.map((step) => step.trim()).filter(Boolean),
    sampleInput: sample,
  };
}
