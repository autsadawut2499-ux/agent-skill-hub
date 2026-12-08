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

function thesisFromInput(input: Record<string, unknown>): Record<string, unknown> | null {
  const contract = input.input_contract;
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) return null;
  const thesis = (contract as Record<string, unknown>).investment_thesis;
  if (!thesis || typeof thesis !== "object" || Array.isArray(thesis)) return null;
  return thesis as Record<string, unknown>;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim());
}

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

  // Existing SME capability payload nests criteria under input_contract.investment_thesis.
  const thesis = thesisFromInput(input);
  if (!query && thesis) {
    const parts = [
      ...stringList(thesis.regions_or_countries),
      ...stringList(thesis.industries),
      typeof thesis.growth_stage === "string" ? thesis.growth_stage : "",
      ...stringList(thesis.investor_or_expansion_needs),
      "SME",
    ].filter(Boolean);
    query = parts.join(" ").slice(0, 200);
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
  if (!country && thesis) {
    const regions = stringList(thesis.regions_or_countries);
    if (regions[0] && regions[0] !== "Global - All Regions" && regions[0] !== "ASEAN") {
      country = regions[0];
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
