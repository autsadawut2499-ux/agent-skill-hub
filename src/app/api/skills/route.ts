import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { reviewSkill } from "@/lib/review";
import { allowRun } from "@/lib/runs/rate-limit";
import { CREATOR_PROVIDERS } from "@/lib/skills/creator";
import { createSkill, ensureCreatorOrganization, resolveCreator, skillSlugExists } from "@/lib/skills/repository";

const providerIds = new Set<string>(CREATOR_PROVIDERS.map((p) => p.id));
const orgSchema = z.object({ organization: z.string().trim().min(2).max(160) });

// Confirm step of the creator flow: validate and review again server-side, then publish.
// Cards are owned by the creator identified by X-Creator-Key (a new key is issued once if missing).
// Without a database nothing is saved and the response says so (demo mode).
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
  const review = await reviewSkill({ ...rest, providerBaseUrl: undefined, status: "published" });
  if (!review.ok || review.verdict === "reject") return Response.json({ ok: false, error: "review_failed", review }, { status: 422 });
  if (!isDbConfigured()) return Response.json({ ok: true, saved: false, source: "demo", review });

  try {
    if (await skillSlugExists(review.draft.slug)) return Response.json({ ok: false, error: "slug_taken" }, { status: 409 });
    const creator = await resolveCreator(request.headers.get("x-creator-key"));
    const owner = await ensureCreatorOrganization(org.data.organization, creator.userId);
    const aiApiKey = typeof body.aiApiKey === "string" && body.aiApiKey.trim() ? body.aiApiKey.trim() : undefined;
    const skill = await createSkill(owner, { ...review.draft, aiApiKey }, review.platformNotes);
    return Response.json(
      { ok: true, saved: true, source: "database", slug: skill.slug, hasAiKey: skill.hasAiKey, creatorKey: creator.newKey ?? undefined, review },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Could not save skill", error);
    return Response.json({ ok: false, error: "save_failed" }, { status: 503 });
  }
}
