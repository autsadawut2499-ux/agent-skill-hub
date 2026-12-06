import type { PlatformNotes } from "@/lib/review/platform";
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { agentKeyStatus, aiKeyStatus, publicSkillColumns } from "@/db/public";
import { decryptAiKey, encryptAiKey } from "@/lib/crypto/ai-key";
import { generateAgentKey, hashAgentKey } from "@/lib/crypto/agent-key";
import { endpointPathFor, slugify, type SkillUpdate, type SkillWrite } from "./validation";

const { skills, skillRuns, skillConnections, users, organizations } = schema;
const DEMO_CREATOR_EMAIL = "demo@skillhub.local";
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

export async function updateSkill(slug: string, ownerId: string, patch: SkillUpdate) {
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

// The demo has no sign-in: every creator saves as the shared demo user, under the organization they name.
export async function ensureCreatorOrganization(name: string) {
  const db = getDb();
  await db.insert(users).values({ email: DEMO_CREATOR_EMAIL, passwordHash: "!", displayName: "Skill Hub Demo" }).onConflictDoNothing();
  const [user] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${DEMO_CREATOR_EMAIL}`);
  const slug = slugify(name) || `org-${createHash("sha256").update(name).digest("hex").slice(0, 12)}`;
  await db.insert(organizations).values({ ownerId: user.id, name, slug }).onConflictDoNothing();
  const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, slug));
  return { userId: user.id, organizationId: org.id };
}

// Issues a customer connection key for a skill; only its hash and last 4 characters are stored.
export async function createConnection(skillId: string) {
  const { key, hash } = generateAgentKey();
  const keyHint = key.slice(-4);
  await getDb().insert(skillConnections).values({ skillId, keyHash: hash, keyHint });
  return { key, keyHint };
}

// True when the key belongs to this skill: a customer connection key or the creator-issued agent key.
export async function connectionMatches(skillId: string, key: string): Promise<boolean> {
  const db = getDb();
  const hash = hashAgentKey(key);
  const [conn] = await db
    .update(skillConnections)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(skillConnections.skillId, skillId), eq(skillConnections.keyHash, hash)))
    .returning({ id: skillConnections.id });
  if (conn) return true;
  const [skill] = await db.select({ id: skills.id }).from(skills).where(and(eq(skills.id, skillId), eq(skills.agentApiKeyHash, hash))).limit(1);
  return Boolean(skill);
}
