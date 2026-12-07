import { simulatedPlatformNotes } from "@/lib/review/platform";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { locales } from "@/i18n/config";
import { executeSkill } from "@/lib/runs/execute";
import { allowRun } from "@/lib/runs/rate-limit";
import { isCustomProvider } from "@/lib/skills/creator";
import { findCreator } from "@/lib/skills/repository";
import { getCreatorRuntimeConfigSecret, normalizeWorkspaceKey } from "@/lib/skills/runtime-config";
import type { RunnableSkill } from "@/lib/skills/types";

const MAX_BODY_BYTES = 8_000;

const bodySchema = z.object({
  workspaceKey: z.string().trim().max(80).optional(),
  locale: z.enum(locales).default("th"),
});

/**
 * Live-only test run.
 * Reads the latest persisted Workflow + AI API key from creator_runtime_configs.
 * Never falls back to simulated/mock/fabricated outputs.
 */
export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:draft-test`)) return Response.json({ error: "rate_limited" }, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(JSON.parse(raw));
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  if (!isDbConfigured()) return Response.json({ error: "database_required" }, { status: 503 });

  const ownerId = await findCreator(request.headers.get("x-creator-key"));
  if (!ownerId) return Response.json({ error: "unknown_creator" }, { status: 401 });

  const workspaceKey = normalizeWorkspaceKey(body.workspaceKey);
  const runtime = await getCreatorRuntimeConfigSecret(ownerId, workspaceKey);
  if (!runtime?.aiApiKey) {
    return Response.json({ error: "runtime_not_saved" }, { status: 422 });
  }
  if (!runtime.workflowSteps.length || !runtime.prompt.trim()) {
    return Response.json({ error: "workflow_required" }, { status: 422 });
  }
  const input = runtime.sampleInput;
  if (!input || Object.keys(input).length === 0) {
    return Response.json({ error: "sample_input_required" }, { status: 422 });
  }
  if (isCustomProvider(runtime.provider) && !runtime.providerBaseUrl) {
    return Response.json({ error: "provider_base_url_required" }, { status: 422 });
  }

  const runnable = {
    card: {
      slug: "draft",
      name: runtime.skillName || "Draft",
      description: "",
      organization: runtime.organization,
      provider: runtime.provider,
      model: runtime.model,
      inputSchema: runtime.inputSchema,
      outputSchema: { type: "object" },
      endpointPath: "",
      workflowSteps: runtime.workflowSteps,
      serviceConnectorUrls: runtime.retrievalCredentials?.connectorUrls ?? [],
      sampleInput: input,
      publishedAt: null,
      liveReady: true,
      platformNotes: simulatedPlatformNotes({
        name: runtime.skillName || "Draft",
        model: runtime.model,
        inputSchema: runtime.inputSchema,
        outputSchema: { type: "object" },
      }),
    },
    skillId: null,
    prompt: runtime.prompt,
    providerBaseUrl: runtime.providerBaseUrl,
    aiKey: runtime.aiApiKey,
  } satisfies RunnableSkill;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for await (const event of executeSkill(runnable, input, {
        locale: body.locale,
        signal: request.signal,
        liveOnly: true,
        retrievalCredentials: runtime.retrievalCredentials,
      })) {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
