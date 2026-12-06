import { skills, type Skill } from "./schema";

// Columns safe to send to browsers and agents. Secret key columns are never selected.
export const publicSkillColumns = {
  id: skills.id,
  organizationId: skills.organizationId,
  slug: skills.slug,
  name: skills.name,
  description: skills.description,
  status: skills.status,
  provider: skills.provider,
  model: skills.model,
  inputSchema: skills.inputSchema,
  outputSchema: skills.outputSchema,
  endpointPath: skills.endpointPath,
  publishedAt: skills.publishedAt,
  updatedAt: skills.updatedAt,
};

export function aiKeyStatus(skill: Pick<Skill, "aiApiKeyCiphertext" | "aiApiKeyHint">) {
  return { hasAiKey: skill.aiApiKeyCiphertext !== null, aiKeyHint: skill.aiApiKeyHint };
}

export function agentKeyStatus(skill: Pick<Skill, "agentApiKeyHash" | "agentApiKeyIssuedAt">) {
  return { hasAgentKey: skill.agentApiKeyHash !== null, agentKeyIssuedAt: skill.agentApiKeyIssuedAt };
}
