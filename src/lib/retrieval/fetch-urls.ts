export type FetchedPage = {
  url: string;
  ok: boolean;
  title?: string;
  text?: string;
  error?: string;
  status?: number;
};

const MAX_BYTES = 200_000;
const MAX_PAGES = 5;

/** Extract http(s) URLs from workflow / prompt text. */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]"'<>]+/gi) ?? [];
  const cleaned = matches.map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(cleaned)].slice(0, MAX_PAGES);
}

/**
 * Fetch public pages referenced by the workflow.
 * Returns real HTTP content only — never invents page text.
 */
export async function fetchWorkflowUrls(
  urls: string[],
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<FetchedPage[]> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const out: FetchedPage[] = [];
  for (const url of urls.slice(0, MAX_PAGES)) {
    try {
      const res = await fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        signal: opts.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
          "User-Agent": "AgentSkillHub/1.0 (+live-retrieval)",
        },
      });
      if (!res.ok) {
        out.push({ url, ok: false, status: res.status, error: `http_${res.status}` });
        continue;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      const slice = buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf;
      const raw = new TextDecoder("utf-8", { fatal: false }).decode(slice);
      const title = raw.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim().replace(/\s+/g, " ");
      const text = stripHtml(raw).slice(0, 4000);
      out.push({ url, ok: true, status: res.status, title, text });
    } catch (error) {
      out.push({
        url,
        ok: false,
        error: error instanceof Error ? error.message : "fetch_failed",
      });
    }
  }
  return out;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
