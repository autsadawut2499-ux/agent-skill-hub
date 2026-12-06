import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST as createRoute } from "../src/app/api/skills/route";
import { POST as testRoute } from "../src/app/api/skills/test/route";
import { buildDraft, inferSchema, type CreatorForm } from "../src/lib/skills/creator";

const form: CreatorForm = {
  organization: "Dechasawat Group",
  name: "Meeting Notes Summarizer",
  slug: "meeting-notes-summarizer",
  description: "Summarizes meeting notes into action items.",
  inputJson: '{"text":"Ship beta Friday","maxItems":3}',
  steps: ["Read the notes", "", "List action items with owners"],
  provider: "gemini",
  model: "gemini-3-flash-preview",
};

const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("creator flow helpers", () => {
  it("infers a JSON Schema from an example", () => {
    assert.deepEqual(inferSchema({ a: "x", n: 2, f: 1.5, ok: true, list: ["y"] }), {
      type: "object",
      properties: { a: { type: "string" }, n: { type: "integer" }, f: { type: "number" }, ok: { type: "boolean" }, list: { type: "array", items: { type: "string" } } },
      required: ["a", "n", "f", "ok", "list"],
    });
  });

  it("builds a draft with ordered, non-empty workflow steps", () => {
    const draft = buildDraft(form, null)!;
    assert.match(draft.prompt, /Input fields: text, maxItems\./);
    assert.match(draft.prompt, /1\. Read the notes\n2\. List action items with owners$/);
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

  it("streams a simulated test run of a draft", async () => {
    const draft = buildDraft(form, null)!;
    const res = await testRoute(post("/api/skills/test", { draft, input: { text: "x", maxItems: 2 }, locale: "en" }));
    const events = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(events[0].mode, "simulated");
    assert.equal(events.at(-1).type, "result");
  });

  it("rejects providers outside the allowed list", async () => {
    const draft = { ...buildDraft(form, null)!, provider: "evil" };
    assert.equal((await testRoute(post("/api/skills/test", { draft, input: { text: "x", maxItems: 2 } }))).status, 400);
  });

  it("passes review but does not save in demo mode", async () => {
    const draft = buildDraft(form, inferSchema({ items: ["a"] }))!;
    const res = await createRoute(post("/api/skills", { ...draft, organization: form.organization, aiApiKey: "sk-test-1234567890" }));
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.saved, false);
    assert.ok(!JSON.stringify(body).includes("sk-test-1234567890"));
  });
});
