import type { NextRequest } from "next/server";
import { z } from "zod";
import { locales } from "@/i18n/config";
import { readBearerToken } from "@/lib/crypto/agent-key";
import { chatSkill, type RunEvent } from "@/lib/runs/execute";
import { allowRun } from "@/lib/runs/rate-limit";
import { getRunnableSkill, saveRun, verifyConnection } from "@/lib/skills/store";

const MAX_BODY_BYTES = 48_000;

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(20)
    .refine((m) => m.at(-1)?.role === "user", "The last message must be from the user."),
  locale: z.enum(locales).default("th"),
});

// Public chat with a skill's agent. A connection key is optional (API invoke still requires one).
// Streams NDJSON RunEvents. The creator AI key never leaves the server.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/skills/[slug]/chat">) {
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:chat:${slug}`)) return Response.json({ error: "rate_limited" }, { status: 429 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(JSON.parse(raw));
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  const { source, runnable } = await getRunnableSkill(slug);
  if (!runnable) return Response.json({ error: "not_found" }, { status: 404 });
  const token = readBearerToken(request.headers.get("authorization"));
  const connection = token ? await verifyConnection(runnable, token) : { ok: false, connectionId: null };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let last: RunEvent | undefined;
      for await (const event of chatSkill(runnable, body.messages, { locale: body.locale, signal: request.signal, simulatedDelayMs: 20 })) {
        last = event;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      }
      controller.close();
      if (runnable.skillId && last && (last.type === "result" || last.type === "error")) {
        await saveRun({
          skillId: runnable.skillId,
          connectionId: connection.ok ? connection.connectionId : null,
          source: "web",
          mode: last.mode,
          input: { chat: body.messages.at(-1)!.content },
          summary: last.type === "result" ? last.summary : "",
          output: {},
          error: last.type === "error" ? last.message : null,
          durationMs: last.durationMs,
        });
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Data-Source": source },
  });
}
