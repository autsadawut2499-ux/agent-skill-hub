import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { extractSmeSearchInput, searchSmeCompanies, skillNeedsSmeRetrieval, SME_SOURCES } from "../src/lib/retrieval";
import { simulateResult } from "../src/lib/runs/execute";
import type { RunnableSkill } from "../src/lib/skills/types";
import { simulatedPlatformNotes } from "../src/lib/review/platform";

const envKeys = [
  "BRAVE_SEARCH_API_KEY",
  "SERPER_API_KEY",
  "TAVILY_API_KEY",
  "WEB_SEARCH_API_KEY",
  "CRUNCHBASE_API_KEY",
  "SME_ONE_ID_API_KEY",
  "SME_ONE_ID_BASE_URL",
] as const;

const saved: Partial<Record<(typeof envKeys)[number], string | undefined>> = {};

function clearRetrievalEnv() {
  for (const key of envKeys) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
}

function restoreRetrievalEnv() {
  for (const key of envKeys) {
    const v = saved[key];
    if (v === undefined) delete process.env[key];
    else process.env[key] = v;
  }
}

afterEach(() => restoreRetrievalEnv());

describe("SME retrieval catalog", () => {
  it("lists the configured B2B / SME sources", () => {
    const ids = SME_SOURCES.map((s) => s.id);
    for (const id of [
      "kompass",
      "crunchbase",
      "enterprise_league",
      "thomasnet",
      "ec21",
      "tradekey",
      "b2bmap",
      "exporthub",
      "eximnext",
      "sme_one_id",
    ]) {
      assert.ok(ids.includes(id), `missing source ${id}`);
    }
  });

  it("detects skills that require directory retrieval", () => {
    assert.equal(skillNeedsSmeRetrieval("Search Kompass and Thomasnet for valve suppliers"), true);
    assert.equal(skillNeedsSmeRetrieval("Summarize meeting notes"), false);
  });
});

describe("searchSmeCompanies without credentials", () => {
  it("does not invent companies and reports the credential blocker", async () => {
    clearRetrievalEnv();
    const result = await searchSmeCompanies({ query: "industrial valves Thailand" });
    assert.equal(result.companies.length, 0);
    assert.equal(result.attempted, false);
    assert.match(result.blocker ?? "", /WEB_SEARCH|CRUNCHBASE|SME_ONE_ID/i);
    assert.ok(result.sources.every((s) => s.state === "skipped"));
  });

  it("uses a web-search adapter when configured and keeps only real hits", async () => {
    clearRetrievalEnv();
    process.env.BRAVE_SEARCH_API_KEY = "test-key";
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          web: {
            results: [
              {
                title: "Acme Valves Co. | Kompass",
                url: "https://th.kompass.com/c/acme-valves-co/th123",
                description: "Manufacturer of industrial valves in Rayong",
              },
              {
                title: "Unrelated blog",
                url: "https://example.com/blog",
                description: "not a directory hit",
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const result = await searchSmeCompanies({
      query: "valves",
      sources: ["kompass"],
      fetchImpl,
    });
    assert.equal(result.attempted, true);
    assert.equal(result.companies.length, 1);
    assert.equal(result.companies[0]?.sourceId, "kompass");
    assert.equal(result.companies[0]?.name, "Acme Valves Co.");
    assert.equal(result.companies[0]?.url, "https://th.kompass.com/c/acme-valves-co/th123");
    assert.equal(result.blocker, null);
  });
});

describe("simulateResult for SME skills", () => {
  it("returns empty company-shaped data instead of [simulated] firm names", () => {
    const skill: RunnableSkill = {
      skillId: null,
      prompt: "Search Kompass, Crunchbase, Thomasnet and SME ONE ID for matching SMEs.",
      providerBaseUrl: null,
      aiKey: null,
      card: {
        slug: "sme-finder",
        name: "SME finder",
        description: "Finds companies on B2B directories",
        organization: "Test",
        provider: "openai",
        model: "gpt-4o-mini",
        endpointPath: "",
        workflowSteps: ["Query Kompass", "Query Thomasnet"],
        serviceConnectorUrls: [],
        sampleInput: { query: "sensors" },
        publishedAt: null,
        liveReady: false,
        platformNotes: simulatedPlatformNotes({ name: "SME finder", model: "gpt-4o-mini", inputSchema: {}, outputSchema: {} }),
        inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
        outputSchema: {
          type: "object",
          properties: {
            companies: { type: "array", items: { type: "object", properties: { name: { type: "string" } } } },
            notes: { type: "string" },
          },
          required: ["companies"],
        },
      },
    };
    const result = simulateResult(skill, { query: "sensors" }, "en");
    assert.deepEqual(result.data.companies, []);
    assert.equal(result.data.notes, "");
    assert.match(result.summary, /simulated mode is disabled|no live|refusing|ยืนยัน Workflow/i);
    assert.doesNotMatch(JSON.stringify(result.data), /\[simulated/i);
  });
});

describe("extractSmeSearchInput", () => {
  it("reads query and optional source filters", () => {
    assert.deepEqual(extractSmeSearchInput({ query: "pumps", sources: ["kompass", "thomasnet"] }), {
      query: "pumps",
      country: undefined,
      sources: ["kompass", "thomasnet"],
    });
  });
});
