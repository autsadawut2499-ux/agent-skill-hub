import type { NextRequest } from "next/server";
import { isDbConfigured } from "@/db";
import { allowRun } from "@/lib/runs/rate-limit";
import { endpointPathFor } from "@/lib/skills/validation";
import { findCreator, getSkillForOwner, issueAgentKey } from "@/lib/skills/repository";

/**
 * Owner-only: issue (or rotate) the skill-scoped invoke API key (ash_…).
 * Plaintext returned once; only the hash is stored. Separate from creator key and LLM keys.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/creator/skills/[slug]/agent-key">) {
  const headers = { "Cache-Control": "no-store" };
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:agent-key:${slug}`, 10)) {
    return Response.json({ ok: false, error: "rate_limited" }, { status: 429, headers });
  }
  if (!isDbConfigured()) return Response.json({ ok: false, error: "unavailable" }, { status: 503, headers });

  try {
    const userId = await findCreator(request.headers.get("x-creator-key"));
    if (!userId) return Response.json({ ok: false, error: "unknown_creator" }, { status: 401, headers });

    const skill = await getSkillForOwner(slug, userId);
    if (!skill) return Response.json({ ok: false, error: "not_found" }, { status: 404, headers });

    const issued = await issueAgentKey(slug, userId);
    if (!issued?.agentKey) return Response.json({ ok: false, error: "issue_failed" }, { status: 503, headers });

    return Response.json(
      {
        ok: true,
        agentApiKey: issued.agentKey,
        endpointPath: skill.endpointPath || endpointPathFor(slug),
        slug,
      },
      { headers },
    );
  } catch (error) {
    console.error("Could not issue skill agent API key", error);
    return Response.json({ ok: false, error: "issue_failed" }, { status: 503, headers });
  }
}
