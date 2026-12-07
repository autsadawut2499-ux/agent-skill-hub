import type { PlatformNotes } from "@/lib/review/platform";
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { agentKeyStatus, aiKeyStatus, publicSkillColumns } from "@/db/public";
import { decryptAiKey, encryptAiKey } from "@/lib/crypto/ai-key";
import { generateAgentKey, generateCreatorKey, hashAgentKey, parseCreatorKey, verifyAgentKey } from "@/lib/crypto/agent-key";
import { endpointPathFor, slugify, type SkillUpdate, type SkillWrite } from "./validation";

const { skills, skillRuns, skillConnections, users, organizations } = schema;
type SkillRow = typeof skills.$inferSelect;

const aiKeyContext = (skillId: string) => `skill:${skillId}`;

// What the owner's edit form may see: everything except secret material.
export function toOwnerView(row: SkillRow) {
  const { aiApiKeyCiphertext: _c, agentApiKeyHash: _h, ...rest } = row;
  void _c;
  void _h;
  return { ...rest, ...aiKeyStatus(row), ...agentKeyStatus(row) };
}

function aiKeyColumns(skillId: string, aiApiKey: string | undefined) {
  if (!aiApiKey) return {};
  const { ciphertext, hint } = encryptAiKey(aiApiKey, aiKeyContext(skillId));
  return { aiApiKeyCiphertext: ciphertext, aiApiKeyHint: hint };
}

export async function createSkill(owner: { userId: string; organizationId: string }, input: SkillWrite, platformNotes?: PlatformNotes) {
  const id = randomUUID();
  const { aiApiKey, ...fields } = input;
  const [row] = await getDb()
    .insert(skills)
    .values({
      ...fields,
      id,
      ownerId: owner.userId,
      organizationId: owner.organizationId,
      endpointPath: endpointPathFor(fields.slug),
      platformNotes: platformNotes ?? null,
      publishedAt: fields.status === "published" ? new Date() : null,
      ...aiKeyColumns(id, aiApiKey),
    })
    .returning();
  return toOwnerView(row);
}

export async function updateSkill(slug: string, ownerId: string, patch: SkillUpdate, platformNotes?: PlatformNotes) {
  const db = getDb();
  const [current] = await db.select().from(skills).where(and(eq(skills.slug, slug), eq(skills.ownerId, ownerId))).limit(1);
  if (!current) return null;
  const { aiApiKey, clearAiApiKey, ...fields } = patch;
  const nextSlug = fields.slug ?? current.slug;
  const [row] = await db
    .update(skills)
    .set({
      ...fields,
      endpointPath: endpointPathFor(nextSlug),
      publishedAt: fields.status === "published" ? (current.publishedAt ?? new Date()) : fields.status === "draft" ? null : current.publishedAt,
      ...(platformNotes ? { platformNotes } : {}),
      ...(clearAiApiKey ? { aiApiKeyCiphertext: null, aiApiKeyHint: null } : aiKeyColumns(current.id, aiApiKey)),
    })
    .where(eq(skills.id, current.id))
    .returning();
  return toOwnerView(row);
}

// Returns the plaintext agent key once; only its hash is stored.
export async function issueAgentKey(slug: string, ownerId: string) {
  const { key, hash } = generateAgentKey();
  const [row] = await getDb()
    .update(skills)
    .set({ agentApiKeyHash: hash, agentApiKeyIssuedAt: new Date() })
    .where(and(eq(skills.slug, slug), eq(skills.ownerId, ownerId)))
    .returning({ id: skills.id });
  return row ? { agentKey: key } : null;
}

export async function listPublishedSkills(limit = 50) {
  return getDb()
    .select(publicSkillColumns)
    .from(skills)
    .where(eq(skills.status, "published"))
    .orderBy(desc(skills.publishedAt))
    .limit(limit);
}

export async function getSkillForOwner(slug: string, ownerId: string) {
  const [row] = await getDb().select().from(skills).where(and(eq(skills.slug, slug), eq(skills.ownerId, ownerId))).limit(1);
  return row ? toOwnerView(row) : null;
}

// Looks up a published skill by slug and agent key hash for the v1 invoke API.
export async function findSkillForAgent(slug: string, agentKey: string) {
  const [row] = await getDb()
    .select()
    .from(skills)
    .where(and(eq(skills.slug, slug), eq(skills.status, "published"), eq(skills.agentApiKeyHash, hashAgentKey(agentKey))))
    .limit(1);
  return row ?? null;
}

// Server-side only, at run time. Returns null when the creator has no key (simulated run).
export function readCreatorAiKey(row: Pick<SkillRow, "id" | "aiApiKeyCiphertext">): string | null {
  return row.aiApiKeyCiphertext ? decryptAiKey(row.aiApiKeyCiphertext, aiKeyContext(row.id)) : null;
}

export async function recordRun(run: typeof skillRuns.$inferInsert) {
  const [row] = await getDb().insert(skillRuns).values(run).returning();
  return row;
}

export async function skillSlugExists(slug: string): Promise<boolean> {
  const [row] = await getDb().select({ id: skills.id }).from(skills).where(eq(skills.slug, slug)).limit(1);
  return Boolean(row);
}

// No sign-in: each creator browser holds its own ashc_ key; users.password_hash keeps only its SHA-256 hash.
export async function findCreator(creatorKey: string | null | undefined): Promise<string | null> {
  const userId = parseCreatorKey(creatorKey);
  if (!userId || !creatorKey) return null;
  const [user] = await getDb().select({ id: users.id, hash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  return user && verifyAgentKey(creatorKey, user.hash) ? user.id : null;
}

// Returns the creator for this key, or registers a new one and returns its key once.
export async function resolveCreator(creatorKey: string | null | undefined) {
  const existing = await findCreator(creatorKey);
  if (existing) return { userId: existing, newKey: null };
  const id = randomUUID();
  const { key, hash } = generateCreatorKey(id);
  await getDb().insert(users).values({ id, email: `creator-${id}@creators.skillhub.local`, passwordHash: hash, displayName: "Creator" });
  return { userId: id, newKey: key };
}

// Organizations belong to one creator; a name already used by someone else gets a creator-specific slug.
export async function ensureCreatorOrganization(name: string, userId: string) {
  const db = getDb();
  const base = (slugify(name) || `org-${createHash("sha256").update(name).digest("hex").slice(0, 12)}`).slice(0, 71);
  for (const slug of [base, `${base}-${userId.slice(0, 8)}`]) {
    const [org] = await db.select({ id: organizations.id, ownerId: organizations.ownerId }).from(organizations).where(eq(organizations.slug, slug)).limit(1);
    if (org?.ownerId === userId) return { userId, organizationId: org.id };
    if (org) continue;
    const [created] = await db.insert(organizations).values({ ownerId: userId, name, slug }).returning({ id: organizations.id });
    return { userId, organizationId: created.id };
  }
  throw new Error("organization_slug_unavailable");
}

// A creator's own cards with how many connections and runs each has received.
export async function listCreatorSkills(userId: string) {
  return getDb()
    .select({
      slug: skills.slug,
      name: skills.name,
      organization: organizations.name,
      status: skills.status,
      publishedAt: skills.publishedAt,
      serviceConnectorUrls: skills.serviceConnectorUrls,
      connections: sql<number>`(select count(*)::int from ${skillConnections} where ${skillConnections.skillId} = ${skills.id})`,
      runs: sql<number>`(select count(*)::int from ${skillRuns} where ${skillRuns.skillId} = ${skills.id})`,
      lastConnectedAt: sql<string | null>`(select max(coalesce(${skillConnections.lastUsedAt}, ${skillConnections.createdAt})) from ${skillConnections} where ${skillConnections.skillId} = ${skills.id})`,
    })
    .from(skills)
    .innerJoin(organizations, eq(organizations.id, skills.organizationId))
    .where(eq(skills.ownerId, userId))
    .orderBy(desc(skills.createdAt));
}

// Owner-only detail: secret-free skill view, named connections (hint only) and run count.
export async function getOwnedSkillDetail(slug: string, ownerId: string) {
  const skill = await getSkillForOwner(slug, ownerId);
  if (!skill) return null;
  const db = getDb();
  const [[org], connections, [stats]] = await Promise.all([
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, skill.organizationId)).limit(1),
    db
      .select({
        id: skillConnections.id,
        keyHint: skillConnections.keyHint,
        clientName: skillConnections.clientName,
        lastUsedAt: skillConnections.lastUsedAt,
        createdAt: skillConnections.createdAt,
      })
      .from(skillConnections)
      .where(eq(skillConnections.skillId, skill.id))
      .orderBy(desc(skillConnections.createdAt)),
    db.select({ runs: sql<number>`count(*)::int` }).from(skillRuns).where(eq(skillRuns.skillId, skill.id)),
  ]);
  return { skill, organization: org?.name ?? "", connections, runs: stats?.runs ?? 0 };
}

// Issues a customer connection key for a skill; only its hash and last 4 characters are stored.
export async function createConnection(skillId: string, clientName?: string) {
  const { key, hash } = generateAgentKey();
  const keyHint = key.slice(-4);
  await getDb().insert(skillConnections).values({ skillId, keyHash: hash, keyHint, clientName: clientName ?? null });
  return { key, keyHint };
}

// Matches a customer connection key (returns its id) or the creator-issued agent key (connectionId null).
export async function connectionMatches(skillId: string, key: string): Promise<{ ok: boolean; connectionId: string | null }> {
  const db = getDb();
  const hash = hashAgentKey(key);
  const [conn] = await db
    .update(skillConnections)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(skillConnections.skillId, skillId), eq(skillConnections.keyHash, hash)))
    .returning({ id: skillConnections.id });
  if (conn) return { ok: true, connectionId: conn.id };
  const [skill] = await db.select({ id: skills.id }).from(skills).where(and(eq(skills.id, skillId), eq(skills.agentApiKeyHash, hash))).limit(1);
  return { ok: Boolean(skill), connectionId: null };
}
