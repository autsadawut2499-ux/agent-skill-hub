import "server-only";
import { decryptAiKey } from "@/lib/crypto/ai-key";
import { connectorUrlsFromStored, type PublicServiceConnector, type StoredServiceConnector } from "./service-connectors";

export type ResolvedServiceCredentials = {
  /** https links saved on Confirm (database). Used for live URL fetches. */
  connectorUrls: string[];
  /** Decrypted API keys keyed by connector URL (database first). */
  connectorApiKeys: { url: string; providerName: string; apiKey: string; source: "database" }[];
  webSearch?: { provider: "brave" | "serper" | "tavily"; apiKey: string; source: "database" | "env" };
  crunchbaseApiKey?: { apiKey: string; source: "database" | "env" };
  smeOneId?: { apiKey: string; baseUrl?: string; source: "database" | "env" };
};

type ConnectorKind = "brave" | "serper" | "tavily" | "crunchbase" | "sme_one_id";

/** Map a Service Connector row to a known live-retrieval provider. */
export function classifyConnectorKind(providerName: string, url: string): ConnectorKind | null {
  const p = providerName.trim().toLowerCase();
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    host = "";
  }

  if (p.includes("serper") || host.includes("serper.dev")) return "serper";
  if (p.includes("brave") || host.includes("brave.com") || host.includes("api.search.brave")) return "brave";
  if (p.includes("tavily") || host.includes("tavily.com")) return "tavily";
  if (p.includes("crunchbase") || host.includes("crunchbase.com")) return "crunchbase";
  if (
    (p.includes("sme") && (p.includes("one") || p.includes("oneid") || p.includes("one id"))) ||
    host.includes("oneid.sme.go.th") ||
    host.includes("sme.go.th")
  ) {
    return "sme_one_id";
  }
  return null;
}

/**
 * Promote decrypted Service Connector keys into typed retrieval slots (DB first).
 * Safe to call with empty rows.
 */
export function applyConnectorApiKeys(
  rows: { url: string; providerName: string; apiKey: string }[],
  out: ResolvedServiceCredentials,
): void {
  for (const row of rows) {
    const apiKey = row.apiKey.trim();
    if (!apiKey) continue;
    const kind = classifyConnectorKind(row.providerName, row.url);
    if (!kind) continue;
    if ((kind === "brave" || kind === "serper" || kind === "tavily") && !out.webSearch) {
      out.webSearch = { provider: kind, apiKey, source: "database" };
      continue;
    }
    if (kind === "crunchbase" && !out.crunchbaseApiKey) {
      out.crunchbaseApiKey = { apiKey, source: "database" };
      continue;
    }
    if (kind === "sme_one_id" && !out.smeOneId) {
      out.smeOneId = { apiKey, baseUrl: row.url.trim() || undefined, source: "database" };
    }
  }
}

/**
 * Resolve live retrieval config: database connector links/keys first, then env fallback.
 * Never invents keys, URLs, or company data. Never writes .env from the browser path.
 */
export function resolveServiceCredentials(
  stored: StoredServiceConnector[] | PublicServiceConnector[] | null | undefined,
  opts: { ownerId: string; workspaceKey: string; decrypt?: boolean; env?: NodeJS.ProcessEnv },
): ResolvedServiceCredentials {
  const env = opts.env ?? process.env;
  const out: ResolvedServiceCredentials = {
    connectorUrls: connectorUrlsFromStored(stored),
    connectorApiKeys: [],
  };

  if (opts.decrypt && stored?.length) {
    for (const row of stored) {
      if (!("apiKeyCiphertext" in row) || !row.apiKeyCiphertext) continue;
      try {
        const apiKey = decryptAiKey(
          row.apiKeyCiphertext,
          connectorKeyContext(opts.ownerId, opts.workspaceKey, row.url, row.providerName),
        );
        out.connectorApiKeys.push({
          url: row.url,
          providerName: row.providerName,
          apiKey,
          source: "database",
        });
      } catch {
        /* bad ciphertext — fall through to env */
      }
    }
  }

  // Database Service Connector keys → typed retrieval providers (before env).
  applyConnectorApiKeys(out.connectorApiKeys, out);

  // Env fallback for search / registry keys when the host provides them (not from the browser).
  if (!out.webSearch) {
    if (env.BRAVE_SEARCH_API_KEY?.trim()) {
      out.webSearch = { provider: "brave", apiKey: env.BRAVE_SEARCH_API_KEY.trim(), source: "env" };
    } else if (env.SERPER_API_KEY?.trim()) {
      out.webSearch = { provider: "serper", apiKey: env.SERPER_API_KEY.trim(), source: "env" };
    } else if (env.TAVILY_API_KEY?.trim()) {
      out.webSearch = { provider: "tavily", apiKey: env.TAVILY_API_KEY.trim(), source: "env" };
    } else if (env.WEB_SEARCH_API_KEY?.trim()) {
      const provider = (env.WEB_SEARCH_PROVIDER || "brave").toLowerCase();
      if (provider === "brave" || provider === "serper" || provider === "tavily") {
        out.webSearch = { provider, apiKey: env.WEB_SEARCH_API_KEY.trim(), source: "env" };
      }
    }
  }

  if (!out.crunchbaseApiKey && env.CRUNCHBASE_API_KEY?.trim()) {
    out.crunchbaseApiKey = { apiKey: env.CRUNCHBASE_API_KEY.trim(), source: "env" };
  }

  if (!out.smeOneId && env.SME_ONE_ID_API_KEY?.trim()) {
    out.smeOneId = {
      apiKey: env.SME_ONE_ID_API_KEY.trim(),
      baseUrl: env.SME_ONE_ID_BASE_URL?.trim() || undefined,
      source: "env",
    };
  }

  return out;
}

export function connectorKeyContext(ownerId: string, workspaceKey: string, url: string, providerName: string) {
  return `connector:${ownerId}:${workspaceKey}:${url}:${providerName}`;
}
