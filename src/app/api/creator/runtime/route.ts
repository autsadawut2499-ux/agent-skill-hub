import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { allowRun } from "@/lib/runs/rate-limit";
import { isValidConnectorUrl, normalizeConnectorUrl, normalizeProviderName } from "@/lib/retrieval/service-connectors";
import { CREATOR_PROVIDER_IDS, isCustomProvider } from "@/lib/skills/creator";
import { findCreator, resolveCreator } from "@/lib/skills/repository";
import {
  getCreatorRuntimeConfig,
  normalizeWorkspaceKey,
  upsertCreatorRuntimeConfig,
} from "@/lib/skills/runtime-config";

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

  const config = await getCreatorRuntimeConfig(ownerId, workspaceKey);
  if (!config) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ ok: true, config }, { headers: { "Cache-Control": "no-store" } });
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
    const config = await upsertCreatorRuntimeConfig({
      ownerId: creator.userId,
      workspaceKey: normalizeWorkspaceKey(body.workspaceKey),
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
    return Response.json(
      { ok: true, saved: true, config, creatorKey: creator.newKey ?? undefined },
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
