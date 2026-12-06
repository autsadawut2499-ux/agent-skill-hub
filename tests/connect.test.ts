import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST as chatRoute } from "../src/app/api/skills/[slug]/chat/route";
import { POST as connectRoute } from "../src/app/api/skills/[slug]/connect/route";
import { POST as invokeRoute } from "../src/app/api/v1/skills/[slug]/invoke/route";
import { getSkillCard } from "../src/lib/skills/store";

const slug = "text-summary";
const ctx = { params: Promise.resolve({ slug }) };
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": `t-${Math.random()}`, ...headers } });

describe("connect, chat and invoke without a database", () => {
  const keys = ["DATABASE_URL", "SYSTEM_AI_API_KEY"] as const;
  let saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
  });
  afterEach(() => {
    for (const k of keys) if (saved[k] !== undefined) process.env[k] = saved[k];
  });

  it("public card carries details but no secrets", async () => {
    const { skill } = await getSkillCard(slug);
    assert.ok(skill!.workflowSteps.length > 0);
    assert.ok(skill!.sampleInput);
    assert.ok(!("prompt" in skill!) && !("aiKey" in skill!));
  });

  it("issues a key once, verifies it and rejects others", async () => {
    const issued = await (await connectRoute(post(`/api/skills/${slug}/connect`, { action: "request" }), ctx)).json();
    assert.match(issued.key, /^ash_/);
    assert.equal(issued.persisted, false);
    assert.equal((await connectRoute(post(`/api/skills/${slug}/connect`, { action: "verify", key: issued.key }), ctx)).status, 200);
    assert.equal((await connectRoute(post(`/api/skills/${slug}/connect`, { action: "verify", key: "ash_wrongwrongwrong" }), ctx)).status, 401);
    const other = { params: Promise.resolve({ slug: "invoice-extractor" }) };
    assert.equal((await connectRoute(post(`/api/skills/invoice-extractor/connect`, { action: "verify", key: issued.key }), other)).status, 401);
  });

  it("chat needs a connection key and streams a simulated reply", async () => {
    const messages = [{ role: "user", content: "hello" }];
    assert.equal((await chatRoute(post(`/api/skills/${slug}/chat`, { messages }), ctx)).status, 401);
    const { key } = await (await connectRoute(post(`/api/skills/${slug}/connect`, { action: "request" }), ctx)).json();
    const res = await chatRoute(post(`/api/skills/${slug}/chat`, { messages, locale: "en" }, { authorization: `Bearer ${key}` }), ctx);
    const events = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(events.at(-1).type, "result");
    assert.match(events.at(-1).summary, /Simulated/);
  });

  it("v1 invoke runs with a connection key", async () => {
    const { key } = await (await connectRoute(post(`/api/skills/${slug}/connect`, { action: "request" }), ctx)).json();
    assert.equal((await invokeRoute(post(`/api/v1/skills/${slug}/invoke`, { text: "hi" }), ctx)).status, 401);
    const res = await invokeRoute(post(`/api/v1/skills/${slug}/invoke`, { text: "hi" }, { authorization: `Bearer ${key}` }), ctx);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.mode, "simulated");
    assert.ok(Array.isArray(body.data.bullets));
  });
});
