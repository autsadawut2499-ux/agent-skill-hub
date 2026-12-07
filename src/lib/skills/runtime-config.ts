import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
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
  connectorKeyContext,
  resolveServiceCredentials,
  type ResolvedServiceCredentials,
} from "@/lib/retrieval/resolve-credentials";

const { creatorRuntimeConfigs } = schema;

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
  const aiApiKey = decryptAiKey(row.aiApiKeyCiphertext, keyContext(ownerId, key));
  const storedConnectors = row.serviceConnectors ?? [];
  const retrievalCredentials = resolveServiceCredentials(storedConnectors, {
    ownerId,
    workspaceKey: key,
    decrypt: true,
  });
  return { ...toPublic(row), aiApiKey, retrievalCredentials, storedConnectors };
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
