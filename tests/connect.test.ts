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
  new NextRequest(`http://localhost${url}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", "x-forwarded-for": `t-${Math.random()}`, ...headers },
  });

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

  it("does not invent offline demo cards", async () => {
    const { skill } = await getSkillCard(slug);
    assert.equal(skill, null);
  });

  it("refuses connect/chat/invoke for missing cards", async () => {
    assert.equal((await connectRoute(post(`/api/skills/${slug}/connect`, { action: "request" }), ctx)).status, 404);
    assert.equal((await chatRoute(post(`/api/skills/${slug}/chat`, { messages: [{ role: "user", content: "hello" }] }), ctx)).status, 404);
    // Invoke checks Authorization before skill lookup.
    assert.equal((await invokeRoute(post(`/api/v1/skills/${slug}/invoke`, { text: "hi" }), ctx)).status, 401);
    assert.equal(
      (await invokeRoute(post(`/api/v1/skills/${slug}/invoke`, { text: "hi" }, { authorization: "Bearer ash_missing" }), ctx)).status,
      404,
    );
  });
});
