import { PROVIDER_BASE_URLS } from "@/lib/skills/providers";
import type { RunnableSkill } from "@/lib/skills/types";

export function providerBaseUrl(skill: Pick<RunnableSkill, "providerBaseUrl" | "card">): string | null {
  const custom = skill.providerBaseUrl?.trim();
  if (custom) return custom.replace(/\/$/, "");
  return PROVIDER_BASE_URLS[skill.card.provider.toLowerCase()] ?? null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryDelayMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after");
  if (header) {
    const asInt = Number(header);
    if (Number.isFinite(asInt) && asInt >= 0) return Math.min(asInt * 1000, 20_000);
    const asDate = Date.parse(header);
    if (Number.isFinite(asDate)) return Math.min(Math.max(asDate - Date.now(), 0), 20_000);
  }
  // Gemini / other hosts often return brief 429/503 under load.
  return Math.min(1_200 * 2 ** attempt, 12_000);
}

/**
 * Providers such as Gemini answer 429/503 when briefly overloaded.
 * Retries a few times with backoff (and Retry-After when present).
 */
export async function fetchWithRetry(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  retries = 4,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(url, init);
    const retriable = response.status === 429 || response.status === 503;
    if (!retriable || attempt >= retries || init.signal?.aborted) return response;
    await sleep(retryDelayMs(response, attempt));
  }
}

export { sleep };
