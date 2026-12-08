import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { reviewSkill } from "@/lib/review";
import { allowRun } from "@/lib/runs/rate-limit";
import { CREATOR_PROVIDERS } from "@/lib/skills/creator";
import { buildOwnerConnectorRows } from "@/lib/retrieval/resolve-credentials";
import { findCreator, getOwnedSkillDetail, updateSkill } from "@/lib/skills/repository";
import { decryptStoredConnectors, ensureRuntimeConfigForSlug, getCreatorRuntimeConfigSecret } from "@/lib/skills/runtime-config";

const providerIds = new Set<string>(CREATOR_PROVIDERS.map((p) => p.id));
const orgSchema = z.object({ organization: z.string().trim().min(2).max(160) });

async function ownerPayload(detail: NonNullable<Awaited<ReturnType<typeof getOwnedSkillDetail>>>, ownerId: string) {
  const publishedUrls = detail.skill.serviceConnectorUrls ?? [];
  // Promote `_draft` secrets onto this slug when the publish path never copied them.
  const ensured = await ensureRuntimeConfigForSlug(ownerId, detail.skill.slug, { publishedUrls });
  const runtime = await getCreatorRuntimeConfigSecret(ownerId, detail.skill.slug);
  const databaseRows = runtime
    ? decryptStoredConnectors(ownerId, detail.skill.slug, runtime.storedConnectors)
    : ensured?.serviceConnectorSecrets ?? [];
  const serviceConnectors = buildOwnerConnectorRows({
    databaseRows,
    publishedUrls,
  }).map(({ url, providerName, apiKey }) => ({ url, providerName, apiKey }));

  return {
    source: "database" as const,
    organization: detail.organization,
    skill: {
      slug: detail.skill.slug,
      name: detail.skill.name,
      description: detail.skill.description,
      status: detail.skill.status,
      provider: detail.skill.provider,
      providerBaseUrl: detail.skill.providerBaseUrl,
      model: detail.skill.model,
      prompt: detail.skill.prompt,
      endpointPath: detail.skill.endpointPath,
      workflowSteps: detail.skill.workflowSteps,
      inputSchema: detail.skill.inputSchema,
      outputSchema: detail.skill.outputSchema,
      serviceConnectorUrls: publishedUrls,
      serviceConnectors,
      sampleInput: detail.skill.sampleInput,
      hasAiKey: detail.skill.hasAiKey || Boolean(ensured?.aiApiKey || runtime?.aiApiKey),
      aiKeyHint: detail.skill.aiKeyHint || ensured?.aiKeyHint || null,
      aiApiKey: detail.skill.aiApiKey || runtime?.aiApiKey || ensured?.aiApiKey || null,
      hasEditPin: Boolean(detail.skill.hasEditPin),
      publishedAt: detail.skill.publishedAt,
    },
    connections: detail.connections.map((c) => ({
      id: c.id,
      keyHint: c.keyHint,
      clientName: c.clientName,
      lastUsedAt: c.lastUsedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    })),
    runs: detail.runs,
  };
}

// Owner-only view of one card: secret-free fields, connection list (hints) and run count.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/creator/skills/[slug]">) {
  const headers = { "Cache-Control": "no-store" };
  const { slug } = await ctx.params;
  if (!isDbConfigured()) return Response.json({ error: "unavailable" }, { status: 503, headers });
  try {
    const userId = await findCreator(request.headers.get("x-creator-key"));
    if (!userId) return Response.json({ error: "unknown_creator" }, { status: 401, headers });
    const detail = await getOwnedSkillDetail(slug, userId);
    if (!detail) return Response.json({ error: "not_found" }, { status: 404, headers });
    return Response.json(await ownerPayload(detail, userId), { headers });
  } catch (error) {
    console.error("Could not load owned skill", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}

// Owner updates an existing published card (slug stays fixed). Re-runs server review before save.
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/creator/skills/[slug]">) {
  const headers = { "Cache-Control": "no-store" };
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:update`, 10)) return Response.json({ ok: false, error: "rate_limited" }, { status: 429, headers });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "unavailable" }, { status: 503, headers });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid_body" }, { status: 400, headers });
  }
  const org = orgSchema.safeParse(body);
  if (!org.success) return Response.json({ ok: false, error: "invalid_organization" }, { status: 422, headers });
  if (!providerIds.has(String(body.provider))) return Response.json({ ok: false, error: "invalid_provider" }, { status: 422, headers });

  try {
    const userId = await findCreator(request.headers.get("x-creator-key"));
    if (!userId) return Response.json({ ok: false, error: "unknown_creator" }, { status: 401, headers });

    const { organization: _org, ...rest } = body;
    void _org;
    const review = await reviewSkill({ ...rest, slug, status: "published" });
    if (!review.ok || review.verdict === "reject") {
      return Response.json({ ok: false, error: "review_failed", review }, { status: 422, headers });
    }

    const aiApiKey = typeof body.aiApiKey === "string" && body.aiApiKey.trim() ? body.aiApiKey.trim() : undefined;
    const clearAiApiKey = body.clearAiApiKey === true;
    const editPin = typeof body.editPin === "string" && /^\d{6}$/.test(body.editPin.trim()) ? body.editPin.trim() : undefined;
    const updated = await updateSkill(
      slug,
      userId,
      { ...review.draft, slug, aiApiKey, clearAiApiKey, editPin },
      review.platformNotes,
    );
    if (!updated) return Response.json({ ok: false, error: "not_found" }, { status: 404, headers });
    return Response.json({ ok: true, saved: true, source: "database", slug: updated.slug, hasAiKey: updated.hasAiKey, review }, { headers });
  } catch (error) {
    console.error("Could not update skill", error);
    return Response.json({ ok: false, error: "save_failed" }, { status: 503, headers });
  }
}
