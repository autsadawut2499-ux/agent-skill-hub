import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { fill } from "@/lib/i18n/format";
import type { SkillDraft } from "@/lib/skills/validation";
import { schemaFields } from "@/lib/runs/json-schema";
import { hasConflictingInstructions, hasServiceConnectors, instructionText, needsExternalService } from "./instruction-checks";
import type { ReviewFinding } from "./types";

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\bsk-[A-Za-z0-9_-]{16,}/, "OpenAI-style API key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"],
  [/\bash_[A-Za-z0-9_-]{30,}/, "Agent Skill Hub agent key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];

// Deterministic checks that run in both live and simulated mode.
export function ruleFindings(draft: SkillDraft, locale: Locale = "th"): ReviewFinding[] {
  const t = getDictionary(locale).create;
  const findings: ReviewFinding[] = [];
  const texts = { name: draft.name, description: draft.description, prompt: draft.prompt };

  for (const [field, text] of Object.entries(texts)) {
    for (const [pattern, label] of SECRET_PATTERNS) {
      if (pattern.test(text)) {
        findings.push({ severity: "error", field, message: fill(t.ruleSecret, { label }) });
      }
    }
  }

  const inputs = schemaFields(draft.inputSchema);
  const mentioned = inputs.filter((name) => draft.prompt.includes(name));
  if (inputs.length > 0 && mentioned.length === 0) {
    findings.push({ severity: "warning", field: "prompt", message: t.rulePromptInputs });
  }

  const requiredInputs = (draft.inputSchema.required as string[] | undefined) ?? [];
  if (requiredInputs.length === 0) {
    findings.push({ severity: "info", field: "inputSchema", message: t.ruleNoRequired });
  }

  for (const [field, schema] of [["inputSchema", draft.inputSchema], ["outputSchema", draft.outputSchema]] as const) {
    const props = (schema.properties ?? {}) as Record<string, { description?: unknown }>;
    const undocumented = Object.entries(props).filter(([, p]) => typeof p?.description !== "string").map(([n]) => n);
    if (undocumented.length > 0) {
      findings.push({ severity: "info", field, message: fill(t.ruleUndocumented, { fields: undocumented.join(", ") }) });
    }
  }

  if (/ignore (all|any|previous) instructions/i.test(draft.prompt)) {
    findings.push({ severity: "warning", field: "prompt", message: t.ruleInjection });
  }

  if (hasConflictingInstructions(instructionText(draft))) {
    findings.push({ severity: "warning", field: "prompt", message: t.ruleConflict });
  }

  // External data/services mentioned but no Service Connector links configured yet.
  if (needsExternalService(draft) && !hasServiceConnectors(draft)) {
    findings.push({ severity: "warning", field: "serviceConnectors", message: t.ruleNeedConnector });
  }

  return findings;
}
