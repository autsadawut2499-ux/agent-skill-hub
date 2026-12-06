import { simulatedPlatformNotes } from "@/lib/review/platform";
import { endpointPathFor } from "@/lib/skills/validation";
import type { RunnableSkill, SkillCard } from "@/lib/skills/types";

type DemoSkill = Omit<SkillCard, "endpointPath" | "liveReady" | "sampleInput" | "platformNotes"> & { prompt: string; sampleInput: Record<string, unknown> };

const DEMO_SKILLS: DemoSkill[] = [
  {
    slug: "text-summary",
    name: "Text summary / สรุปข้อความ",
    description: "Summarizes Thai or English text into short bullet points. สรุปข้อความภาษาไทยหรืออังกฤษเป็นข้อสั้นๆ",
    organization: "Skill Hub Demo",
    provider: "openai",
    model: "gpt-4o-mini",
    publishedAt: "2026-12-01T00:00:00.000Z",
    workflowSteps: ["Detect the language of the text", "Pick the most important points", "Write at most maxBullets short bullets in that language"],
    sampleInput: { text: "Next.js 16 adds a proxy file, faster builds and new caching APIs. Teams should test upgrades on a branch first.", maxBullets: 3 },
    prompt: "Summarize {{text}} into at most {{maxBullets}} short bullet points in the same language as the text.",
    inputSchema: {
      type: "object",
      required: ["text"],
      additionalProperties: false,
      properties: {
        text: { type: "string", minLength: 1, maxLength: 4000, description: "Text to summarize" },
        maxBullets: { type: "integer", minimum: 1, maximum: 8, default: 3, description: "Maximum bullet points" },
      },
    },
    outputSchema: {
      type: "object",
      required: ["bullets", "language"],
      properties: {
        bullets: { type: "array", items: { type: "string" }, description: "Summary bullet points" },
        language: { type: "string", enum: ["th", "en"], description: "Detected language" },
      },
    },
  },
  {
    slug: "invoice-extractor",
    name: "Invoice extractor / ดึงข้อมูลใบแจ้งหนี้",
    description: "Extracts vendor, total, currency and due date from invoice text. ดึงผู้ขาย ยอดรวม สกุลเงิน และวันครบกำหนดจากข้อความใบแจ้งหนี้",
    organization: "Skill Hub Demo",
    provider: "openai",
    model: "gpt-4o-mini",
    publishedAt: "2026-12-02T00:00:00.000Z",
    workflowSteps: ["Find the vendor name", "Read the total amount and ISO currency", "Convert the due date to YYYY-MM-DD"],
    sampleInput: { invoiceText: "ACME Co., Ltd. Invoice #1042. Total due: 12,500.00 THB. Payment due 15 Jan 2027." },
    prompt: "Read the invoice in {{invoiceText}} and extract the vendor name, the total amount as a number, the ISO currency code and the due date (YYYY-MM-DD).",
    inputSchema: {
      type: "object",
      required: ["invoiceText"],
      additionalProperties: false,
      properties: {
        invoiceText: { type: "string", minLength: 1, maxLength: 6000, description: "Invoice text pasted from a PDF or email" },
      },
    },
    outputSchema: {
      type: "object",
      required: ["vendor", "total", "currency", "dueDate"],
      properties: {
        vendor: { type: "string", description: "Vendor name" },
        total: { type: "number", minimum: 0, description: "Total amount" },
        currency: { type: "string", description: "ISO 4217 currency code" },
        dueDate: { type: "string", format: "date", description: "Due date" },
      },
    },
  },
  {
    slug: "review-sentiment",
    name: "Review sentiment / วิเคราะห์ความรู้สึกรีวิว",
    description: "Classifies a customer review as positive, neutral or negative with reasons. จำแนกรีวิวลูกค้าเป็นบวก กลาง หรือลบ พร้อมเหตุผล",
    organization: "Skill Hub Demo",
    provider: "openai",
    model: "gpt-4o-mini",
    publishedAt: "2026-12-03T00:00:00.000Z",
    workflowSteps: ["Read the customer review", "Classify it as positive, neutral or negative with a score", "Give up to 3 short reasons in the requested language"],
    sampleInput: { review: "อาหารอร่อย แต่รอนานเกือบชั่วโมง", language: "th" },
    prompt: "Classify the sentiment of {{review}}. Answer the reasons in {{language}}.",
    inputSchema: {
      type: "object",
      required: ["review", "language"],
      additionalProperties: false,
      properties: {
        review: { type: "string", minLength: 1, maxLength: 2000, description: "Customer review text" },
        language: { type: "string", enum: ["th", "en"], default: "th", description: "Language for the reasons" },
      },
    },
    outputSchema: {
      type: "object",
      required: ["sentiment", "score", "reasons"],
      properties: {
        sentiment: { type: "string", enum: ["positive", "neutral", "negative"], description: "Overall sentiment" },
        score: { type: "number", minimum: -1, maximum: 1, description: "Sentiment score from -1 to 1" },
        reasons: { type: "array", items: { type: "string" }, maxItems: 3, description: "Short reasons" },
      },
    },
  },
];

function toCard({ prompt: _prompt, ...skill }: DemoSkill): SkillCard {
  void _prompt;
  return { ...skill, endpointPath: endpointPathFor(skill.slug), liveReady: false, platformNotes: simulatedPlatformNotes(skill) };
}

export function listDemoSkills(query?: string): SkillCard[] {
  const q = query?.toLowerCase();
  return DEMO_SKILLS.filter(
    (s) => !q || [s.name, s.description, s.organization].some((v) => v.toLowerCase().includes(q)),
  ).map(toCard);
}

export function getDemoSkill(slug: string): SkillCard | null {
  const skill = DEMO_SKILLS.find((s) => s.slug === slug);
  return skill ? toCard(skill) : null;
}

// Demo skills have no creator key, so they always run in simulated mode.
export function getDemoRunnable(slug: string): RunnableSkill | null {
  const skill = DEMO_SKILLS.find((s) => s.slug === slug);
  return skill ? { card: toCard(skill), skillId: null, prompt: skill.prompt, providerBaseUrl: null, aiKey: null } : null;
}
