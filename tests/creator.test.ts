import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST as createRoute } from "../src/app/api/skills/route";
import { POST as testRoute } from "../src/app/api/skills/test/route";
import { buildDraft, inferSchema, JSON_EXPORT_STEP, parseCapabilityJson, withJsonExportStep, type CreatorForm } from "../src/lib/skills/creator";

const form: CreatorForm = {
  organization: "Dechasawat Group",
  nameLocal: "Meeting Notes Summarizer",
  nameEn: "",
  slug: "meeting-notes-summarizer",
  description: "Summarizes meeting notes into action items.",
  inputJson: '{"text":"Ship beta Friday","maxItems":3}',
  steps: ["Read the notes", "", "List action items with owners"],
  prompt: "",
  provider: "gemini",
  model: "gemini-3-flash-preview",
  providerBaseUrl: "",
};

const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("creator flow helpers", () => {
  it("infers a JSON Schema from an example", () => {
    assert.deepEqual(inferSchema({ a: "x", n: 2, f: 1.5, ok: true, list: ["y"] }), {
      type: "object",
      properties: {
        a: { type: "string", description: "Field: a" },
        n: { type: "integer", description: "Field: n" },
        f: { type: "number", description: "Field: f" },
        ok: { type: "boolean", description: "Field: ok" },
        list: { type: "array", items: { type: "string" }, description: "Field: list" },
      },
      required: ["a", "n", "f", "ok", "list"],
    });
  });

  it("parses plain sample input or wrapped capability JSON", () => {
    assert.deepEqual(parseCapabilityJson('{"text":"hi"}')?.sampleInput, { text: "hi" });
    const wrapped = parseCapabilityJson(JSON.stringify({ sampleInput: { text: "x" }, workflowSteps: ["A", ""], description: "d", provider: "gemini" }));
    assert.deepEqual(wrapped?.sampleInput, { text: "x" });
    assert.deepEqual(wrapped?.workflowSteps, ["A"]);
    assert.equal(wrapped?.description, "d");
  });

  it("always appends a JSON export step to the workflow", () => {
    assert.deepEqual(withJsonExportStep(["Read the notes", "List action items"]), ["Read the notes", "List action items", JSON_EXPORT_STEP]);
    assert.deepEqual(withJsonExportStep(["A", JSON_EXPORT_STEP]), ["A", JSON_EXPORT_STEP]);
  });

  it("builds a draft with ordered, non-empty workflow steps", () => {
    const draft = buildDraft(form, null)!;
    assert.equal(draft.name, "Meeting Notes Summarizer");
    assert.match(draft.prompt, /Accepted input fields: text, maxItems\./);
    assert.match(draft.prompt, /1\. Read the notes\n2\. List action items with owners\n3\. Export the final result as a JSON file/);
    assert.equal(draft.workflowSteps.at(-1), JSON_EXPORT_STEP);
    assert.equal(buildDraft({ ...form, inputJson: "[1]" }, null), null);
  });
});

describe("creator API without a database", () => {
  const keys = ["DATABASE_URL", "SYSTEM_AI_API_KEY"] as const;
  let saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
  });
  afterEach(() => {
    for (const k of keys) if (saved[k] !== undefined) process.env[k] = saved[k];
  });

  it("refuses draft tests without a database (live-only, no simulated fallback)", async () => {
    const res = await testRoute(post("/api/skills/test", { locale: "en" }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, "database_required");
  });

  it("rejects invalid test bodies", async () => {
    assert.equal((await testRoute(post("/api/skills/test", { locale: "xx" }))).status, 400);
  });

  it("passes review but does not save when the database is unavailable", async () => {
    const draft = buildDraft(form, inferSchema({ items: ["a"] }))!;
    const res = await createRoute(
      post("/api/skills", {
        ...draft,
        organization: form.organization,
        aiApiKey: "sk-test-1234567890",
        serviceConnectorUrls: ["https://example.com/connector"],
      }),
    );
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.saved, false);
    assert.ok(!JSON.stringify(body).includes("sk-test-1234567890"));
  });
});
