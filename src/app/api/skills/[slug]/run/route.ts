import type { NextRequest } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/config";
import { resolveServiceCredentials } from "@/lib/retrieval/resolve-credentials";
import { executeSkill, type RunEvent } from "@/lib/runs/execute";
import { validateAgainstSchema } from "@/lib/runs/json-schema";
import { allowRun } from "@/lib/runs/rate-limit";
import { getRunnableSkill, saveRun } from "@/lib/skills/store";

const MAX_BODY_BYTES = 32_000;

const bodySchema = z.object({
  input: z.record(z.string(), z.unknown()),
  locale: z.enum(locales).default("th"),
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
    return Response.json({ error: "invalid_body", expected: "{ input: object, locale?: 'th' | 'en' }" }, { status: 400 });
  }

  const { source, runnable } = await getRunnableSkill(slug);
  if (!runnable) return Response.json({ error: "not_found" }, { status: 404 });
  const check = validateAgainstSchema(runnable.card.inputSchema, body.input);
  if (!check.ok) return Response.json({ error: "invalid_input", issues: check.issues }, { status: 422 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let last: RunEvent | undefined;
      const envCredentials = resolveServiceCredentials([], {
        ownerId: "public",
        workspaceKey: slug,
        decrypt: false,
      });
      for await (const event of executeSkill(runnable, body.input, {
        locale: body.locale,
        signal: request.signal,
        simulatedDelayMs: 30,
        retrievalCredentials: {
          ...envCredentials,
          connectorUrls: runnable.card.serviceConnectorUrls ?? [],
        },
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
          input: body.input,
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
