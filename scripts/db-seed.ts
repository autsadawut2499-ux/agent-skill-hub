// Idempotently copies the demo skill cards into the database so a fresh Neon branch shows the same cards as demo mode.
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";
import { getDemoRunnable, listDemoSkills } from "../src/lib/demo/skills";

config({ path: [".env.local", ".env"] });

const DEMO_EMAIL = "demo@skillhub.local";
const DEMO_ORG_SLUG = "skill-hub-demo";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema });

  await db.transaction(async (tx) => {
    // "!" is not a valid hash, so the demo owner cannot sign in.
    await tx.insert(schema.users).values({ email: DEMO_EMAIL, passwordHash: "!", displayName: "Skill Hub Demo" }).onConflictDoNothing();
    const [user] = await tx.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${DEMO_EMAIL}`);
    await tx.insert(schema.organizations).values({ ownerId: user.id, name: "Skill Hub Demo", slug: DEMO_ORG_SLUG }).onConflictDoNothing();
    const [org] = await tx.select().from(schema.organizations).where(sql`${schema.organizations.slug} = ${DEMO_ORG_SLUG}`);

    for (const card of listDemoSkills()) {
      const runnable = getDemoRunnable(card.slug)!;
      const inserted = await tx
        .insert(schema.skills)
        .values({
          organizationId: org.id,
          ownerId: user.id,
          slug: card.slug,
          name: card.name,
          description: card.description,
          prompt: runnable.prompt,
          provider: card.provider,
          model: card.model,
          inputSchema: card.inputSchema,
          outputSchema: card.outputSchema,
          endpointPath: card.endpointPath,
          workflowSteps: card.workflowSteps,
          sampleInput: card.sampleInput,
          status: "published",
          publishedAt: card.publishedAt ? new Date(card.publishedAt) : new Date(),
        })
        .onConflictDoNothing()
        .returning({ slug: schema.skills.slug });
      if (!inserted.length) {
        // Backfill public details added after the first seed.
        await tx
          .update(schema.skills)
          .set({ workflowSteps: card.workflowSteps, sampleInput: card.sampleInput })
          .where(sql`${schema.skills.slug} = ${card.slug} and ${schema.skills.workflowSteps} = '[]'::jsonb`);
      }
      console.log(`${card.slug}: ${inserted.length ? "inserted" : "already present"}`);
    }
  });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
