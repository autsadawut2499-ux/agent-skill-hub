import { skillNeedsLiveRetrieval } from "@/lib/retrieval/live-context";
import { skillNeedsSmeRetrieval } from "@/lib/retrieval/sources";
import type { SkillDraft } from "@/lib/skills/validation";

/** Join creator-written instruction surfaces for conflict / external-need scans. */
export function instructionText(draft: Pick<SkillDraft, "name" | "description" | "prompt" | "workflowSteps">): string {
  return [draft.name, draft.description, draft.prompt, ...(draft.workflowSteps ?? [])].join("\n");
}

const CONFLICT_PAIRS: [RegExp, RegExp][] = [
  [/\balways\b/i, /\bnever\b/i],
  [/\bmust\b/i, /\bmust not\b/i],
  [/\brequired\b/i, /\boptional\b/i],
  [/\binclude\b/i, /\bexclude\b/i],
  [/\bonly\b/i, /\ball\b/i],
  [/ต้อง(?!ไม่)/, /ห้าม|ต้องไม่/],
  [/เสมอ/, /ห้าม|ไม่เคย|ไม่ให้/],
  [/บังคับ/, /ไม่บังคับ|ทางเลือก|optional/i],
  [/รวมทั้งหมด|ทุกแหล่ง/, /ห้ามรวม|ไม่ต้องดึง|ไม่เรียก/],
];

/**
 * Heuristic: prompt/workflow contains opposing instruction cues.
 * Returns true when both sides of a known conflict pair appear.
 */
export function hasConflictingInstructions(text: string): boolean {
  const hay = text.trim();
  if (!hay) return false;
  return CONFLICT_PAIRS.some(([a, b]) => a.test(hay) && b.test(hay));
}

/** True when the skill text implies an external API, website, or directory. */
export function needsExternalService(draft: Pick<SkillDraft, "name" | "description" | "prompt" | "workflowSteps">): boolean {
  const text = instructionText(draft);
  return skillNeedsLiveRetrieval(text) || skillNeedsSmeRetrieval(text);
}

export function hasServiceConnectors(draft: Pick<SkillDraft, "serviceConnectorUrls">): boolean {
  return (draft.serviceConnectorUrls ?? []).some((u) => /^https:\/\//i.test(u.trim()));
}
