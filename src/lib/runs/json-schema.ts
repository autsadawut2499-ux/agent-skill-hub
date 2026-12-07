import { z } from "zod";
import type { JsonSchema } from "@/db/schema";
import { defaultLocale, getDictionary, type Locale } from "@/i18n";

export type SchemaIssue = { path: string; message: string };

/** Top-level property names from a JSON Schema object (empty when none). */
export function schemaFields(schema: Record<string, unknown> | JsonSchema): string[] {
  const props = (schema as { properties?: unknown }).properties;
  return props && typeof props === "object" && !Array.isArray(props) ? Object.keys(props as Record<string, unknown>) : [];
}

export function validateAgainstSchema(
  schema: JsonSchema,
  value: unknown,
  locale: Locale = defaultLocale,
): { ok: true } | { ok: false; issues: SchemaIssue[] } {
  let validator: z.ZodType;
  try {
    validator = z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
  } catch {
    return { ok: false, issues: [{ path: "", message: getDictionary(locale).run.errors.unsupportedSchema }] };
  }
  const result = validator.safeParse(value);
  if (result.success) return { ok: true };
  return { ok: false, issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
}

type Node = {
  type?: string | string[];
  properties?: Record<string, Node>;
  items?: Node;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  format?: string;
};

// Builds a value that satisfies a JSON Schema, used for simulated runs.
export function exampleFromSchema(schema: JsonSchema, hint = "", key = "value"): unknown {
  const node = schema as Node;
  if (node.default !== undefined) return node.default;
  if (node.enum?.length) return node.enum[0];
  const type = Array.isArray(node.type) ? node.type[0] : node.type;
  switch (type) {
    case "object": {
      const out: Record<string, unknown> = {};
      for (const [k, child] of Object.entries(node.properties ?? {})) out[k] = exampleFromSchema(child as JsonSchema, hint, k);
      return out;
    }
    case "array": {
      const count = Math.max(node.minItems ?? 0, Math.min(node.maxItems ?? 2, 2));
      return Array.from({ length: count }, (_, i) => exampleFromSchema((node.items ?? {}) as JsonSchema, hint, `${key} ${i + 1}`));
    }
    case "integer":
    case "number": {
      const lo = node.minimum ?? 0;
      const hi = node.maximum ?? lo + 100;
      const mid = (lo + hi) / 2;
      return type === "integer" ? Math.round(mid) : Math.round(mid * 100) / 100;
    }
    case "boolean":
      return true;
    case "string":
      if (node.format === "date") return new Date().toISOString().slice(0, 10);
      if (node.format === "date-time") return new Date().toISOString();
      if (node.format === "uri") return "https://example.com";
      return hint ? `[simulated ${key}] ${hint}` : `[simulated ${key}]`;
    default:
      return null;
  }
}
