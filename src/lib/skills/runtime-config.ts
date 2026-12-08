import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, isDbConfigured, schema } from "@/db";
import type { JsonSchema } from "@/db/schema";
import { decryptAiKey, encryptAiKey } from "@/lib/crypto/ai-key";
import {
  isValidConnectorUrl,
  normalizeConnectorUrl,
  normalizeProviderName,
  type PublicServiceConnector,
  type ServiceConnectorInput,
  type StoredServiceConnector,
} from "@/lib/retrieval/service-connectors";
import {
  buildOwnerConnectorRows,
  connectorKeyContext,
  resolveServiceCredentials,
  type ResolvedServiceCredentials,
} from "@/lib/retrieval/resolve-credentials";

const { creatorRuntimeConfigs, skills } = schema;

export type RuntimeConfigWrite = {
  ownerId: string;
  workspaceKey: string;
  provider: string;
  providerBaseUrl?: string | null;
  model: string;
  aiApiKey: string;
  skillName: string;
  organization: string;
  prompt: string;
  workflowSteps: string[];
  inputSchema: JsonSchema;
  sampleInput: Record<string, unknown>;
  serviceConnectors?: ServiceConnectorInput[];
};

export type RuntimeConfigPublic = {
  id: string;
  workspaceKey: string;
  provider: string;
  providerBaseUrl: string | null;
  model: string;
  hasAiKey: true;
  aiKeyHint: string;
  skillName: string;
  organization: string;
  prompt: string;
  workflowSteps: string[];
  inputSchema: JsonSchema;
  sampleInput: Record<string, unknown>;
  serviceConnectors: PublicServiceConnector[];
  updatedAt: string;
};

export type RuntimeConfigSecret = RuntimeConfigPublic & {
  aiApiKey: string;
  retrievalCredentials: ResolvedServiceCredentials;
  storedConnectors: StoredServiceConnector[];
};

function keyContext(ownerId: string, workspaceKey: string) {
  return `runtime:${ownerId}:${workspaceKey}`;
}

export function normalizeWorkspaceKey(slug?: string | null) {
  const s = slug?.trim();
  return s ? s.slice(0, 80) : "_draft";
}

function encryptConnectors(
  ownerId: string,
  workspaceKey: string,
  rows: ServiceConnectorInput[] | undefined,
  previous: StoredServiceConnector[] = [],
): StoredServiceConnector[] {
  // Explicit empty list clears connectors (skills that need no external API).
  if (!rows) return previous;
  if (!rows.length) return [];
  const out: StoredServiceConnector[] = [];
  for (const row of rows) {
    const url = normalizeConnectorUrl(row.url);
    const providerName = normalizeProviderName(row.providerName);
    if (!isValidConnectorUrl(url) || !providerName) continue;
    const apiKey = row.apiKey.trim();
    if (apiKey) {
      const { ciphertext, hint } = encryptAiKey(apiKey, connectorKeyContext(ownerId, workspaceKey, url, providerName));
      out.push({ url, providerName, apiKeyCiphertext: ciphertext, apiKeyHint: hint });
      continue;
    }
    // Empty key on confirm → keep previously saved ciphertext for the same url+provider.
    const kept = previous.find((p) => p.url === url && p.providerName === providerName && p.apiKeyCiphertext);
    if (kept) out.push(kept);
  }
  return out;
}

function toPublicConnectors(rows: StoredServiceConnector[] | null | undefined): PublicServiceConnector[] {
  return (rows ?? [])
    .filter((r) => isValidConnectorUrl(r.url ?? "") && normalizeProviderName(r.providerName ?? ""))
    .map((r) => ({
      url: r.url,
      providerName: r.providerName,
      hasApiKey: true as const,
      apiKeyHint: r.apiKeyHint,
    }));
}

export async function upsertCreatorRuntimeConfig(write: RuntimeConfigWrite): Promise<RuntimeConfigPublic> {
  const workspaceKey = normalizeWorkspaceKey(write.workspaceKey);
  const apiKey = write.aiApiKey.trim();
  if (!apiKey) throw new Error("ai_key_required");
  if (!write.workflowSteps.length) throw new Error("workflow_required");
  if (!write.prompt.trim()) throw new Error("workflow_required");
  if (!Object.keys(write.sampleInput).length) throw new Error("sample_input_required");

  const { ciphertext, hint } = encryptAiKey(apiKey, keyContext(write.ownerId, workspaceKey));

  const [existing] = await getDb()
    .select({ serviceConnectors: creatorRuntimeConfigs.serviceConnectors })
    .from(creatorRuntimeConfigs)
    .where(
      and(
        eq(creatorRuntimeConfigs.ownerId, write.ownerId),
        eq(creatorRuntimeConfigs.workspaceKey, workspaceKey),
      ),
    )
    .limit(1);

  const serviceConnectors = encryptConnectors(
    write.ownerId,
    workspaceKey,
    write.serviceConnectors,
    existing?.serviceConnectors ?? [],
  );
  const values = {
    ownerId: write.ownerId,
    workspaceKey,
    provider: write.provider,
    providerBaseUrl: write.providerBaseUrl?.trim() || null,
    model: write.model.trim(),
    aiApiKeyCiphertext: ciphertext,
    aiApiKeyHint: hint,
    skillName: write.skillName.trim().slice(0, 160),
    organization: write.organization.trim().slice(0, 160),
    prompt: write.prompt.trim(),
    workflowSteps: write.workflowSteps,
    inputSchema: write.inputSchema,
    inputData: write.sampleInput,
    inputText: "",
    serviceConnectors,
    updatedAt: new Date(),
  };

  const [row] = await getDb()
    .insert(creatorRuntimeConfigs)
    .values(values)
    .onConflictDoUpdate({
      target: [creatorRuntimeConfigs.ownerId, creatorRuntimeConfigs.workspaceKey],
      set: {
        provider: values.provider,
        providerBaseUrl: values.providerBaseUrl,
        model: values.model,
        aiApiKeyCiphertext: values.aiApiKeyCiphertext,
        aiApiKeyHint: values.aiApiKeyHint,
        skillName: values.skillName,
        organization: values.organization,
        prompt: values.prompt,
        workflowSteps: values.workflowSteps,
        inputSchema: values.inputSchema,
        inputData: values.inputData,
        inputText: values.inputText,
        serviceConnectors: values.serviceConnectors,
        updatedAt: values.updatedAt,
      },
    })
    .returning();

  return toPublic(row!);
}

/** Decrypt stored connector rows for the owning creator (owner-only UI). */
export function decryptStoredConnectors(
  ownerId: string,
  workspaceKey: string,
  rows: StoredServiceConnector[] | null | undefined,
): ServiceConnectorInput[] {
  const key = normalizeWorkspaceKey(workspaceKey);
  const out: ServiceConnectorInput[] = [];
  for (const row of rows ?? []) {
    const url = normalizeConnectorUrl(row.url ?? "");
    const providerName = normalizeProviderName(row.providerName ?? "");
    if (!isValidConnectorUrl(url) || !providerName) continue;
    let apiKey = "";
    if (row.apiKeyCiphertext) {
      try {
        apiKey = decryptAiKey(row.apiKeyCiphertext, connectorKeyContext(ownerId, key, url, providerName));
      } catch {
        apiKey = "";
      }
    }
    out.push({ url, providerName, apiKey });
  }
  return out;
}

/** Owner-facing runtime payload including plaintext API keys for the authenticated creator. */
export type RuntimeConfigOwnerView = RuntimeConfigPublic & {
  aiApiKey: string;
  serviceConnectorSecrets: ServiceConnectorInput[];
};

export async function getCreatorRuntimeConfigOwnerView(
  ownerId: string,
  workspaceKey: string,
  opts?: { publishedUrls?: string[] },
): Promise<RuntimeConfigOwnerView | null> {
  const secret = await getCreatorRuntimeConfigSecret(ownerId, workspaceKey);
  if (!secret) return null;
  const { retrievalCredentials: _r, storedConnectors, ...rest } = secret;
  void _r;
  const decrypted = decryptStoredConnectors(ownerId, workspaceKey, storedConnectors);
  const merged = buildOwnerConnectorRows({
    databaseRows: decrypted,
    publishedUrls: opts?.publishedUrls,
  }).map(({ url, providerName, apiKey }) => ({ url, providerName, apiKey }));
  return {
    ...rest,
    aiApiKey: secret.aiApiKey,
    serviceConnectorSecrets: merged.length ? merged : decrypted,
  };
}

/**
 * After publish, runtime rows still live under `_draft`. Copy (re-encrypt) them onto the
 * skill slug so edit/test APIs that key by slug restore AI key + Service Connectors.
 */
export async function ensureRuntimeConfigForSlug(
  ownerId: string,
  slug: string,
  opts?: { publishedUrls?: string[] },
): Promise<RuntimeConfigOwnerView | null> {
  const target = normalizeWorkspaceKey(slug);
  if (target === "_draft") {
    return getCreatorRuntimeConfigOwnerView(ownerId, "_draft", opts);
  }

  const existing = await getCreatorRuntimeConfigOwnerView(ownerId, target, opts);
  if (existing?.aiApiKey && existing.serviceConnectorSecrets.length > 0) return existing;

  const draft = await getCreatorRuntimeConfigSecret(ownerId, "_draft");
  if (!draft?.aiApiKey) return existing;

  const connectors = decryptStoredConnectors(ownerId, "_draft", draft.storedConnectors);
  const serviceConnectors =
    connectors.length > 0
      ? connectors
      : existing?.serviceConnectorSecrets?.length
        ? existing.serviceConnectorSecrets
        : [];

  // Slug already has the AI key and draft adds nothing new for connectors.
  if (existing?.aiApiKey && serviceConnectors.length === 0) return existing;

  try {
    await upsertCreatorRuntimeConfig({
      ownerId,
      workspaceKey: target,
      provider: draft.provider || existing?.provider || "google",
      providerBaseUrl: draft.providerBaseUrl ?? existing?.providerBaseUrl,
      model: draft.model || existing?.model || "gemini-2.0-flash",
      aiApiKey: draft.aiApiKey || existing?.aiApiKey || "",
      skillName: draft.skillName || existing?.skillName || target,
      organization: draft.organization || existing?.organization || "",
      prompt: draft.prompt || existing?.prompt || "",
      workflowSteps: draft.workflowSteps?.length
        ? draft.workflowSteps
        : existing?.workflowSteps?.length
          ? existing.workflowSteps
          : ["Run"],
      inputSchema: Object.keys(draft.inputSchema ?? {}).length ? draft.inputSchema : (existing?.inputSchema ?? {}),
      sampleInput: Object.keys(draft.sampleInput ?? {}).length ? draft.sampleInput : (existing?.sampleInput ?? { q: "" }),
      serviceConnectors,
    });
  } catch (error) {
    console.error("Could not copy creator runtime config from _draft to slug", error);
    return existing;
  }

  return getCreatorRuntimeConfigOwnerView(ownerId, target, opts);
}

export async function getCreatorRuntimeConfig(ownerId: string, workspaceKey: string): Promise<RuntimeConfigPublic | null> {
  const key = normalizeWorkspaceKey(workspaceKey);
  const [row] = await getDb()
    .select()
    .from(creatorRuntimeConfigs)
    .where(and(eq(creatorRuntimeConfigs.ownerId, ownerId), eq(creatorRuntimeConfigs.workspaceKey, key)))
    .limit(1);
  return row ? toPublic(row) : null;
}

export async function getCreatorRuntimeConfigSecret(ownerId: string, workspaceKey: string): Promise<RuntimeConfigSecret | null> {
  const key = normalizeWorkspaceKey(workspaceKey);
  const [row] = await getDb()
    .select()
    .from(creatorRuntimeConfigs)
    .where(and(eq(creatorRuntimeConfigs.ownerId, ownerId), eq(creatorRuntimeConfigs.workspaceKey, key)))
    .limit(1);
  if (!row) return null;
  let aiApiKey = "";
  try {
    aiApiKey = decryptAiKey(row.aiApiKeyCiphertext, keyContext(ownerId, key));
  } catch {
    aiApiKey = "";
  }
  const storedConnectors = row.serviceConnectors ?? [];
  const retrievalCredentials = resolveServiceCredentials(storedConnectors, {
    ownerId,
    workspaceKey: key,
    decrypt: true,
  });
  return { ...toPublic(row), aiApiKey, retrievalCredentials, storedConnectors };
}

/**
 * Public / agent Live Run: load the skill owner's encrypted Service Connector keys
 * (Serper/Brave/Tavily, etc.) from creator_runtime_configs. Falls back to env keys.
 * Never exposes plaintext keys to the client.
 */
export async function getPublishedSkillRetrievalCredentials(
  slug: string,
  publishedConnectorUrls: string[] = [],
): Promise<ResolvedServiceCredentials> {
  const key = normalizeWorkspaceKey(slug);
  const envFallback = resolveServiceCredentials([], {
    ownerId: "public",
    workspaceKey: key,
    decrypt: false,
  });
  const withPublishedUrls = (cred: ResolvedServiceCredentials): ResolvedServiceCredentials => ({
    ...cred,
    connectorUrls: [
      ...new Set([...(cred.connectorUrls ?? []), ...publishedConnectorUrls, ...(envFallback.connectorUrls ?? [])]),
    ],
  });

  if (!isDbConfigured()) return withPublishedUrls(envFallback);

  try {
    const [skill] = await getDb()
      .select({ ownerId: skills.ownerId })
      .from(skills)
      .where(and(eq(skills.slug, key), eq(skills.status, "published")))
      .limit(1);
    if (!skill) return withPublishedUrls(envFallback);

    let secret = await getCreatorRuntimeConfigSecret(skill.ownerId, key);
    // Older publishes may only have connectors on `_draft` — reuse when slug workspace has no web search key.
    if (!secret?.retrievalCredentials.webSearch?.apiKey) {
      const draft = await getCreatorRuntimeConfigSecret(skill.ownerId, "_draft");
      if (draft?.retrievalCredentials.webSearch?.apiKey) secret = draft;
    }
    if (!secret) return withPublishedUrls(envFallback);
    return withPublishedUrls(secret.retrievalCredentials);
  } catch (error) {
    console.error("Could not load published skill retrieval credentials", error);
    return withPublishedUrls(envFallback);
  }
}

function toPublic(row: typeof creatorRuntimeConfigs.$inferSelect): RuntimeConfigPublic {
  return {
    id: row.id,
    workspaceKey: row.workspaceKey,
    provider: row.provider,
    providerBaseUrl: row.providerBaseUrl,
    model: row.model,
    hasAiKey: true,
    aiKeyHint: row.aiApiKeyHint,
    skillName: row.skillName,
    organization: row.organization,
    prompt: row.prompt,
    workflowSteps: row.workflowSteps ?? [],
    inputSchema: row.inputSchema ?? {},
    sampleInput: row.inputData ?? {},
    serviceConnectors: toPublicConnectors(row.serviceConnectors),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type { ResolvedServiceCredentials };
