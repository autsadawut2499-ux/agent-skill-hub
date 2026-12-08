import "server-only";
import { defaultLocale, getDictionary, isLocale, type Locale } from "@/i18n";
import { fill } from "@/lib/i18n/format";
import { ensureSchemaDescriptions } from "@/lib/skills/creator";
import { skillWriteSchema, toFieldIssues, type SkillDraft } from "@/lib/skills/validation";
import { simulatedPlatformNotes } from "./platform";
import { ruleFindings } from "./rules";
import { reviewWithSystemAi, systemAiConfig, type SystemAiConfig } from "./system-ai";
import type { ReviewFinding, ReviewResult, ReviewVerdict } from "./types";

export type { ReviewResult } from "./types";

function verdictFrom(findings: ReviewFinding[]): ReviewVerdict {
  if (findings.some((f) => f.severity === "error")) return "reject";
  if (findings.some((f) => f.severity === "warning")) return "revise";
  return "approve";
}

const SEVERITY_RANK = { error: 0, warning: 1, info: 2 } as const;
const VERDICT_RANK = { reject: 0, revise: 1, approve: 2 } as const;

function simulatedSummary(locale: Locale, verdict: ReviewVerdict, count: number): string {
  const t = getDictionary(locale).create;
  const head = t.reviewSimulatedHead;
  if (verdict === "approve") return fill(t.reviewSimulatedOk, { head });
  return fill(t.reviewSimulatedIssues, { head, count });
}

function pickLocale(input: unknown): Locale {
  if (input && typeof input === "object" && "locale" in input) {
    const value = (input as { locale?: unknown }).locale;
    if (typeof value === "string" && isLocale(value)) return value;
  }
  return defaultLocale;
}

/**
 * Zod validation first, then deterministic rules, then the system AI when configured.
 * The creator's AI key is stripped before any review and never reaches the system AI.
 */
export async function reviewSkill(
  input: unknown,
  options: { ai?: SystemAiConfig | null; fetchImpl?: typeof fetch; locale?: Locale } = {},
): Promise<ReviewResult> {
  const locale = options.locale ?? pickLocale(input);
  const payload =
    input && typeof input === "object" && !Array.isArray(input)
      ? (() => {
          const { locale: _locale, ...rest } = input as Record<string, unknown>;
          return rest;
        })()
      : input;

  const parsed = skillWriteSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, stage: "validation", issues: toFieldIssues(parsed.error) };

  const draft: SkillDraft = {
    ...parsed.data,
    inputSchema: ensureSchemaDescriptions(parsed.data.inputSchema) as SkillDraft["inputSchema"],
    outputSchema: ensureSchemaDescriptions(parsed.data.outputSchema) as SkillDraft["outputSchema"],
  };
  delete (draft as { aiApiKey?: string }).aiApiKey;
  const rules = ruleFindings(draft, locale);
  const ai = options.ai === undefined ? systemAiConfig() : options.ai;
  const t = getDictionary(locale).create;

  if (ai) {
    try {
      const live = await reviewWithSystemAi(draft, ai, options.fetchImpl);
      const findings = [...rules, ...live.findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
      const ruleVerdict = verdictFrom(rules);
      const verdict = VERDICT_RANK[ruleVerdict] < VERDICT_RANK[live.verdict] ? ruleVerdict : live.verdict;
      const platformNotes = live.platformNotes ? { ...live.platformNotes, mode: "live" as const } : simulatedPlatformNotes(draft);
      return { ok: true, stage: "review", mode: "live", verdict, summary: live.summary, findings, draft, platformNotes };
    } catch (error) {
      const raw = error instanceof Error ? error.message : "unknown error";
      const detail = /HTTP 429/.test(raw)
        ? `${raw} (system AI quota/rate limit — basic rule review still applied)`
        : raw;
      rules.push({
        severity: "info",
        field: "(review)",
        message: fill(t.reviewAiFallback, { detail }),
      });
    }
  }

  const verdict = verdictFrom(rules);
  const problems = rules.filter((f) => f.severity !== "info").length;
  return {
    ok: true,
    stage: "review",
    mode: "simulated",
    verdict,
    summary: simulatedSummary(locale, verdict, problems),
    findings: rules,
    draft,
    platformNotes: simulatedPlatformNotes(draft),
  };
}
