import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { publicSkillColumns } from "@/db/public";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/skills/[slug]">) {
  const { slug } = await ctx.params;
  const [skill] = await getDb()
    .select(publicSkillColumns)
    .from(schema.skills)
    .where(and(eq(schema.skills.slug, slug), eq(schema.skills.status, "published")))
    .limit(1);
  if (!skill) return Response.json({ error: "not_found" }, { status: 404 });
  const origin = new URL(request.url).origin;
  return Response.json({
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    method: "POST",
    endpoint: new URL(skill.endpointPath, origin).href,
    headers: { Authorization: "Bearer <agent access key>", "Content-Type": "application/json" },
    inputSchema: skill.inputSchema,
    output: { contract: "{ summary: string, data: object }", dataSchema: skill.outputSchema },
  });
}
