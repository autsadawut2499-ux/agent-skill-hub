import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
process.env.AI_KEY_ENCRYPTION_SECRET ??= randomBytes(32).toString("base64");

const hasDb = Boolean(process.env.DATABASE_URL);

test("repository keeps AI key encrypted and agent key hashed", { skip: !hasDb && "DATABASE_URL not set" }, async () => {
  const { getDb, schema } = await import("../src/db");
  const repo = await import("../src/lib/skills/repository");
  const { skillWriteSchema } = await import("../src/lib/skills/validation");
  const { validSkill } = await import("./fixtures");
  const { eq } = await import("drizzle-orm");
  const db = getDb();
  const tag = Date.now().toString(36);

  const [user] = await db.insert(schema.users).values({ email: `repo-${tag}@example.test`, passwordHash: "x" }).returning();
  after(() => db.delete(schema.users).where(eq(schema.users.id, user.id)));
  const [org] = await db.insert(schema.organizations).values({ ownerId: user.id, name: "Org", slug: `org-${tag}` }).returning();

  const input = skillWriteSchema.parse({ ...validSkill, slug: `invoice-${tag}`, status: "published", aiApiKey: "sk-creator-key-9876" });
  const view = await repo.createSkill({ userId: user.id, organizationId: org.id }, input);
  assert.deepEqual([view.hasAiKey, view.aiKeyHint, view.hasAgentKey], [true, "9876", false]);
  assert.ok(!("aiApiKeyCiphertext" in view) && !("agentApiKeyHash" in view));
  assert.equal(view.endpointPath, `/api/v1/skills/invoice-${tag}/invoke`);

  const [raw] = await db.select().from(schema.skills).where(eq(schema.skills.id, view.id));
  assert.ok(raw.aiApiKeyCiphertext && !raw.aiApiKeyCiphertext.includes("sk-creator"));
  assert.equal(repo.readCreatorAiKey(raw), "sk-creator-key-9876");

  const issued = await repo.issueAgentKey(view.slug, user.id);
  assert.ok(issued);
  const found = await repo.findSkillForAgent(view.slug, issued.agentKey);
  assert.equal(found?.id, view.id);
  assert.equal(await repo.findSkillForAgent(view.slug, "ash_wrong"), null);
  assert.notEqual(found?.agentApiKeyHash, found?.aiApiKeyCiphertext);

  const cleared = await repo.updateSkill(view.slug, user.id, { clearAiApiKey: true });
  assert.deepEqual([cleared?.hasAiKey, cleared?.aiKeyHint], [false, null]);

  const run = await repo.recordRun({ skillId: view.id, source: "agent_api", mode: "simulated", input: { invoiceText: "x" }, summary: "s", output: { total: 1 } });
  assert.equal(run.mode, "simulated");
});
