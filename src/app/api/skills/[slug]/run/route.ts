import type { NextRequest } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/config";
import { executeSkill, type RunEvent } from "@/lib/runs/execute";
import { validateAgainstSchema } from "@/lib/runs/json-schema";
import { allowRun } from "@/lib/runs/rate-limit";
import { getPublishedSkillRetrievalCredentials } from "@/lib/skills/runtime-config";
import { getRunnableSkill, saveRun } from "@/lib/skills/store";
import { buildSmeTestRunInput } from "@/lib/skills/sme-test-run";

const MAX_BODY_BYTES = 32_000;

const testRunSelectionSchema = z.object({
  /** Sole Live Test control: growth / investment opportunity signal. */
  growthSignal: z.string().trim().min(1).max(160),
});

const bodySchema = z
  .object({
    input: z.record(z.string(), z.unknown()).optional(),
    locale: z.enum(locales).default("th"),
    /** Public Test Run Mode: refuse simulated/mock fallback when no AI key is available. */
    liveOnly: z.boolean().optional(),
    /**
     * Dropdown selection for the SME public Test Run.
     * Server loads the skill's stored sample_input and merges — same shape the creator test uses.
     */
    testRunSelection: testRunSelectionSchema.optional(),
  })
  .refine((b) => Boolean(b.input) || Boolean(b.testRunSelection), {
    message: "input_or_test_run_required",
  });

// Single run of a published skill. Streams NDJSON RunEvents so the page shows live output.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/skills/[slug]/run">) {
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:${slug}`)) return Response.json({ error: "rate_limited" }, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(JSON.parse(raw));
  } catch {
    return Response.json(
      { error: "invalid_body", expected: "{ input?: object, testRunSelection?: object, locale?: 'th' | 'en', liveOnly?: boolean }" },
      { status: 400 },
    );
  }

  const { source, runnable } = await getRunnableSkill(slug);
  if (!runnable) return Response.json({ error: "not_found" }, { status: 404 });

  let input: Record<string, unknown>;
  let runnableForExec = runnable;

  if (body.testRunSelection) {
    // Match creator `/api/skills/test`: use persisted sample_input from DB, then overlay UI choices.
    const sample =
      runnable.card.sampleInput && typeof runnable.card.sampleInput === "object" && !Array.isArray(runnable.card.sampleInput)
        ? (runnable.card.sampleInput as Record<string, unknown>)
        : {};
    input = buildSmeTestRunInput(sample, body.testRunSelection);
    // Creator test uses a loose output schema so live model JSON is not rejected after a successful run.
    runnableForExec = {
      ...runnable,
      card: {
        ...runnable.card,
        outputSchema: { type: "object" },
      },
    };
  } else {
    input = body.input ?? {};
    const check = validateAgainstSchema(runnable.card.inputSchema, input);
    if (!check.ok) return Response.json({ error: "invalid_input", issues: check.issues }, { status: 422 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let last: RunEvent | undefined;
      // DB Service Connectors (Serper etc.) first, then env — never expose keys to the client.
      const retrievalCredentials = await getPublishedSkillRetrievalCredentials(
        slug,
        runnable.card.serviceConnectorUrls ?? [],
      );
      for await (const event of executeSkill(runnableForExec, input, {
        locale: body.locale,
        signal: request.signal,
        simulatedDelayMs: 30,
        liveOnly: body.liveOnly === true || Boolean(body.testRunSelection),
        retrievalCredentials,
      })) {
        last = event;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      }
      controller.close();
      if (runnable.skillId && last && (last.type === "result" || last.type === "error")) {
        await saveRun({
          skillId: runnable.skillId,
          source: "web",
          mode: last.mode,
          input,
          summary: last.type === "result" ? last.summary : "",
          output: last.type === "result" ? last.data : {},
          error: last.type === "error" ? last.message : null,
          durationMs: last.durationMs,
        });
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Data-Source": source,
    },
  });
}
