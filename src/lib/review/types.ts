import type { PlatformNotes } from "./platform";
import type { FieldIssue, SkillDraft } from "@/lib/skills/validation";

export type ReviewMode = "live" | "simulated";
export type ReviewVerdict = "approve" | "revise" | "reject";
export type ReviewFinding = { severity: "error" | "warning" | "info"; field: string; message: string };

export type ReviewResult =
  | { ok: false; stage: "validation"; issues: FieldIssue[] }
  | {
      ok: true;
      stage: "review";
      mode: ReviewMode;
      verdict: ReviewVerdict;
      summary: string;
      findings: ReviewFinding[];
      draft: SkillDraft;
      platformNotes: PlatformNotes;
    };
