import type { RetrievedCompany, SourceStatus } from "../types";

type CrunchbaseEntity = {
  properties?: {
    name?: string;
    short_description?: string;
    website_url?: string;
    permalink?: string;
    location_identifiers?: { value?: string }[];
    country_code?: string;
  };
};

/**
 * Live Crunchbase Autocomplete / entity search.
 * Requires CRUNCHBASE_API_KEY (userkey). Returns only API rows — never fabricated.
 */
export async function searchCrunchbase(
  query: string,
  opts: { apiKey: string; limit: number; signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<{ companies: RetrievedCompany[]; status: SourceStatus }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = new URL("https://api.crunchbase.com/api/v4/autocompletes");
  url.searchParams.set("query", query);
  url.searchParams.set("collection_ids", "organizations");
  url.searchParams.set("limit", String(opts.limit));

  try {
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json", "X-cb-user-key": opts.apiKey },
      signal: opts.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        companies: [],
        status: { id: "crunchbase", name: "Crunchbase", state: "blocked", reason: `Crunchbase API rejected the key (HTTP ${res.status}).` },
      };
    }
    if (!res.ok) {
      return {
        companies: [],
        status: { id: "crunchbase", name: "Crunchbase", state: "error", reason: `Crunchbase API HTTP ${res.status}` },
      };
    }
    const body = (await res.json()) as { entities?: CrunchbaseEntity[] };
    const companies: RetrievedCompany[] = (body.entities ?? []).flatMap((entity) => {
      const p = entity.properties ?? {};
      const name = p.name?.trim();
      if (!name) return [];
      const permalink = p.permalink?.trim();
      return [
        {
          name,
          sourceId: "crunchbase",
          sourceName: "Crunchbase",
          url: p.website_url || (permalink ? `https://www.crunchbase.com/organization/${permalink}` : undefined),
          snippet: p.short_description?.trim() || undefined,
          location: p.location_identifiers?.map((l) => l.value).filter(Boolean).join(", ") || undefined,
          country: p.country_code || undefined,
          raw: p as Record<string, unknown>,
        } satisfies RetrievedCompany,
      ];
    });

    return {
      companies,
      status: { id: "crunchbase", name: "Crunchbase", state: "ok", resultCount: companies.length },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "crunchbase_fetch_failed";
    return { companies: [], status: { id: "crunchbase", name: "Crunchbase", state: "error", reason } };
  }
}
