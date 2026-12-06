import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoRunnable } from "../src/lib/demo/skills";
import { executeSkill, type RunEvent } from "../src/lib/runs/execute";
import { exampleFromSchema, validateAgainstSchema } from "../src/lib/runs/json-schema";
import { allowRun } from "../src/lib/runs/rate-limit";
import { POST as runRoute } from "../src/app/api/skills/[slug]/run/route";
import { NextRequest } from "next/server";

async function collect(gen: AsyncGenerator<RunEvent>) {
  const events: RunEvent[] = [];
  for await (const e of gen) events.push(e);
  return events;
}

describe("json schema helpers", () => {
  it("builds examples that satisfy the schema", () => {
    for (const slug of ["text-summary", "invoice-extractor", "review-sentiment"]) {
      const skill = getDemoRunnable(slug)!;
      for (const schema of [skill.card.inputSchema, skill.card.outputSchema]) {
        assert.deepEqual(validateAgainstSchema(schema, exampleFromSchema(schema, "hello")), { ok: true });
      }
    }
  });

  it("reports input issues", () => {
    const skill = getDemoRunnable("text-summary")!;
    const result = validateAgainstSchema(skill.card.inputSchema, { text: 5 });
    assert.equal(result.ok, false);
  });
});

describe("executeSkill", () => {
  it("streams a simulated run without a creator key", async () => {
    const skill = getDemoRunnable("review-sentiment")!;
    const events = await collect(executeSkill(skill, { review: "Great food", language: "en" }, { locale: "en" }));
    assert.deepEqual(events[0], { type: "start", mode: "simulated", model: skill.card.model });
    const deltas = events.filter((e) => e.type === "delta");
    assert.ok(deltas.length > 1);
    const last = events.at(-1)!;
    assert.equal(last.type, "result");
    if (last.type !== "result") return;
    assert.match(last.summary, /Simulated/);
    assert.deepEqual(validateAgainstSchema(skill.card.outputSchema, last.data), { ok: true });
    assert.deepEqual(JSON.parse(deltas.map((d) => (d.type === "delta" ? d.text : "")).join("")), { summary: last.summary, data: last.data });
  });

  it("runs live with the creator key and validates output", async () => {
    const skill = { ...getDemoRunnable("review-sentiment")!, aiKey: "sk-creator-secret" };
    let auth = "";
    const answer = JSON.stringify({ summary: "ok", data: { sentiment: "positive", score: 0.9, reasons: ["tasty"] } });
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      auth = new Headers(init.headers).get("authorization") ?? "";
      const chunks = [answer.slice(0, 20), answer.slice(20)].map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`);
      return new Response(chunks.join("") + "data: [DONE]\n\n");
    }) as unknown as typeof fetch;
    const events = await collect(executeSkill(skill, { review: "Great", language: "en" }, { locale: "en", fetchImpl }));
    assert.equal(auth, "Bearer sk-creator-secret");
    const last = events.at(-1)!;
    assert.equal(last.type, "result");
    assert.equal(last.mode, "live");
    assert.ok(!JSON.stringify(events).includes("sk-creator-secret"));
  });

  it("reports an error when live output breaks the schema, without leaking the key", async () => {
    const skill = { ...getDemoRunnable("review-sentiment")!, aiKey: "sk-creator-secret" };
    const fetchImpl = (async () => new Response("bad", { status: 401, statusText: "sk-creator-secret" })) as unknown as typeof fetch;
    const events = await collect(executeSkill(skill, { review: "x", language: "th" }, { locale: "th", fetchImpl }));
    const last = events.at(-1)!;
    assert.equal(last.type, "error");
    assert.ok(!JSON.stringify(events).includes("sk-creator-secret"));
  });
});

describe("POST /api/skills/[slug]/run (demo mode)", () => {
  const call = (slug: string, body: unknown) =>
    runRoute(
      new NextRequest(`http://localhost/api/skills/${slug}/run`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "x-forwarded-for": `test-${Math.random()}` },
      }),
      { params: Promise.resolve({ slug }) },
    );

  it("streams NDJSON events ending in a result", async () => {
    delete process.env.DATABASE_URL;
    const res = await call("text-summary", { input: { text: "สวัสดีครับ", maxBullets: 2 }, locale: "th" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-data-source"), "demo");
    const events = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
    const last = events.at(-1)!;
    assert.equal(last.type, "result");
    if (last.type === "result") assert.match(last.summary, /ผลจำลอง/);
  });

  it("rejects bad input, unknown skills and bad bodies", async () => {
    assert.equal((await call("text-summary", { input: { maxBullets: 2 } })).status, 422);
    assert.equal((await call("nope", { input: {} })).status, 404);
    assert.equal((await call("text-summary", { nope: true })).status, 400);
  });
});

describe("allowRun", () => {
  it("limits runs per key per minute", () => {
    const key = `k-${Math.random()}`;
    for (let i = 0; i < 3; i++) assert.equal(allowRun(key, 3, 1000), true);
    assert.equal(allowRun(key, 3, 1000), false);
    assert.equal(allowRun(key, 3, 70_000), true);
  });
});
