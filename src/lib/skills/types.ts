import type { JsonSchema } from "@/db/schema";
import type { PlatformNotes } from "@/lib/review/platform";

/** Where published skill cards were loaded from. `unavailable` means no DB — never demo cards. */
export type DataSource = "database" | "unavailable";

// Public, secret-free view of a published skill card.
export type SkillCard = {
  slug: string;
  name: string;
  description: string;
  organization: string;
  provider: string;
  model: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  endpointPath: string;
  workflowSteps: string[];
  /** Public https links from Service Connector rows (no secrets). */
  serviceConnectorUrls: string[];
  sampleInput: Record<string, unknown> | null;
  publishedAt: string | null;
  liveReady: boolean;
  platformNotes: PlatformNotes;
};

// Server-only material needed to run a skill. Never sent to clients.
export type RunnableSkill = {
  card: SkillCard;
  skillId: string | null;
  prompt: string;
  providerBaseUrl: string | null;
  aiKey: string | null;
};
