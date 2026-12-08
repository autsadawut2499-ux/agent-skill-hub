import { z } from "zod";

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const JSON_SCHEMA_TYPES = ["object", "array", "string", "number", "integer", "boolean", "null"] as const;

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function endpointPathFor(slug: string): string {
  return `/api/v1/skills/${slug}/invoke`;
}

// Accepts a JSON object or a string holding one, as a textarea sends it.
const jsonObject = z.preprocess((value, ctx) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    ctx.addIssue({ code: "custom", message: "ต้องเป็น JSON ที่ถูกต้อง" });
    return z.NEVER;
  }
}, z.record(z.string(), z.unknown()));

const propertySchema = z
  .object({ type: z.union([z.enum(JSON_SCHEMA_TYPES), z.array(z.enum(JSON_SCHEMA_TYPES))]).optional() })
  .loose();

export const objectJsonSchema = jsonObject.pipe(
  z
    .object({
      type: z.literal("object", { error: 'JSON Schema ระดับบนต้องเป็น "type": "object"' }),
      properties: z
        .record(z.string(), propertySchema)
        .refine((p) => Object.keys(p).length > 0, "ต้องมี properties อย่างน้อย 1 ช่อง"),
      required: z.array(z.string()).optional(),
    })
    .loose()
    .superRefine((schema, ctx) => {
      for (const name of schema.required ?? []) {
        if (!(name in schema.properties)) {
          ctx.addIssue({ code: "custom", path: ["required"], message: `"${name}" อยู่ใน required แต่ไม่มีใน properties` });
        }
      }
    }),
);

export const skillStatusSchema = z.enum(["draft", "published"]);

export const skillDraftSchema = z.object({
  name: z.string().trim().min(3, "ชื่อสั้นเกินไป").max(160),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(SLUG_PATTERN, "slug ใช้ได้แค่ a-z, 0-9 และขีดกลางเดี่ยว"),
  description: z.string().trim().min(10, "คำอธิบายสั้นเกินไป").max(1000),
  prompt: z.string().trim().min(20, "คำสั่งของสกิลสั้นเกินไป").max(8000),
  provider: z.string().trim().min(2).max(60),
  providerBaseUrl: z
    .url({ protocol: /^https$/, error: "ต้องเป็น URL แบบ https" })
    .optional()
    .or(z.literal("").transform(() => undefined)),
  model: z.string().trim().min(1).max(160),
  inputSchema: objectJsonSchema,
  outputSchema: objectJsonSchema,
  status: skillStatusSchema.default("draft"),
  workflowSteps: z.array(z.string().trim().min(1).max(1000)).max(20).default([]),
  serviceConnectorUrls: z
    .array(
      z
        .string()
        .trim()
        .url({ protocol: /^https$/, error: "Service Connector ต้องเป็นลิงก์ https" })
        .max(2048),
    )
    .max(20)
    .default([]),
  sampleInput: z.record(z.string(), z.unknown()).optional(),
});

const editPinSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "รหัส PIN ต้องเป็นตัวเลข 6 หลัก")
  .optional()
  .or(z.literal("").transform(() => undefined));

// The creator's AI key travels only on create/update and is never part of a read model.
export const skillWriteSchema = skillDraftSchema.extend({
  aiApiKey: z.string().trim().min(8, "คีย์สั้นเกินไป").max(512).optional().or(z.literal("").transform(() => undefined)),
  /** Required when publishing a new card; stored as a one-way hash only. */
  editPin: editPinSchema,
});

export const skillUpdateSchema = skillWriteSchema.partial().extend({
  clearAiApiKey: z.boolean().optional(),
  /** Optional: set/replace the edit PIN when both create-form fields are filled. */
  editPin: editPinSchema,
});

export type SkillDraft = z.infer<typeof skillDraftSchema>;
export type SkillWrite = z.infer<typeof skillWriteSchema>;
export type SkillUpdate = z.infer<typeof skillUpdateSchema>;

export type FieldIssue = { path: string; message: string };

export function toFieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map((i) => ({ path: i.path.join(".") || "(root)", message: i.message }));
}
