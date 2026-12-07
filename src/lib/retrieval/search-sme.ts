import { searchCrunchbase } from "./adapters/crunchbase";
import { searchSmeOneId } from "./adapters/sme-one-id";
import { getSmeSource, SME_SOURCES } from "./sources";
import type { RetrievedCompany, SmeSearchRequest, SmeSearchResult, SourceStatus } from "./types";
import { webSearch, webSearchConfig } from "./web-search";

const DEFAULT_LIMIT = 5;

/**
 * Live multi-source SME / B2B company search.
 * Uses request.credentials when provided (DB + env resolved); otherwise env-only via webSearchConfig().
 * Returns only records obtained from configured adapters. Never invents companies.
 */
export async function searchSmeCompanies(req: SmeSearchRequest): Promise<SmeSearchResult> {
  const query = req.query.trim();
  if (!query) {
    return {
      query: "",
      companies: [],
      sources: [],
      attempted: false,
      blocker: "Empty search query — provide a company, product, or industry term.",
    };
  }

  const wanted = (req.sources?.length ? req.sources : SME_SOURCES.map((s) => s.id))
    .map((id) => getSmeSource(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const limit = Math.min(Math.max(req.limitPerSource ?? DEFAULT_LIMIT, 1), 10);
  const fetchImpl = req.fetchImpl ?? fetch;
  const web = req.credentials?.webSearch
    ? { provider: req.credentials.webSearch.provider, apiKey: req.credentials.webSearch.apiKey }
    : webSearchConfig();
  const crunchbaseKey = req.credentials?.crunchbaseApiKey ?? process.env.CRUNCHBASE_API_KEY?.trim() ?? "";
  const smeOneKey = req.credentials?.smeOneId?.apiKey ?? process.env.SME_ONE_ID_API_KEY?.trim() ?? "";
  const smeOneBase = req.credentials?.smeOneId?.baseUrl ?? process.env.SME_ONE_ID_BASE_URL?.trim() ?? "";

  const companies: RetrievedCompany[] = [];
  const sources: SourceStatus[] = [];
  let attempted = false;

  for (const source of wanted) {
    if (source.id === "crunchbase") {
      if (!crunchbaseKey) {
        sources.push({
          id: source.id,
          name: source.name,
          state: "skipped",
          reason:
            "Crunchbase API key is not set in Service Connectors or CRUNCHBASE_API_KEY. Crunchbase does not allow unauthenticated live company retrieval.",
        });
        continue;
      }
      attempted = true;
      const result = await searchCrunchbase(query, { apiKey: crunchbaseKey, limit, signal: req.signal, fetchImpl });
      companies.push(...result.companies);
      sources.push(result.status);
      continue;
    }

    if (source.id === "sme_one_id") {
      if (!smeOneKey || !smeOneBase) {
        sources.push({
          id: source.id,
          name: source.name,
          state: "skipped",
          reason:
            "SME ONE ID needs an API key (Service Connector or SME_ONE_ID_API_KEY) and SME_ONE_ID_BASE_URL. Public scraping of oneid.sme.go.th is not supported.",
        });
        continue;
      }
      attempted = true;
      const result = await searchSmeOneId(query, { apiKey: smeOneKey, baseUrl: smeOneBase, limit, signal: req.signal, fetchImpl });
      companies.push(...result.companies);
      sources.push(result.status);
      continue;
    }

    if (!web) {
      sources.push({
        id: source.id,
        name: source.name,
        state: "skipped",
        reason: `${source.name} needs a Web search Service Connector (Brave/Serper/Tavily) or BRAVE_SEARCH_API_KEY / SERPER_API_KEY / TAVILY_API_KEY. No in-repo scraper for ${source.host}.`,
      });
      continue;
    }

    attempted = true;
    const countryHint = req.country?.trim() ? ` ${req.country.trim()}` : "";
    const q = `${query}${countryHint} site:${source.host}`;
    try {
      const hits = await webSearch(q, { config: web, count: limit, signal: req.signal, fetchImpl });
      const hostHits = hits.filter((h) => {
        try {
          return new URL(h.url).hostname.replace(/^www\./, "").endsWith(source.host);
        } catch {
          return false;
        }
      });
      const mapped: RetrievedCompany[] = hostHits.map((h) => ({
        name: cleanTitle(h.title, source.name),
        sourceId: source.id,
        sourceName: source.name,
        url: h.url,
        snippet: h.snippet || undefined,
      }));
      companies.push(...mapped);
      sources.push({
        id: source.id,
        name: source.name,
        state: "ok",
        resultCount: mapped.length,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "web_search_failed";
      sources.push({
        id: source.id,
        name: source.name,
        state: reason.includes("401") || reason.includes("403") ? "blocked" : "error",
        reason: `${source.name} web search failed: ${reason}`,
      });
    }
  }

  const blocker = buildBlocker(attempted, companies.length, sources);
  return { query, companies: dedupeCompanies(companies), sources, attempted, blocker };
}

function cleanTitle(title: string, sourceName: string): string {
  return title
    .replace(new RegExp(`\\s*[\\|\\-–]\\s*${sourceName}.*$`, "i"), "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

function dedupeCompanies(rows: RetrievedCompany[]): RetrievedCompany[] {
  const seen = new Set<string>();
  const out: RetrievedCompany[] = [];
  for (const row of rows) {
    const key = `${row.sourceId}|${row.url || row.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function buildBlocker(attempted: boolean, count: number, sources: SourceStatus[]): string | null {
  if (count > 0) return null;
  if (!attempted) {
    return [
      "No live SME retrieval adapters could run.",
      "Add a Web search Service Connector on the Create page (or set BRAVE_SEARCH_API_KEY / SERPER_API_KEY / TAVILY_API_KEY),",
      "and optional Crunchbase / SME ONE ID connectors.",
      "This hub does not invent company rows.",
    ].join(" ");
  }
  const reasons = sources
    .filter((s) => s.state !== "ok" || ("resultCount" in s && s.resultCount === 0))
    .map((s) => `${s.name}: ${s.state === "ok" ? "0 hits" : s.reason}`)
    .slice(0, 6);
  return `Live retrieval ran but returned no company records. ${reasons.join(" | ")}`;
}

/** Build a grounded evidence block for the LLM. Empty when nothing was retrieved. */
export function formatRetrievalEvidence(result: SmeSearchResult): string {
  const lines = [
    "## Live retrieval evidence (authoritative)",
    `Query: ${JSON.stringify(result.query)}`,
    `Companies retrieved: ${result.companies.length}`,
    `Attempted live fetch: ${result.attempted}`,
  ];
  if (result.blocker) lines.push(`Blocker: ${result.blocker}`);
  lines.push("Source status:");
  for (const s of result.sources) {
    if (s.state === "ok") lines.push(`- ${s.name}: ok (${s.resultCount})`);
    else lines.push(`- ${s.name}: ${s.state} — ${s.reason}`);
  }
  lines.push("Companies (use ONLY these; do not invent others):");
  if (!result.companies.length) {
    lines.push("- (none)");
  } else {
    for (const [i, c] of result.companies.entries()) {
      lines.push(
        `${i + 1}. ${c.name} | source=${c.sourceName}` +
          (c.url ? ` | url=${c.url}` : "") +
          (c.location ? ` | location=${c.location}` : "") +
          (c.snippet ? ` | snippet=${c.snippet.slice(0, 180)}` : ""),
      );
    }
  }
  lines.push(
    "Rules: If the list is empty, return empty company arrays / null fields and explain the blocker in summary. Never fabricate SME or B2B company data.",
  );
  return lines.join("\n");
}
