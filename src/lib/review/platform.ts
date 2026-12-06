import { z } from "zod";

const clip = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const list = z.array(clip(300)).transform((a) => a.filter(Boolean).slice(0, 8));
const noteSet = z.object({ summary: clip(600), compatibility: list, requirements: list, limitations: list });

// Validator-written notes on how a capability fits the hub: compatibility, caller requirements and limits.
export const platformNotesSchema = z.object({ th: noteSet, en: noteSet });
export type PlatformNoteSet = z.infer<typeof noteSet>;
export type PlatformNotes = z.infer<typeof platformNotesSchema> & { mode: "live" | "simulated" };

type Schema = Record<string, unknown>;
type Source = { name: string; model: string; inputSchema: Schema; outputSchema: Schema; workflowSteps?: string[] };

const fieldsOf = (s: Schema) => Object.keys((s.properties as Schema | undefined) ?? {});

// Deterministic notes used when the system AI is not configured or did not return notes.
export function simulatedPlatformNotes(s: Source): PlatformNotes {
  const inputs = fieldsOf(s.inputSchema).join(", ") || "-";
  const required = ((s.inputSchema.required as string[] | undefined) ?? []).join(", ") || "-";
  const outputs = fieldsOf(s.outputSchema).join(", ") || "-";
  const steps = s.workflowSteps?.length ?? 0;
  return {
    mode: "simulated",
    en: {
      summary: `${s.name} is published on Agent Skill Hub as a single-run JSON capability (${steps} workflow steps, model ${s.model}).`,
      compatibility: [
        "Any HTTP client or AI agent: POST JSON with Authorization: Bearer <connection key>.",
        "Open Agentic Web browser runtime through the website_run_skill site action.",
        "OpenAI tool calling or MCP-style tools: the input schema maps directly to tool parameters.",
        `Returns { mode, summary, data } with data fields: ${outputs}.`,
      ],
      requirements: [`Required input fields: ${required}.`, `Accepted input fields: ${inputs}.`, "A connection key from the card's Connect action."],
      limitations: ["One request in, one JSON result out; no long-running jobs or file uploads.", "Per-client rate limits apply.", "Runs simulated when no creator or system AI key is configured."],
    },
    th: {
      summary: `${s.name} เผยแพร่บน Agent Skill Hub เป็นความสามารถแบบรันครั้งเดียว รับและตอบเป็น JSON (${steps} ขั้นตอน, โมเดล ${s.model})`,
      compatibility: [
        "HTTP client หรือ AI agent ใดก็ได้: ส่ง POST JSON พร้อม Authorization: Bearer <คีย์เชื่อมต่อ>",
        "Browser runtime ของ Open Agentic Web ผ่าน site action website_run_skill",
        "OpenAI tool calling หรือเครื่องมือแบบ MCP: ใช้ input schema เป็นพารามิเตอร์ของเครื่องมือได้ทันที",
        `ตอบกลับ { mode, summary, data } โดย data มีช่อง: ${outputs}`,
      ],
      requirements: [`ช่อง input ที่จำเป็น: ${required}`, `ช่อง input ที่รับ: ${inputs}`, "คีย์เชื่อมต่อจากปุ่มเชื่อมต่อบนการ์ด"],
      limitations: ["ส่ง 1 คำขอ ได้ผล JSON 1 ชุด ไม่รองรับงานยาวหรืออัปโหลดไฟล์", "มีการจำกัดจำนวนครั้งต่อผู้เรียก", "ถ้าไม่มีคีย์ AI ของผู้สร้างหรือของระบบ จะรันแบบจำลอง"],
    },
  };
}
