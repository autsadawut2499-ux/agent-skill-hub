import { exampleFromSchema } from "@/lib/runs/json-schema";
import { getSkillCard } from "@/lib/skills/store";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/skills/[slug]">) {
  const { slug } = await ctx.params;
  const { source, skill } = await getSkillCard(slug);
  if (!skill) return Response.json({ error: "not_found" }, { status: 404 });
  const origin = new URL(request.url).origin;
  return Response.json({
    source,
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    organization: skill.organization,
    model: skill.model,
    runMode: skill.liveReady ? "live" : "simulated",
    method: "POST",
    endpoint: new URL(skill.endpointPath, origin).href,
    headers: { Authorization: "Bearer <connection key>", "Content-Type": "application/json" },
    connect: {
      method: "POST",
      url: new URL(`/api/skills/${skill.slug}/connect`, origin).href,
      body: "{ action: 'request' | 'verify', name?: string, key?: string }",
      note: "Per-card connection scope (skillId). Request returns an ash_ connection key once (hash stored). Verify checks a key against this card only. Keys never cross cards and are not creator (ashc_) or LLM secrets.",
    },
    workflowSteps: skill.workflowSteps,
    serviceConnectors: skill.serviceConnectorUrls,
    platform: { notesBy: skill.platformNotes.mode === "live" ? "validator_ai" : "simulated", ...skill.platformNotes.en },
    inputSchema: skill.inputSchema,
    exampleInput: skill.sampleInput ?? exampleFromSchema(skill.inputSchema, "example"),
    output: { contract: "{ mode, summary: string, data: object }", dataSchema: skill.outputSchema },
    tryInBrowser: { method: "POST", url: new URL(`/api/skills/${skill.slug}/run`, origin).href, body: "{ input: object, locale?: 'th' | 'en' }" },
  });
}
