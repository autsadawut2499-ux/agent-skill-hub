// Registers Agent Skill Hub's read operations with the browser agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// list_skills and get_skill_spec read the public v1 API, the same data the skill cards show.
// run_skill runs one skill once through the same endpoint as the card's "Try it" panel.

const API_BASE = new URL("/api/v1/skills", import.meta.url);

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.listSkillsAction());
    actions.register(SiteActions.getSkillSpecAction());
    actions.register(SiteActions.runSkillAction());
  }

  static listSkillsAction() {
    return {
      name: "list_skills",
      description: "Read the published agent skill cards on this hub: organization, skill name, slug, short description, endpoint and page links. Call it before answering which skills exist, and to find a slug. Optional query filters by text.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: {
            type: "string",
            maxLength: 120,
            description: "Optional words to match in the skill or organization name or description.",
          },
        },
      },
      execute: SiteActions.listSkills,
    };
  }

  static async listSkills(args) {
    const url = new URL(API_BASE);
    if (args?.query) url.searchParams.set("q", args.query);
    return SiteActions.readJson(url);
  }

  static getSkillSpecAction() {
    return {
      name: "get_skill_spec",
      description: "Read one published skill's connection spec by slug: method, full endpoint URL, required headers, input JSON schema, example input and output schema. Get the slug from website_list_skills.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slug"],
        properties: {
          slug: {
            type: "string",
            maxLength: 80,
            description: "The skill slug from website_list_skills.",
          },
        },
      },
      execute: SiteActions.getSkillSpec,
    };
  }

  static async getSkillSpec(args) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.slug)) {
      return { ok: false, reason: "A slug uses lowercase letters, digits and single hyphens only." };
    }
    return SiteActions.readJson(new URL(`${API_BASE.pathname}/${encodeURIComponent(args.slug)}`, API_BASE));
  }

  static runSkillAction() {
    return {
      name: "run_skill",
      description: "Run one published skill once with an input object and return { mode, summary, data }. mode is \"simulated\" when the skill's creator has no AI key yet; say so when reporting. Build inputJson only from the skill's input schema (website_get_skill_spec).",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slug", "inputJson"],
        properties: {
          slug: { type: "string", maxLength: 80, description: "The skill slug from website_list_skills." },
          inputJson: { type: "string", maxLength: 8000, description: "The input object as a JSON string, matching the skill's input schema." },
          locale: { type: "string", enum: ["th", "en"], description: "Language for the run summary." },
        },
      },
      execute: SiteActions.runSkill,
    };
  }

  static async runSkill(args) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.slug)) {
      return { ok: false, reason: "A slug uses lowercase letters, digits and single hyphens only." };
    }
    let input;
    try {
      input = JSON.parse(args.inputJson);
    } catch {
      return { ok: false, reason: "inputJson is not valid JSON." };
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { ok: false, reason: "inputJson must be a JSON object." };
    }
    const url = new URL(`/api/skills/${encodeURIComponent(args.slug)}/run`, import.meta.url);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      credentials: "omit",
      body: JSON.stringify({ input, locale: args.locale === "en" ? "en" : "th" }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (response.status === 404) return { ok: false, reason: "No published skill matches that slug." };
      if (response.status === 422) return { ok: false, reason: "The input does not match the skill's input schema.", issues: body.issues };
      if (response.status === 429) return { ok: false, reason: "Too many runs. Wait a minute and try again." };
      throw new Error(`Skill Hub run answered HTTP ${response.status}.`);
    }
    const lines = (await response.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const last = lines[lines.length - 1];
    if (!last || last.type === "error") return { ok: false, reason: last?.message ?? "The run did not finish." };
    return { ok: true, mode: last.mode, summary: last.summary, data: last.data, durationMs: last.durationMs };
  }

  static async readJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" }, credentials: "omit" });
    if (response.status === 404) {
      return { ok: false, reason: "No published skill matches that slug." };
    }
    if (!response.ok) {
      throw new Error(`Skill Hub API answered HTTP ${response.status}.`);
    }
    return { ok: true, ...(await response.json()) };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
