import { extractSmeSearchInput } from "./query";
import { extractUrls, fetchWorkflowUrls, type FetchedPage } from "./fetch-urls";
import type { ResolvedServiceCredentials } from "./resolve-credentials";
import { searchSmeCompanies, formatRetrievalEvidence } from "./search-sme";
import { skillNeedsSmeRetrieval, SME_SOURCES } from "./sources";
import type { SmeSearchResult } from "./types";

export type LiveRetrievalContext = {
  sme: SmeSearchResult | null;
  pages: FetchedPage[];
  needed: boolean;
  evidence: string;
};

const NEED_HINTS = [
  "http://",
  "https://",
  "fetch",
  "crawl",
  "scrape",
  "website",
  "web search",
  "ค้นหา",
  "แหล่ง",
  "เว็บไซต์",
];

/** True when workflow/prompt implies live external retrieval. */
export function skillNeedsLiveRetrieval(text: string): boolean {
  const hay = text.toLowerCase();
  if (skillNeedsSmeRetrieval(hay)) return true;
  if (extractUrls(text).length > 0) return true;
  return NEED_HINTS.some((h) => hay.includes(h));
}

function deriveQuery(input: Record<string, unknown>, fallback: string): string {
  const extracted = extractSmeSearchInput(input);
  if (extracted.query) return extracted.query;
  const parts = Object.values(input).filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  if (parts.length) return parts.join(" ").slice(0, 200);
  return fallback.trim().slice(0, 200);
}

function sourcesMentionedInText(text: string): string[] | undefined {
  const hay = text.toLowerCase();
  const ids = SME_SOURCES.filter((s) => hay.includes(s.id.replaceAll("_", " ")) || hay.includes(s.name.toLowerCase()) || hay.includes(s.host)).map(
    (s) => s.id,
  );
  return ids.length ? ids : undefined;
}

/**
 * Run live retrieval for a skill: Service Connector links + workflow URLs + SME sources.
 * Never invents company or page content.
 */
export async function gatherLiveRetrieval(
  skillText: string,
  input: Record<string, unknown>,
  opts: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    skillName?: string;
    credentials?: ResolvedServiceCredentials;
  } = {},
): Promise<LiveRetrievalContext> {
  const connectorUrls = opts.credentials?.connectorUrls ?? [];
  const needed = skillNeedsLiveRetrieval(skillText) || connectorUrls.length > 0;
  if (!needed) {
    return { sme: null, pages: [], needed: false, evidence: "" };
  }

  const urls = [...new Set([...connectorUrls, ...extractUrls(skillText)])];
  const pages = urls.length ? await fetchWorkflowUrls(urls, { signal: opts.signal, fetchImpl: opts.fetchImpl }) : [];

  let sme: SmeSearchResult | null = null;
  if (skillNeedsSmeRetrieval(skillText) || sourcesMentionedInText(skillText)?.length) {
    const { country } = extractSmeSearchInput(input);
    const query = deriveQuery(input, opts.skillName || "");
    const cred = opts.credentials;
    sme = await searchSmeCompanies({
      query: query || "SME",
      country,
      sources: sourcesMentionedInText(skillText),
      signal: opts.signal,
      fetchImpl: opts.fetchImpl,
      credentials: cred
        ? {
            webSearch: cred.webSearch
              ? { provider: cred.webSearch.provider, apiKey: cred.webSearch.apiKey }
              : undefined,
            crunchbaseApiKey: cred.crunchbaseApiKey?.apiKey,
            smeOneId: cred.smeOneId
              ? { apiKey: cred.smeOneId.apiKey, baseUrl: cred.smeOneId.baseUrl }
              : undefined,
          }
        : undefined,
    });
  }

  const evidence = formatLiveEvidence(sme, pages);
  return { sme, pages, needed: true, evidence };
}

export function formatLiveEvidence(sme: SmeSearchResult | null, pages: FetchedPage[]): string {
  const blocks: string[] = [];
  if (sme) {
    blocks.push(formatRetrievalEvidence(sme));
  } else {
    blocks.push("## Live retrieval evidence (authoritative)");
  }
  blocks.push("### Service Connector / workflow URL fetches");
  if (!pages.length) {
    blocks.push("- (no connector or workflow URLs, or none fetched)");
  } else {
    for (const [i, page] of pages.entries()) {
      if (page.ok) {
        blocks.push(
          `${i + 1}. OK ${page.url}` +
            (page.title ? ` | title=${page.title}` : "") +
            (page.text ? ` | text=${page.text.slice(0, 500)}` : ""),
        );
      } else {
        blocks.push(`${i + 1}. FAIL ${page.url} — ${page.error ?? `http_${page.status}`}`);
      }
    }
  }
  blocks.push(
    "Rules: Use ONLY this live evidence for external facts. If evidence is empty or failed, say so in summary and do not invent companies, contacts, or page content. Return structured JSON matching the workflow (summary + data).",
  );
  return blocks.join("\n");
}
