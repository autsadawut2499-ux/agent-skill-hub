import "server-only";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { getDb, isDbConfigured, schema } from "@/db";
import { getDemoRunnable, getDemoSkill, listDemoSkills } from "@/lib/demo/skills";
import { simulatedPlatformNotes, type PlatformNotes } from "@/lib/review/platform";
import { systemAiConfig } from "@/lib/review/system-ai";
import { generateAgentKey, hashAgentKey } from "@/lib/crypto/agent-key";
import { connectionMatches, createConnection, readCreatorAiKey, recordRun } from "./repository";
import type { DataSource, RunnableSkill, SkillCard } from "./types";

const { skills, organizations } = schema;

// Reads go to the database when DATABASE_URL is set, otherwise (or if the database fails)
// to seeded demo data, so the hub stays usable before Neon is connected.
async function withFallback<T>(fromDb: () => Promise<T>, fromDemo: () => T): Promise<{ source: DataSource; value: T }> {
  if (!isDbConfigured()) return { source: "demo", value: fromDemo() };
  try {
    return { source: "database", value: await fromDb() };
  } catch (error) {
    console.error("Database read failed, serving demo data", error);
    return { source: "demo", value: fromDemo() };
  }
}

const cardColumns = {
  slug: skills.slug,
  name: skills.name,
  description: skills.description,
  organization: organizations.name,
  provider: skills.provider,
  model: skills.model,
  inputSchema: skills.inputSchema,
  outputSchema: skills.outputSchema,
  endpointPath: skills.endpointPath,
  workflowSteps: skills.workflowSteps,
  sampleInput: skills.sampleInput,
  platformNotes: skills.platformNotes,
  publishedAt: skills.publishedAt,
  liveReady: sql<boolean>`${skills.aiApiKeyCiphertext} is not null`,
};

// Cards without a creator key run live on the platform's system AI when SYSTEM_AI_API_KEY is set.
function withSystemAiCard(card: SkillCard): SkillCard {
  const sys = systemAiConfig();
  return card.liveReady || !sys ? card : { ...card, liveReady: true, model: sys.model };
}

export function withSystemAiRunnable(runnable: RunnableSkill | null): RunnableSkill | null {
  const sys = systemAiConfig();
  if (!runnable || runnable.aiKey || !sys) return runnable;
  return {
    ...runnable,
    aiKey: sys.apiKey,
    providerBaseUrl: sys.baseUrl,
    card: { ...runnable.card, liveReady: true, model: sys.model },
  };
}

type CardRow = Omit<SkillCard, "publishedAt" | "platformNotes"> & { publishedAt: Date | null; platformNotes: PlatformNotes | null };
const toCard = (r: CardRow): SkillCard => ({ ...r, publishedAt: r.publishedAt?.toISOString() ?? null, platformNotes: r.platformNotes ?? simulatedPlatformNotes(r) });

export async function listSkillCards(query?: string, limit = 50) {
  const q = query?.trim().slice(0, 120);
  const { source, value } = await withFallback(
    async () => {
      const match = q ? or(ilike(skills.name, `%${q}%`), ilike(skills.description, `%${q}%`)) : undefined;
      const rows = await getDb()
        .select(cardColumns)
        .from(skills)
        .innerJoin(organizations, eq(skills.organizationId, organizations.id))
        .where(and(eq(skills.status, "published"), match))
        .orderBy(desc(skills.publishedAt))
        .limit(limit);
      return rows.map(toCard);
    },
    () => listDemoSkills(q),
  );
  return { source, skills: value.map(withSystemAiCard) };
}

export async function getSkillCard(slug: string) {
  const { source, value } = await withFallback(
    async () => {
      const [row] = await getDb()
        .select(cardColumns)
        .from(skills)
        .innerJoin(organizations, eq(skills.organizationId, organizations.id))
        .where(and(eq(skills.slug, slug), eq(skills.status, "published")))
        .limit(1);
      return row ? toCard(row) : null;
    },
    () => getDemoSkill(slug),
  );
  return { source, skill: value && withSystemAiCard(value) };
}

export async function getRunnableSkill(slug: string): Promise<{ source: DataSource; runnable: RunnableSkill | null }> {
  const { source, value } = await withFallback(
    async () => {
      const [row] = await getDb()
        .select({ ...cardColumns, id: skills.id, prompt: skills.prompt, providerBaseUrl: skills.providerBaseUrl, aiApiKeyCiphertext: skills.aiApiKeyCiphertext })
        .from(skills)
        .innerJoin(organizations, eq(skills.organizationId, organizations.id))
        .where(and(eq(skills.slug, slug), eq(skills.status, "published")))
        .limit(1);
      if (!row) return null;
      const { id, prompt, providerBaseUrl, aiApiKeyCiphertext, ...card } = row;
      let aiKey: string | null = null;
      try {
        aiKey = readCreatorAiKey({ id, aiApiKeyCiphertext });
      } catch (error) {
        // Missing or rotated AI_KEY_ENCRYPTION_SECRET: run simulated instead of failing.
        console.error("Creator AI key could not be decrypted; running simulated", error);
      }
      return { card: { ...toCard(card), liveReady: aiKey !== null }, skillId: id, prompt, providerBaseUrl, aiKey };
    },
    () => getDemoRunnable(slug),
  );
  return { source, runnable: withSystemAiRunnable(value) };
}

export async function saveRun(run: Parameters<typeof recordRun>[0]): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    await recordRun(run);
  } catch (error) {
    console.error("Could not record skill run", error);
  }
}

// Demo-mode connection keys (no database): hashes kept in this server process only.
const demoConnections = new Map<string, string>();

export async function requestConnection(slug: string, clientName?: string): Promise<{ source: DataSource; key: string; keyHint: string; persisted: boolean } | null> {
  const { source, runnable } = await getRunnableSkill(slug);
  if (!runnable) return null;
  if (runnable.skillId) {
    const { key, keyHint } = await createConnection(runnable.skillId, clientName);
    return { source, key, keyHint, persisted: true };
  }
  const { key, hash } = generateAgentKey();
  if (demoConnections.size > 5000) demoConnections.clear();
  demoConnections.set(hash, slug);
  return { source, key, keyHint: key.slice(-4), persisted: false };
}

export type ConnectionCheck = { ok: boolean; connectionId: string | null };

export async function verifyConnection(runnable: RunnableSkill, key: string | null): Promise<ConnectionCheck> {
  const denied = { ok: false, connectionId: null };
  if (!key) return denied;
  if (!runnable.skillId) return { ok: demoConnections.get(hashAgentKey(key)) === runnable.card.slug, connectionId: null };
  try {
    return await connectionMatches(runnable.skillId, key);
  } catch (error) {
    console.error("Connection check failed", error);
    return denied;
  }
}
