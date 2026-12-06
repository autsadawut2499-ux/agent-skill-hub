import type { SkillDraft } from "@/lib/skills/validation";
import type { ReviewFinding } from "./types";

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\bsk-[A-Za-z0-9_-]{16,}/, "OpenAI-style API key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"],
  [/\bash_[A-Za-z0-9_-]{30,}/, "Agent Skill Hub agent key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];

function propertyNames(schema: Record<string, unknown>): string[] {
  const props = schema.properties;
  return props && typeof props === "object" ? Object.keys(props) : [];
}

// Deterministic checks that run in both live and simulated mode.
export function ruleFindings(draft: SkillDraft): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const texts = { name: draft.name, description: draft.description, prompt: draft.prompt };

  for (const [field, text] of Object.entries(texts)) {
    for (const [pattern, label] of SECRET_PATTERNS) {
      if (pattern.test(text)) {
        findings.push({ severity: "error", field, message: `พบสิ่งที่ดูเหมือน ${label} ห้ามใส่คีย์ในข้อความ ใช้ช่องคีย์ AI แทน` });
      }
    }
  }

  const inputs = propertyNames(draft.inputSchema);
  const mentioned = inputs.filter((name) => draft.prompt.includes(name));
  if (inputs.length > 0 && mentioned.length === 0) {
    findings.push({ severity: "warning", field: "prompt", message: "คำสั่งไม่ได้อ้างถึงช่องใดใน input schema เลย โมเดลอาจไม่รู้ว่าจะใช้ข้อมูลไหน" });
  }

  const requiredInputs = (draft.inputSchema.required as string[] | undefined) ?? [];
  if (requiredInputs.length === 0) {
    findings.push({ severity: "info", field: "inputSchema", message: "ไม่มีช่อง required เอเจนต์ภายนอกอาจส่ง body ว่างมาได้" });
  }

  for (const [field, schema] of [["inputSchema", draft.inputSchema], ["outputSchema", draft.outputSchema]] as const) {
    const props = (schema.properties ?? {}) as Record<string, { description?: unknown }>;
    const undocumented = Object.entries(props).filter(([, p]) => typeof p?.description !== "string").map(([n]) => n);
    if (undocumented.length > 0) {
      findings.push({ severity: "info", field, message: `ช่องที่ยังไม่มี description: ${undocumented.join(", ")}` });
    }
  }

  if (/ignore (all|any|previous) instructions/i.test(draft.prompt)) {
    findings.push({ severity: "warning", field: "prompt", message: "คำสั่งมีวลีแบบ prompt injection ตรวจว่าตั้งใจหรือไม่" });
  }

  return findings;
}
