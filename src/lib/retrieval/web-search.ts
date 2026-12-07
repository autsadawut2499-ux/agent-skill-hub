export type WebHit = {
  title: string;
  url: string;
  snippet: string;
};

export type WebSearchConfig = {
  provider: "brave" | "serper" | "tavily";
  apiKey: string;
};

/** Resolve a configured web-search provider used to site-scope directory lookups. */
export function webSearchConfig(env = process.env): WebSearchConfig | null {
  if (env.BRAVE_SEARCH_API_KEY?.trim()) return { provider: "brave", apiKey: env.BRAVE_SEARCH_API_KEY.trim() };
  if (env.SERPER_API_KEY?.trim()) return { provider: "serper", apiKey: env.SERPER_API_KEY.trim() };
  if (env.TAVILY_API_KEY?.trim()) return { provider: "tavily", apiKey: env.TAVILY_API_KEY.trim() };
  // Back-compat alias
  if (env.WEB_SEARCH_API_KEY?.trim()) {
    const provider = (env.WEB_SEARCH_PROVIDER || "brave").toLowerCase();
    if (provider === "serper" || provider === "tavily" || provider === "brave") {
      return { provider, apiKey: env.WEB_SEARCH_API_KEY.trim() };
    }
  }
  return null;
}

export async function webSearch(
  query: string,
  opts: { config: WebSearchConfig; count?: number; signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<WebHit[]> {
  const count = Math.min(Math.max(opts.count ?? 5, 1), 10);
  const fetchImpl = opts.fetchImpl ?? fetch;
  switch (opts.config.provider) {
    case "brave":
      return braveSearch(query, count, opts.config.apiKey, fetchImpl, opts.signal);
    case "serper":
      return serperSearch(query, count, opts.config.apiKey, fetchImpl, opts.signal);
    case "tavily":
      return tavilySearch(query, count, opts.config.apiKey, fetchImpl, opts.signal);
  }
}

async function braveSearch(query: string, count: number, apiKey: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<WebHit[]> {
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(count));
  const res = await fetchImpl(url, {
    headers: { Accept: "application/json", "X-Subscription-Token": apiKey },
    signal,
  });
  if (!res.ok) throw new Error(`brave_search_http_${res.status}`);
  const body = (await res.json()) as { web?: { results?: { title?: string; url?: string; description?: string }[] } };
  return (body.web?.results ?? [])
    .filter((r): r is { title: string; url: string; description?: string } => Boolean(r.title && r.url))
    .map((r) => ({ title: r.title, url: r.url, snippet: r.description?.trim() || "" }));
}

async function serperSearch(query: string, count: number, apiKey: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<WebHit[]> {
  const res = await fetchImpl("https://google.serper.dev/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({ q: query, num: count }),
    signal,
  });
  if (!res.ok) throw new Error(`serper_http_${res.status}`);
  const body = (await res.json()) as { organic?: { title?: string; link?: string; snippet?: string }[] };
  return (body.organic ?? [])
    .filter((r): r is { title: string; link: string; snippet?: string } => Boolean(r.title && r.link))
    .map((r) => ({ title: r.title, url: r.link, snippet: r.snippet?.trim() || "" }));
}

async function tavilySearch(query: string, count: number, apiKey: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<WebHit[]> {
  const res = await fetchImpl("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: apiKey, query, max_results: count, search_depth: "basic" }),
    signal,
  });
  if (!res.ok) throw new Error(`tavily_http_${res.status}`);
  const body = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (body.results ?? [])
    .filter((r): r is { title: string; url: string; content?: string } => Boolean(r.title && r.url))
    .map((r) => ({ title: r.title, url: r.url, snippet: r.content?.trim() || "" }));
}
