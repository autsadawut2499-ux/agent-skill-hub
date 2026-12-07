import type { SmeSourceDefinition } from "./types";

/**
 * B2B / SME directories referenced by creator skill workflows.
 * None of these are built into the LLM — each needs a live adapter + credentials or web search.
 */
export const SME_SOURCES: readonly SmeSourceDefinition[] = [
  {
    id: "kompass",
    name: "Kompass",
    kind: "web_search",
    host: "kompass.com",
    apiKeyEnv: "KOMPASS_API_KEY",
    notes: "Commercial directory. Official Kompass web service is sales-gated; without KOMPASS_API_KEY we site-scope web search only.",
  },
  {
    id: "crunchbase",
    name: "Crunchbase",
    kind: "official_api",
    host: "crunchbase.com",
    apiKeyEnv: "CRUNCHBASE_API_KEY",
    notes: "Requires CRUNCHBASE_API_KEY for the Basic/Enterprise API. Web snippets alone are not company records.",
  },
  {
    id: "enterprise_league",
    name: "Enterprise League",
    kind: "web_search",
    host: "enterpriseleague.com",
    notes: "No public free company API documented; live path is site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "thomasnet",
    name: "Thomasnet",
    kind: "web_search",
    host: "thomasnet.com",
    notes: "Supplier directory; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "ec21",
    name: "EC21",
    kind: "web_search",
    host: "ec21.com",
    notes: "B2B marketplace; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "tradekey",
    name: "TradeKey",
    kind: "web_search",
    host: "tradekey.com",
    notes: "B2B marketplace; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "b2bmap",
    name: "B2BMAP",
    kind: "web_search",
    host: "b2bmap.com",
    notes: "B2B directory; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "exporthub",
    name: "ExportHub",
    kind: "web_search",
    host: "exporthub.com",
    notes: "Export marketplace; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "eximnext",
    name: "EximNext",
    kind: "web_search",
    host: "eximnext.com",
    notes: "Trade portal; site-scoped web search when WEB_SEARCH is configured.",
  },
  {
    id: "sme_one_id",
    name: "SME ONE ID",
    kind: "official_api",
    host: "oneid.sme.go.th",
    apiKeyEnv: "SME_ONE_ID_API_KEY",
    notes: "Thai government registry via GDX (SMES-*). Requires SME_ONE_ID_API_KEY (and usually SME_ONE_ID_BASE_URL) from the data owner — not public scrapeable.",
  },
] as const;

export const SME_SOURCE_IDS = SME_SOURCES.map((s) => s.id);

const SOURCE_HINTS = [
  ...SME_SOURCES.flatMap((s) => [s.id.replaceAll("_", " "), s.name.toLowerCase(), s.host]),
  "sme one id",
  "sme one",
  "b2b directory",
  "supplier directory",
  "company directory",
  "trade directory",
];

/** True when the skill text asks for B2B/SME directory retrieval. */
export function skillNeedsSmeRetrieval(text: string): boolean {
  const hay = text.toLowerCase();
  return SOURCE_HINTS.some((hint) => hay.includes(hint));
}

export function getSmeSource(id: string): SmeSourceDefinition | undefined {
  return SME_SOURCES.find((s) => s.id === id);
}
