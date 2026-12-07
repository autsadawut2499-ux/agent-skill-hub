import { SME_SOURCE_IDS } from "./sources";

const QUERY_KEYS = [
  "query",
  "q",
  "keyword",
  "keywords",
  "search",
  "company",
  "companyName",
  "product",
  "industry",
  "sector",
  "category",
  "text",
] as const;

const COUNTRY_KEYS = ["country", "countryCode", "nation", "market"] as const;
const SOURCE_KEYS = ["sources", "sourceIds", "directories"] as const;

/** Pull a search query / country / source filter from skill input JSON. */
export function extractSmeSearchInput(input: Record<string, unknown>): {
  query: string;
  country?: string;
  sources?: string[];
} {
  let query = "";
  for (const key of QUERY_KEYS) {
    const v = input[key];
    if (typeof v === "string" && v.trim()) {
      query = v.trim();
      break;
    }
  }
  if (!query) {
    const parts = Object.values(input).filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    query = parts[0]?.trim() ?? "";
  }

  let country: string | undefined;
  for (const key of COUNTRY_KEYS) {
    const v = input[key];
    if (typeof v === "string" && v.trim()) {
      country = v.trim();
      break;
    }
  }

  let sources: string[] | undefined;
  for (const key of SOURCE_KEYS) {
    const v = input[key];
    if (Array.isArray(v)) {
      sources = v
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().toLowerCase().replace(/\s+/g, "_"))
        .filter((id) => SME_SOURCE_IDS.includes(id));
      break;
    }
    if (typeof v === "string" && v.trim()) {
      sources = v
        .split(/[,|]/)
        .map((x) => x.trim().toLowerCase().replace(/\s+/g, "_"))
        .filter((id) => SME_SOURCE_IDS.includes(id));
      break;
    }
  }

  return { query, country, sources: sources?.length ? sources : undefined };
}
