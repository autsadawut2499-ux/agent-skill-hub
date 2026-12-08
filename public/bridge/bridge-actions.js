// Reads this hub shares with other Open Agentic Web sites through the action bridge.
// Named in bridge/agent-manifest.json by agent:build. Partners get only these reads;
// run_skill and ash_ invoke stay off the bridge. Data matches the public /api/v1/skills API.

const API_BASE = new URL("/api/v1/skills", import.meta.url);

/**
 * Shared read actions for partner agent networks.
 * Public catalog/spec facts already CORS-exposed on the page — share with every caller.
 */
class BridgeActions {
  /** Origins allowed for shared reads. "*" = any agentic site (public directory facts only). */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.listSkillsAction());
    actions.register(BridgeActions.getSkillSpecAction());
  }

  static listSkillsAction() {
    return {
      name: "list_skills",
      description:
        "Read the published agent skill cards on this hub: organization, skill name, slug, short description, endpoint and page links. Call it before answering which skills exist, and to find a slug. Optional query filters by text.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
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
      execute: BridgeActions.listSkills,
    };
  }

  static async listSkills(args) {
    const url = new URL(API_BASE);
    if (args?.query) url.searchParams.set("q", args.query);
    return BridgeActions.readJson(url);
  }

  static getSkillSpecAction() {
    return {
      name: "get_skill_spec",
      description:
        "Read one published skill's connection spec by slug: method, full endpoint URL, required headers, input JSON schema, example input and output schema. Get the slug from website_list_skills.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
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
      execute: BridgeActions.getSkillSpec,
    };
  }

  static async getSkillSpec(args) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.slug)) {
      return { ok: false, reason: "A slug uses lowercase letters, digits and single hyphens only." };
    }
    return BridgeActions.readJson(new URL(`${API_BASE.pathname}/${encodeURIComponent(args.slug)}`, API_BASE));
  }

  static async readJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" }, credentials: "omit" });
    if (response.status === 404) return { ok: false, reason: "No published skill matches that slug." };
    if (!response.ok) throw new Error(`Skill Hub answered HTTP ${response.status}.`);
    return response.json();
  }
}

export const registerActions = BridgeActions.registerActions;
