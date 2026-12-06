import { and, desc, eq, ilike, or } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { publicSkillColumns } from "@/db/public";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 120);
  const { skills } = schema;
  const match = q ? or(ilike(skills.name, `%${q}%`), ilike(skills.description, `%${q}%`)) : undefined;
  const rows = await getDb()
    .select({
      slug: publicSkillColumns.slug,
      name: publicSkillColumns.name,
      description: publicSkillColumns.description,
      endpointPath: publicSkillColumns.endpointPath,
      organization: schema.organizations.name,
    })
    .from(skills)
    .innerJoin(schema.organizations, eq(skills.organizationId, schema.organizations.id))
    .where(and(eq(skills.status, "published"), match))
    .orderBy(desc(skills.publishedAt))
    .limit(50);
  const origin = request.nextUrl.origin;
  return Response.json({
    skills: rows.map((r) => ({
      ...r,
      endpoint: new URL(r.endpointPath, origin).href,
      page: new URL(`/skills/${r.slug}`, origin).href,
      connect: new URL(`/skills/${r.slug}/connect`, origin).href,
    })),
  });
}
