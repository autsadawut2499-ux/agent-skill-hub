// Registers Agent Skill Hub's read operations with the browser agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Both actions read the public v1 API, the same data the skill cards show.

const API_BASE = new URL("/api/v1/skills", import.meta.url);

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.listSkillsAction());
    actions.register(SiteActions.getSkillSpecAction());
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
