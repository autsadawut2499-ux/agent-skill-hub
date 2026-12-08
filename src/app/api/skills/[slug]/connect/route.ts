import type { NextRequest } from "next/server";
import { z } from "zod";
import { allowRun } from "@/lib/runs/rate-limit";
import { getRunnableSkill, requestConnection, verifyConnection } from "@/lib/skills/store";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), name: z.string().trim().min(1).max(120).optional() }),
  z.object({ action: z.literal("verify"), key: z.string().trim().min(8).max(200) }),
]);

/**
 * Per-card external connection API (scoped by skill slug → skillId).
 * - request: issue ash_ connection key (plaintext once; hash stored). Not creator/LLM secrets.
 * - verify: check a key against this card only (401 if wrong key, 404 if card missing).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/skills/[slug]/connect">) {
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "invalid_body", expected: "{ action: 'request', name? } | { action: 'verify', key }" }, { status: 400 });
  }
  if (!allowRun(`${client}:connect:${body.action}`, body.action === "request" ? 5 : 20)) return Response.json({ error: "rate_limited" }, { status: 429 });

  if (body.action === "request") {
    try {
      const issued = await requestConnection(slug, body.name);
      if (!issued) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json(issued, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      console.error("Could not issue connection key", error);
      return Response.json({ error: "connect_failed" }, { status: 503 });
    }
  }
  const { runnable } = await getRunnableSkill(slug);
  if (!runnable) return Response.json({ error: "not_found" }, { status: 404 });
  const { ok } = await verifyConnection(runnable, body.key);
  return Response.json({ ok }, { status: ok ? 200 : 401 });
}
