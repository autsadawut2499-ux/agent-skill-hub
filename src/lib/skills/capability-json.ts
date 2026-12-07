import type { SkillCard } from "@/lib/skills/types";

/** Public capability JSON shown on cards and detail pages (no secrets). */
export function capabilityJson(skill: SkillCard, origin?: string) {
  const base = {
    name: skill.name,
    slug: skill.slug,
    organization: skill.organization,
    description: skill.description,
    model: skill.model,
    provider: skill.provider,
    workflowSteps: skill.workflowSteps,
    serviceConnectors: skill.serviceConnectorUrls,
    sampleInput: skill.sampleInput,
    inputSchema: skill.inputSchema,
    outputSchema: skill.outputSchema,
    endpointPath: skill.endpointPath,
  };
  if (!origin) return base;
  return {
    ...base,
    invoke: {
      method: "POST",
      url: new URL(skill.endpointPath, origin).href,
      auth: "Authorization: Bearer <connection key>",
    },
    connect: {
      method: "POST",
      url: new URL(`/api/skills/${skill.slug}/connect`, origin).href,
      body: { action: "request", name: "<optional agent/app name>" },
    },
    output: { contract: "{ mode, summary, data }", dataSchema: skill.outputSchema },
  };
}
