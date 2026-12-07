/**
 * Neutral Service Connector rows.
 * When used, each row requires: https link, provider name, and API key.
 * Agents that need no external API may leave connectors blank.
 */

export type ServiceConnectorInput = {
  url: string;
  providerName: string;
  apiKey: string;
};

export type StoredServiceConnector = {
  url: string;
  providerName: string;
  apiKeyCiphertext: string;
  apiKeyHint: string;
};

export type PublicServiceConnector = {
  url: string;
  providerName: string;
  hasApiKey: true;
  apiKeyHint: string;
};

export type ConnectorRowDraft = {
  id: string;
  url: string;
  providerName: string;
  apiKey: string;
  hint?: string;
};

const HTTPS_URL = /^https:\/\/[^\s]+$/i;

/** True when value is a usable https URL (no whitespace). */
export function isValidConnectorUrl(raw: string): boolean {
  const v = raw.trim();
  if (!HTTPS_URL.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && Boolean(u.host);
  } catch {
    return false;
  }
}

export function normalizeConnectorUrl(raw: string): string {
  return raw.trim().replace(/[.,;:!?)+\]>]+$/g, "");
}

export function normalizeProviderName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 120);
}

/** One blank row — no fixed URL, provider, or key preselected. */
export function emptyConnectorRow(): ConnectorRowDraft {
  return {
    id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    url: "",
    providerName: "",
    apiKey: "",
  };
}

export function isBlankConnectorRow(row: { url: string; providerName: string; apiKey: string }): boolean {
  return !row.url.trim() && !row.providerName.trim() && !row.apiKey.trim();
}

/** True when a UI row has all three required fields. */
export function isCompleteConnectorRow(row: { url: string; providerName: string; apiKey: string }): boolean {
  const url = normalizeConnectorUrl(row.url);
  const providerName = normalizeProviderName(row.providerName);
  const apiKey = row.apiKey.trim();
  return isValidConnectorUrl(url) && Boolean(providerName) && Boolean(apiKey);
}

/**
 * Validate UI rows for Confirm.
 * - All blank → [] (no external connectors; allowed)
 * - All complete → saved rows
 * - Mix / partial → null (invalid)
 */
export function connectorsReadyToSave(
  rows: { url: string; providerName: string; apiKey: string }[],
): ServiceConnectorInput[] | null {
  if (!rows.length) return [];
  if (rows.every(isBlankConnectorRow)) return [];
  const out: ServiceConnectorInput[] = [];
  for (const row of rows) {
    if (isBlankConnectorRow(row)) return null;
    const url = normalizeConnectorUrl(row.url);
    const providerName = normalizeProviderName(row.providerName);
    const apiKey = row.apiKey.trim();
    if (!isValidConnectorUrl(url) || !providerName || !apiKey) return null;
    out.push({ url, providerName, apiKey });
  }
  return out;
}

/** Public https links stored for card/detail display and live retrieval. */
export function connectorUrlsFromStored(rows: StoredServiceConnector[] | PublicServiceConnector[] | null | undefined): string[] {
  if (!rows?.length) return [];
  const out: string[] = [];
  for (const row of rows) {
    const url = normalizeConnectorUrl(row.url ?? "");
    if (isValidConnectorUrl(url)) out.push(url);
  }
  return [...new Set(out)];
}
