import "server-only";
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

function simulatedSummary(verdict: ReviewVerdict, count: number): string {
  const head = "โหมดจำลอง (ยังไม่ได้ตั้งค่า SYSTEM_AI_API_KEY): ตรวจด้วยกฎพื้นฐานเท่านั้น";
  if (verdict === "approve") return `${head} ไม่พบปัญหา`;
  return `${head} พบ ${count} ประเด็นที่ควรแก้`;
}

/**
 * Zod validation first, then deterministic rules, then the system AI when configured.
 * The creator's AI key is stripped before any review and never reaches the system AI.
 */
export async function reviewSkill(
  input: unknown,
  options: { ai?: SystemAiConfig | null; fetchImpl?: typeof fetch } = {},
): Promise<ReviewResult> {
  const parsed = skillWriteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, stage: "validation", issues: toFieldIssues(parsed.error) };

  const draft: SkillDraft = { ...parsed.data };
  delete (draft as { aiApiKey?: string }).aiApiKey;
  const rules = ruleFindings(draft);
  const ai = options.ai === undefined ? systemAiConfig() : options.ai;

  if (ai) {
    try {
      const live = await reviewWithSystemAi(draft, ai, options.fetchImpl);
      const findings = [...rules, ...live.findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
      const ruleVerdict = verdictFrom(rules);
      const verdict = VERDICT_RANK[ruleVerdict] < VERDICT_RANK[live.verdict] ? ruleVerdict : live.verdict;
      const platformNotes = live.platformNotes ? { ...live.platformNotes, mode: "live" as const } : simulatedPlatformNotes(draft);
      return { ok: true, stage: "review", mode: "live", verdict, summary: live.summary, findings, draft, platformNotes };
    } catch (error) {
      rules.push({
        severity: "info",
        field: "(review)",
        message: `ตรวจด้วย AI ไม่สำเร็จ (${error instanceof Error ? error.message : "unknown error"}) จึงใช้โหมดจำลองแทน`,
      });
    }
  }

  const verdict = verdictFrom(rules);
  const problems = rules.filter((f) => f.severity !== "info").length;
  return { ok: true, stage: "review", mode: "simulated", verdict, summary: simulatedSummary(verdict, problems), findings: rules, draft, platformNotes: simulatedPlatformNotes(draft) };
}
