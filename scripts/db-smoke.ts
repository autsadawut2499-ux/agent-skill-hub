// Applies nothing; checks the migrated schema accepts a full skill and run and keeps key columns separate.
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

config({ path: [".env.local", ".env"] });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  const db = drizzle({ client: pool, schema });
  const tag = Date.now().toString(36);
  await db.transaction(async (tx) => {
    const [user] = await tx.insert(schema.users).values({ email: `smoke-${tag}@example.test`, passwordHash: "x" }).returning();
    const [org] = await tx.insert(schema.organizations).values({ ownerId: user.id, name: "Smoke Org", slug: `smoke-${tag}` }).returning();
    const [skill] = await tx
      .insert(schema.skills)
      .values({
        organizationId: org.id,
        ownerId: user.id,
        slug: `smoke-${tag}`,
        name: "Smoke skill",
        prompt: "Summarize",
        provider: "openai",
        model: "gpt-x",
        inputSchema: { type: "object" },
        outputSchema: { type: "object" },
        endpointPath: `/api/v1/skills/smoke-${tag}/invoke`,
        status: "published",
        publishedAt: new Date(),
        aiApiKeyCiphertext: "v1.iv.ct.tag",
        aiApiKeyHint: "abcd",
        agentApiKeyHash: "sha256:deadbeef",
      })
      .returning();
    await tx.insert(schema.skillRuns).values({ skillId: skill.id, source: "web", mode: "simulated", input: { a: 1 }, summary: "ok", output: { b: 2 } });
    const runs = await tx.select().from(schema.skillRuns).where(eq(schema.skillRuns.skillId, skill.id));
    if (runs.length !== 1) throw new Error("run not stored");

    let rejected = false;
    try {
      await tx.transaction(async (inner) => {
        await inner.update(schema.skills).set({ aiApiKeyHint: null }).where(eq(schema.skills.id, skill.id));
      });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("skills_ai_key_pair check did not reject ciphertext without hint");
    tx.rollback();
  }).catch((e) => {
    if (!(e instanceof Error && e.message.includes("Rollback"))) throw e;
  });
  await pool.end();
  console.log("DB smoke OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
