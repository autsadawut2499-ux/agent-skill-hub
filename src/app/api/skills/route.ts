import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { reviewSkill } from "@/lib/review";
import { allowRun } from "@/lib/runs/rate-limit";
import { CREATOR_PROVIDERS } from "@/lib/skills/creator";
import { createSkill, ensureCreatorOrganization, issueAgentKey, resolveCreator, skillSlugExists } from "@/lib/skills/repository";
import { ensureRuntimeConfigForSlug } from "@/lib/skills/runtime-config";

const providerIds = new Set<string>(CREATOR_PROVIDERS.map((p) => p.id));
const orgSchema = z.object({ organization: z.string().trim().min(2).max(160) });

// Confirm step of the creator flow: validate and review again server-side, then publish.
// Cards are owned by the creator identified by X-Creator-Key (a new key is issued once if missing).
// Without a database nothing is saved and the response reports source: unavailable.
export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:create`, 10)) return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }
  const org = orgSchema.safeParse(body);
  if (!org.success) return Response.json({ ok: false, error: "invalid_organization" }, { status: 422 });
  if (!providerIds.has(String(body.provider))) return Response.json({ ok: false, error: "invalid_provider" }, { status: 422 });

  const { organization: _org, ...rest } = body;
  void _org;
  const review = await reviewSkill({ ...rest, status: "published" });
  if (!review.ok || review.verdict === "reject") return Response.json({ ok: false, error: "review_failed", review }, { status: 422 });
  if (!isDbConfigured()) return Response.json({ ok: true, saved: false, source: "unavailable", review });

  try {
    if (await skillSlugExists(review.draft.slug)) return Response.json({ ok: false, error: "slug_taken" }, { status: 409 });
    const creator = await resolveCreator(request.headers.get("x-creator-key"));
    const owner = await ensureCreatorOrganization(org.data.organization, creator.userId);
    const aiApiKey = typeof body.aiApiKey === "string" && body.aiApiKey.trim() ? body.aiApiKey.trim() : undefined;
    const editPin = typeof body.editPin === "string" && /^\d{6}$/.test(body.editPin.trim()) ? body.editPin.trim() : undefined;
    if (!editPin) return Response.json({ ok: false, error: "edit_pin_required" }, { status: 422 });
    const skill = await createSkill(owner, { ...review.draft, aiApiKey, editPin }, review.platformNotes);
    // Move Confirm-time `_draft` AI key + Service Connectors onto the published slug workspace.
    try {
      await ensureRuntimeConfigForSlug(creator.userId, skill.slug, {
        publishedUrls: skill.serviceConnectorUrls ?? [],
      });
    } catch (error) {
      console.error("Could not promote draft runtime config to published slug", error);
    }
    // Skill-scoped invoke key (ash_…) — separate from creator key (ashc_…) and from the creator's LLM API key.
    // Plaintext is returned once; only the hash is stored on this skill row.
    let agentApiKey: string | undefined;
    try {
      const issued = await issueAgentKey(skill.slug, creator.userId);
      agentApiKey = issued?.agentKey;
    } catch (error) {
      console.error("Could not auto-issue skill agent API key", error);
    }
    return Response.json(
      {
        ok: true,
        saved: true,
        source: "database",
        slug: skill.slug,
        hasAiKey: skill.hasAiKey,
        hasAgentKey: Boolean(agentApiKey),
        agentApiKey,
        endpointPath: skill.endpointPath,
        creatorKey: creator.newKey ?? undefined,
        review,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "save_failed";
    console.error("Could not save skill", error);
    if (message === "edit_pin_required") return Response.json({ ok: false, error: "edit_pin_required" }, { status: 422 });
    return Response.json({ ok: false, error: "save_failed" }, { status: 503 });
  }
}
