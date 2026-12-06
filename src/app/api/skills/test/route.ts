import { simulatedPlatformNotes } from "@/lib/review/platform";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/config";
import { executeSkill } from "@/lib/runs/execute";
import { validateAgainstSchema } from "@/lib/runs/json-schema";
import { allowRun } from "@/lib/runs/rate-limit";
import { CREATOR_PROVIDERS } from "@/lib/skills/creator";
import { withSystemAiRunnable } from "@/lib/skills/store";
import type { RunnableSkill } from "@/lib/skills/types";

const MAX_BODY_BYTES = 48_000;
const providerIds = CREATOR_PROVIDERS.map((p) => p.id) as [string, ...string[]];

const bodySchema = z.object({
  draft: z.object({
    name: z.string().trim().min(1).max(160),
    organization: z.string().trim().max(160).default(""),
    prompt: z.string().trim().min(1).max(8000),
    provider: z.enum(providerIds),
    model: z.string().trim().min(1).max(160),
    inputSchema: z.record(z.string(), z.unknown()),
    outputSchema: z.record(z.string(), z.unknown()).optional(),
  }),
  aiApiKey: z.string().trim().max(512).optional(),
  input: z.record(z.string(), z.unknown()),
  locale: z.enum(locales).default("th"),
});

// Test run of an unsaved draft. The creator key is used for this request only and never stored or echoed.
// Without it the hub's system AI runs the test when configured, otherwise the run is simulated.
export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:draft-test`)) return Response.json({ error: "rate_limited" }, { status: 429 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(JSON.parse(raw));
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  const { draft } = body;
  const check = validateAgainstSchema(draft.inputSchema, body.input);
  if (!check.ok) return Response.json({ error: "invalid_input", issues: check.issues }, { status: 422 });

  const runnable = withSystemAiRunnable({
    card: {
      slug: "draft",
      name: draft.name,
      description: "",
      organization: draft.organization,
      provider: draft.provider,
      model: draft.model,
      inputSchema: draft.inputSchema,
      outputSchema: draft.outputSchema ?? { type: "object" },
      endpointPath: "",
      workflowSteps: [],
      sampleInput: null,
      publishedAt: null,
      liveReady: Boolean(body.aiApiKey),
      platformNotes: simulatedPlatformNotes({ name: draft.name, model: draft.model, inputSchema: draft.inputSchema, outputSchema: draft.outputSchema ?? {} }),
    },
    skillId: null,
    prompt: draft.prompt,
    providerBaseUrl: null,
    aiKey: body.aiApiKey || null,
  } satisfies RunnableSkill)!;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for await (const event of executeSkill(runnable, body.input, { locale: body.locale, signal: request.signal, simulatedDelayMs: 20 })) {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
