import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { agentKeyStatus, aiKeyStatus, publicSkillColumns } from "@/db/public";
import { decryptAiKey, encryptAiKey } from "@/lib/crypto/ai-key";
import { generateAgentKey, hashAgentKey } from "@/lib/crypto/agent-key";
import { endpointPathFor, type SkillUpdate, type SkillWrite } from "./validation";

const { skills, skillRuns } = schema;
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

export async function createSkill(owner: { userId: string; organizationId: string }, input: SkillWrite) {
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
