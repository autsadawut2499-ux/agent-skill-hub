import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { allowRun } from "@/lib/runs/rate-limit";
import { isValidConnectorUrl, normalizeConnectorUrl, normalizeProviderName } from "@/lib/retrieval/service-connectors";
import { CREATOR_PROVIDER_IDS, isCustomProvider } from "@/lib/skills/creator";
import { findCreator, getSkillForOwner, resolveCreator } from "@/lib/skills/repository";
import {
  ensureRuntimeConfigForSlug,
  getCreatorRuntimeConfigOwnerView,
  normalizeWorkspaceKey,
  upsertCreatorRuntimeConfig,
} from "@/lib/skills/runtime-config";
import { buildOwnerConnectorRows } from "@/lib/retrieval/resolve-credentials";

const connectorRowSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine((v) => isValidConnectorUrl(normalizeConnectorUrl(v)), "invalid_connector_url"),
  providerName: z.string().trim().min(1).max(120),
  apiKey: z.string().trim().min(1).max(512),
});

const writeSchema = z.object({
  workspaceKey: z.string().trim().max(80).optional(),
  provider: z.enum(CREATOR_PROVIDER_IDS),
  providerBaseUrl: z
    .string()
    .trim()
    .url()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  model: z.string().trim().min(1).max(160),
  aiApiKey: z.string().trim().min(1).max(512),
  skillName: z.string().trim().min(1).max(160),
  organization: z.string().trim().max(160).default(""),
  prompt: z.string().trim().min(1).max(8000),
  workflowSteps: z.array(z.string().trim().min(1)).min(1).max(20),
  inputSchema: z.record(z.string(), z.unknown()),
  sampleInput: z.record(z.string(), z.unknown()).refine((obj) => Object.keys(obj).length > 0, "sample_input_required"),
  /** Optional: empty when the skill needs no external API. Filled rows must be complete. */
  serviceConnectors: z.array(connectorRowSchema).max(20).default([]),
});

export async function GET(request: NextRequest) {
  if (!isDbConfigured()) return Response.json({ error: "database_required" }, { status: 503 });
  const workspaceKey = normalizeWorkspaceKey(request.nextUrl.searchParams.get("workspaceKey"));
  const ownerId = await findCreator(request.headers.get("x-creator-key"));
  if (!ownerId) return Response.json({ error: "unknown_creator" }, { status: 401 });

  const published =
    workspaceKey !== "_draft" ? await getSkillForOwner(workspaceKey, ownerId) : null;
  const publishedUrls = published?.serviceConnectorUrls ?? [];
  // Edit uses the skill slug as workspaceKey; publish historically left secrets on `_draft`.
  const config =
    workspaceKey === "_draft"
      ? await getCreatorRuntimeConfigOwnerView(ownerId, workspaceKey, { publishedUrls })
      : await ensureRuntimeConfigForSlug(ownerId, workspaceKey, { publishedUrls });
  if (!config) {
    // No saved Confirm yet — still return env/published connector rows so edit UI is not empty.
    const serviceConnectors = buildOwnerConnectorRows({ publishedUrls }).map(({ url, providerName, apiKey }) => ({
      url,
      providerName,
      apiKey,
    }));
    return Response.json(
      {
        ok: true,
        config: {
          workspaceKey,
          provider: published?.provider ?? "",
          providerBaseUrl: published?.providerBaseUrl ?? null,
          model: published?.model ?? "",
          hasAiKey: Boolean(published?.aiApiKey),
          aiKeyHint: published?.aiKeyHint ?? "",
          aiApiKey: published?.aiApiKey ?? "",
          skillName: published?.name ?? "",
          organization: "",
          prompt: published?.prompt ?? "",
          workflowSteps: published?.workflowSteps ?? [],
          inputSchema: published?.inputSchema ?? {},
          sampleInput: published?.sampleInput ?? {},
          serviceConnectors,
          serviceConnectorSecrets: serviceConnectors,
          updatedAt: new Date().toISOString(),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  // Owner-authenticated: return plaintext AI / connector keys so the create/edit UI can show and reuse them.
  return Response.json(
    {
      ok: true,
      config: {
        ...config,
        serviceConnectors: config.serviceConnectorSecrets,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:runtime-save`, 30)) return Response.json({ ok: false, error: "rate_limited" }, { status: 429 });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "database_required" }, { status: 503 });

  let body: z.infer<typeof writeSchema>;
  try {
    body = writeSchema.parse(await request.json());
  } catch {
    return Response.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }
  if (isCustomProvider(body.provider) && !body.providerBaseUrl) {
    return Response.json({ ok: false, error: "provider_base_url_required" }, { status: 422 });
  }
  const connectors = body.serviceConnectors.map((r) => ({
    url: normalizeConnectorUrl(r.url),
    providerName: normalizeProviderName(r.providerName),
    apiKey: r.apiKey.trim(),
  }));
  if (connectors.some((r) => !isValidConnectorUrl(r.url) || !r.providerName || !r.apiKey)) {
    return Response.json({ ok: false, error: "connector_fields_required" }, { status: 422 });
  }

  try {
    const creator = await resolveCreator(request.headers.get("x-creator-key"));
    const workspaceKey = normalizeWorkspaceKey(body.workspaceKey);
    await upsertCreatorRuntimeConfig({
      ownerId: creator.userId,
      workspaceKey,
      provider: body.provider,
      providerBaseUrl: body.providerBaseUrl,
      model: body.model,
      aiApiKey: body.aiApiKey,
      skillName: body.skillName,
      organization: body.organization,
      prompt: body.prompt,
      workflowSteps: body.workflowSteps,
      inputSchema: body.inputSchema,
      sampleInput: body.sampleInput,
      serviceConnectors: connectors,
    });
    const config = await getCreatorRuntimeConfigOwnerView(creator.userId, workspaceKey);
    return Response.json(
      {
        ok: true,
        saved: true,
        config: config
          ? { ...config, serviceConnectors: config.serviceConnectorSecrets }
          : undefined,
        creatorKey: creator.newKey ?? undefined,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "save_failed";
    if (message.includes("AI_KEY_ENCRYPTION_SECRET")) {
      return Response.json({ ok: false, error: "encryption_secret_required" }, { status: 503 });
    }
    console.error("Could not save creator runtime config", error);
    const mapped =
      message === "ai_key_required"
        ? "ai_key_required"
        : message === "workflow_required"
          ? "workflow_required"
          : message === "sample_input_required"
            ? "sample_input_required"
            : "save_failed";
    return Response.json({ ok: false, error: mapped }, { status: 503 });
  }
}
