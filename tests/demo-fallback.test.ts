import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getRunnableSkill, getSkillCard, listSkillCards, saveRun } from "../src/lib/skills/store";
import { GET as listRoute } from "../src/app/api/v1/skills/route";
import { GET as specRoute } from "../src/app/api/v1/skills/[slug]/route";
import { NextRequest } from "next/server";

describe("store without DATABASE_URL", () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  });

  it("lists seeded demo cards", async () => {
    const { source, skills } = await listSkillCards();
    assert.equal(source, "demo");
    assert.ok(skills.length >= 3);
    assert.ok(skills.every((s) => !s.liveReady && s.endpointPath.endsWith("/invoke")));
    assert.ok(skills.every((s) => !("prompt" in s)));
  });

  it("filters demo cards by query", async () => {
    const { skills } = await listSkillCards("invoice");
    assert.deepEqual(skills.map((s) => s.slug), ["invoice-extractor"]);
  });

  it("finds a demo card and its runnable form without a key", async () => {
    assert.equal((await getSkillCard("text-summary")).skill?.slug, "text-summary");
    assert.equal((await getSkillCard("missing")).skill, null);
    const { runnable } = await getRunnableSkill("text-summary");
    assert.equal(runnable?.aiKey, null);
    assert.equal(runnable?.skillId, null);
  });

  it("skips run recording", async () => {
    await saveRun({ skillId: "00000000-0000-0000-0000-000000000000", source: "web", mode: "simulated", input: {}, summary: "", output: {} });
  });

  it("serves the public v1 API from demo data", async () => {
    const list = await (await listRoute(new NextRequest("http://localhost/api/v1/skills"))).json();
    assert.equal(list.source, "demo");
    assert.ok(list.skills.some((s: { slug: string }) => s.slug === "review-sentiment"));
    const spec = await specRoute(new Request("http://localhost/api/v1/skills/review-sentiment"), { params: Promise.resolve({ slug: "review-sentiment" }) });
    const body = await spec.json();
    assert.equal(body.runMode, "simulated");
    assert.equal(body.exampleInput.language, "th");
    const missing = await specRoute(new Request("http://localhost/api/v1/skills/nope"), { params: Promise.resolve({ slug: "nope" }) });
    assert.equal(missing.status, 404);
  });

  it("falls back to demo data when the database is unreachable", async () => {
    process.env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
    const original = console.error;
    console.error = () => {};
    try {
      const { source, skills } = await listSkillCards();
      assert.equal(source, "demo");
      assert.ok(skills.length >= 3);
    } finally {
      console.error = original;
      delete (globalThis as { __db?: unknown }).__db;
    }
  });
});

describe("system AI fallback for keyless cards", () => {
  const keys = ["DATABASE_URL", "SYSTEM_AI_API_KEY", "SYSTEM_AI_BASE_URL", "SYSTEM_AI_MODEL"] as const;
  let saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    delete process.env.DATABASE_URL;
    process.env.SYSTEM_AI_API_KEY = "sys-test-key";
    process.env.SYSTEM_AI_BASE_URL = "https://example.test/v1";
    process.env.SYSTEM_AI_MODEL = "gemini-test";
  });
  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("marks cards live on the system model and hands the system key only to the runnable", async () => {
    const { skills } = await listSkillCards();
    assert.ok(skills.every((s) => s.liveReady && s.model === "gemini-test"));
    assert.ok(!JSON.stringify(skills).includes("sys-test-key"));
    const { runnable } = await getRunnableSkill("text-summary");
    assert.equal(runnable?.aiKey, "sys-test-key");
    assert.equal(runnable?.providerBaseUrl, "https://example.test/v1");
    assert.equal(runnable?.card.model, "gemini-test");
  });
});
