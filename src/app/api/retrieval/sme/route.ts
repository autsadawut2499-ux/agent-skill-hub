import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { SME_SOURCE_IDS, searchSmeCompanies } from "@/lib/retrieval";
import type { ResolvedServiceCredentials } from "@/lib/retrieval/resolve-credentials";
import { allowRun } from "@/lib/runs/rate-limit";
import { findCreator } from "@/lib/skills/repository";
import { getCreatorRuntimeConfigSecret } from "@/lib/skills/runtime-config";

const sourceIdSchema = z.string().refine((id): id is (typeof SME_SOURCE_IDS)[number] => SME_SOURCE_IDS.includes(id), {
  message: "unknown_source",
});

const bodySchema = z.object({
  query: z.string().trim().min(1).max(200),
  country: z.string().trim().max(80).optional(),
  sources: z.array(sourceIdSchema).max(SME_SOURCE_IDS.length).optional(),
  limitPerSource: z.number().int().min(1).max(10).optional(),
  /** Optional create/edit workspace; used with X-Creator-Key to load Service Connector keys from DB. */
  workspaceKey: z.string().trim().max(80).optional(),
});

function toSearchCredentials(cred: ResolvedServiceCredentials | undefined) {
  if (!cred) return undefined;
  return {
    webSearch: cred.webSearch
      ? { provider: cred.webSearch.provider, apiKey: cred.webSearch.apiKey }
      : undefined,
    crunchbaseApiKey: cred.crunchbaseApiKey?.apiKey,
    smeOneId: cred.smeOneId ? { apiKey: cred.smeOneId.apiKey, baseUrl: cred.smeOneId.baseUrl } : undefined,
  };
}

/**
 * Live SME / B2B retrieval smoke endpoint.
 * Prefers Service Connector keys from the creator runtime DB when X-Creator-Key is sent;
 * otherwise falls back to host env keys. Never invents companies.
 */
export async function POST(request: NextRequest) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:sme-retrieval`)) return Response.json({ error: "rate_limited" }, { status: 429 });

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  let credentials = undefined as ReturnType<typeof toSearchCredentials>;
  const creatorKey = request.headers.get("x-creator-key");
  if (creatorKey && isDbConfigured()) {
    try {
      const ownerId = await findCreator(creatorKey);
      if (ownerId) {
        const runtime = await getCreatorRuntimeConfigSecret(ownerId, body.workspaceKey || "_draft");
        credentials = toSearchCredentials(runtime?.retrievalCredentials);
      }
    } catch {
      /* fall through to env-only search */
    }
  }

  const result = await searchSmeCompanies({
    query: body.query,
    country: body.country,
    sources: body.sources,
    limitPerSource: body.limitPerSource,
    signal: request.signal,
    credentials,
  });

  return Response.json(
    {
      ...result,
      credentialSource: credentials?.webSearch
        ? "service_connector"
        : process.env.SERPER_API_KEY || process.env.BRAVE_SEARCH_API_KEY || process.env.TAVILY_API_KEY || process.env.WEB_SEARCH_API_KEY
          ? "env"
          : "none",
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function GET() {
  return Response.json({
    purpose: "Live SME/B2B company retrieval (no fabricated rows)",
    sources: SME_SOURCE_IDS,
    requiredEnv: {
      webSearch: ["BRAVE_SEARCH_API_KEY", "SERPER_API_KEY", "TAVILY_API_KEY", "WEB_SEARCH_API_KEY"],
      crunchbase: ["CRUNCHBASE_API_KEY"],
      smeOneId: ["SME_ONE_ID_API_KEY", "SME_ONE_ID_BASE_URL"],
    },
  });
}
