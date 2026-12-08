import type { PlatformNotes } from "@/lib/review/platform";
import type { StoredServiceConnector } from "@/lib/retrieval/service-connectors";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  type AnyPgColumn,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const skillStatus = pgEnum("skill_status", ["draft", "published"]);
export const runMode = pgEnum("run_mode", ["live", "simulated"]);
export const runSource = pgEnum("run_source", ["web", "agent_api"]);

export type JsonSchema = Record<string, unknown>;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    displayName: varchar("display_name", { length: 120 }),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_lower_idx").on(sql`lower(${t.email})`)],
);

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("organizations_slug_idx").on(t.slug), index("organizations_owner_idx").on(t.ownerId)],
);

export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description").notNull().default(""),
    status: skillStatus("status").notNull().default("draft"),
    prompt: text("prompt").notNull(),
    provider: varchar("provider", { length: 60 }).notNull(),
    providerBaseUrl: text("provider_base_url"),
    model: varchar("model", { length: 160 }).notNull(),
    inputSchema: jsonb("input_schema").$type<JsonSchema>().notNull(),
    outputSchema: jsonb("output_schema").$type<JsonSchema>().notNull(),
    endpointPath: varchar("endpoint_path", { length: 200 }).notNull(),
    // Public capability details shown on the card: ordered workflow steps and an example input.
    workflowSteps: jsonb("workflow_steps").$type<string[]>().notNull().default([]),
    /** Public https Service Connector links shown on the skill card and detail page. */
    serviceConnectorUrls: jsonb("service_connector_urls").$type<string[]>().notNull().default([]),
    sampleInput: jsonb("sample_input").$type<Record<string, unknown>>(),
    // Validator-AI platform/compatibility notes (TH + EN), written at publish time.
    platformNotes: jsonb("platform_notes").$type<PlatformNotes>(),

    // Creator's AI model key: AES-GCM ciphertext (AI_KEY_ENCRYPTION_SECRET) + masked hint only.
    aiApiKeyCiphertext: text("ai_api_key_ciphertext"),
    aiApiKeyHint: varchar("ai_api_key_hint", { length: 8 }),

    /** Optional 6-digit edit PIN (one-way hash). Null = legacy card, edit allowed without PIN. */
    editPinHash: text("edit_pin_hash"),

    // External agent access key: one-way hash only, never the AI key.
    agentApiKeyHash: text("agent_api_key_hash"),
    agentApiKeyIssuedAt: timestamp("agent_api_key_issued_at", { withTimezone: true }),

    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("skills_slug_idx").on(t.slug),
    uniqueIndex("skills_agent_api_key_hash_idx").on(t.agentApiKeyHash),
    index("skills_status_idx").on(t.status),
    index("skills_organization_idx").on(t.organizationId),
    check("skills_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check(
      "skills_ai_key_pair",
      sql`(${t.aiApiKeyCiphertext} is null) = (${t.aiApiKeyHint} is null)`,
    ),
    check(
      "skills_published_at",
      sql`${t.status} <> 'published' or ${t.publishedAt} is not null`,
    ),
  ],
);

export const skillRuns = pgTable(
  "skill_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    // Which customer/agent connection made the run (null for creator tests and demo runs).
    connectionId: uuid("connection_id").references((): AnyPgColumn => skillConnections.id, { onDelete: "set null" }),
    source: runSource("source").notNull(),
    mode: runMode("mode").notNull(),
    input: jsonb("input").$type<Record<string, unknown>>().notNull(),
    summary: text("summary").notNull(),
    output: jsonb("output").$type<Record<string, unknown>>().notNull(),
    error: text("error"),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("skill_runs_skill_created_idx").on(t.skillId, t.createdAt), index("skill_runs_connection_idx").on(t.connectionId)],
);

/** Creator workspace runtime: persisted Workflow + AI API used by live Test run (no simulated fallback). */
export const creatorRuntimeConfigs = pgTable(
  "creator_runtime_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** `_draft` for new cards, or the skill slug when editing. */
    workspaceKey: varchar("workspace_key", { length: 80 }).notNull().default("_draft"),
    provider: varchar("provider", { length: 60 }).notNull(),
    providerBaseUrl: text("provider_base_url"),
    model: varchar("model", { length: 160 }).notNull(),
    aiApiKeyCiphertext: text("ai_api_key_ciphertext").notNull(),
    aiApiKeyHint: varchar("ai_api_key_hint", { length: 8 }).notNull(),
    skillName: varchar("skill_name", { length: 160 }).notNull().default(""),
    organization: varchar("organization", { length: 160 }).notNull().default(""),
    prompt: text("prompt").notNull().default(""),
    workflowSteps: jsonb("workflow_steps").$type<string[]>().notNull().default([]),
    inputSchema: jsonb("input_schema").$type<JsonSchema>().notNull().default({}),
    /** Sample / execution input taken from Agent capability JSON (not a separate test-input field). */
    inputData: jsonb("input_data").$type<Record<string, unknown>>().notNull().default({}),
    inputText: text("input_text").notNull().default(""),
    /** Service Connector https links saved on Confirm (DB-first live retrieval). */
    serviceConnectors: jsonb("service_connectors").$type<StoredServiceConnector[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [uniqueIndex("creator_runtime_owner_workspace_idx").on(t.ownerId, t.workspaceKey)],
);

// Customer connection keys for a published skill: one-way hash plus a short hint, never the plaintext.
export const skillConnections = pgTable(
  "skill_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull(),
    keyHint: varchar("key_hint", { length: 8 }).notNull(),
    clientName: varchar("client_name", { length: 120 }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("skill_connections_key_hash_idx").on(t.keyHash), index("skill_connections_skill_idx").on(t.skillId)],
);

/** Key/value site settings (e.g. Ask AI system prompt). Read DB first; code supplies fallbacks. */
export const siteSettings = pgTable("site_settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: text("value").notNull(),
  ...timestamps,
});

export type User = typeof users.$inferSelect;
export type Organization = typeof organizations.$inferSelect;
export type Skill = typeof skills.$inferSelect;
export type NewSkill = typeof skills.$inferInsert;
export type SkillRun = typeof skillRuns.$inferSelect;
export type SkillConnection = typeof skillConnections.$inferSelect;
export type CreatorRuntimeConfig = typeof creatorRuntimeConfigs.$inferSelect;
export type SiteSetting = typeof siteSettings.$inferSelect;
