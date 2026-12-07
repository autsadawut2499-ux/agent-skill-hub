/** A company record that was actually retrieved — never invented. */
export type RetrievedCompany = {
  name: string;
  sourceId: string;
  sourceName: string;
  url?: string;
  snippet?: string;
  location?: string;
  country?: string;
  raw?: Record<string, unknown>;
};

export type SourceStatus =
  | { id: string; name: string; state: "ok"; resultCount: number }
  | { id: string; name: string; state: "skipped"; reason: string }
  | { id: string; name: string; state: "error"; reason: string }
  | { id: string; name: string; state: "blocked"; reason: string };

export type SmeSearchRequest = {
  query: string;
  /** Restrict to these source ids; empty = all configured sources. */
  sources?: string[];
  country?: string;
  limitPerSource?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  /** DB-first credentials (with env already merged by resolveServiceCredentials). */
  credentials?: {
    webSearch?: { provider: "brave" | "serper" | "tavily"; apiKey: string };
    crunchbaseApiKey?: string;
    smeOneId?: { apiKey: string; baseUrl?: string };
  };
};

export type SmeSearchResult = {
  query: string;
  companies: RetrievedCompany[];
  sources: SourceStatus[];
  /** True when at least one live adapter ran (not all skipped). */
  attempted: boolean;
  /** Human-readable blocker when nothing could be retrieved. */
  blocker: string | null;
};

export type SmeSourceKind = "web_search" | "official_api" | "http_search";

export type SmeSourceDefinition = {
  id: string;
  name: string;
  kind: SmeSourceKind;
  /** Public site host used for site-scoped web search. */
  host: string;
  /** Env var name for an official API key when kind is official_api. */
  apiKeyEnv?: string;
  notes: string;
};
