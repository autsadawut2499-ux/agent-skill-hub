/**
 * This project no longer seeds demo/mock/sample skill cards.
 * Published cards must come from real Create Skill uploads only.
 *
 * Optional cleanup: delete legacy "Skill Hub Demo" org cards when --purge-demo is passed.
 *
 *   npx tsx --conditions=react-server scripts/db-seed.ts --purge-demo
 */
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

config({ path: [".env.local", ".env"] });

const DEMO_ORG_SLUG = "skill-hub-demo";
const DEMO_SLUGS = ["text-summary", "invoice-extractor", "review-sentiment"] as const;

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const purge = process.argv.includes("--purge-demo");
  if (!purge) {
    console.log("Demo card seeding is disabled. Use --purge-demo to remove legacy Skill Hub Demo cards.");
    return;
  }

  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema });

  await db.transaction(async (tx) => {
    const demoSkills = await tx
      .select({ id: schema.skills.id, slug: schema.skills.slug })
      .from(schema.skills)
      .where(inArray(schema.skills.slug, [...DEMO_SLUGS]));

    const ids = demoSkills.map((s) => s.id);
    if (ids.length) {
      await tx.delete(schema.skillRuns).where(inArray(schema.skillRuns.skillId, ids));
      await tx.delete(schema.skillConnections).where(inArray(schema.skillConnections.skillId, ids));
      await tx.delete(schema.skills).where(inArray(schema.skills.id, ids));
      console.log(`Deleted demo skills: ${demoSkills.map((s) => s.slug).join(", ")}`);
    } else {
      console.log("No legacy demo skill slugs found.");
    }

    const [org] = await tx.select().from(schema.organizations).where(eq(schema.organizations.slug, DEMO_ORG_SLUG));
    if (org) {
      const remaining = await tx.select({ id: schema.skills.id }).from(schema.skills).where(eq(schema.skills.organizationId, org.id));
      if (!remaining.length) {
        await tx.delete(schema.organizations).where(eq(schema.organizations.id, org.id));
        console.log(`Deleted empty demo organization: ${DEMO_ORG_SLUG}`);
      }
    }

    const [user] = await tx.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${"demo@skillhub.local"}`);
    if (user) {
      const orgs = await tx.select({ id: schema.organizations.id }).from(schema.organizations).where(eq(schema.organizations.ownerId, user.id));
      const ownedSkills = await tx.select({ id: schema.skills.id }).from(schema.skills).where(eq(schema.skills.ownerId, user.id));
      if (!orgs.length && !ownedSkills.length) {
        await tx.delete(schema.users).where(eq(schema.users.id, user.id));
        console.log("Deleted unused demo user demo@skillhub.local");
      }
    }
  });

  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
