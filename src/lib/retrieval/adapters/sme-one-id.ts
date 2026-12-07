import type { RetrievedCompany, SourceStatus } from "../types";

/**
 * SME ONE ID / GDX member lookup.
 * Requires SME_ONE_ID_API_KEY and SME_ONE_ID_BASE_URL from the data owner (DGA/GDX).
 * Does not scrape oneid.sme.go.th — that portal is auth-gated and not a public search API.
 */
export async function searchSmeOneId(
  query: string,
  opts: {
    apiKey: string;
    baseUrl: string;
    limit: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  },
): Promise<{ companies: RetrievedCompany[]; status: SourceStatus }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");
  const url = new URL(`${base}/search`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(opts.limit));

  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
        "X-API-Key": opts.apiKey,
      },
      signal: opts.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        companies: [],
        status: {
          id: "sme_one_id",
          name: "SME ONE ID",
          state: "blocked",
          reason: `SME ONE ID / GDX rejected credentials (HTTP ${res.status}). Request access via the GDX data catalog.`,
        },
      };
    }
    if (!res.ok) {
      return {
        companies: [],
        status: { id: "sme_one_id", name: "SME ONE ID", state: "error", reason: `SME ONE ID HTTP ${res.status}` },
      };
    }
    const body = (await res.json()) as unknown;
    const rows = normalizeRows(body);
    const companies: RetrievedCompany[] = rows
      .flatMap((row) => {
        const name = stringField(row, ["name", "companyName", "smeName", "juristicName", "ชื่อ"]);
        if (!name) return [];
        return [
          {
            name,
            sourceId: "sme_one_id",
            sourceName: "SME ONE ID",
            url: stringField(row, ["url", "profileUrl"]) || undefined,
            snippet: stringField(row, ["description", "businessType", "ประเภท"]) || undefined,
            location: stringField(row, ["province", "address", "จังหวัด"]) || undefined,
            country: "TH",
            raw: row,
          } satisfies RetrievedCompany,
        ];
      })
      .slice(0, opts.limit);

    return {
      companies,
      status: { id: "sme_one_id", name: "SME ONE ID", state: "ok", resultCount: companies.length },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "sme_one_id_fetch_failed";
    return { companies: [], status: { id: "sme_one_id", name: "SME ONE ID", state: "error", reason } };
  }
}

function normalizeRows(body: unknown): Record<string, unknown>[] {
  if (Array.isArray(body)) return body.filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    for (const key of ["data", "items", "results", "members"]) {
      const v = obj[key];
      if (Array.isArray(v)) return v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
    }
  }
  return [];
}

function stringField(row: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}
