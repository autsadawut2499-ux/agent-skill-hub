import type { NextRequest } from "next/server";
import { isLocale } from "@/i18n";
import { readBearerToken } from "@/lib/crypto/agent-key";
import { resolveServiceCredentials } from "@/lib/retrieval/resolve-credentials";
import { executeSkill, type RunEvent } from "@/lib/runs/execute";
import { validateAgainstSchema } from "@/lib/runs/json-schema";
import { allowRun } from "@/lib/runs/rate-limit";
import { getRunnableSkill, saveRun, verifyConnection } from "@/lib/skills/store";

const MAX_BODY_BYTES = 32_000;

// External-agent API: the JSON body is the skill input; the response is { mode, summary, data }.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/v1/skills/[slug]/invoke">) {
  const { slug } = await ctx.params;
  const key = readBearerToken(request.headers.get("authorization"));
  if (!key) return Response.json({ error: "connection_required", hint: "Authorization: Bearer ash_..." }, { status: 401 });
  if (!allowRun(`${key.slice(-12)}:invoke:${slug}`)) return Response.json({ error: "rate_limited" }, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "invalid_body" }, { status: 400 });

  const { source, runnable } = await getRunnableSkill(slug);
  if (!runnable) return Response.json({ error: "not_found" }, { status: 404 });
  const connection = await verifyConnection(runnable, key);
  if (!connection.ok) return Response.json({ error: "invalid_key" }, { status: 401 });
  const check = validateAgainstSchema(runnable.card.inputSchema, input);
  if (!check.ok) return Response.json({ error: "invalid_input", issues: check.issues }, { status: 422 });

  const lang = request.nextUrl.searchParams.get("locale") ?? "en";
  const envCredentials = resolveServiceCredentials([], { ownerId: "public", workspaceKey: slug, decrypt: false });
  let last: RunEvent | undefined;
  for await (const event of executeSkill(runnable, input as Record<string, unknown>, {
    locale: isLocale(lang) ? lang : "en",
    signal: request.signal,
    retrievalCredentials: {
      ...envCredentials,
      connectorUrls: runnable.card.serviceConnectorUrls ?? [],
    },
  }))
    last = event;
  if (!last || (last.type !== "result" && last.type !== "error")) return Response.json({ error: "run_failed" }, { status: 502 });
  if (runnable.skillId) {
    await saveRun({
      skillId: runnable.skillId,
      connectionId: connection.connectionId,
      source: "agent_api",
      mode: last.mode,
      input: input as Record<string, unknown>,
      summary: last.type === "result" ? last.summary : "",
      output: last.type === "result" ? last.data : {},
      error: last.type === "error" ? last.message : null,
      durationMs: last.durationMs,
    });
  }
  const headers = { "X-Data-Source": source, "Cache-Control": "no-store" };
  if (last.type === "error") return Response.json({ error: "run_failed", mode: last.mode, message: last.message }, { status: 502, headers });
  return Response.json({ mode: last.mode, summary: last.summary, data: last.data, durationMs: last.durationMs }, { headers });
}

// CORS preflight for browser-based agents (Access-Control-Allow-Origin comes from next.config.ts).
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "86400" },
  });
}
