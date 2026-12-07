/**
 * Live SME search using Service Connector keys from the database (not .env.local).
 * Never prints API key values. Never invents companies.
 *
 *   npx tsx --conditions=react-server scripts/sme-from-connectors-smoke.ts "query" [country]
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { isDbConfigured, getDb, schema } from "../src/db";
import { classifyConnectorKind, resolveServiceCredentials } from "../src/lib/retrieval/resolve-credentials";
import { searchSmeCompanies } from "../src/lib/retrieval/search-sme";

async function main() {
  const query = process.argv[2]?.trim() || "industrial valves SME Thailand";
  const country = process.argv[3]?.trim() || "Thailand";

  if (!isDbConfigured()) {
    console.log(JSON.stringify({ ok: false, error: "database_not_configured" }, null, 2));
    process.exit(1);
  }

  const db = getDb();
  const rows = await db
    .select({
      ownerId: schema.creatorRuntimeConfigs.ownerId,
      workspaceKey: schema.creatorRuntimeConfigs.workspaceKey,
      skillName: schema.creatorRuntimeConfigs.skillName,
      serviceConnectors: schema.creatorRuntimeConfigs.serviceConnectors,
      updatedAt: schema.creatorRuntimeConfigs.updatedAt,
    })
    .from(schema.creatorRuntimeConfigs)
    .orderBy(schema.creatorRuntimeConfigs.updatedAt);

  const scanned = rows.map((row) => {
    const connectors = row.serviceConnectors ?? [];
    return {
      workspaceKey: row.workspaceKey,
      skillName: row.skillName,
      updatedAt: row.updatedAt?.toISOString?.() ?? String(row.updatedAt),
      connectorCount: connectors.length,
      connectors: connectors.map((c) => ({
        providerName: c.providerName,
        url: c.url,
        hasCiphertext: Boolean(c.apiKeyCiphertext),
        apiKeyHint: c.apiKeyHint,
        classifiedAs: classifyConnectorKind(c.providerName, c.url),
      })),
    };
  });

  // Prefer newest row that has a Serper-classifiable connector with ciphertext.
  const candidates = [...rows].reverse();
  let chosen: (typeof rows)[number] | null = null;
  let resolved = null as ReturnType<typeof resolveServiceCredentials> | null;

  for (const row of candidates) {
    const cred = resolveServiceCredentials(row.serviceConnectors ?? [], {
      ownerId: row.ownerId,
      workspaceKey: row.workspaceKey,
      decrypt: true,
    });
    if (cred.webSearch?.provider === "serper" && cred.webSearch.source === "database") {
      chosen = row;
      resolved = cred;
      break;
    }
    // Also accept any DB web search provider if Serper-specific not found yet.
    if (!resolved && cred.webSearch?.source === "database") {
      chosen = row;
      resolved = cred;
    }
  }

  console.log(
    JSON.stringify(
      {
        scannedRows: scanned.length,
        scanned,
        chosen: chosen
          ? {
              workspaceKey: chosen.workspaceKey,
              skillName: chosen.skillName,
              webSearchProvider: resolved?.webSearch?.provider ?? null,
              webSearchSource: resolved?.webSearch?.source ?? null,
              hasWebSearchKey: Boolean(resolved?.webSearch?.apiKey),
              connectorUrlCount: resolved?.connectorUrls.length ?? 0,
            }
          : null,
      },
      null,
      2,
    ),
  );

  if (!resolved?.webSearch?.apiKey) {
    console.error("\nBLOCKER: no Service Connector web-search key (Serper/Brave/Tavily) found in creator_runtime_configs.");
    process.exit(1);
  }

  const result = await searchSmeCompanies({
    query,
    country,
    sources: ["kompass"],
    limitPerSource: 3,
    credentials: {
      webSearch: {
        provider: resolved.webSearch.provider,
        apiKey: resolved.webSearch.apiKey,
      },
      crunchbaseApiKey: resolved.crunchbaseApiKey?.apiKey,
      smeOneId: resolved.smeOneId
        ? { apiKey: resolved.smeOneId.apiKey, baseUrl: resolved.smeOneId.baseUrl }
        : undefined,
    },
  });

  console.log("---RESULT---");
  console.log(
    JSON.stringify(
      {
        query: result.query,
        attempted: result.attempted,
        companyCount: result.companies.length,
        blocker: result.blocker,
        sources: result.sources,
        companies: result.companies.map((c) => ({
          name: c.name,
          sourceId: c.sourceId,
          sourceName: c.sourceName,
          url: c.url,
          snippet: c.snippet?.slice(0, 160) ?? null,
          location: c.location ?? null,
          country: c.country ?? null,
        })),
      },
      null,
      2,
    ),
  );

  process.exit(result.attempted ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
